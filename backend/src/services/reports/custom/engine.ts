import { Prisma } from "@prisma/client";
import { prisma } from "../../../lib/prisma.js";
import { ApiError } from "../../../middleware/error-handler.js";
import { can } from "../../../middleware/rbac.js";
import type { AuthUser } from "../../access/auth-user.js";
import {
  DIMENSION_LABELS,
  FILTER_KEYS,
  FILTER_LABELS,
  SOURCES,
  VALUE_LABELS,
  sourceOfMeasure,
  type DimensionKey,
  type SourceDefinition,
  type SourceKey,
} from "./catalog.js";
import { resolveRange, type ReportBlock, type ReportDefinition } from "./definition.js";

/**
 * Calcul des rapports personnalisés. Les requêtes d'agrégation sont en SQL : elles ne passent pas par
 * le filtrage automatique par périmètre, ajouté ici explicitement et fermé par défaut. Un rapport
 * partagé est toujours calculé avec le périmètre et les droits de celui qui l'ouvre.
 */

const MAX_ROWS = 5000;
const MAX_COLUMN_VALUES = 40;
const EMPTY = "(non renseigné)";

export type Cell = string | number | null;
export interface Header {
  id: string;
  label: string;
  numeric: boolean;
  money: boolean;
}
export interface ResultRow {
  kind: "row" | "subtotal" | "total";
  cells: Cell[];
}
export interface BlockResult {
  title: string;
  visual: ReportBlock["visual"];
  headers: Header[];
  rows: ResultRow[];
  /** Mesures retirées faute de droit. */
  hidden: string[];
}

function canMeasure(user: AuthUser, key: string): boolean {
  const source = SOURCES[sourceOfMeasure(key)!];
  const { permission } = source.measures[key];
  return (
    can(user, source.permission) &&
    (!permission || can(user, permission)) &&
    // Une source sans équipe (les bordereaux) reste fermée à un compte d'équipe.
    (user.scope !== "EQUIPE" || !!source.scope.team)
  );
}

function scopeSql(user: AuthUser, source: SourceDefinition): Prisma.Sql {
  if (user.scope === "TOUS") return Prisma.sql`TRUE`;
  if (user.scope === "SITE" && user.siteId) {
    return Prisma.sql`${source.scope.site} = ${user.siteId}::uuid`;
  }
  if (user.scope === "EQUIPE" && user.teamId && source.scope.team) {
    return Prisma.sql`${source.scope.team} = ${user.teamId}::uuid`;
  }
  return Prisma.sql`FALSE`;
}

function whereSql(
  user: AuthUser,
  source: SourceDefinition,
  definition: ReportDefinition,
): Prisma.Sql {
  const parts = [source.where, scopeSql(user, source)];
  if (source.date) {
    const { from, to } = resolveRange(definition.period);
    parts.push(Prisma.sql`${source.date} BETWEEN ${from}::date AND ${to}::date`);
  }
  for (const key of FILTER_KEYS) {
    const value = definition.filters[key];
    if (!value) continue;
    const column = source.filters[key];
    // Ignorer le filtre en silence donnerait des chiffres faux.
    if (!column) {
      throw new ApiError(
        422,
        "FILTER_NOT_APPLICABLE",
        `Le filtre « ${FILTER_LABELS[key]} » ne s'applique pas à la source « ${source.label} »`,
      );
    }
    parts.push(
      key === "pointageStatus"
        ? Prisma.sql`${column}::text = ${value}`
        : Prisma.sql`${column} = ${value}::uuid`,
    );
  }
  return Prisma.join(
    parts.map((part) => Prisma.sql`(${part})`),
    " AND ",
  );
}

interface Group {
  keys: string[];
  labels: string[];
  values: Record<string, number | null>;
}

/** Une requête par source, rapprochées sur les mêmes regroupements. */
async function aggregate(
  user: AuthUser,
  definition: ReportDefinition,
  measures: string[],
  dimensions: DimensionKey[],
): Promise<Group[]> {
  const groups = new Map<string, Group>();
  const sources = [...new Set(measures.map((key) => sourceOfMeasure(key)!))] as SourceKey[];
  for (const sourceKey of sources) {
    const source = SOURCES[sourceKey];
    const mine = measures.filter((key) => key in source.measures);
    const selects: Prisma.Sql[] = [];
    dimensions.forEach((dimension, index) => {
      const columns = source.dimensions[dimension];
      if (!columns) {
        throw new ApiError(
          422,
          "DIMENSION_NOT_APPLICABLE",
          `Le regroupement « ${DIMENSION_LABELS[dimension]} » n'existe pas pour la source « ${source.label} »`,
        );
      }
      selects.push(
        Prisma.sql`COALESCE(${columns.key}, '') AS ${Prisma.raw(`k${index}`)}`,
        Prisma.sql`MIN(${columns.label}) AS ${Prisma.raw(`l${index}`)}`,
      );
    });
    // Les alias sont des positions (m0, m1…), jamais un texte reçu.
    mine.forEach((key, index) =>
      selects.push(Prisma.sql`${source.measures[key].sql} AS ${Prisma.raw(`m${index}`)}`),
    );
    const groupBy =
      dimensions.length > 0
        ? Prisma.sql`GROUP BY ${Prisma.raw(dimensions.map((_, i) => `k${i}`).join(", "))}`
        : Prisma.empty;
    const rows = await prisma.$queryRaw<Array<Record<string, unknown>>>(Prisma.sql`
      SELECT ${Prisma.join(selects, ", ")}
      FROM ${source.from}
      WHERE ${whereSql(user, source, definition)}
      ${groupBy}
      LIMIT ${MAX_ROWS + 1}`);
    if (rows.length > MAX_ROWS) {
      throw new ApiError(
        422,
        "TOO_MANY_ROWS",
        `Plus de ${MAX_ROWS} lignes : regroupez ou filtrez davantage`,
      );
    }
    for (const row of rows) {
      const keys = dimensions.map((_, i) => String(row[`k${i}`] ?? ""));
      const id = JSON.stringify(keys);
      const group = groups.get(id) ?? {
        keys,
        labels: dimensions.map((dimension, i) => {
          const raw = row[`l${i}`];
          if (raw === null || raw === undefined) return EMPTY;
          return VALUE_LABELS[dimension]?.[String(raw)] ?? String(raw);
        }),
        values: {},
      };
      mine.forEach((key, i) => {
        const value = row[`m${i}`];
        group.values[key] = value === null || value === undefined ? null : Number(value);
      });
      groups.set(id, group);
    }
  }
  return [...groups.values()];
}

function compute(left: number | null, operator: string, right: number | null): number | null {
  if (left === null || right === null) return null;
  if (operator === "/") return right === 0 ? null : Math.round((left / right) * 100) / 100;
  const value = operator === "*" ? left * right : operator === "+" ? left + right : left - right;
  return Math.round(value * 100) / 100;
}

async function runBlock(
  user: AuthUser,
  definition: ReportDefinition,
  block: ReportBlock,
): Promise<BlockResult> {
  const requested = [
    ...new Set([...block.measures, ...block.calculations.flatMap((c) => [c.left, c.right])]),
  ];
  const allowed = requested.filter((key) => canMeasure(user, key));
  const label = (key: string) => SOURCES[sourceOfMeasure(key)!].measures[key].label;
  const money = (key: string) => !!SOURCES[sourceOfMeasure(key)!].measures[key].money;
  const shown = block.measures.filter((key) => allowed.includes(key));
  const calculations = block.calculations.filter(
    (c) => allowed.includes(c.left) && allowed.includes(c.right),
  );
  const hidden = [
    ...block.measures.filter((key) => !allowed.includes(key)).map(label),
    ...block.calculations.filter((c) => !calculations.includes(c)).map((c) => c.label),
  ];
  const base: BlockResult = {
    title: block.title,
    visual: block.visual,
    headers: [],
    rows: [],
    hidden,
  };
  if (shown.length === 0 && calculations.length === 0) return base;

  const rowDims = block.visual === "KPI" ? [] : [...block.rows];
  const column = block.visual === "TABLE" ? block.column : null;
  const needsUnit = allowed.some((key) => SOURCES[sourceOfMeasure(key)!].measures[key].perUnit);
  if (needsUnit && !rowDims.includes("unit") && column !== "unit") rowDims.push("unit");
  const dimensions = column ? [...rowDims, column] : rowDims;
  const groups = await aggregate(user, definition, allowed, dimensions);

  // Les colonnes de valeurs : une par mesure et calcul, répétées pour chaque valeur en colonne.
  const columnValues = column
    ? [
        ...new Map(groups.map((g) => [g.keys[rowDims.length], g.labels[rowDims.length]])).entries(),
      ].sort(([a], [b]) => a.localeCompare(b))
    : [["", ""] as [string, string]];
  if (columnValues.length > MAX_COLUMN_VALUES) {
    throw new ApiError(
      422,
      "TOO_MANY_COLUMNS",
      `Plus de ${MAX_COLUMN_VALUES} colonnes : placez ce regroupement en lignes`,
    );
  }
  const series = [
    ...shown.map((key) => ({
      id: key,
      label: label(key),
      money: money(key),
      value: (values: Group["values"]) => values[key] ?? null,
    })),
    ...calculations.map((c, index) => ({
      id: `calc${index}`,
      label: c.label,
      money: money(c.left) || money(c.right),
      value: (values: Group["values"]) =>
        compute(values[c.left] ?? null, c.operator, values[c.right] ?? null),
    })),
  ];
  base.headers = [
    ...rowDims.map((dimension) => ({
      id: dimension,
      label: DIMENSION_LABELS[dimension],
      numeric: false,
      money: false,
    })),
    ...columnValues.flatMap(([key, name]) =>
      series.map((s) => ({
        id: column ? `${key}:${s.id}` : s.id,
        label: column ? (series.length > 1 ? `${name} · ${s.label}` : name) : s.label,
        numeric: true,
        money: s.money,
      })),
    ),
  ];

  /** Cellules de valeurs d'une ligne, à partir des groupes qui la composent. */
  const cellsOf = (members: Group[]) =>
    columnValues.flatMap(([key]) => {
      const group = column ? members.find((g) => g.keys[rowDims.length] === key) : members[0];
      return series.map((s) => (group ? s.value(group.values) : null));
    });
  const byRow = (list: Group[], size: number) => {
    const map = new Map<string, Group[]>();
    for (const group of list) {
      const id = JSON.stringify(group.keys.slice(0, size));
      map.set(id, [...(map.get(id) ?? []), group]);
    }
    return [...map.values()].sort((a, b) => {
      for (let i = 0; i < size; i += 1) {
        // Dates triées par clé, le reste par libellé.
        const byKey = ["day", "week", "month"].includes(rowDims[i]);
        const diff = byKey
          ? a[0].keys[i].localeCompare(b[0].keys[i])
          : a[0].labels[i].localeCompare(b[0].labels[i], "fr");
        if (diff !== 0) return diff;
      }
      return 0;
    });
  };

  const detail: ResultRow[] = byRow(groups, rowDims.length).map((members) => ({
    kind: "row",
    cells: [...members[0].labels.slice(0, rowDims.length), ...cellsOf(members)],
  }));

  // Les totaux sont recalculés : une somme de personnes distinctes ou de taux serait fausse. Avec des
  // quantités, ils restent séparés par unité.
  const totalDims: DimensionKey[] = needsUnit ? ["unit"] : [];
  const totalsFor = async (prefix: DimensionKey[]) => {
    const dims = [...new Set([...prefix, ...totalDims])];
    const found = await aggregate(
      user,
      definition,
      allowed,
      column && !dims.includes(column) ? [...dims, column] : dims,
    );
    // Remet les clés dans la forme attendue par `cellsOf` (colonne en dernière position des lignes).
    return found.map((group) => {
      const keys = rowDims.map(() => "");
      const labels = rowDims.map(() => "");
      dims.forEach((dimension, i) => {
        const at = rowDims.indexOf(dimension);
        if (at >= 0) {
          keys[at] = group.keys[i];
          labels[at] = group.labels[i];
        }
      });
      if (column) {
        keys.push(group.keys[dims.includes(column) ? dims.indexOf(column) : dims.length]);
        labels.push("");
      }
      return { ...group, keys, labels };
    });
  };
  const summary = (kind: "subtotal" | "total", name: string, members: Group[]): ResultRow => ({
    kind,
    cells: [
      ...rowDims.map((dimension, i) => {
        if (i === 0 && dimension !== "unit") return name;
        if (dimension === "unit") return members[0].labels[i];
        return "";
      }),
      ...cellsOf(members),
    ],
  });

  if (rowDims.length === 0) {
    base.rows = detail;
    return base;
  }

  let rows = detail;
  if (block.visual === "TABLE" && block.rows.length > 1 && rowDims[0] !== "unit") {
    const subtotals = byRow(await totalsFor([rowDims[0]]), rowDims.length);
    rows = [];
    detail.forEach((row, index) => {
      rows.push(row);
      const name = row.cells[0];
      if (detail[index + 1]?.cells[0] !== name) {
        for (const members of subtotals.filter((m) => m[0].labels[0] === name)) {
          rows.push(summary("subtotal", `Sous-total ${name}`, members));
        }
      }
    });
  }
  const totals = detail.length > 0 ? byRow(await totalsFor([]), rowDims.length) : [];
  base.rows = [...rows, ...totals.map((members) => summary("total", "Total", members))];
  return base;
}

export async function runReport(user: AuthUser, definition: ReportDefinition) {
  const blocks: BlockResult[] = [];
  for (const block of definition.blocks) blocks.push(await runBlock(user, definition, block));
  return { period: resolveRange(definition.period), blocks };
}

export type ReportRun = Awaited<ReturnType<typeof runReport>>;

export { canMeasure };
