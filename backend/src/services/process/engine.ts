import type { StepDecisionType } from "@prisma/client";
import type { AppPrisma } from "../../lib/prisma.js";

/**
 * Moteur du processus de validation des pointages. Les services de saisie, validation, rejet et
 * correction lui demandent l'état à écrire avec leur propre modification (même requête), puis lui
 * font enregistrer la décision dans la même transaction.
 *
 * Premier lot : `status`, `validatedAt` et `technicalValidatedAt` restent la référence des écrans et
 * du paiement. Sans processus publié, le moteur ne change rien.
 */

export const STEP_KEYS = { site: "SITE", technical: "TECHNICAL" } as const;

export interface ProcessDefinition {
  id: string;
  steps: Array<{ id: string; key: string }>;
  transitions: Array<{ fromStepId: string | null; toStepId: string | null }>;
}

type Db = Pick<AppPrisma, "validationProcess">;
type DecisionDb = Pick<AppPrisma, "pointageStepDecision">;

/** La version suivie par le pointage, ou la version publiée s'il n'en a pas encore. */
export async function loadProcess(
  db: Db,
  processId?: string | null,
): Promise<ProcessDefinition | null> {
  const process = await db.validationProcess.findFirst({
    where: processId ? { id: processId } : { status: "PUBLISHED" },
    select: {
      id: true,
      steps: { select: { id: true, key: true } },
      transitions: { select: { fromStepId: true, toStepId: true } },
    },
  });
  return process ?? null;
}

function stepAfter(process: ProcessDefinition, fromStepId: string | null): string | null {
  const transition = process.transitions.find((entry) => entry.fromStepId === fromStepId);
  return transition?.toStepId ?? null;
}

export function findStep(process: ProcessDefinition | null, key: string) {
  return process?.steps.find((step) => step.key === key) ?? null;
}

/** Saisie, correction ou renvoi : retour à la première étape. */
export function initialState(process: ProcessDefinition | null) {
  if (!process) return {};
  return {
    processId: process.id,
    currentStepId: stepAfter(process, null),
    processCompletedAt: null,
  };
}

/** Étape approuvée : on passe à la suivante, ou le processus se termine. */
export function stateAfterApproval(process: ProcessDefinition | null, key: string, at: Date) {
  const step = findStep(process, key);
  if (!process || !step) return {};
  const next = stepAfter(process, step.id);
  return {
    processId: process.id,
    currentStepId: next,
    processCompletedAt: next ? null : at,
  };
}

export function stateAfterRejection(process: ProcessDefinition | null) {
  if (!process) return {};
  return { processId: process.id, currentStepId: null, processCompletedAt: null };
}

export async function recordDecisions(
  db: DecisionDb,
  input: {
    process: ProcessDefinition | null;
    stepKey: string;
    pointageIds: string[];
    decision: StepDecisionType;
    userId: string;
    comment?: string;
    at: Date;
  },
): Promise<void> {
  const step = findStep(input.process, input.stepKey);
  if (!step || input.pointageIds.length === 0) return;
  await db.pointageStepDecision.createMany({
    data: input.pointageIds.map((pointageId) => ({
      pointageId,
      stepId: step.id,
      decision: input.decision,
      userId: input.userId,
      comment: input.comment,
      decidedAt: input.at,
    })),
  });
}
