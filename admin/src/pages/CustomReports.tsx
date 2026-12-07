import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import {
  ArrowLeft,
  Copy,
  Download,
  FileBarChart,
  FolderOpen,
  Pencil,
  Plus,
  Save,
  Trash2,
} from "lucide-react";
import PageHeader from "../components/shared/PageHeader";
import BlockView from "../components/custom-reports/BlockView";
import ReportBuilder from "../components/custom-reports/ReportBuilder";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Checkbox } from "../components/ui/checkbox";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import { EmptyState } from "../components/ui/EmptyState";
import { LoadingRow } from "../components/ui/feedback";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { QueryError } from "../components/ui/QueryError";
import { toast } from "../hooks/use-toast";
import { useAuth } from "../hooks/useAuth";
import { hasPermission } from "../lib/permissions";
import { apiErrorMessage } from "../lib/process";
import {
  customReportApi,
  emptyDefinition,
  type ReportInput,
  type ReportRun,
  type SavedReport,
} from "../lib/custom-reports";

type View =
  | { mode: "list" }
  | { mode: "open"; report: SavedReport }
  | { mode: "edit"; id: string | null; input: ReportInput };

function Results({ run }: { run: ReportRun }) {
  const day = (iso: string) => iso.split("-").reverse().join("/");
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">
        Du {day(run.period.from)} au {day(run.period.to)}
      </p>
      {run.blocks.map((block, index) => (
        <BlockView key={index} block={block} />
      ))}
    </div>
  );
}

function Viewer({ report }: { report: SavedReport }) {
  const [exporting, setExporting] = useState<string | null>(null);
  const run = useQuery({
    queryKey: ["custom-reports", report.id, report.updatedAt],
    queryFn: () => customReportApi.run(report.id),
  });
  const download = async (format: "xlsx" | "csv" | "pdf") => {
    setExporting(format);
    try {
      await customReportApi.download(report.id, format);
    } catch {
      toast({ title: "Export impossible", variant: "destructive" });
    } finally {
      setExporting(null);
    }
  };
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {(["xlsx", "csv", "pdf"] as const).map((format) => (
          <Button
            key={format}
            variant="outline"
            disabled={exporting !== null || !run.data}
            loading={exporting === format}
            onClick={() => void download(format)}
          >
            <Download className="h-4 w-4" aria-hidden />
            {format === "xlsx" ? "Excel" : format.toUpperCase()}
          </Button>
        ))}
      </div>
      {run.isError ? (
        <p role="alert" className="text-sm text-danger">
          {apiErrorMessage(run.error)}
        </p>
      ) : run.data ? (
        <Results run={run.data} />
      ) : (
        <LoadingRow label="Calcul du rapport…" />
      )}
    </>
  );
}

function Editor({
  id,
  initial,
  onSaved,
}: {
  id: string | null;
  initial: ReportInput;
  onSaved: (report: SavedReport) => void;
}) {
  const [input, setInput] = useState(initial);
  const catalog = useQuery({
    queryKey: ["custom-reports", "catalog"],
    queryFn: customReportApi.catalog,
  });
  // L'aperçu attend une courte pause avant de recalculer.
  const [definition, setDefinition] = useState(initial.definition);
  useEffect(() => {
    const timer = setTimeout(() => setDefinition(input.definition), 400);
    return () => clearTimeout(timer);
  }, [input.definition]);
  const complete =
    definition.period.kind !== "FIXED" || (!!definition.period.from && !!definition.period.to);
  const preview = useQuery({
    queryKey: ["custom-reports", "preview", definition],
    queryFn: () => customReportApi.preview(definition),
    enabled: complete,
    placeholderData: keepPreviousData,
    retry: false,
  });
  const save = useMutation({
    mutationFn: () => (id ? customReportApi.update(id, input) : customReportApi.create(input)),
    onSuccess: (report) => {
      toast({ title: "Rapport enregistré" });
      onSaved(report);
    },
    onError: (err) =>
      toast({
        title: "Enregistrement impossible",
        description: apiErrorMessage(err),
        variant: "destructive",
      }),
  });

  if (catalog.isError) {
    return <QueryError what="le catalogue" onRetry={() => void catalog.refetch()} />;
  }
  if (!catalog.data) return <LoadingRow label="Chargement…" />;

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,28rem)_minmax(0,1fr)]">
      <div className="min-w-0 space-y-4">
        <div className="space-y-3 rounded-lg border border-zinc-200 bg-white p-3">
          <div className="space-y-1">
            <Label htmlFor="report-name">Nom du rapport</Label>
            <Input
              id="report-name"
              value={input.name}
              maxLength={80}
              onChange={(e) => setInput({ ...input, name: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="report-description">Description</Label>
            <Input
              id="report-description"
              value={input.description ?? ""}
              maxLength={300}
              onChange={(e) => setInput({ ...input, description: e.target.value })}
            />
          </div>
          <fieldset className="min-w-0 space-y-1">
            <legend className="text-sm font-medium text-zinc-900">Partager avec</legend>
            <p className="text-xs text-muted">
              Chacun voit ses propres données et, sans le droit, aucun montant.
            </p>
            <div className="grid gap-1 sm:grid-cols-2">
              {catalog.data.roles.map((role) => (
                <label key={role.id} className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={input.roleIds.includes(role.id)}
                    onChange={(e) =>
                      setInput({
                        ...input,
                        roleIds: e.target.checked
                          ? [...input.roleIds, role.id]
                          : input.roleIds.filter((entry) => entry !== role.id),
                      })
                    }
                  />
                  {role.name}
                </label>
              ))}
            </div>
          </fieldset>
        </div>
        <ReportBuilder
          catalog={catalog.data}
          definition={input.definition}
          onChange={(next) => setInput({ ...input, definition: next })}
        />
        <Button
          disabled={input.name.trim().length < 2 || preview.isError || !complete}
          loading={save.isPending}
          onClick={() => save.mutate()}
        >
          <Save className="h-4 w-4" aria-hidden /> Enregistrer
        </Button>
      </div>
      {/* Sur grand écran, l'aperçu reste en place et défile seul s'il dépasse la fenêtre. */}
      <div
        aria-live="polite"
        data-testid="report-preview"
        className="min-w-0 xl:sticky xl:top-0 xl:max-h-[calc(100vh-6rem)] xl:self-start xl:overflow-y-auto"
      >
        {preview.isError ? (
          <p role="alert" className="text-sm text-danger">
            {apiErrorMessage(preview.error)}
          </p>
        ) : preview.data ? (
          <Results run={preview.data} />
        ) : (
          <LoadingRow label="Aperçu…" />
        )}
      </div>
    </div>
  );
}

export default function CustomReportsPage() {
  const { user } = useAuth();
  const designs = hasPermission(user, "rapport:concevoir");
  const queryClient = useQueryClient();
  const [view, setView] = useState<View>({ mode: "list" });
  const [toDelete, setToDelete] = useState<SavedReport | null>(null);
  const reports = useQuery({ queryKey: ["custom-reports", "list"], queryFn: customReportApi.list });
  const catalog = useQuery({
    queryKey: ["custom-reports", "catalog"],
    queryFn: customReportApi.catalog,
    enabled: designs,
  });
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["custom-reports"] });
    void queryClient.invalidateQueries({ queryKey: ["nav"] });
  };
  const remove = useMutation({
    mutationFn: (id: string) => customReportApi.remove(id),
    onSuccess: () => {
      setToDelete(null);
      setView({ mode: "list" });
      refresh();
      toast({ title: "Rapport supprimé" });
    },
    onError: (err) => {
      setToDelete(null);
      toast({ title: "Suppression impossible", description: apiErrorMessage(err) });
    },
  });

  const edit = (report: SavedReport) =>
    setView({
      mode: "edit",
      id: report.id,
      input: {
        name: report.name,
        description: report.description,
        definition: report.definition,
        roleIds: report.roleIds,
      },
    });
  const startFrom = (name: string, description: string | null, definition = emptyDefinition()) =>
    setView({ mode: "edit", id: null, input: { name, description, definition, roleIds: [] } });
  const back = (
    <Button variant="outline" onClick={() => setView({ mode: "list" })}>
      <ArrowLeft className="h-4 w-4" aria-hidden /> Retour à la liste
    </Button>
  );

  if (view.mode === "edit") {
    return (
      <div className="space-y-4">
        <PageHeader title={view.id ? "Modifier le rapport" : "Nouveau rapport"} action={back} />
        <Editor
          id={view.id}
          initial={view.input}
          onSaved={(report) => {
            refresh();
            setView({ mode: "open", report });
          }}
        />
      </div>
    );
  }

  if (view.mode === "open") {
    const { report } = view;
    return (
      <div className="space-y-4">
        <PageHeader
          title={report.name}
          description={report.description ?? undefined}
          action={
            <>
              {back}
              {report.canEdit && (
                <Button variant="outline" onClick={() => edit(report)}>
                  <Pencil className="h-4 w-4" aria-hidden /> Modifier
                </Button>
              )}
              {designs && (
                <Button
                  variant="outline"
                  onClick={() =>
                    startFrom(`Copie de ${report.name}`, report.description, report.definition)
                  }
                >
                  <Copy className="h-4 w-4" aria-hidden /> Copier
                </Button>
              )}
              {report.canEdit && (
                <Button variant="outline" onClick={() => setToDelete(report)}>
                  <Trash2 className="h-4 w-4" aria-hidden /> Supprimer
                </Button>
              )}
            </>
          }
        />
        <Viewer report={report} />
        <ConfirmDialog
          open={toDelete !== null}
          title="Supprimer ce rapport ?"
          description="Il disparaît aussi pour les rôles avec qui il est partagé."
          confirmLabel="Supprimer"
          destructive
          busy={remove.isPending}
          onConfirm={() => toDelete && remove.mutate(toDelete.id)}
          onOpenChange={(open) => !open && setToDelete(null)}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Mes rapports"
        description="Rapports composés sur les pointages, la présence, les paiements, les bordereaux et les travailleurs."
        action={
          designs ? (
            <Button onClick={() => startFrom("", null)}>
              <Plus className="h-4 w-4" aria-hidden /> Nouveau rapport
            </Button>
          ) : undefined
        }
      />
      {reports.isError ? (
        <QueryError what="les rapports" onRetry={() => void reports.refetch()} />
      ) : !reports.data ? (
        <LoadingRow label="Chargement des rapports…" />
      ) : reports.data.length === 0 ? (
        <EmptyState
          icon={FileBarChart}
          title="Aucun rapport pour l'instant"
          hint={
            designs
              ? "Partez d'un modèle ci-dessous ou créez un rapport vide."
              : "Les rapports partagés avec votre rôle apparaîtront ici."
          }
        />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {reports.data.map((report) => (
            <li key={report.id} className="rounded-lg border border-zinc-200 bg-white p-3">
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-semibold text-zinc-900">{report.name}</p>
                {!report.mine && <Badge variant="info">Partagé</Badge>}
              </div>
              <p className="mb-2 text-sm text-muted">{report.description}</p>
              <Button size="sm" variant="outline" onClick={() => setView({ mode: "open", report })}>
                <FolderOpen className="h-3.5 w-3.5" aria-hidden /> Ouvrir
              </Button>
            </li>
          ))}
        </ul>
      )}

      {designs && catalog.data && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-zinc-900">Modèles</h2>
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {catalog.data.templates.map((template) => (
              <li
                key={template.key}
                className="rounded-lg border border-dashed border-zinc-300 p-3"
              >
                <p className="text-sm font-medium text-zinc-900">{template.name}</p>
                <p className="mb-2 text-sm text-muted">{template.description}</p>
                <Button
                  size="sm"
                  variant="outline"
                  aria-label={`Utiliser le modèle ${template.name}`}
                  onClick={() =>
                    startFrom(template.name, template.description, template.definition)
                  }
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden /> Utiliser
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
