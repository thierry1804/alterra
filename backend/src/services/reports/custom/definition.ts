import { z } from "zod";
import { DIMENSION_KEYS, MEASURE_KEYS } from "./catalog.js";

export const PERIOD_KINDS = [
  "WEEK",
  "LAST_WEEK",
  "MONTH",
  "LAST_MONTH",
  "LAST_30",
  "YEAR",
  "FIXED",
] as const;

export const VISUALS = ["TABLE", "BAR", "LINE", "PIE", "KPI"] as const;
export const OPERATORS = ["/", "*", "+", "-"] as const;

const dimension = z.enum(DIMENSION_KEYS);
const measure = z.string().refine((key) => MEASURE_KEYS.includes(key), "Mesure inconnue");
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const blockSchema = z.object({
  title: z.string().trim().max(80),
  visual: z.enum(VISUALS),
  rows: z.array(dimension).max(3),
  column: dimension.nullable(),
  measures: z.array(measure).min(1).max(6),
  calculations: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(60),
        left: measure,
        operator: z.enum(OPERATORS),
        right: measure,
      }),
    )
    .max(4),
});

export const definitionSchema = z.object({
  period: z
    .object({ kind: z.enum(PERIOD_KINDS), from: isoDate.optional(), to: isoDate.optional() })
    .refine(
      (period) => period.kind !== "FIXED" || (!!period.from && !!period.to),
      "Dates requises",
    ),
  filters: z.object({
    siteId: z.guid().optional(),
    teamId: z.guid().optional(),
    categoryId: z.guid().optional(),
    subActivityId: z.guid().optional(),
    pointageStatus: z.enum(["PENDING", "NEEDS_CLARIFICATION", "VALIDATED", "REJECTED"]).optional(),
  }),
  blocks: z.array(blockSchema).min(1).max(6),
});

export type ReportDefinition = z.infer<typeof definitionSchema>;
export type ReportBlock = ReportDefinition["blocks"][number];

const DAY = 86_400_000;
/** Heure de Madagascar : le « aujourd'hui » des utilisateurs. */
const OFFSET = 3 * 3_600_000;

export function resolveRange(period: ReportDefinition["period"], now = new Date()) {
  const today = new Date(now.getTime() + OFFSET);
  const year = today.getUTCFullYear();
  const month = today.getUTCMonth();
  const midnight = Date.UTC(year, month, today.getUTCDate());
  const monday = midnight - ((today.getUTCDay() + 6) % 7) * DAY;
  const iso = (time: number) => new Date(time).toISOString().slice(0, 10);
  switch (period.kind) {
    case "WEEK":
      return { from: iso(monday), to: iso(monday + 6 * DAY) };
    case "LAST_WEEK":
      return { from: iso(monday - 7 * DAY), to: iso(monday - DAY) };
    case "MONTH":
      return { from: iso(Date.UTC(year, month, 1)), to: iso(Date.UTC(year, month + 1, 0)) };
    case "LAST_MONTH":
      return { from: iso(Date.UTC(year, month - 1, 1)), to: iso(Date.UTC(year, month, 0)) };
    case "LAST_30":
      return { from: iso(midnight - 29 * DAY), to: iso(midnight) };
    case "YEAR":
      return { from: iso(Date.UTC(year, 0, 1)), to: iso(Date.UTC(year, 11, 31)) };
    case "FIXED":
      return { from: period.from!, to: period.to! };
  }
}
