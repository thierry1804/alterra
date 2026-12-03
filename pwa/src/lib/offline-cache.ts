import { isAxiosError } from "axios";
import { db } from "../db/db";

const PREFIX = "cache:";

export const STALE_AFTER_MS = 10_000;

/** Vrai quand la requête n'a obtenu aucune réponse du serveur (hors ligne, coupure, timeout). */
export function isNetworkError(err: unknown): boolean {
  return isAxiosError(err) && !err.response;
}

export interface CachedFetchOptions<T> {
  staleAfterMs?: number;
  onFresh?: (data: T) => void;
}

export interface CachedResult<T> {
  data: T;
  stale: boolean;
  slow?: boolean;
}

type Settled<T> = { kind: "fresh"; data: T } | { kind: "failed"; error: unknown };

/**
 * Charge une donnée via le réseau et en garde une copie locale ; sans réseau, renvoie la dernière
 * copie connue (`stale: true`). Avec `staleAfterMs`, une réponse trop lente cède aussi la place à la
 * copie, et `onFresh` reçoit les données quand elles finissent par arriver.
 * Les copies sont purgées à la déconnexion (`purgeLocalData`).
 */
export async function cachedFetch<T>(
  key: string,
  fetcher: () => Promise<T>,
  options: CachedFetchOptions<T> = {},
): Promise<CachedResult<T>> {
  const storageKey = PREFIX + key;

  async function readCopy(): Promise<T | undefined> {
    const stored = await db.settings.get(storageKey).catch(() => undefined);
    return stored ? (JSON.parse(stored.value) as T) : undefined;
  }

  async function fallback(error: unknown): Promise<CachedResult<T>> {
    if (!isNetworkError(error)) throw error;
    const copy = await readCopy();
    if (copy === undefined) throw error;
    return { data: copy, stale: true };
  }

  const settled: Promise<Settled<T>> = fetcher()
    .then(async (data) => {
      await db.settings
        .put({ key: storageKey, value: JSON.stringify(data) })
        .catch(() => undefined);
      return { kind: "fresh" as const, data };
    })
    .catch((error: unknown) => ({ kind: "failed" as const, error }));

  let timer: ReturnType<typeof setTimeout> | undefined;
  const slow =
    options.staleAfterMs === undefined
      ? null
      : new Promise<{ kind: "slow" }>((resolve) => {
          timer = setTimeout(() => resolve({ kind: "slow" }), options.staleAfterMs);
        });

  const first = await (slow ? Promise.race([settled, slow]) : settled);
  clearTimeout(timer);

  if (first.kind === "fresh") return { data: first.data, stale: false };
  if (first.kind === "failed") return fallback(first.error);

  const copy = await readCopy();
  if (copy !== undefined) {
    void settled.then((result) => {
      if (result.kind === "fresh") options.onFresh?.(result.data);
    });
    return { data: copy, stale: true, slow: true };
  }

  const result = await settled;
  return result.kind === "fresh" ? { data: result.data, stale: false } : fallback(result.error);
}

/**
 * Met à jour la copie locale après une action réussie sur le serveur, pour qu'une relecture hors
 * ligne ne ressorte pas un élément déjà traité. Sans copie, ou en cas d'échec local, ne fait rien.
 */
export async function updateCached<T>(key: string, update: (current: T) => T): Promise<void> {
  try {
    const stored = await db.settings.get(PREFIX + key);
    if (!stored) return;
    const next = update(JSON.parse(stored.value) as T);
    await db.settings.put({ key: PREFIX + key, value: JSON.stringify(next) });
  } catch {
    // La copie n'est qu'un confort : son échec ne doit jamais bloquer l'action.
  }
}
