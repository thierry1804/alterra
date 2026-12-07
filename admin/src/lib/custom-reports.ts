import { api } from "./api";

export type Visual = "TABLE" | "BAR" | "LINE" | "PIE" | "KPI";
export type PeriodKind =
  "WEEK" | "LAST_WEEK" | "MONTH" | "LAST_MONTH" | "LAST_30" | "YEAR" | "FIXED";
export type Operator = "/" | "*" | "+" | "-";

export const PERIOD_LABELS: Record<PeriodKind, string> = {
  WEEK: "Semaine en cours",
  LAST_WEEK: "Semaine précédente",
  MONTH: "Mois en cours",
  LAST_MONTH: "Mois précédent",
  LAST_30: "30 derniers jours",
  YEAR: "Année en cours",
  FIXED: "Dates fixes",
};

export const VISUAL_LABELS: Record<Visual, string> = {
  TABLE: "Tableau",
  BAR: "Barres",
  LINE: "Courbe",
  PIE: "Secteurs",
  KPI: "Chiffres clés",
};

export interface Calculation {
  label: string;
  left: string;
  operator: Operator;
  right: string;
}

export interface ReportBlock {
  title: string;
  visual: Visual;
  rows: string[];
  column: string | null;
  measures: string[];
  calculations: Calculation[];
}

export interface Filters {
  siteId?: string;
  teamId?: string;
  categoryId?: string;
  subActivityId?: string;
  pointageStatus?: string;
}

export interface ReportDefinition {
  period: { kind: PeriodKind; from?: string; to?: string };
  filters: Filters;
  blocks: ReportBlock[];
}

export interface SavedReport {
  id: string;
  name: string;
  description: string | null;
  definition: ReportDefinition;
  mine: boolean;
  canEdit: boolean;
  roleIds: string[];
  updatedAt: string;
}

export interface Catalog {
  sources: Array<{
    key: string;
    label: string;
    dimensions: string[];
    filters: string[];
    measures: Array<{ key: string; label: string; perUnit: boolean }>;
  }>;
  dimensions: Record<string, string>;
  filters: {
    sites: Array<{ id: string; name: string }>;
    teams: Array<{ id: string; name: string; siteId: string }>;
    categories: Array<{ id: string; label: string }>;
    activities: Array<{ id: string; label: string; categoryId: string }>;
  };
  roles: Array<{ id: string; name: string }>;
  templates: Array<{
    key: string;
    name: string;
    description: string;
    definition: ReportDefinition;
  }>;
}

export interface ResultHeader {
  id: string;
  label: string;
  numeric: boolean;
  money: boolean;
}

export interface BlockResult {
  title: string;
  visual: Visual;
  headers: ResultHeader[];
  rows: Array<{ kind: "row" | "subtotal" | "total"; cells: Array<string | number | null> }>;
  hidden: string[];
}

export interface ReportRun {
  period: { from: string; to: string };
  blocks: BlockResult[];
}

export interface ReportInput {
  name: string;
  description: string | null;
  definition: ReportDefinition;
  roleIds: string[];
}

export const emptyBlock = (): ReportBlock => ({
  title: "Bloc",
  visual: "TABLE",
  rows: ["site"],
  column: null,
  measures: ["pointages"],
  calculations: [],
});

export const emptyDefinition = (): ReportDefinition => ({
  period: { kind: "MONTH" },
  filters: {},
  blocks: [emptyBlock()],
});

/** Regroupements communs à toutes les sources des mesures choisies. */
export function commonDimensions(catalog: Catalog, measures: string[]): string[] {
  const used = catalog.sources.filter((source) =>
    source.measures.some((measure) => measures.includes(measure.key)),
  );
  if (used.length === 0) return [];
  return used[0].dimensions.filter((dimension) =>
    used.every((source) => source.dimensions.includes(dimension)),
  );
}

interface Series {
  index: number;
  label: string;
}

/**
 * Un graphique par échelle : les montants partagent un axe, chaque autre mesure a le sien. Avec des
 * unités différentes, un graphique par unité.
 */
export function chartGroups(block: BlockResult) {
  const unitAt = block.headers.findIndex((header) => header.id === "unit");
  const labels = block.headers.flatMap((header, i) => (!header.numeric && i !== unitAt ? [i] : []));
  const detail = block.rows.filter((row) => row.kind === "row");
  const units = unitAt < 0 ? [null] : [...new Set(detail.map((row) => String(row.cells[unitAt])))];
  const numeric = block.headers.flatMap((header, index) =>
    header.numeric ? [{ index, label: header.label, money: header.money }] : [],
  );
  const scales: Array<{ title: string; series: Series[] }> = [];
  const money = numeric.filter((entry) => entry.money);
  if (money.length > 0) {
    scales.push({ title: money.map((m) => m.label).join(", "), series: money.slice(0, 5) });
  }
  numeric
    .filter((entry) => !entry.money)
    .forEach((entry) => scales.push({ title: entry.label, series: [entry] }));

  return units.flatMap((unit) => {
    const rows = unit === null ? detail : detail.filter((row) => row.cells[unitAt] === unit);
    return scales.map((scale) => ({
      title: unit === null ? scale.title : `${scale.title} (${unit})`,
      series: scale.series,
      data: rows.map((row) => ({
        name: labels.map((i) => row.cells[i]).join(" · ") || String(unit ?? "Total"),
        ...Object.fromEntries(scale.series.map((s) => [s.label, row.cells[s.index]])),
      })) as Array<Record<string, string | number | null>>,
    }));
  });
}

export const customReportApi = {
  list: () => api.get<{ data: SavedReport[] }>("/custom-reports").then((r) => r.data.data),
  catalog: () => api.get<Catalog>("/custom-reports/catalog").then((r) => r.data),
  preview: (definition: ReportDefinition) =>
    api.post<ReportRun>("/custom-reports/preview", { definition }).then((r) => r.data),
  run: (id: string) => api.get<ReportRun>(`/custom-reports/${id}/run`).then((r) => r.data),
  create: (input: ReportInput) =>
    api.post<SavedReport>("/custom-reports", input).then((r) => r.data),
  update: (id: string, input: ReportInput) =>
    api.put<SavedReport>(`/custom-reports/${id}`, input).then((r) => r.data),
  remove: (id: string) => api.delete(`/custom-reports/${id}`),
  async download(id: string, format: "csv" | "xlsx" | "pdf") {
    const response = await api.get(`/custom-reports/${id}/export`, {
      responseType: "blob",
      params: { format },
    });
    const disposition = response.headers["content-disposition"] as string | undefined;
    const url = URL.createObjectURL(response.data);
    const link = document.createElement("a");
    link.href = url;
    link.download = disposition?.match(/filename="(.+)"/)?.[1] ?? `rapport.${format}`;
    link.click();
    URL.revokeObjectURL(url);
  },
};
