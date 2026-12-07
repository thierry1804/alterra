import { prisma } from "../../lib/prisma.js";
import type { AuthUser } from "../access/auth-user.js";
import { can } from "../../middleware/rbac.js";
import { STEP_KEYS } from "../process/engine.js";
import { assignedStepIds, awaitingStep } from "../process/step-access.js";

export interface NavCounts {
  pointages: number;
  technical: number;
  payments: number;
  bordereaux: number;
  export: number;
  /** Pointages à une étape ajoutée confiée au rôle de l'utilisateur. */
  steps: number;
  /** Faux : le rôle n'a aucune étape ajoutée, le menu « Autres validations » reste masqué. */
  hasSteps: boolean;
  /** Des rapports personnalisés, les siens ou partagés avec son rôle. */
  hasReports: boolean;
}

const NOTHING: NavCounts = {
  pointages: 0,
  technical: 0,
  payments: 0,
  bordereaux: 0,
  export: 0,
  steps: 0,
  hasSteps: false,
  hasReports: false,
};

/**
 * Ce qui attend un geste de cet utilisateur. Chaque compteur n'est calculé que si son rôle permet de
 * le traiter : la route est ouverte à tout compte connecté, sans exiger l'accès au tableau de bord.
 */
export async function getNavCounts(user: AuthUser, requestedSiteId?: string): Promise<NavCounts> {
  const hasReports =
    (await prisma.customReport.count({
      where: { OR: [{ ownerId: user.sub }, { shares: { some: { roleId: user.roleId } } }] },
    })) > 0;
  // Un compte limité à un site ou à une équipe ne choisit pas son site.
  if (user.scope !== "TOUS" && !user.siteId) return { ...NOTHING, hasReports };
  const siteId = user.scope === "TOUS" ? requestedSiteId : user.siteId!;
  // La portée d'équipe est ajoutée par l'extension RLS sur les pointages et les paiements.
  const bySite = siteId ? { worker: { siteId } } : {};
  const slipSite = siteId ? { siteId } : {};
  const countWhen = (allowed: boolean, query: () => PromiseLike<number>) => (allowed ? query() : 0);

  const [pointages, technical, payments, finance, dg, toExport] = await Promise.all([
    countWhen(can(user, "pointage:valider_site") || can(user, "pointage:correction"), () =>
      prisma.pointage.count({ where: { status: "PENDING", ...bySite } }),
    ),
    countWhen(can(user, "pointage:valider_technique"), () =>
      prisma.pointage.count({
        where: { ...awaitingStep(STEP_KEYS.technical), ...bySite },
      }),
    ),
    countWhen(can(user, "paiement:lecture"), () =>
      prisma.payment.count({
        where: { status: "PENDING", bordereauRef: { status: "DG_VALIDATED" }, ...bySite },
      }),
    ),
    countWhen(can(user, "bordereau:valider_finance"), () =>
      prisma.bordereau.count({ where: { status: "GENERATED", ...slipSite } }),
    ),
    // La seconde validation ne peut pas être faite par l'auteur de la première.
    countWhen(can(user, "bordereau:valider_dg"), () =>
      prisma.bordereau.count({
        where: {
          status: "FINANCE_VALIDATED",
          financeValidatedById: { not: user.sub },
          ...slipSite,
        },
      }),
    ),
    countWhen(can(user, "paiement:export"), () =>
      prisma.bordereau.count({ where: { status: "DG_VALIDATED", ...slipSite } }),
    ),
  ]);

  const assigned = await assignedStepIds(user);
  const steps = assigned.length
    ? await prisma.pointage.count({
        where: { status: "VALIDATED", currentStepId: { in: assigned }, ...bySite },
      })
    : 0;

  return {
    pointages,
    technical,
    payments,
    bordereaux: finance + dg,
    export: toExport,
    steps,
    hasSteps: assigned.length > 0,
    hasReports,
  };
}
