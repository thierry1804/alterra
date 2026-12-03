import { useState } from "react";
import { installUpdate, useUpdateAvailable } from "../lib/app-update";
import { hasUnsavedWork } from "../lib/unsaved-work";
import Button from "./ui/Button";
import ConfirmDialog from "./ui/ConfirmDialog";

export default function UpdateBanner() {
  const available = useUpdateAvailable();
  const [confirming, setConfirming] = useState(false);
  const [updating, setUpdating] = useState(false);

  if (!available) return null;

  function update() {
    setConfirming(false);
    setUpdating(true);
    void installUpdate().catch(() => setUpdating(false));
  }

  return (
    <div
      role="status"
      className="flex items-center justify-between gap-3 border-b border-amber-200 bg-amber-50 px-4 py-2"
    >
      <p className="text-sm text-amber-900">Une nouvelle version est disponible.</p>
      <Button
        type="button"
        size="sm"
        disabled={updating}
        onClick={() => (hasUnsavedWork() ? setConfirming(true) : update())}
      >
        {updating ? "Mise à jour…" : "Mettre à jour"}
      </Button>
      <ConfirmDialog
        open={confirming}
        title="Saisie en cours"
        description="La saisie affichée n'est pas encore enregistrée et serait perdue. Enregistrez-la d'abord. Les données déjà enregistrées sur le téléphone sont conservées."
        confirmLabel="Mettre à jour quand même"
        cancelLabel="Revenir à la saisie"
        destructive
        onConfirm={update}
        onCancel={() => setConfirming(false)}
      />
    </div>
  );
}
