import { prisma } from "../../lib/prisma.js";
import { resolvePeriod } from "../../lib/period-iso.js";
import { writeAuditLog } from "../audit/audit.service.js";
import { STEP_KEYS, loadProcess, recordDecisions, stateAfterApproval } from "../process/engine.js";

export interface TechnicalValidationInput {
  weekIso: string;
  siteId?: string;
  subActivityId?: string;
}

export interface TechnicalValidationActor {
  userId: string;
  ip?: string;
  userAgent?: string;
}

export async function validateTechnical(
  input: TechnicalValidationInput,
  actor: TechnicalValidationActor,
): Promise<{ validated: number }> {
  const { dateFrom, dateTo } = resolvePeriod(input.weekIso);

  const count = await prisma.$transaction(async (tx) => {
    // Une seule version existe à ce stade. Publier une deuxième version exigera de traiter les
    // pointages version par version.
    const process = await loadProcess(tx);
    const now = new Date();
    const updated = await tx.pointage.updateMany({
      where: {
        status: "VALIDATED",
        technicalValidatedAt: null,
        date: { gte: dateFrom, lte: dateTo },
        ...(input.siteId ? { worker: { siteId: input.siteId } } : {}),
        ...(input.subActivityId ? { subActivityId: input.subActivityId } : {}),
      },
      data: {
        technicalValidatedAt: now,
        technicalValidatedById: actor.userId,
        ...stateAfterApproval(process, STEP_KEYS.technical, now),
      },
    });
    if (process && updated.count > 0) {
      // Les lignes que cette requête vient d'écrire, reconnues à leur horodatage et leur auteur.
      const rows = await tx.pointage.findMany({
        where: { technicalValidatedAt: now, technicalValidatedById: actor.userId },
        select: { id: true },
      });
      await recordDecisions(tx, {
        process,
        stepKey: STEP_KEYS.technical,
        pointageIds: rows.map((row) => row.id),
        decision: "APPROVED",
        userId: actor.userId,
        at: now,
      });
    }
    return updated.count;
  });

  await writeAuditLog({
    userId: actor.userId,
    action: "TECHNICAL_VALIDATION",
    entityType: "Pointage",
    after: { ...input, validated: count },
    ip: actor.ip,
    userAgent: actor.userAgent,
  });

  return { validated: count };
}
