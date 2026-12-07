import { useState } from "react";
import ConfirmDialog from "../components/ui/ConfirmDialog";

interface Question {
  title: string;
  description: string;
  confirmLabel: string;
}

/** Demande une confirmation avant d'exécuter une action sensible. `dialog` est à rendre dans la page. */
export function useConfirm() {
  const [pending, setPending] = useState<(Question & { action: () => void }) | null>(null);
  const confirm = (question: Question, action: () => void) => setPending({ ...question, action });
  const dialog = (
    <ConfirmDialog
      open={pending !== null}
      title={pending?.title ?? ""}
      description={pending?.description ?? ""}
      confirmLabel={pending?.confirmLabel}
      destructive
      onConfirm={() => {
        pending?.action();
        setPending(null);
      }}
      onOpenChange={(open) => !open && setPending(null)}
    />
  );
  return { confirm, dialog };
}
