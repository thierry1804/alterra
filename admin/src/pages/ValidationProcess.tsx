import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import {
  SITE_KEY,
  TECHNICAL_KEY,
  TECHNICAL_STEP,
  apiErrorMessage,
  buildTransitions,
  moveStep,
  newStep,
  processApi,
  readRoutes,
  removeRoute,
  routeOf,
  stepRoles,
  type ProcessOverview,
  type ProcessStep,
  type Routes,
  type StepMode,
} from "../lib/process";
import PageHeader from "../components/shared/PageHeader";
import ProcessCanvas from "../components/process/ProcessCanvas";
import StepRouteEditor from "../components/process/StepRouteEditor";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Checkbox } from "../components/ui/checkbox";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { Select } from "../components/ui/select";
import { LoadingRow } from "../components/ui/feedback";
import { QueryError } from "../components/ui/QueryError";
import { toast } from "../hooks/use-toast";

const NO_STEPS: ProcessStep[] = [];

export default function ValidationProcessPage() {
  const queryClient = useQueryClient();
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["process"],
    queryFn: processApi.overview,
  });
  const draft = data?.draft ?? null;
  const shown = draft ?? data?.published ?? null;

  // Modifications non enregistrées du brouillon ; `null` : identique au serveur.
  const [edited, setEdited] = useState<{ steps: ProcessStep[]; routes: Routes } | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<"publish" | "discard" | null>(null);
  useEffect(() => setEdited(null), [draft?.id]);

  const saved = useMemo(() => (shown ? readRoutes(shown.steps, shown.transitions) : {}), [shown]);
  const steps = edited?.steps ?? shown?.steps ?? NO_STEPS;
  const routes = edited?.routes ?? saved;
  const transitions = useMemo(() => buildTransitions(steps, routes), [steps, routes]);
  const editable = draft !== null;
  const step = steps.find((entry) => entry.key === selected) ?? null;
  const roles = data?.roles;

  const actors = useCallback(
    (entry: ProcessStep) => {
      const names = stepRoles(entry, roles ?? []).map((role) => role.name);
      return names.length > 0 ? names.join(", ") : "Aucun rôle désigné";
    },
    [roles],
  );

  const update = (next: ProcessStep[], nextRoutes: Routes = routes) =>
    setEdited({ steps: next, routes: nextRoutes });
  const patch = (key: string, change: Partial<ProcessStep>) =>
    update(steps.map((entry) => (entry.key === key ? { ...entry, ...change } : entry)));
  const insert = (index: number, added: ProcessStep = newStep()) => {
    update([...steps.slice(0, index), added, ...steps.slice(index)]);
    setSelected(added.key);
  };
  const move = (key: string, index: number) => update(moveStep(steps, key, index));
  const remove = (key: string) => {
    update(
      steps.filter((entry) => entry.key !== key),
      removeRoute(routes, key),
    );
    setSelected(null);
  };

  const invalidLabel = useMemo(() => steps.some((entry) => entry.label.trim().length < 2), [steps]);
  const emptyCondition = Object.values(routes).some((route) =>
    route.branches.some((branch) => !branch.siteId && !branch.categoryId),
  );

  const apply = (next: ProcessOverview) => {
    queryClient.setQueryData(["process"], next);
    setEdited(null);
  };
  const onError = (title: string) => (err: unknown) => {
    toast({ title, description: apiErrorMessage(err), variant: "destructive" });
    void refetch();
  };

  const createMutation = useMutation({
    mutationFn: processApi.createDraft,
    onSuccess: apply,
    onError: onError("Brouillon impossible"),
  });
  const saveMutation = useMutation({
    mutationFn: () => processApi.saveDraft(steps, transitions),
    onSuccess: (next) => {
      apply(next);
      toast({ title: "Brouillon enregistré" });
    },
    onError: onError("Enregistrement impossible"),
  });
  const discardMutation = useMutation({
    mutationFn: processApi.discardDraft,
    onSuccess: () => {
      setConfirm(null);
      setSelected(null);
      setEdited(null);
      void refetch();
    },
    onError: onError("Suppression impossible"),
  });
  const publishMutation = useMutation({
    mutationFn: (draftId: string) => processApi.publish(draftId),
    onSuccess: (next) => {
      setConfirm(null);
      setSelected(null);
      apply(next);
      toast({ title: `Version ${next.published?.version} publiée` });
    },
    onError: (err) => {
      setConfirm(null);
      onError("Publication refusée")(err);
    },
  });

  if (isLoading) return <LoadingRow label="Chargement du processus…" />;
  if (isError || !data) {
    return <QueryError what="le processus" onRetry={() => void refetch()} />;
  }

  const problems = edited ? [] : data.problems;
  const index = step ? steps.indexOf(step) : -1;
  const hasTechnical = steps.some((entry) => entry.key === TECHNICAL_KEY);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Processus de validation"
        description="Les étapes qu'un pointage franchit avant d'être payable ; elles peuvent dépendre de son site et de son activité. Une nouvelle version vaut pour les pointages saisis après sa publication ; les autres gardent la leur."
        action={
          draft ? (
            <>
              <Button variant="outline" onClick={() => setConfirm("discard")}>
                Abandonner le brouillon
              </Button>
              <Button
                variant="outline"
                disabled={!edited || invalidLabel || emptyCondition || saveMutation.isPending}
                onClick={() => saveMutation.mutate()}
              >
                Enregistrer
              </Button>
              <Button
                disabled={edited !== null || problems.length > 0}
                onClick={() => setConfirm("publish")}
              >
                Publier
              </Button>
            </>
          ) : (
            <Button disabled={createMutation.isPending} onClick={() => createMutation.mutate()}>
              Préparer une nouvelle version
            </Button>
          )
        }
      />

      <div className="flex flex-wrap items-center gap-2 text-sm">
        {data.published && (
          <Badge variant="success" dot>
            Version {data.published.version} en service
          </Badge>
        )}
        {draft && <Badge variant="warning">Brouillon de la version {draft.version}</Badge>}
        {edited && <Badge variant="info">Modifications non enregistrées</Badge>}
      </div>

      {problems.length > 0 && (
        <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">
          <p className="font-semibold text-amber-900">Publication impossible en l'état</p>
          <ul className="list-disc pl-5 text-amber-900">
            {problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <ProcessCanvas
          steps={steps}
          transitions={transitions}
          choices={data}
          actors={actors}
          editable={editable}
          selected={selected}
          onSelect={setSelected}
          onInsert={insert}
          onMove={move}
        />

        <aside className="space-y-4 rounded-lg border border-zinc-200 bg-white p-4">
          <div>
            <h2 className="mb-2 text-sm font-semibold text-zinc-900">Étapes</h2>
            <ol className="space-y-1">
              {steps.map((entry, position) => (
                <li key={entry.key}>
                  <button
                    type="button"
                    aria-pressed={selected === entry.key}
                    onClick={() => setSelected(entry.key)}
                    className="alterra-focus w-full rounded-md px-2 py-1 text-left text-sm hover:bg-zinc-100 aria-pressed:bg-zinc-100 aria-pressed:font-semibold"
                  >
                    {position + 1}. {entry.label}
                  </button>
                </li>
              ))}
            </ol>
            {editable && (
              <div className="mt-2 flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => insert(steps.length)}>
                  <Plus className="h-3.5 w-3.5" aria-hidden /> Ajouter une étape
                </Button>
                {!hasTechnical && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => insert(steps.length, TECHNICAL_STEP)}
                  >
                    Remettre la validation technique
                  </Button>
                )}
              </div>
            )}
          </div>

          {step && (
            <div className="space-y-3 border-t border-zinc-200 pt-3">
              <div className="space-y-1">
                <Label htmlFor="step-label">Nom de l'étape</Label>
                <Input
                  id="step-label"
                  value={step.label}
                  maxLength={60}
                  disabled={!editable || step.requiredPermission !== null}
                  onChange={(event) => patch(step.key, { label: event.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="step-mode">Validation</Label>
                <Select
                  id="step-mode"
                  className="w-full"
                  value={step.mode}
                  disabled={!editable || step.key === SITE_KEY}
                  onChange={(event) => patch(step.key, { mode: event.target.value as StepMode })}
                >
                  <option value="UNIT">Pointage par pointage</option>
                  <option value="LOT">Par lot (semaine, site, sous-activité)</option>
                </Select>
              </div>

              {step.requiredPermission ? (
                <p className="text-sm text-muted">
                  {step.key === SITE_KEY &&
                    "Étape verrouillée : contrôle biométrique et validation sur téléphone. "}
                  Faite par les rôles qui en ont le droit : {actors(step)}.
                </p>
              ) : (
                <fieldset className="space-y-1" disabled={!editable}>
                  <legend className="text-sm font-medium text-zinc-900">Rôles désignés</legend>
                  <div className="max-h-48 space-y-1 overflow-y-auto">
                    {data.roles.map((role) => (
                      <label key={role.id} className="flex items-start gap-2 text-sm">
                        <Checkbox
                          checked={step.roleIds.includes(role.id)}
                          onChange={(event) =>
                            patch(step.key, {
                              roleIds: event.target.checked
                                ? [...step.roleIds, role.id]
                                : step.roleIds.filter((id) => id !== role.id),
                            })
                          }
                        />
                        <span>
                          {role.name}
                          <span className="block text-xs text-muted">
                            {role.activeUsers} compte(s) actif(s)
                            {role.canRead ? "" : " · ne voit pas les pointages"}
                          </span>
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}

              <StepRouteEditor
                steps={steps}
                step={step}
                route={routeOf(routes, step.key)}
                choices={data}
                editable={editable}
                onChange={(route) => update(steps, { ...routes, [step.key]: route })}
              />

              {editable && step.key !== SITE_KEY && (
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={index <= 1}
                    onClick={() => move(step.key, index - 1)}
                  >
                    <ArrowUp className="h-3.5 w-3.5" aria-hidden /> Monter
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={index >= steps.length - 1}
                    onClick={() => move(step.key, index + 1)}
                  >
                    <ArrowDown className="h-3.5 w-3.5" aria-hidden /> Descendre
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => remove(step.key)}>
                    <Trash2 className="h-3.5 w-3.5" aria-hidden /> Retirer
                  </Button>
                </div>
              )}
            </div>
          )}
        </aside>
      </div>

      <ConfirmDialog
        open={confirm === "publish"}
        title={`Publier la version ${draft?.version ?? ""} ?`}
        description="Elle s'appliquera aux pointages saisis à partir de maintenant. Les pointages déjà saisis gardent leur processus."
        confirmLabel="Publier"
        busy={publishMutation.isPending}
        onConfirm={() => draft && publishMutation.mutate(draft.id)}
        onOpenChange={(open) => !open && setConfirm(null)}
      />
      <ConfirmDialog
        open={confirm === "discard"}
        title="Abandonner le brouillon ?"
        description="La version en service ne change pas."
        confirmLabel="Abandonner"
        destructive
        busy={discardMutation.isPending}
        onConfirm={() => discardMutation.mutate()}
        onOpenChange={(open) => !open && setConfirm(null)}
      />
    </div>
  );
}
