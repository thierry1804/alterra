import { getSetting, setSetting } from "../db/db";
import { ACCESS } from "../components/nav/nav-config";
import { canAccess, hasPermission } from "./permissions";
import { cachedFetch, isNetworkError } from "./offline-cache";
import { dedupeInFlight } from "./in-flight";
import {
  OFFLINE_COPY_KEYS,
  clarificationsCopyKey,
  fetchActivityCategories,
  fetchClarificationsBundle,
  fetchUnits,
  fetchWorkerRequestsBundle,
  notificationsCopyKey,
} from "./offline-copies";
import { fetchAllActivityRequests } from "./workflows";
import { fetchNotifications } from "./notifications";
import { fetchTeamsBundle, teamRoles, teamsCopyKey } from "./teams";
import { fetchValidationBundle, validationCacheKey } from "./validation";
import type { AuthUser } from "./session";

/** Délai minimal entre deux préchargements : chaque passage consomme des données mobiles. */
export const OFFLINE_COPIES_MAX_AGE_MS = 10 * 60_000;

export interface OfflineCopyTask {
  key: string;
  load: () => Promise<unknown>;
}

/**
 * Copies à préparer pour que les écrans s'ouvrent sans réseau dès la connexion, selon les droits.
 * La Clôture n'en fait pas partie : elle génère un rapport sur le serveur et reste en ligne.
 */
export function offlineCopyTasks(user: AuthUser): OfflineCopyTask[] {
  const tasks: OfflineCopyTask[] = [];

  if (canAccess(user, ACCESS.clarifications)) {
    const isCds = hasPermission(user, "precision:creer");
    tasks.push({
      key: clarificationsCopyKey(isCds),
      load: () => fetchClarificationsBundle(isCds),
    });
  }
  if (canAccess(user, ACCESS.validation)) {
    tasks.push({ key: validationCacheKey(user.id), load: fetchValidationBundle });
  }
  if (canAccess(user, ACCESS.teams)) {
    const { isCds, isCde } = teamRoles(user);
    tasks.push({
      key: teamsCopyKey(user.id),
      load: () => fetchTeamsBundle({ isCde, isCds, teamId: user.teamId }),
    });
  }
  if (canAccess(user, ACCESS.requests)) {
    tasks.push(
      { key: OFFLINE_COPY_KEYS.activityRequests, load: () => fetchAllActivityRequests() },
      { key: OFFLINE_COPY_KEYS.activityCategories, load: fetchActivityCategories },
      { key: OFFLINE_COPY_KEYS.units, load: fetchUnits },
      { key: OFFLINE_COPY_KEYS.workerRequests, load: fetchWorkerRequestsBundle },
    );
  }
  tasks.push({ key: notificationsCopyKey(user.id), load: () => fetchNotifications() });

  return tasks;
}

// Préfixe `cache:` : l'horodatage est purgé à la déconnexion avec les copies qu'il décrit.
function stampKey(userId: string): string {
  return `cache:prefetched-at:${userId}`;
}

export function isOfflinePrefetchDue(input: {
  stampedAt: string | undefined;
  now: number;
}): boolean {
  if (!input.stampedAt) return true;
  const age = input.now - new Date(input.stampedAt).getTime();
  return !(age >= 0 && age < OFFLINE_COPIES_MAX_AGE_MS);
}

async function runPrefetch(user: AuthUser): Promise<boolean> {
  for (const task of offlineCopyTasks(user)) {
    try {
      // `stale` : le réseau a manqué et on a rendu l'ancienne copie sans erreur. Rien n'a été mis à
      // jour, donc on ne doit surtout pas compter ce passage comme réussi.
      const { stale } = await cachedFetch(task.key, task.load);
      if (stale) return false;
    } catch (err) {
      // Sans réseau, inutile d'insister : le prochain retour en ligne relancera le tout.
      if (isNetworkError(err)) return false;
      // Une erreur serveur sur une copie ne doit pas empêcher de préparer les autres.
    }
  }
  return true;
}

const prefetchOnce = dedupeInFlight((user: AuthUser) => user.id, runPrefetch);

/** Prépare les copies hors ligne si elles datent de plus de 10 min (ou n'existent pas encore). */
export async function refreshOfflineCopiesIfDue(user: AuthUser): Promise<boolean> {
  if (!navigator.onLine) return false;
  const stampedAt = await getSetting(stampKey(user.id)).catch(() => undefined);
  if (!isOfflinePrefetchDue({ stampedAt, now: Date.now() })) return false;
  const complete = await prefetchOnce(user);
  if (complete) {
    await setSetting(stampKey(user.id), new Date().toISOString()).catch(() => undefined);
  }
  return complete;
}
