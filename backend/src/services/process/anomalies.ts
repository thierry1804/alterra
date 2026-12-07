import type { AccessScope, Prisma } from "@prisma/client";
import { STEP_KEYS } from "./engine.js";
import type { GraphTransition } from "./graph.js";

/**
 * Anomalies du processus affichées avec la grille des permissions. Les droits et les comptes peuvent
 * changer après la publication, que les règles de publication ne revoient pas.
 */

export interface ActorRole {
  id: string;
  name: string;
  scope: AccessScope;
  permissions: Set<string>;
  /** Comptes actifs dont la portée désigne quelque chose. */
  accounts: Array<{ siteId: string | null; teamId: string | null }>;
}

export interface ActorStep {
  key: string;
  label: string;
  requiredPermission: string | null;
  roleIds: string[];
}

/** Rôles que le processus autorise sur une étape : par droit, ou parce qu'ils sont désignés. */
export function stepRoles<T extends ActorRole>(step: ActorStep, roles: T[]): T[] {
  const permission = step.requiredPermission;
  return roles.filter((role) =>
    permission ? role.permissions.has(permission) : step.roleIds.includes(role.id),
  );
}

/** Même rôle sur deux étapes qui se suivent, et validation site hors d'un périmètre de site. */
export function separationAnomalies(
  steps: ActorStep[],
  transitions: GraphTransition[],
  roles: ActorRole[],
): string[] {
  const byKey = new Map(steps.map((step) => [step.key, step]));
  const anomalies = new Set<string>();
  for (const { from, to } of transitions) {
    const first = from ? byKey.get(from) : undefined;
    const second = to ? byKey.get(to) : undefined;
    if (!first || !second) continue;
    const next = new Set(stepRoles(second, roles));
    for (const role of stepRoles(first, roles)) {
      if (!next.has(role)) continue;
      anomalies.add(
        `Le rôle « ${role.name} » peut faire deux étapes successives : « ${first.label} » puis « ${second.label} ».`,
      );
    }
  }
  const site = byKey.get(STEP_KEYS.site);
  for (const role of site ? stepRoles(site, roles) : []) {
    if (role.scope !== "TOUS") continue;
    anomalies.add(
      `La « ${site!.label} » est confiée au rôle « ${role.name} », dont la portée est « tous les sites ».`,
    );
  }
  return [...anomalies];
}

export interface WaitingGroup {
  version: number;
  step: ActorStep;
  siteId: string;
  siteName: string;
  teamId: string | null;
  pointages: number;
}

function canHandle(group: WaitingGroup, roles: ActorRole[]): boolean {
  return stepRoles(group.step, roles).some(
    (role) =>
      // Une étape ajoutée exige aussi de voir les pointages.
      (group.step.requiredPermission || role.permissions.has("pointage:lecture")) &&
      role.accounts.some(
        (account) =>
          role.scope === "TOUS" ||
          (role.scope === "SITE" && account.siteId === group.siteId) ||
          (role.scope === "EQUIPE" && group.teamId !== null && account.teamId === group.teamId),
      ),
  );
}

/** Pointages en attente que plus aucun compte actif ne peut traiter, par version et étape. */
export function stuckAnomalies(groups: WaitingGroup[], roles: ActorRole[]): string[] {
  const stuck = new Map<string, { group: WaitingGroup; total: number; sites: Set<string> }>();
  for (const group of groups) {
    if (canHandle(group, roles)) continue;
    const id = `${group.version}/${group.step.key}`;
    const entry = stuck.get(id) ?? { group, total: 0, sites: new Set<string>() };
    entry.total += group.pointages;
    entry.sites.add(group.siteName);
    stuck.set(id, entry);
  }
  return [...stuck.values()]
    .sort((a, b) => a.group.version - b.group.version)
    .map(({ group, total, sites }) => {
      const subject = total > 1 ? `${total} pointages attendent` : "1 pointage attend";
      const object = total > 1 ? "les" : "le";
      return `${subject} l'étape « ${group.step.label} » (version ${group.version}) et aucun compte actif ne peut ${object} traiter : ${[...sites].sort().join(", ")}.`;
    });
}

interface WaitingRow {
  step_id: string;
  site_id: string;
  site_name: string;
  team_id: string | null;
  pointages: number;
}

/**
 * Pointages en attente d'une étape, toutes versions confondues, comptés par étape, site et équipe.
 * Lecture globale, réservée à l'écran d'administration des rôles (`role:gerer`).
 */
export async function loadWaitingGroups(db: Prisma.TransactionClient): Promise<WaitingGroup[]> {
  const rows = await db.$queryRaw<WaitingRow[]>`
    SELECT
      cs.id AS step_id,
      s.id AS site_id,
      s.name AS site_name,
      w."teamId" AS team_id,
      COUNT(*)::int AS pointages
    FROM "Pointage" p
    JOIN "ProcessStep" cs ON cs.id = p."currentStepId"
    JOIN "Worker" w ON w.id = p."workerId"
    JOIN "Site" s ON s.id = w."siteId"
    WHERE (cs.key = ${STEP_KEYS.site} AND p.status IN ('PENDING', 'NEEDS_CLARIFICATION'))
       OR (cs.key <> ${STEP_KEYS.site} AND p.status = 'VALIDATED')
    GROUP BY cs.id, s.id, w."teamId"
  `;
  if (rows.length === 0) return [];
  const steps = await db.processStep.findMany({
    where: { id: { in: [...new Set(rows.map((row) => row.step_id))] } },
    include: { roles: true, process: { select: { version: true } } },
  });
  const byId = new Map(steps.map((step) => [step.id, step]));
  return rows.map((row) => {
    const step = byId.get(row.step_id)!;
    return {
      version: step.process.version,
      step: {
        key: step.key,
        label: step.label,
        requiredPermission: step.requiredPermission,
        roleIds: step.roles.map((role) => role.roleId),
      },
      siteId: row.site_id,
      siteName: row.site_name,
      teamId: row.team_id,
      pointages: row.pointages,
    };
  });
}
