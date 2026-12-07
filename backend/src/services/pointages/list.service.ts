import { PointageStatus, Prisma, type Worker } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import { getIsoWeekString } from "../../lib/week-iso.js";
import { awaitingStep } from "../process/step-access.js";

export const POINTAGE_SORT_FIELDS = [
  "date",
  "quantity",
  "amount",
  "status",
  "createdAt",
  "workerName",
  "activityLabel",
] as const;
export type PointageSortField = (typeof POINTAGE_SORT_FIELDS)[number];

export interface ListPointagesFilters {
  cursor?: string;
  status?: PointageStatus;
  workerId?: string;
  subActivityId?: string;
  /** Site du travailleur (sélecteur de site global du back-office). */
  siteId?: string;
  dateFrom?: Date;
  dateTo?: Date;
  orderBy?: PointageSortField;
  dir?: "asc" | "desc";
  /** Pointages qui attendent cette étape du processus. */
  stepKey?: string;
}

export interface PointageBioCheckSummary {
  result: string;
  performedAt: Date;
}

export interface PointageListItem {
  id: string;
  clientUuid: string;
  workerId: string;
  subActivityId: string;
  quantity: Prisma.Decimal;
  unitRateSnapshot: Prisma.Decimal;
  amount: Prisma.Decimal;
  date: Date;
  parcelleId: string | null;
  geoLat: number | null;
  geoLng: number | null;
  photoKey: string | null;
  notes: string | null;
  status: PointageStatus;
  enteredById: string;
  validatedById: string | null;
  validatedAt: Date | null;
  rejectionReason: string | null;
  bioCheckId: string | null;
  createdByClientAt: Date;
  syncedAt: Date;
  createdAt: Date;
  updatedAt: Date;
  bioCheck: PointageBioCheckSummary | null;
  /** MOC concerné : évite au client d'appeler GET /workers/:id pour chaque ligne. */
  worker: Worker;
  parcelle: ParcelleSummary | null;
  /** Qui a saisi — non accessible via GET /users (permission utilisateur:lecture), donc résolu ici. */
  enteredBy: EnteredBySummary | null;
  currentStep: { id: string; key: string; label: string; mode: string } | null;
}

export interface ParcelleSummary {
  id: string;
  code: string | null;
  name: string;
  kind: string;
  zone: { id: string; name: string; code: string | null };
}

export interface EnteredBySummary {
  firstName: string;
  lastName: string;
}

function buildWhere(filters: ListPointagesFilters): Prisma.PointageWhereInput {
  const where: Prisma.PointageWhereInput = filters.stepKey ? awaitingStep(filters.stepKey) : {};
  if (filters.status) where.status = filters.status;
  if (filters.workerId) where.workerId = filters.workerId;
  if (filters.subActivityId) where.subActivityId = filters.subActivityId;
  if (filters.siteId) where.worker = { siteId: filters.siteId };
  if (filters.dateFrom || filters.dateTo) {
    where.date = {};
    if (filters.dateFrom) where.date.gte = filters.dateFrom;
    if (filters.dateTo) where.date.lte = filters.dateTo;
  }
  return where;
}

async function fetchLatestBioChecksByWorkerWeek(
  pairs: Array<{ workerId: string; weekIso: string }>,
): Promise<Map<string, PointageBioCheckSummary>> {
  const map = new Map<string, PointageBioCheckSummary>();
  if (pairs.length === 0) return map;

  const checks = await prisma.biometricCheck.findMany({
    where: { OR: pairs.map(({ workerId, weekIso }) => ({ workerId, weekIso })) },
    orderBy: { performedAt: "desc" },
    select: { workerId: true, weekIso: true, result: true, performedAt: true },
  });

  for (const check of checks) {
    if (!check.weekIso) continue;
    const key = `${check.workerId}:${check.weekIso}`;
    if (!map.has(key)) {
      map.set(key, { result: check.result, performedAt: check.performedAt });
    }
  }

  return map;
}

async function fetchEnteredByUsers(ids: string[]): Promise<Map<string, EnteredBySummary>> {
  if (ids.length === 0) return new Map();
  const users = await prisma.user.findMany({
    where: { id: { in: ids } },
    select: { id: true, firstName: true, lastName: true },
  });
  return new Map(users.map((u) => [u.id, { firstName: u.firstName, lastName: u.lastName }]));
}

function buildOrderBy(
  orderBy: PointageSortField | undefined,
  dir: "asc" | "desc",
): Prisma.PointageOrderByWithRelationInput[] | Prisma.PointageOrderByWithRelationInput {
  if (!orderBy) return { createdAt: "desc" };
  if (orderBy === "workerName") return [{ worker: { lastName: dir } }, { id: "asc" }];
  if (orderBy === "activityLabel") return [{ subActivity: { label: dir } }, { id: "asc" }];
  return [{ [orderBy]: dir }, { id: "asc" }];
}

export async function listPointages(filters: ListPointagesFilters) {
  const take = 50;
  const where = buildWhere(filters);

  const pointages = await prisma.pointage.findMany({
    where,
    take: take + 1,
    include: {
      worker: true,
      currentStep: { select: { id: true, key: true, label: true, mode: true } },
      parcelle: {
        select: {
          id: true,
          code: true,
          name: true,
          kind: true,
          zone: { select: { id: true, name: true, code: true } },
        },
      },
    },
    ...(filters.cursor ? { cursor: { id: filters.cursor }, skip: 1 } : {}),
    orderBy: buildOrderBy(filters.orderBy, filters.dir ?? "asc"),
  });

  const hasMore = pointages.length > take;
  const page = hasMore ? pointages.slice(0, take) : pointages;

  const workerWeekPairs = page.map((p) => ({
    workerId: p.workerId,
    weekIso: getIsoWeekString(p.date),
  }));
  const uniquePairs = [
    ...new Map(workerWeekPairs.map((pair) => [`${pair.workerId}:${pair.weekIso}`, pair])).values(),
  ];
  const bioByKey = await fetchLatestBioChecksByWorkerWeek(uniquePairs);
  const enteredByIds = [...new Set(page.map((p) => p.enteredById))];
  const enteredByMap = await fetchEnteredByUsers(enteredByIds);

  const data: PointageListItem[] = page.map((pointage) => {
    const weekIso = getIsoWeekString(pointage.date);
    const bioCheck = bioByKey.get(`${pointage.workerId}:${weekIso}`) ?? null;
    const enteredBy = enteredByMap.get(pointage.enteredById) ?? null;
    return { ...pointage, bioCheck, enteredBy };
  });

  return {
    data,
    nextCursor: hasMore ? (data[data.length - 1]?.id ?? null) : null,
    hasMore,
  };
}
