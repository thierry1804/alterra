import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ClipboardCheck, Check, Eye } from "lucide-react";
import { useCan } from "../hooks/useCan";
import { apiErrorMessage, stepApi, type StepLot } from "../lib/process";
import { weekLabel } from "../lib/week-iso";
import PageHeader from "../components/shared/PageHeader";
import LotDetailDrawer from "../components/pointages/LotDetailDrawer";
import { Button } from "../components/ui/button";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import FilterChips from "../components/ui/FilterChips";
import { EmptyState } from "../components/ui/EmptyState";
import { TableQueryError } from "../components/ui/QueryError";
import { TableRowsSkeleton } from "../components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../components/ui/table";
import { toast } from "../hooks/use-toast";

function formatNumber(value: number, digits = 0): string {
  return value.toLocaleString("fr-FR", { maximumFractionDigits: digits });
}

/** Les étapes ajoutées au processus et confiées au rôle de l'utilisateur. */
export default function StepValidationsPage() {
  const canSeeAmounts = useCan()("pointage:voir_montants");
  const queryClient = useQueryClient();
  const [chosen, setChosen] = useState("");
  const [detail, setDetail] = useState<StepLot | null>(null);
  const [pending, setPending] = useState<StepLot | null>(null);
  const columns = canSeeAmounts ? 8 : 7;

  const stepsQuery = useQuery({ queryKey: ["validation-steps"], queryFn: stepApi.assigned });
  const steps = stepsQuery.data ?? [];
  const step =
    steps.find((entry) => entry.key === chosen) ??
    steps.find((entry) => entry.pending > 0) ??
    steps[0];

  const lotsQuery = useQuery({
    queryKey: ["step-lots", step?.key],
    enabled: Boolean(step),
    queryFn: () => stepApi.lots(step!.key),
  });
  const lots = lotsQuery.data ?? [];

  const validate = useMutation({
    mutationFn: (lot: StepLot) =>
      stepApi.validateLot(step!.key, {
        weekIso: lot.weekIso,
        siteId: lot.siteId,
        subActivityId: lot.subActivityId,
      }),
    onSuccess: (res) => {
      toast({ title: "Validation enregistrée", description: `${res.validated} pointage(s)` });
      setPending(null);
      void queryClient.invalidateQueries({ queryKey: ["validation-steps"] });
      void queryClient.invalidateQueries({ queryKey: ["step-lots"] });
    },
    onError: (err) =>
      toast({
        title: "Validation impossible",
        description: apiErrorMessage(err),
        variant: "destructive",
      }),
  });

  return (
    <div className="space-y-4">
      <PageHeader
        title="Autres validations"
        description="Les étapes du processus confiées à votre rôle."
      />

      {step && (
        <FilterChips
          label="Étape"
          value={step.key}
          onChange={setChosen}
          options={steps.map((entry) => ({
            value: entry.key,
            label: `${entry.label} (${entry.pending})`,
          }))}
        />
      )}

      {!stepsQuery.isLoading && !stepsQuery.isError && !step ? (
        <EmptyState
          icon={ClipboardCheck}
          title="Aucune étape ne vous est confiée"
          hint="Les étapes sont attribuées dans « Processus de validation »."
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-zinc-200 bg-white">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Semaine</TableHead>
                <TableHead>Site</TableHead>
                <TableHead>Sous-activité</TableHead>
                <TableHead className="text-right">Personnes</TableHead>
                <TableHead className="text-right">Travaux</TableHead>
                {canSeeAmounts && <TableHead className="text-right">Coût (Ar)</TableHead>}
                <TableHead className="text-right">À valider</TableHead>
                <TableHead className="text-center">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {stepsQuery.isLoading || lotsQuery.isLoading ? (
                <TableRowsSkeleton rows={4} cols={columns} />
              ) : stepsQuery.isError || lotsQuery.isError ? (
                <TableQueryError
                  colSpan={columns}
                  what="les validations"
                  onRetry={() => void (stepsQuery.isError ? stepsQuery : lotsQuery).refetch()}
                />
              ) : lots.length === 0 ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={columns} className="p-0">
                    <EmptyState icon={ClipboardCheck} title="Rien à valider à cette étape" />
                  </TableCell>
                </TableRow>
              ) : (
                lots.map((lot) => (
                  <TableRow key={`${lot.weekIso}|${lot.siteId}|${lot.subActivityId}`}>
                    <TableCell className="whitespace-nowrap">{weekLabel(lot.weekIso)}</TableCell>
                    <TableCell>{lot.siteName}</TableCell>
                    <TableCell>
                      <div className="font-medium text-zinc-900">{lot.activityLabel}</div>
                      <div className="text-xs text-muted">{lot.categoryLabel}</div>
                    </TableCell>
                    <TableCell className="text-right">{formatNumber(lot.people)}</TableCell>
                    <TableCell className="whitespace-nowrap text-right">
                      {formatNumber(lot.quantity, 2)} {lot.unit}
                    </TableCell>
                    {canSeeAmounts && (
                      <TableCell className="text-right">{formatNumber(lot.cost ?? 0)}</TableCell>
                    )}
                    <TableCell className="text-right">{formatNumber(lot.pointages)}</TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-2">
                        <Button size="sm" variant="outline" onClick={() => setDetail(lot)}>
                          <Eye className="h-4 w-4 shrink-0" aria-hidden />
                          Détail
                        </Button>
                        {lot.byLot > 0 && (
                          <Button size="sm" onClick={() => setPending(lot)}>
                            <Check className="h-4 w-4 shrink-0" aria-hidden />
                            Valider ({formatNumber(lot.byLot)})
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      )}

      <LotDetailDrawer
        lot={detail}
        stepKey={step?.key ?? ""}
        onlyAwaiting
        canAct
        byLot={detail?.byLot ?? 0}
        onClose={() => setDetail(null)}
        onValidate={() => {
          setPending(detail);
          setDetail(null);
        }}
      />

      <ConfirmDialog
        open={pending !== null}
        title={`${step?.label ?? "Étape"} : valider ce lot ?`}
        description={
          pending
            ? `${pending.byLot} pointage(s) — ${pending.activityLabel}, ${pending.siteName}, ${weekLabel(pending.weekIso)}.`
            : ""
        }
        confirmLabel="Valider"
        busy={validate.isPending}
        onConfirm={() => pending && validate.mutate(pending)}
        onOpenChange={(open) => !open && setPending(null)}
      />
    </div>
  );
}
