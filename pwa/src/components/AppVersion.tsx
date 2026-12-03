import { useState } from "react";
import { checkForUpdate, type UpdateCheck } from "../lib/app-update";
import Button from "./ui/Button";

const MESSAGES: Record<UpdateCheck, string> = {
  available: "Nouvelle version trouvée : le bandeau « Mettre à jour » s'affiche en haut.",
  current: "Application à jour.",
  unavailable: "Vérification impossible : réseau indisponible.",
};

export default function AppVersion() {
  const [result, setResult] = useState<UpdateCheck | null>(null);
  const [checking, setChecking] = useState(false);
  const builtAt = typeof __BUILD_DATE__ === "string" ? new Date(__BUILD_DATE__) : null;

  async function check() {
    setChecking(true);
    setResult(await checkForUpdate());
    setChecking(false);
  }

  return (
    <section className="space-y-2 rounded-xl border border-zinc-200 bg-white p-3 text-sm">
      <div className="flex items-center justify-between gap-3">
        <p className="text-zinc-600">
          {builtAt ? `Version du ${builtAt.toLocaleString("fr-FR")}` : "Version de développement"}
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={checking}
          onClick={() => void check()}
        >
          {checking ? "Recherche…" : "Rechercher une mise à jour"}
        </Button>
      </div>
      {result && (
        <p role="status" className="text-zinc-700">
          {MESSAGES[result]}
        </p>
      )}
    </section>
  );
}
