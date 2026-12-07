import { useMutation, useQueryClient } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import { FileCheck } from "lucide-react";
import { useState } from "react";
import { api } from "../../lib/api";
import type { GenerateBordereauxResult } from "../../lib/payments";
import { toast } from "../../hooks/use-toast";
import { Button } from "../ui/button";
import ConfirmDialog from "../ui/ConfirmDialog";

/** Crée les bordereaux d'une semaine, pour un site ou pour tous. */
export default function GenerateBordereauButton({
  periodIso,
  siteId,
}: {
  /** Semaine ISO, au format AAAA-Wnn. */
  periodIso: string;
  siteId: string;
}) {
  const queryClient = useQueryClient();
  const [correctionsWarning, setCorrectionsWarning] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: (force?: boolean) =>
      api.post<GenerateBordereauxResult>("/payments/generate", {
        periodIso,
        referenceYear: Number(periodIso.match(/^(\d{4})-W/)?.[1]),
        siteId: siteId || undefined,
        force,
      }),
    onSuccess: (res) => {
      setCorrectionsWarning(null);
      const { bordereaux, skippedSites } = res.data;
      const dropped = bordereaux.reduce((sum, item) => sum + item.droppedAdjustments, 0);
      const skipped =
        skippedSites.length > 0
          ? ` — ignoré : ${skippedSites.map((site) => site.siteCode).join(", ")}`
          : "";
      toast({
        title:
          bordereaux.length === 0
            ? "Aucun bordereau créé"
            : bordereaux.length > 1
              ? "Bordereaux générés"
              : "Bordereau généré",
        description: `${bordereaux.length} bordereau(x), ${res.data.created} ligne(s) créée(s)${skipped}${dropped > 0 ? ` — ${dropped} ajustement(s) non repris (travailleur sans paiement)` : ""}`,
      });
      void queryClient.invalidateQueries({ queryKey: ["payments"] });
      void queryClient.invalidateQueries({ queryKey: ["bordereaux"] });
    },
    onError: (err) => {
      const code = isAxiosError(err) ? err.response?.data?.code : null;
      const message = isAxiosError(err) ? err.response?.data?.message : "Erreur";
      if (code === "PAY_HAS_CORRECTIONS") {
        setCorrectionsWarning(String(message));
        return;
      }
      toast({
        title: code === "PAY_CONFLICT" ? "Conflit période" : "Génération échouée",
        description: String(message),
        variant: "destructive",
      });
    },
  });

  return (
    <>
      <Button
        type="button"
        onClick={() => mutation.mutate(undefined)}
        disabled={mutation.isPending}
      >
        <FileCheck className="h-4 w-4 shrink-0" aria-hidden />
        {mutation.isPending
          ? "Génération…"
          : siteId
            ? "Générer le bordereau du site"
            : "Générer pour tous les sites"}
      </Button>
      <ConfirmDialog
        open={correctionsWarning !== null}
        title="Des paiements ont été corrigés manuellement"
        description={`${correctionsWarning}. Continuer quand même ?`}
        confirmLabel="Régénérer quand même"
        destructive
        busy={mutation.isPending}
        onConfirm={() => mutation.mutate(true)}
        onOpenChange={(open) => !open && setCorrectionsWarning(null)}
      />
    </>
  );
}
