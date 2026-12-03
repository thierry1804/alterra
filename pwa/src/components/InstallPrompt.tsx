import {
  promptInstall,
  snoozeInstall,
  useInstallMode,
  useInstallSnoozed,
} from "../lib/install-prompt";
import { cn } from "../lib/cn";
import Button from "./ui/Button";

function IosSteps() {
  return (
    <>
      <p>
        Touchez <strong>Partager</strong>, puis <strong>Sur l&apos;écran d&apos;accueil</strong>.
      </p>
      <p className="text-xs">
        L&apos;application installée a son propre stockage : envoyez d&apos;abord les saisies en
        attente, puis reconnectez-vous.
      </p>
    </>
  );
}

/** Invitation à installer, tant que l'application n'est pas installée et que rien n'a été reporté. */
export function InstallBanner({ className }: { className?: string }) {
  const mode = useInstallMode();
  const snoozed = useInstallSnoozed();

  if (snoozed || (mode !== "prompt" && mode !== "ios")) return null;

  return (
    <div
      role="region"
      aria-label="Installation de l'application"
      className={cn("space-y-2 border-b border-zinc-200 bg-brand-tint px-4 py-2", className)}
    >
      <div className="space-y-1 text-sm text-zinc-800">
        <p className="font-semibold">Installez l&apos;application sur cet appareil.</p>
        {mode === "ios" && <IosSteps />}
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" size="sm" onClick={snoozeInstall}>
          Plus tard
        </Button>
        {mode === "prompt" && (
          <Button type="button" size="sm" onClick={() => void promptInstall()}>
            Installer
          </Button>
        )}
      </div>
    </div>
  );
}

/** Accès permanent (page Synchronisation), y compris après « Plus tard ». */
export function InstallCard() {
  const mode = useInstallMode();

  if (mode === "installed") return null;

  return (
    <section className="space-y-2 rounded-xl border border-zinc-200 bg-white p-3 text-sm text-zinc-700">
      <p className="font-semibold text-zinc-900">Installer l&apos;application</p>
      {mode === "prompt" && (
        <Button type="button" size="sm" onClick={() => void promptInstall()}>
          Installer
        </Button>
      )}
      {mode === "ios" && <IosSteps />}
      {mode === "manual" && (
        <p>
          Ouvrez le menu du navigateur, puis <strong>Installer l&apos;application</strong> ou{" "}
          <strong>Ajouter à l&apos;écran d&apos;accueil</strong>. Si elle est déjà installée,
          ouvrez-la depuis son icône.
        </p>
      )}
    </section>
  );
}
