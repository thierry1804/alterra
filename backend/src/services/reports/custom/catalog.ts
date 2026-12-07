import { Prisma } from "@prisma/client";
import type { PermissionKey } from "../../access/permissions.catalog.js";

/**
 * Catalogue des rapports personnalisés. Les définitions enregistrées ne contiennent que des clés de
 * ce fichier : aucun texte d'utilisateur n'entre dans une requête.
 */

export const SOURCE_KEYS = ["pointages", "presence", "payments", "bordereaux", "workers"] as const;
export type SourceKey = (typeof SOURCE_KEYS)[number];

export const DIMENSION_KEYS = [
  "site",
  "zone",
  "parcelle",
  "team",
  "worker",
  "category",
  "activity",
  "unit",
  "day",
  "week",
  "month",
  "pointageStatus",
  "paymentStatus",
  "bordereauStatus",
  "workerStatus",
  "sex",
] as const;
export type DimensionKey = (typeof DIMENSION_KEYS)[number];

export const DIMENSION_LABELS: Record<DimensionKey, string> = {
  site: "Site",
  zone: "Zone",
  parcelle: "Parcelle",
  team: "Équipe",
  worker: "Travailleur",
  category: "Famille d'activité",
  activity: "Activité",
  unit: "Unité",
  day: "Jour",
  week: "Semaine",
  month: "Mois",
  pointageStatus: "État du pointage",
  paymentStatus: "État du paiement",
  bordereauStatus: "État du bordereau",
  workerStatus: "Statut du travailleur",
  sex: "Sexe",
};

export const FILTER_KEYS = [
  "siteId",
  "teamId",
  "categoryId",
  "subActivityId",
  "pointageStatus",
] as const;
export type FilterKey = (typeof FILTER_KEYS)[number];

export const FILTER_LABELS: Record<FilterKey, string> = {
  siteId: "Site",
  teamId: "Équipe",
  categoryId: "Famille d'activité",
  subActivityId: "Activité",
  pointageStatus: "État du pointage",
};

/** Valeurs d'état affichées en clair. */
export const VALUE_LABELS: Partial<Record<DimensionKey, Record<string, string>>> = {
  pointageStatus: {
    PENDING: "En attente",
    NEEDS_CLARIFICATION: "Précision demandée",
    VALIDATED: "Validé",
    REJECTED: "Rejeté",
  },
  paymentStatus: { PENDING: "En attente", EXPORTED: "Exporté", PAID: "Payé", FAILED: "Échec" },
  bordereauStatus: {
    GENERATED: "Généré",
    FINANCE_VALIDATED: "Validé finance",
    DG_VALIDATED: "Validé DG",
    EXPORTED: "Exporté",
  },
  workerStatus: { ACTIVE: "Actif", INACTIVE: "Inactif", SUSPENDED: "Suspendu" },
  sex: { M: "Homme", F: "Femme" },
};

interface DimensionSql {
  /** Valeur qui distingue les groupes et les trie. */
  key: Prisma.Sql;
  /** Texte affiché. */
  label: Prisma.Sql;
}

export interface MeasureDefinition {
  label: string;
  sql: Prisma.Sql;
  /** Droit en plus de la lecture de la source. */
  permission?: PermissionKey;
  money?: boolean;
  /** Une quantité n'a de sens que par unité. */
  perUnit?: boolean;
}

export interface SourceDefinition {
  label: string;
  permission: PermissionKey;
  from: Prisma.Sql;
  /** Condition toujours appliquée. */
  where: Prisma.Sql;
  /** Colonne de date de la période ; absente pour un état des lieux. */
  date?: Prisma.Sql;
  /** Colonnes du périmètre de l'utilisateur ; sans `team`, un compte d'équipe n'y a pas accès. */
  scope: { site: Prisma.Sql; team?: Prisma.Sql };
  filters: Partial<Record<FilterKey, Prisma.Sql>>;
  dimensions: Partial<Record<DimensionKey, DimensionSql>>;
  measures: Record<string, MeasureDefinition>;
}

const sql = Prisma.sql;
const text = (column: Prisma.Sql): DimensionSql => ({
  key: sql`${column}::text`,
  label: sql`${column}::text`,
});

function calendar(date: Prisma.Sql) {
  return {
    day: {
      key: sql`to_char(${date}, 'YYYY-MM-DD')`,
      label: sql`to_char(${date}, 'DD/MM/YYYY')`,
    },
    week: {
      key: sql`to_char(${date}, 'IYYY-"W"IW')`,
      label: sql`to_char(${date}, '"S"IW IYYY')`,
    },
    month: { key: sql`to_char(${date}, 'YYYY-MM')`, label: sql`to_char(${date}, 'MM/YYYY')` },
  };
}

const workerDimensions = {
  site: { key: sql`s.id::text`, label: sql`s.name` },
  team: { key: sql`t.id::text`, label: sql`t.name` },
  worker: {
    key: sql`w.id::text`,
    label: sql`w.matricule || ' ' || w."lastName" || ' ' || w."firstName"`,
  },
  sex: text(sql`w.sexe`),
};
const workerJoins = sql`
  JOIN "Site" s ON s.id = w."siteId"
  LEFT JOIN "Team" t ON t.id = w."teamId"`;
const workerScope = { site: sql`w."siteId"`, team: sql`w."teamId"` };

const parcelDimensions = {
  parcelle: { key: sql`pc.id::text`, label: sql`pc.code` },
  zone: { key: sql`z.id::text`, label: sql`z.name` },
};

/** Date d'une période de paiement : « S18 » (semaine) ou « D138 » (jour de l'année). */
function periodDate(alias: Prisma.Sql) {
  const year = sql`COALESCE(${alias}."referenceYear", EXTRACT(YEAR FROM ${alias}."createdAt")::int)`;
  return sql`(CASE WHEN ${alias}."periodIso" LIKE 'S%'
    THEN to_date(${year}::text || lpad(substr(${alias}."periodIso", 2), 2, '0'), 'IYYYIW')
    ELSE make_date(${year}, 1, 1) + (substr(${alias}."periodIso", 2)::int - 1) END)`;
}

const notRejected = sql`p.status <> 'REJECTED'`;
const payable = sql`p.status = 'VALIDATED' AND p."processCompletedAt" IS NOT NULL AND p."currentStepId" IS NULL`;
const paymentDate = periodDate(sql`pay`);
const bordereauDate = periodDate(sql`b`);

export const SOURCES: Record<SourceKey, SourceDefinition> = {
  pointages: {
    label: "Pointages",
    permission: "pointage:lecture",
    from: sql`"Pointage" p
      JOIN "Worker" w ON w.id = p."workerId" ${workerJoins}
      JOIN "ActivitySubActivity" sa ON sa.id = p."subActivityId"
      JOIN "ActivityCategory" c ON c.id = sa."categoryId"
      JOIN "Unit" u ON u.id = sa."unitId"
      LEFT JOIN "Parcelle" pc ON pc.id = p."parcelleId"
      LEFT JOIN "Zone" z ON z.id = pc."zoneId"`,
    where: sql`TRUE`,
    date: sql`p.date`,
    scope: workerScope,
    filters: {
      siteId: sql`w."siteId"`,
      teamId: sql`w."teamId"`,
      categoryId: sql`sa."categoryId"`,
      subActivityId: sql`p."subActivityId"`,
      pointageStatus: sql`p.status`,
    },
    dimensions: {
      ...workerDimensions,
      ...parcelDimensions,
      ...calendar(sql`p.date`),
      category: { key: sql`c.id::text`, label: sql`c.label` },
      activity: { key: sql`sa."groupKey"::text`, label: sql`sa.label` },
      unit: { key: sql`u.id::text`, label: sql`u.label` },
      pointageStatus: text(sql`p.status`),
    },
    measures: {
      quantity: {
        label: "Quantité",
        sql: sql`COALESCE(SUM(p.quantity) FILTER (WHERE ${notRejected}), 0)`,
        perUnit: true,
      },
      pointages: { label: "Pointages", sql: sql`COUNT(*)` },
      people: { label: "Personnes", sql: sql`COUNT(DISTINCT p."workerId")` },
      days: { label: "Jours travaillés", sql: sql`COUNT(DISTINCT (p."workerId", p.date))` },
      rejectRate: {
        label: "Taux de rejet (%)",
        sql: sql`ROUND(100.0 * COUNT(*) FILTER (WHERE p.status = 'REJECTED') / NULLIF(COUNT(*), 0), 1)`,
      },
      cost: {
        label: "Coût saisi",
        sql: sql`COALESCE(SUM(p.amount) FILTER (WHERE ${notRejected}), 0)`,
        permission: "pointage:voir_montants",
        money: true,
      },
      payable: {
        label: "Coût payable",
        sql: sql`COALESCE(SUM(p.amount) FILTER (WHERE ${payable}), 0)`,
        permission: "pointage:voir_montants",
        money: true,
      },
      unitCost: {
        label: "Coût moyen par unité",
        sql: sql`ROUND(SUM(p.amount) FILTER (WHERE ${notRejected}) / NULLIF(SUM(p.quantity) FILTER (WHERE ${notRejected}), 0), 2)`,
        permission: "pointage:voir_montants",
        money: true,
        perUnit: true,
      },
    },
  },
  presence: {
    label: "Présence",
    permission: "presence:lecture",
    from: sql`"PresenceRecord" pr
      JOIN "Worker" w ON w.id = pr."workerId" ${workerJoins}
      LEFT JOIN "Parcelle" pc ON pc.id = pr."parcelleId"
      LEFT JOIN "Zone" z ON z.id = pc."zoneId"`,
    where: sql`TRUE`,
    date: sql`pr.date`,
    scope: workerScope,
    filters: { siteId: sql`w."siteId"`, teamId: sql`w."teamId"` },
    dimensions: { ...workerDimensions, ...parcelDimensions, ...calendar(sql`pr.date`) },
    measures: {
      presences: { label: "Présences", sql: sql`COUNT(DISTINCT (pr."workerId", pr.date))` },
      presentPeople: { label: "Personnes présentes", sql: sql`COUNT(DISTINCT pr."workerId")` },
    },
  },
  payments: {
    label: "Paiements",
    permission: "paiement:lecture",
    from: sql`"Payment" pay JOIN "Worker" w ON w.id = pay."workerId" ${workerJoins}`,
    where: sql`TRUE`,
    date: paymentDate,
    scope: workerScope,
    filters: { siteId: sql`w."siteId"`, teamId: sql`w."teamId"` },
    dimensions: {
      ...workerDimensions,
      ...calendar(paymentDate),
      paymentStatus: text(sql`pay.status`),
    },
    measures: {
      payments: { label: "Paiements", sql: sql`COUNT(*)` },
      paidPeople: { label: "Personnes payées", sql: sql`COUNT(DISTINCT pay."workerId")` },
      gross: { label: "Montant brut", sql: sql`COALESCE(SUM(pay.amount), 0)`, money: true },
      isi: { label: "ISI", sql: sql`COALESCE(SUM(pay."isiAmount"), 0)`, money: true },
      net: { label: "Montant net", sql: sql`COALESCE(SUM(pay."netAmount"), 0)`, money: true },
    },
  },
  bordereaux: {
    label: "Bordereaux",
    permission: "bordereau:lecture",
    from: sql`"Bordereau" b
      JOIN "Site" s ON s.id = b."siteId"
      LEFT JOIN (
        SELECT "bordereauId", SUM("netAmount") AS net FROM "Payment" GROUP BY "bordereauId"
      ) bp ON bp."bordereauId" = b.id`,
    where: sql`b.status <> 'SUPERSEDED'`,
    date: bordereauDate,
    scope: { site: sql`b."siteId"` },
    filters: { siteId: sql`b."siteId"` },
    dimensions: {
      site: { key: sql`s.id::text`, label: sql`s.name` },
      ...calendar(bordereauDate),
      bordereauStatus: text(sql`b.status`),
    },
    measures: {
      bordereaux: { label: "Bordereaux", sql: sql`COUNT(*)` },
      bordereauNet: {
        label: "Net des bordereaux",
        sql: sql`COALESCE(SUM(bp.net), 0)`,
        money: true,
      },
    },
  },
  workers: {
    label: "Travailleurs (aujourd'hui)",
    permission: "travailleur:lecture",
    from: sql`"Worker" w ${workerJoins}`,
    where: sql`w."deletedAt" IS NULL`,
    scope: workerScope,
    filters: { siteId: sql`w."siteId"`, teamId: sql`w."teamId"` },
    dimensions: { ...workerDimensions, workerStatus: text(sql`w.status`) },
    measures: {
      workers: { label: "Travailleurs", sql: sql`COUNT(*)` },
      activeWorkers: {
        label: "Travailleurs actifs",
        sql: sql`COUNT(*) FILTER (WHERE w.status = 'ACTIVE')`,
      },
    },
  },
};

export const MEASURE_KEYS = SOURCE_KEYS.flatMap((source) => Object.keys(SOURCES[source].measures));

export function sourceOfMeasure(measure: string): SourceKey | undefined {
  return SOURCE_KEYS.find((source) => measure in SOURCES[source].measures);
}
