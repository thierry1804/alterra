import { useSyncExternalStore } from "react";
import { registerSW } from "virtual:pwa-register";

/**
 * Sa présence indique au service worker suivant que l'application sait proposer la mise à jour : il
 * attend alors l'accord de l'utilisateur (voir sw.ts). Le nom ne doit pas contenir « api », sous peine
 * d'être effacé à la déconnexion (`purgeLocalData`).
 */
export const UPDATE_PROMPT_MARKER = "update-prompt";

const CHECK_INTERVAL_MS = 15 * 60_000;

let available = false;
let registration: ServiceWorkerRegistration | undefined;
let applyUpdate: ((reload?: boolean) => Promise<void>) | undefined;
const listeners = new Set<() => void>();

export type UpdateCheck = "available" | "current" | "unavailable";

export async function checkForUpdate(): Promise<UpdateCheck> {
  if (!registration) return "unavailable";
  try {
    await registration.update();
  } catch {
    return "unavailable";
  }
  return available || registration.installing || registration.waiting ? "available" : "current";
}

/** Active la nouvelle version puis recharge. IndexedDB (saisies, files d'envoi, session) est conservée. */
export async function installUpdate(): Promise<void> {
  await applyUpdate?.(true);
}

export function useUpdateAvailable(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => available,
  );
}

export function initAppUpdate(): void {
  if (typeof caches !== "undefined") void caches.open(UPDATE_PROMPT_MARKER).catch(() => undefined);

  applyUpdate = registerSW({
    immediate: true,
    onNeedRefresh() {
      available = true;
      listeners.forEach((listener) => listener());
    },
    onRegisteredSW(_url, value) {
      registration = value;
      // Une PWA reste souvent ouverte des jours : on revérifie périodiquement, au retour au premier
      // plan et au retour du réseau.
      const check = () => void checkForUpdate();
      setInterval(check, CHECK_INTERVAL_MS);
      window.addEventListener("online", check);
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") check();
      });
    },
  });
}
