export interface SearchOption {
  id: string;
  label: string;
  /** Textes interrogés par la recherche (code, nom, zone) ; le libellé l'est toujours. */
  keywords?: string[];
}

/** Insensible à la casse, aux accents, aux espaces et à la ponctuation. */
export function normalizeSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
}

/** Les options dont un texte commence par la saisie passent avant celles qui la contiennent. */
export function searchOptions<T extends SearchOption>(options: T[], query: string): T[] {
  const needle = normalizeSearch(query);
  if (!needle) return options;

  const starting: T[] = [];
  const containing: T[] = [];
  for (const option of options) {
    const haystacks = [option.label, ...(option.keywords ?? [])].map(normalizeSearch);
    if (haystacks.some((text) => text.startsWith(needle))) starting.push(option);
    else if (haystacks.some((text) => text.includes(needle))) containing.push(option);
  }
  return [...starting, ...containing];
}
