import { prisma } from "../../lib/prisma.js";
import { basePrisma } from "../../lib/prisma-base.js";
import { getIsoWeekString } from "../../lib/week-iso.js";
import { ApiError } from "../../middleware/error-handler.js";
import { STEP_KEYS } from "../process/engine.js";
import { isBuiltinStep } from "../process/step-access.js";

export type HistoryEventType =
  | "ENTERED"
  | "RECEIVED"
  | "BIO_CHECK"
  | "CLARIFICATION_ASKED"
  | "CLARIFICATION_ANSWERED"
  | "CLARIFICATION_CLOSED"
  | "REJECTED"
  | "RESUBMITTED"
  | "CORRECTED"
  | "SITE_VALIDATED"
  | "TECHNICAL_VALIDATED"
  | "STEP_VALIDATED"
  | "BORDEREAU_GENERATED"
  | "BORDEREAU_RETURNED"
  | "FINANCE_VALIDATED"
  | "DG_VALIDATED"
  | "EXPORTED";

export interface HistoryEvent {
  type: HistoryEventType;
  at: Date;
  actor: { firstName: string; lastName: string } | null;
  /** Motif, question ou réponse saisi par l'auteur. */
  comment?: string;
  /** Précision calculée : résultat biométrique, étape, numéro de bordereau, champs modifiés. */
  detail?: string;
}

type Draft = Omit<HistoryEvent, "actor"> & { actorId?: string | null };

/** Instantané d'un pointage tel que conservé dans le journal d'audit. Ne jamais en sortir les montants. */
interface Snapshot {
  status?: string;
  quantity?: string | number;
  date?: string;
  subActivityId?: string;
  parcelleId?: string | null;
  photoKey?: string | null;
  rejectionReason?: string | null;
  validatedById?: string | null;
  technicalValidatedAt?: string | null;
  technicalValidatedById?: string | null;
  correctionReason?: string;
  resubmitReason?: string;
}

interface AuditRow {
  action: string;
  userId: string | null;
  before: unknown;
  after: unknown;
  createdAt: Date;
}

const BIO_LABELS: Record<string, string> = {
  OK: "Conforme",
  DOUBT: "Douteux",
  KO: "Non conforme",
  UNAVAILABLE: "Indisponible",
};

function describeChanges(
  before: Snapshot,
  after: Snapshot,
  activityLabels: Map<string, string>,
): string | undefined {
  const changes: string[] = [];
  if (Number(before.quantity) !== Number(after.quantity)) {
    changes.push(`quantité ${Number(before.quantity)} → ${Number(after.quantity)}`);
  }
  if (before.subActivityId !== after.subActivityId) {
    const label = (id?: string) => (id && activityLabels.get(id)) || "inconnue";
    changes.push(`activité ${label(before.subActivityId)} → ${label(after.subActivityId)}`);
  }
  if (before.date?.slice(0, 10) !== after.date?.slice(0, 10)) {
    changes.push(`date ${before.date?.slice(0, 10)} → ${after.date?.slice(0, 10)}`);
  }
  if (before.parcelleId !== after.parcelleId) changes.push("parcelle modifiée");
  if (before.photoKey !== after.photoKey) changes.push("photo modifiée");
  return changes.length > 0 ? changes.join(" · ") : undefined;
}

/** Traduit le journal d'audit (déclencheur PostgreSQL + actions applicatives) en étapes métier. */
function eventsFromAudit(rows: AuditRow[], activityLabels: Map<string, string>): Draft[] {
  const events: Draft[] = [];
  for (const row of rows) {
    const before = (row.before ?? {}) as Snapshot;
    const after = (row.after ?? {}) as Snapshot;
    const at = row.createdAt;

    if (row.action === "RESUBMIT" || row.action === "CORRECT") {
      const resubmitted = row.action === "RESUBMIT";
      events.push({
        type: resubmitted ? "RESUBMITTED" : "CORRECTED",
        at,
        actorId: row.userId,
        comment: resubmitted ? after.resubmitReason : after.correctionReason,
        detail: describeChanges(before, after, activityLabels),
      });
      continue;
    }
    if (row.action !== "UPDATE") continue;

    if (before.status !== after.status && after.status === "REJECTED") {
      events.push({
        type: "REJECTED",
        at,
        actorId: after.validatedById,
        comment: after.rejectionReason ?? undefined,
      });
    }
    if (before.status !== after.status && after.status === "VALIDATED") {
      events.push({ type: "SITE_VALIDATED", at, actorId: after.validatedById });
    }
    if (!before.technicalValidatedAt && after.technicalValidatedAt) {
      events.push({ type: "TECHNICAL_VALIDATED", at, actorId: after.technicalValidatedById });
    }
  }
  return events;
}

// La saisie porte l'heure du téléphone, qui peut avancer sur celle du serveur : elle reste en tête.
function rank(type: HistoryEventType): number {
  if (type === "ENTERED") return 0;
  return type === "RECEIVED" ? 1 : 2;
}

export async function getPointageHistory(id: string): Promise<{ events: HistoryEvent[] }> {
  // Lecture soumise à la portée de l'utilisateur : un pointage hors périmètre reste introuvable.
  const pointage = await prisma.pointage.findUnique({
    where: { id },
    include: {
      clarifications: true,
      bordereau: true,
      stepDecisions: { include: { step: { select: { key: true, label: true } } } },
    },
  });
  if (!pointage) throw new ApiError(404, "NOT_FOUND", "Pointage introuvable");

  const [auditRows, bioChecks] = await Promise.all([
    basePrisma.auditLog.findMany({
      where: {
        entityType: "Pointage",
        entityId: id,
        action: { in: ["UPDATE", "CORRECT", "RESUBMIT"] },
      },
      orderBy: { id: "asc" },
      select: { action: true, userId: true, before: true, after: true, createdAt: true },
    }),
    prisma.biometricCheck.findMany({
      where: { workerId: pointage.workerId, weekIso: getIsoWeekString(pointage.date) },
      orderBy: { performedAt: "asc" },
      select: { result: true, performedAt: true, performedById: true },
    }),
  ]);

  const activityIds = auditRows.flatMap((row) =>
    [row.before, row.after].flatMap(
      (snapshot) => (snapshot as Snapshot | null)?.subActivityId ?? [],
    ),
  );
  const activities = activityIds.length
    ? await prisma.activitySubActivity.findMany({
        where: { id: { in: [...new Set(activityIds)] } },
        select: { id: true, label: true },
      })
    : [];

  const events: Draft[] = [
    { type: "ENTERED", at: pointage.createdByClientAt, actorId: pointage.enteredById },
    { type: "RECEIVED", at: pointage.syncedAt },
    ...bioChecks.map((check): Draft => ({
      type: "BIO_CHECK",
      at: check.performedAt,
      actorId: check.performedById,
      detail: BIO_LABELS[check.result] ?? check.result,
    })),
    ...eventsFromAudit(auditRows, new Map(activities.map((a) => [a.id, a.label]))),
  ];

  for (const request of pointage.clarifications) {
    events.push({
      type: "CLARIFICATION_ASKED",
      at: request.createdAt,
      actorId: request.requestedById,
      comment: request.question,
    });
    if (request.answeredAt) {
      events.push({
        type: "CLARIFICATION_ANSWERED",
        at: request.answeredAt,
        actorId: request.answeredById,
        comment: request.answerText ?? undefined,
      });
    }
    if (request.resolvedAt) events.push({ type: "CLARIFICATION_CLOSED", at: request.resolvedAt });
  }

  // Données antérieures au journal d'audit : l'état courant reste affiché à partir du pointage.
  const has = (type: HistoryEventType) => events.some((event) => event.type === type);
  if (pointage.validatedAt && pointage.status === "VALIDATED" && !has("SITE_VALIDATED")) {
    events.push({
      type: "SITE_VALIDATED",
      at: pointage.validatedAt,
      actorId: pointage.validatedById,
    });
  }
  if (pointage.validatedAt && pointage.status === "REJECTED" && !has("REJECTED")) {
    events.push({
      type: "REJECTED",
      at: pointage.validatedAt,
      actorId: pointage.validatedById,
      comment: pointage.rejectionReason ?? undefined,
    });
  }
  if (pointage.technicalValidatedAt && !has("TECHNICAL_VALIDATED")) {
    events.push({
      type: "TECHNICAL_VALIDATED",
      at: pointage.technicalValidatedAt,
      actorId: pointage.technicalValidatedById,
    });
  }

  // Les étapes ajoutées ne laissent pas de champ sur le pointage : leurs approbations viennent des
  // décisions. Site et technique sont déjà lues ci-dessus.
  const decisions = pointage.stepDecisions ?? [];
  for (const decision of decisions) {
    if (decision.decision !== "APPROVED" || isBuiltinStep(decision.step.key)) continue;
    events.push({
      type: "STEP_VALIDATED",
      at: decision.decidedAt,
      actorId: decision.userId,
      detail: decision.step.label,
    });
  }
  // Un rejet venu d'après la validation site précise l'étape qui l'a prononcé.
  for (const decision of decisions) {
    if (decision.decision !== "REJECTED" || decision.step.key === STEP_KEYS.site) continue;
    const rejection = events.find(
      (event) =>
        event.type === "REJECTED" &&
        !event.detail &&
        event.actorId === decision.userId &&
        Math.abs(event.at.getTime() - decision.decidedAt.getTime()) < 60_000,
    );
    if (rejection) rejection.detail = decision.step.label;
  }

  const slip = pointage.bordereau;
  if (slip) {
    const detail = `Bordereau n° ${slip.number} (${slip.periodIso})`;
    const step = (
      type: HistoryEventType,
      at: Date | null,
      actorId: string | null,
      comment?: string,
    ) => {
      if (at) events.push({ type, at, actorId, detail, comment });
    };
    step("BORDEREAU_GENERATED", slip.createdAt, slip.createdById);
    step("BORDEREAU_RETURNED", slip.returnedAt, slip.returnedById, slip.returnReason ?? undefined);
    step("FINANCE_VALIDATED", slip.financeValidatedAt, slip.financeValidatedById);
    step("DG_VALIDATED", slip.dgValidatedAt, slip.dgValidatedById);
    step("EXPORTED", slip.exportedAt, slip.exportedById);
  }

  // Client sans portée : un validateur d'un autre site doit rester nommé. Seuls les noms sortent.
  const actorIds = [...new Set(events.flatMap((event) => event.actorId ?? []))];
  const users = await basePrisma.user.findMany({
    where: { id: { in: actorIds } },
    select: { id: true, firstName: true, lastName: true },
  });
  const names = new Map(users.map(({ id: userId, ...name }) => [userId, name]));

  return {
    events: events
      .sort((a, b) => rank(a.type) - rank(b.type) || a.at.getTime() - b.at.getTime())
      .map(({ actorId, ...event }) => ({
        ...event,
        actor: (actorId && names.get(actorId)) || null,
      })),
  };
}
