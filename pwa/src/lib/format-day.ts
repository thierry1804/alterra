/** Date métier (« 2026-12-07… ») affichée en jj/mm/aaaa, sans décalage de fuseau. */
export function formatDay(value: string): string {
  return value.slice(0, 10).split("-").reverse().join("/");
}
