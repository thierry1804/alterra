import type { ParcelleRecord } from "../db/db";
import { normalizeSearch } from "./search-options";

/** « Parcelle P30283 » ; le nom n'est ajouté que s'il apporte autre chose que le code. */
export function parcelLabel(parcel: Pick<ParcelleRecord, "kind" | "code" | "name">): string {
  const kind = parcel.kind === "PEPINIERE" ? "Pépinière" : "Parcelle";
  const base = `${kind} ${parcel.code ?? parcel.name}`;
  if (!parcel.code || normalizeSearch(parcel.code) === normalizeSearch(parcel.name)) return base;
  return `${base} — ${parcel.name}`;
}

export function parcelKeywords(parcel: Pick<ParcelleRecord, "code" | "name">): string[] {
  return parcel.code ? [parcel.code, parcel.name] : [parcel.name];
}
