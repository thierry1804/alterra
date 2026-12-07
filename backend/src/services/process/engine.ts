import type { StepDecisionType } from "@prisma/client";
import type { AppPrisma } from "../../lib/prisma.js";

/**
 * Moteur du processus de validation des pointages. Les services de saisie, validation, rejet et
 * correction lui demandent l'état à écrire avec leur propre modification (même requête), puis lui
 * font enregistrer la décision dans la même transaction.
 *
 * `processCompletedAt` décide de l'éligibilité au paiement : il n'est écrit que lorsqu'un lien
 * explicite mène à la fin. Sans processus publié, le moteur ne change rien (rien n'est payable).
 */

export const STEP_KEYS = { site: "SITE", technical: "TECHNICAL" } as const;

export interface ProcessDefinition {
  id: string;
  steps: Array<{ id: string; key: string }>;
  transitions: Array<{
    fromStepId: string | null;
    toStepId: string | null;
    siteId?: string | null;
    categoryId?: string | null;
    position?: number;
  }>;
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
      transitions: {
        select: {
          fromStepId: true,
          toStepId: true,
          siteId: true,
          categoryId: true,
          position: true,
        },
      },
    },
  });
  return process ?? null;
}

/** Ce qui décide d'une branche : le site du travailleur et la catégorie de la sous-activité. */
export interface RoutingContext {
  siteId?: string | null;
  categoryId?: string | null;
}

export const ROUTING_SELECT = {
  worker: { select: { siteId: true } },
  subActivity: { select: { categoryId: true } },
} as const;

export function routingContext(row: {
  worker?: { siteId: string | null } | null;
  subActivity?: { categoryId: string | null } | null;
}): RoutingContext {
  return { siteId: row.worker?.siteId, categoryId: row.subActivity?.categoryId };
}

/**
 * Condition à répéter dans l'écriture d'une étape à embranchements : si le site ou l'activité a
 * changé depuis la lecture, rien n'est écrit.
 */
export function routingGuard(context: RoutingContext) {
  return {
    worker: { siteId: context.siteId ?? undefined },
    subActivity: { categoryId: context.categoryId ?? undefined },
  };
}

type Transition = ProcessDefinition["transitions"][number];

function isConditional(entry: Transition): boolean {
  return Boolean(entry.siteId || entry.categoryId);
}

/**
 * Lien suivi en quittant une étape (`null` : le départ) : le premier, dans l'ordre, dont la condition
 * correspond au pointage. Rien n'est suivi si la définition est incohérente (pas exactement un lien
 * sans condition, arrivée inconnue) ou si le pointage ne permet pas d'évaluer les conditions.
 */
function transitionFrom(
  process: ProcessDefinition,
  fromStepId: string | null,
  context: RoutingContext = {},
) {
  const links = process.transitions
    .filter((entry) => entry.fromStepId === fromStepId)
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  if (links.filter((entry) => !isConditional(entry)).length !== 1) return undefined;
  if (links.some(isConditional) && !(context.siteId && context.categoryId)) return undefined;

  const link = links.find(
    (entry) =>
      (!entry.siteId || entry.siteId === context.siteId) &&
      (!entry.categoryId || entry.categoryId === context.categoryId),
  );
  const target = link?.toStepId;
  if (target && (target === fromStepId || !process.steps.some((step) => step.id === target))) {
    return undefined;
  }
  return link;
}

export function findStep(process: ProcessDefinition | null, key: string) {
  return process?.steps.find((step) => step.key === key) ?? null;
}

/** L'étape `key` a-t-elle des suites qui dépendent du pointage ? */
export function isBranchingStep(process: ProcessDefinition | null, key: string): boolean {
  const step = findStep(process, key);
  return Boolean(
    step &&
    process?.transitions.some((entry) => entry.fromStepId === step.id && isConditional(entry)),
  );
}

/** Aucune suite ne peut être déterminée : le pointage doit rester sur son étape. */
export function isBlocked(
  process: ProcessDefinition | null,
  key: string,
  next: { currentStepId?: string | null },
): boolean {
  const step = findStep(process, key);
  return Boolean(step) && next.currentStepId === step?.id;
}

/** Saisie, correction ou renvoi : retour à la première étape. */
export function initialState(process: ProcessDefinition | null) {
  if (!process) return {};
  return {
    processId: process.id,
    currentStepId: transitionFrom(process, null)?.toStepId ?? null,
    processCompletedAt: null,
  };
}

/**
 * Étape approuvée : on passe à la suivante, ou le processus se termine. `context` est nécessaire
 * dès que l'étape a des embranchements.
 */
export function stateAfterApproval(
  process: ProcessDefinition | null,
  key: string,
  at: Date,
  context?: RoutingContext,
) {
  const step = findStep(process, key);
  if (!process || !step) return {};
  const transition = transitionFrom(process, step.id, context);
  // Processus incomplet : on reste sur l'étape plutôt que de rendre le pointage payable.
  if (!transition)
    return { processId: process.id, currentStepId: step.id, processCompletedAt: null };
  return {
    processId: process.id,
    currentStepId: transition.toStepId,
    processCompletedAt: transition.toStepId ? null : at,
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
