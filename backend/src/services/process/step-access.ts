import type { Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import { can } from "../../middleware/rbac.js";
import type { AuthUser } from "../access/auth-user.js";
import type { PermissionKey } from "../access/permissions.catalog.js";
import { STEP_KEYS } from "./engine.js";

/** Étapes historiques : leur définition (droit, libellé) est fixée par le code. */
export const BUILTIN_STEPS = {
  [STEP_KEYS.site]: { label: "Validation site", permission: "pointage:valider_site" },
  [STEP_KEYS.technical]: {
    label: "Validation technique",
    permission: "pointage:valider_technique",
  },
} as const satisfies Record<string, { label: string; permission: PermissionKey }>;

export function isBuiltinStep(key: string): key is keyof typeof BUILTIN_STEPS {
  return Object.prototype.hasOwnProperty.call(BUILTIN_STEPS, key);
}

/** Pointages qui attendent l'étape `key`, toutes versions du processus confondues. */
export function awaitingStep(key: string): Prisma.PointageWhereInput {
  // La première étape n'est pas faite tant que le pointage est en attente ; ensuite il est validé.
  return {
    status: key === STEP_KEYS.site ? "PENDING" : "VALIDATED",
    currentStep: { key },
  };
}

export interface StepActors {
  requiredPermission: string | null;
  roles: Array<{ roleId: string }>;
}

/** Un droit du catalogue (étapes historiques), ou un des rôles désignés (étapes ajoutées). */
export function canActOnStep(user: AuthUser, step: StepActors): boolean {
  if (step.requiredPermission) return can(user, step.requiredPermission as PermissionKey);
  return can(user, "pointage:lecture") && step.roles.some((role) => role.roleId === user.roleId);
}

/**
 * Étapes ajoutées confiées au rôle de l'utilisateur, dans les versions encore en service : la version
 * publiée et celles que suivent des pointages non terminés.
 */
export async function assignedStepIds(user: AuthUser): Promise<string[]> {
  if (!can(user, "pointage:lecture")) return [];
  const steps = await prisma.processStep.findMany({
    where: {
      requiredPermission: null,
      roles: { some: { roleId: user.roleId } },
      process: {
        OR: [{ status: "PUBLISHED" }, { pointages: { some: { currentStepId: { not: null } } } }],
      },
    },
    select: { id: true },
  });
  return steps.map((step) => step.id);
}
