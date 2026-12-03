import { getSetting, setSetting } from "../db/db";

export const SETTING_RECENT_PARCELS = "recentParcels";
const MAX_RECENT = 5;

export async function getRecentParcelIds(): Promise<string[]> {
  const raw = await getSetting(SETTING_RECENT_PARCELS);
  if (!raw) return [];
  try {
    const ids: unknown = JSON.parse(raw);
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

export function pushRecent(ids: string[], id: string): string[] {
  return [id, ...ids.filter((other) => other !== id)].slice(0, MAX_RECENT);
}

/** Confort de saisie uniquement : un échec d'écriture ne doit jamais bloquer le pointage. */
export async function rememberParcel(id: string): Promise<void> {
  try {
    const ids = await getRecentParcelIds();
    await setSetting(SETTING_RECENT_PARCELS, JSON.stringify(pushRecent(ids, id)));
  } catch {
    return;
  }
}
