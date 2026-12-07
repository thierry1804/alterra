import { Ban, Check, X } from "lucide-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { apiErrorMessage, stepApi } from "../../lib/process";
import type { Pointage } from "../../lib/pointages";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "../ui/dialog";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { toast } from "../../hooks/use-toast";

/** Approuver (étape « pointage par pointage ») ou rejeter un pointage à son étape en cours. */
export default function StepActions({ pointage }: { pointage: Pointage }) {
  const queryClient = useQueryClient();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const step = pointage.currentStep!;

  const refresh = () => {
    for (const key of ["synthesis", "synthesis-detail", "validation-steps", "step-lots"]) {
      void queryClient.invalidateQueries({ queryKey: [key] });
    }
    void queryClient.invalidateQueries({ queryKey: ["pointage-history", pointage.id] });
  };
  const onError = (err: unknown) => {
    toast({
      title: "Action impossible",
      description: apiErrorMessage(err),
      variant: "destructive",
    });
    refresh();
  };

  const approve = useMutation({
    mutationFn: () => stepApi.approve(pointage.id, step.id),
    onSuccess: () => {
      toast({ title: "Pointage validé" });
      refresh();
    },
    onError,
  });
  const reject = useMutation({
    mutationFn: () => stepApi.reject(pointage.id, step.id, reason.trim()),
    onSuccess: () => {
      setRejecting(false);
      toast({ title: "Pointage rejeté", description: "Il retourne au chef d'équipe." });
      refresh();
    },
    onError,
  });

  return (
    <div className="flex justify-end gap-1.5">
      {step.mode === "UNIT" && (
        <Button size="sm" disabled={approve.isPending} onClick={() => approve.mutate()}>
          <Check className="h-4 w-4 shrink-0" aria-hidden />
          Valider
        </Button>
      )}
      <Button size="sm" variant="outline" onClick={() => setRejecting(true)}>
        <Ban className="h-4 w-4 shrink-0" aria-hidden />
        Rejeter
      </Button>
      <Dialog open={rejecting} onOpenChange={setRejecting}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rejeter ce pointage ?</DialogTitle>
            <DialogDescription>
              Il retourne au chef d'équipe et recommencera toutes les étapes après correction.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              reject.mutate();
            }}
          >
            <div className="space-y-1">
              <Label htmlFor="step-reject-reason">Motif</Label>
              <Input
                id="step-reject-reason"
                value={reason}
                maxLength={500}
                onChange={(event) => setReason(event.target.value)}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setRejecting(false)}>
                <X className="h-4 w-4 shrink-0" aria-hidden />
                Annuler
              </Button>
              <Button
                type="submit"
                variant="destructive"
                disabled={reason.trim().length < 3 || reject.isPending}
              >
                <Ban className="h-4 w-4 shrink-0" aria-hidden />
                Rejeter
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
