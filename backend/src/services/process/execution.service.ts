import { Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import { resolvePeriod } from "../../lib/period-iso.js";
import { ApiError } from "../../middleware/error-handler.js";
import type { AuthUser } from "../access/auth-user.js";
import { writeAuditLog } from "../audit/audit.service.js";
import {
  ROUTING_SELECT,
  STEP_KEYS,
  isBlocked,
  isBranchingStep,
  loadProcess,
  recordDecisions,
  routingContext,
  routingGuard,
  stateAfterApproval,
  stateAfterRejection,
} from "./engine.js";
import { assignedStepIds, awaitingStep, canActOnStep } from "./step-access.js";

/**
 * Exécution des étapes qui suivent la validation site (validation technique et étapes ajoutées).
 * Toutes les lectures et écritures de `pointage` passent par le client soumis à la portée site/équipe.
 */

export interface ActionMeta {
  ip?: string;
  userAgent?: string;
}

export interface LotFilters {
  weekIso: string;
  siteId?: string;
  subActivityId?: string;
}

const CHUNK = 5000;

function blocked(): ApiError {
  return new ApiError(
    409,
    "PROCESS_BLOCKED",
    "La suite de ce pointage ne peut pas être déterminée : il reste à son étape",
  );
}

function alreadyHandled(): ApiError {
  return new ApiError(
    409,
    "INVALID_STATUS",
    "Ces pointages viennent d'être traités par quelqu'un d'autre — rechargez avant de réessayer",
  );
}

/** Marques propres à la validation technique, lues par les écrans et les rapports. */
function stepStamp(key: string, userId: string, at: Date) {
  return key === STEP_KEYS.technical
    ? { technicalValidatedAt: at, technicalValidatedById: userId }
    : {};
}

/**
 * Approuve d'un coup tous les pointages d'une semaine qui attendent l'étape `key`. Chaque version du
 * processus a ses propres rôles et sa propre suite : les pointages sont traités version par version,
 * puis, si l'étape a des embranchements, par site et activité, chaque groupe ayant sa suite.
 */
export async function approveStepLot(
  actor: AuthUser,
  key: string,
  filters: LotFilters,
  meta: ActionMeta = {},
): Promise<{ validated: number }> {
  if (key === STEP_KEYS.site) {
    throw new ApiError(422, "SITE_STEP", "La validation site se fait pointage par pointage");
  }
  const { dateFrom, dateTo } = resolvePeriod(filters.weekIso);

  const validated = await prisma.$transaction(async (tx) => {
    const rows = await tx.pointage.findMany({
      where: {
        ...awaitingStep(key),
        date: { gte: dateFrom, lte: dateTo },
        ...(filters.siteId ? { worker: { siteId: filters.siteId } } : {}),
        ...(filters.subActivityId ? { subActivityId: filters.subActivityId } : {}),
      },
      select: { id: true, processId: true, currentStepId: true, ...ROUTING_SELECT },
    });
    if (rows.length === 0) return 0;

    const steps = await tx.processStep.findMany({
      where: { id: { in: [...new Set(rows.map((row) => row.currentStepId!))] } },
      select: { id: true, mode: true, requiredPermission: true, roles: true },
    });

    const now = new Date();
    let total = 0;
    for (const step of steps) {
      if (step.mode !== "LOT" || !canActOnStep(actor, step)) continue;
      const waiting = rows.filter((row) => row.currentStepId === step.id);
      const process = await loadProcess(tx, waiting[0].processId);
      const branching = isBranchingStep(process, key);

      const groups = new Map<string, typeof waiting>();
      for (const row of waiting) {
        const { siteId, categoryId } = branching ? routingContext(row) : {};
        const id = `${siteId}/${categoryId}`;
        const group = groups.get(id);
        if (group) group.push(row);
        else groups.set(id, [row]);
      }

      for (const group of groups.values()) {
        const context = branching ? routingContext(group[0]) : undefined;
        const next = stateAfterApproval(process, key, now, context);
        // Sans suite déterminable, ces pointages ne sont pas touchés.
        if (isBlocked(process, key, next)) continue;
        for (let start = 0; start < group.length; start += CHUNK) {
          const ids = group.slice(start, start + CHUNK).map((row) => row.id);
          // `where` revérifie l'étape à l'écriture : une décision concurrente annule tout le lot.
          const { count } = await tx.pointage.updateMany({
            where: {
              id: { in: ids },
              status: "VALIDATED",
              currentStepId: step.id,
              ...(context ? routingGuard(context) : {}),
            },
            data: { ...stepStamp(key, actor.sub, now), ...next },
          });
          if (count !== ids.length) throw alreadyHandled();
          await recordDecisions(tx, {
            process,
            stepKey: key,
            pointageIds: ids,
            decision: "APPROVED",
            userId: actor.sub,
            at: now,
          });
          total += count;
        }
      }
    }
    return total;
  });

  await writeAuditLog({
    userId: actor.sub,
    action: key === STEP_KEYS.technical ? "TECHNICAL_VALIDATION" : "STEP_VALIDATION",
    entityType: "Pointage",
    after: { ...filters, ...(key === STEP_KEYS.technical ? {} : { stepKey: key }), validated },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });

  return { validated };
}

/** Le pointage et l'étape que l'utilisateur a sous les yeux, ou une erreur. */
async function loadActionable(actor: AuthUser, pointageId: string, stepId: string) {
  // Lecture soumise à la portée : un pointage hors périmètre reste introuvable.
  const pointage = await prisma.pointage.findUnique({
    where: { id: pointageId },
    select: {
      id: true,
      status: true,
      processId: true,
      bordereauId: true,
      currentStepId: true,
      currentStep: { select: { key: true, mode: true, requiredPermission: true, roles: true } },
    },
  });
  if (!pointage) throw new ApiError(404, "NOT_FOUND", "Pointage introuvable");

  const step = pointage.currentStep;
  if (!step || pointage.currentStepId !== stepId || pointage.status !== "VALIDATED") {
    throw new ApiError(
      409,
      "INVALID_STATUS",
      "Ce pointage n'attend plus cette étape — rechargez avant de réessayer",
    );
  }
  if (step.key === STEP_KEYS.site) {
    throw new ApiError(422, "SITE_STEP", "La validation site a sa propre action");
  }
  if (!canActOnStep(actor, step)) {
    throw new ApiError(403, "FORBIDDEN", "Cette étape n'est pas confiée à votre rôle");
  }
  return { pointage, step };
}

export async function approveStep(actor: AuthUser, pointageId: string, stepId: string) {
  const { pointage, step } = await loadActionable(actor, pointageId, stepId);
  if (step.mode !== "UNIT") {
    throw new ApiError(422, "LOT_STEP", "Cette étape se valide par lot");
  }

  await prisma.$transaction(async (tx) => {
    const process = await loadProcess(tx, pointage.processId);
    const now = new Date();
    const context = isBranchingStep(process, step.key)
      ? routingContext(
          await tx.pointage.findUniqueOrThrow({
            where: { id: pointageId },
            select: ROUTING_SELECT,
          }),
        )
      : undefined;
    const next = stateAfterApproval(process, step.key, now, context);
    if (isBlocked(process, step.key, next)) throw blocked();
    const { count } = await tx.pointage.updateMany({
      where: {
        id: pointageId,
        status: "VALIDATED",
        currentStepId: stepId,
        ...(context ? routingGuard(context) : {}),
      },
      data: { ...stepStamp(step.key, actor.sub, now), ...next },
    });
    if (count === 0) throw alreadyHandled();
    await recordDecisions(tx, {
      process,
      stepKey: step.key,
      pointageIds: [pointageId],
      decision: "APPROVED",
      userId: actor.sub,
      at: now,
    });
  });

  return prisma.pointage.findUniqueOrThrow({ where: { id: pointageId } });
}

/**
 * Rejet par une étape ultérieure : le pointage retourne au chef d'équipe comme un rejet site et
 * recommencera au début. Impossible dès qu'il est dans un bordereau.
 */
export async function rejectStep(
  actor: AuthUser,
  pointageId: string,
  stepId: string,
  rejectionReason: string,
) {
  const reason = rejectionReason.trim();
  if (reason.length < 3) {
    throw new ApiError(
      422,
      "REJECTION_REASON_REQUIRED",
      "Le motif du rejet doit contenir au moins 3 caractères",
    );
  }
  const { pointage, step } = await loadActionable(actor, pointageId, stepId);
  if (pointage.bordereauId) {
    throw new ApiError(
      409,
      "IN_BORDEREAU",
      "Ce pointage est déjà dans un bordereau : rejet impossible",
    );
  }

  await prisma.$transaction(async (tx) => {
    const process = await loadProcess(tx, pointage.processId);
    const now = new Date();
    const { count } = await tx.pointage.updateMany({
      where: { id: pointageId, status: "VALIDATED", currentStepId: stepId, bordereauId: null },
      data: {
        status: "REJECTED",
        rejectionReason: reason,
        validatedById: actor.sub,
        validatedAt: now,
        technicalValidatedAt: null,
        technicalValidatedById: null,
        ...stateAfterRejection(process),
      },
    });
    if (count === 0) throw alreadyHandled();
    await recordDecisions(tx, {
      process,
      stepKey: step.key,
      pointageIds: [pointageId],
      decision: "REJECTED",
      userId: actor.sub,
      comment: reason,
      at: now,
    });
  });

  return prisma.pointage.findUniqueOrThrow({ where: { id: pointageId } });
}

export interface AssignedStep {
  key: string;
  label: string;
  pending: number;
}

/** Étapes ajoutées que l'utilisateur peut faire, avec ce qui l'attend à chacune. */
export async function listAssignedSteps(actor: AuthUser): Promise<AssignedStep[]> {
  const ids = await assignedStepIds(actor);
  if (ids.length === 0) return [];
  const [steps, counts] = await Promise.all([
    prisma.processStep.findMany({
      where: { id: { in: ids } },
      select: { id: true, key: true, label: true },
      orderBy: { process: { version: "desc" } },
    }),
    prisma.pointage.groupBy({
      by: ["currentStepId"],
      where: { status: "VALIDATED", currentStepId: { in: ids } },
      _count: { _all: true },
    }),
  ]);

  const byKey = new Map<string, AssignedStep>();
  for (const step of steps) {
    // Le libellé de la version la plus récente l'emporte.
    const entry = byKey.get(step.key) ?? { key: step.key, label: step.label, pending: 0 };
    entry.pending += counts.find((row) => row.currentStepId === step.id)?._count._all ?? 0;
    byKey.set(step.key, entry);
  }
  return [...byKey.values()];
}

export interface StepLot {
  weekIso: string;
  siteId: string;
  siteName: string;
  subActivityId: string;
  activityLabel: string;
  categoryLabel: string;
  unit: string;
  people: number;
  quantity: number;
  cost?: number;
  pointages: number;
  /** Parmi `pointages`, ceux qui se valident par lot. */
  byLot: number;
}

interface LotRecord {
  week_iso: string;
  site_id: string;
  site_name: string;
  sub_id: string;
  activity_label: string;
  category_label: string;
  unit_label: string;
  people: number;
  quantity: Prisma.Decimal;
  cost: Prisma.Decimal;
  pointages: number;
  by_lot: number;
}

/** Ce qui attend l'étape `key`, regroupé par semaine, site et sous-activité. */
export async function listStepLots(actor: AuthUser, key: string): Promise<StepLot[]> {
  const ids = await assignedStepIds(actor);
  const steps = ids.length
    ? await prisma.processStep.findMany({ where: { id: { in: ids }, key }, select: { id: true } })
    : [];
  if (steps.length === 0) {
    throw new ApiError(403, "FORBIDDEN", "Cette étape n'est pas confiée à votre rôle");
  }

  // La requête brute échappe à l'extension de portée : la portée est écrite ici.
  let scope = Prisma.empty;
  if (actor.scope === "SITE") {
    if (!actor.siteId) return [];
    scope = Prisma.sql`AND w."siteId" = ${actor.siteId}::uuid`;
  } else if (actor.scope === "EQUIPE") {
    if (!actor.teamId) return [];
    scope = Prisma.sql`AND w."teamId" = ${actor.teamId}::uuid`;
  }

  const rows = await prisma.$queryRaw<LotRecord[]>`
    SELECT
      to_char(p."date", 'IYYY-"W"IW') AS week_iso,
      s.id AS site_id,
      s.name AS site_name,
      a.id AS sub_id,
      a.label AS activity_label,
      c.label AS category_label,
      u.label AS unit_label,
      COUNT(DISTINCT p."workerId")::int AS people,
      SUM(p.quantity) AS quantity,
      SUM(p.amount) AS cost,
      COUNT(*)::int AS pointages,
      COUNT(*) FILTER (WHERE cs.mode = 'LOT')::int AS by_lot
    FROM "Pointage" p
    JOIN "ProcessStep" cs ON cs.id = p."currentStepId"
    JOIN "Worker" w ON w.id = p."workerId"
    JOIN "Site" s ON s.id = w."siteId"
    JOIN "ActivitySubActivity" a ON a.id = p."subActivityId"
    JOIN "ActivityCategory" c ON c.id = a."categoryId"
    JOIN "Unit" u ON u.id = a."unitId"
    WHERE p.status = 'VALIDATED'
      AND p."currentStepId" IN (${Prisma.join(steps.map((step) => Prisma.sql`${step.id}::uuid`))})
      ${scope}
    GROUP BY 1, s.id, a.id, c.label, u.label
    ORDER BY 1 DESC, s.name ASC, a.label ASC
    LIMIT 500
  `;

  return rows.map((row) => ({
    weekIso: row.week_iso,
    siteId: row.site_id,
    siteName: row.site_name,
    subActivityId: row.sub_id,
    activityLabel: row.activity_label,
    categoryLabel: row.category_label,
    unit: row.unit_label,
    people: row.people,
    quantity: Number(row.quantity),
    cost: Number(row.cost),
    pointages: row.pointages,
    byLot: row.by_lot,
  }));
}
