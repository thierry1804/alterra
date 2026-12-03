import { useSyncExternalStore } from "react";

/** Événement Chromium (Android, ordinateur), absent des types standard. */
export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/**
 * `prompt` : le navigateur permet d'installer d'un geste ; `ios` : ajout manuel à l'écran d'accueil ;
 * `manual` : navigateur sans invitation (ou application déjà installée mais ouverte dans un onglet) ;
 * `installed` : l'application tourne installée.
 */
export type InstallMode = "prompt" | "ios" | "manual" | "installed";

const SNOOZE_KEY = "alterra:install-snoozed-until";
const SNOOZE_MS = 7 * 24 * 60 * 60_000;

let deferred: BeforeInstallPromptEvent | null = null;
let justInstalled = false;
let snoozed = false;
const listeners = new Set<() => void>();

function notify(): void {
  listeners.forEach((listener) => listener());
}

function isStandalone(): boolean {
  return (
    window.matchMedia?.("(display-mode: standalone)").matches === true ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function isIos(): boolean {
  // iPadOS se présente comme un Mac, à l'écran tactile près.
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
  );
}

export function getInstallMode(): InstallMode {
  if (justInstalled || isStandalone()) return "installed";
  if (deferred) return "prompt";
  return isIos() ? "ios" : "manual";
}

function readSnoozed(): boolean {
  try {
    return Number(localStorage.getItem(SNOOZE_KEY) ?? 0) > Date.now();
  } catch {
    return false;
  }
}

/** « Plus tard » : le bandeau revient au bout d'une semaine. */
export function snoozeInstall(): void {
  snoozed = true;
  try {
    localStorage.setItem(SNOOZE_KEY, String(Date.now() + SNOOZE_MS));
  } catch {
    // Stockage indisponible : le report ne vaut que jusqu'à la fermeture.
  }
  notify();
}

export async function promptInstall(): Promise<void> {
  const event = deferred;
  if (!event) return;
  // L'événement ne sert qu'une fois ; le navigateur en émettra un autre en cas de refus.
  deferred = null;
  await event.prompt();
  const { outcome } = await event.userChoice;
  if (outcome === "dismissed") snoozeInstall();
  else notify();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useInstallMode(): InstallMode {
  return useSyncExternalStore(subscribe, getInstallMode);
}

export function useInstallSnoozed(): boolean {
  return useSyncExternalStore(subscribe, () => snoozed);
}

/** À appeler avant le premier rendu : le navigateur peut émettre l'invitation très tôt. */
export function initInstallPrompt(): void {
  snoozed = readSnoozed();
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferred = event as BeforeInstallPromptEvent;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    justInstalled = true;
    notify();
  });
}
