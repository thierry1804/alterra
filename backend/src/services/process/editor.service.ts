import { randomUUID } from "node:crypto";
import { Prisma, type ProcessStepMode } from "@prisma/client";
import { basePrisma } from "../../lib/prisma.js";
import { ApiError } from "../../middleware/error-handler.js";
import { SYSTEM_ROLE_IDS } from "../access/system-roles.js";
import { writeAuditLog } from "../audit/audit.service.js";
import { CHAIN_ACTIONS, applyActors, type ActorRow, type ChainActionKey } from "./actors.js";
import { loadWaitingGroups, separationAnomalies, stepRoles, stuckAnomalies } from "./anomalies.js";
import { STEP_KEYS } from "./engine.js";
import {
  checkGraph,
  isOnEveryPath,
  orderSteps,
  stepsReachableFromSite,
  type GraphTransition,
} from "./graph.js";
import { BUILTIN_STEPS, isBuiltinStep } from "./step-access.js";

/** Édition et publication du processus (réservées à `role:gerer`). */

type Db = Prisma.TransactionClient;

export interface DraftStepInput {
  key: string;
  label: string;
  mode: ProcessStepMode;
  roleIds: string[];
}

export interface DraftInput {
  steps: DraftStepInput[];
  transitions: GraphTransition[];
  actions: Array<{ key: ChainActionKey; roleIds: string[] }>;
}

export interface EditorActor {
  userId: string;
  roleId: string;
  holds: (permission: string) => boolean;
  ip?: string;
  userAgent?: string;
}

const DEFINITION_INCLUDE = {
  steps: { include: { roles: true } },
  transitions: { orderBy: { position: "asc" } },
  actors: true,
} satisfies Prisma.ValidationProcessInclude;

type ProcessRow = Prisma.ValidationProcessGetPayload<{ include: typeof DEFINITION_INCLUDE }>;

/**
 * Étapes rendues dans l'ordre des chemins, les liens désignant les étapes par clé. `roles` donne les
 * droits des groupes, repris tant que la version ne désigne pas d'acteurs.
 */
function serialize(process: ProcessRow, roles: RoleFacts) {
  const actors = process.actors ?? [];
  const holders = (permission: string) =>
    actors.length > 0
      ? actors.filter((actor) => actor.permissionKey === permission).map((actor) => actor.roleId)
      : roles.filter((role) => role.permissions.has(permission)).map((role) => role.id);
  const keyOf = new Map(process.steps.map((step) => [step.id, step.key]));
  const transitions = process.transitions.map((entry) => ({
    from: entry.fromStepId ? (keyOf.get(entry.fromStepId) ?? null) : null,
    to: entry.toStepId ? (keyOf.get(entry.toStepId) ?? null) : null,
    siteId: entry.siteId,
    categoryId: entry.categoryId,
  }));
  const order = orderSteps(transitions);
  const rank = (key: string) => (order.includes(key) ? order.indexOf(key) : order.length);

  return {
    id: process.id,
    version: process.version,
    status: process.status,
    publishedAt: process.publishedAt,
    steps: [...process.steps]
      .sort((a, b) => rank(a.key) - rank(b.key))
      .map((step) => ({
        key: step.key,
        label: step.label,
        mode: step.mode,
        requiredPermission: step.requiredPermission,
        roleIds: step.requiredPermission
          ? holders(step.requiredPermission)
          : step.roles.map((role) => role.roleId),
      })),
    transitions,
    actions: CHAIN_ACTIONS.map((action) => ({
      key: action.key,
      label: action.label,
      decides: action.decides,
      roleIds: holders(action.permission),
    })),
  };
}

export type ProcessView = ReturnType<typeof serialize>;

function findByStatus(db: Db, status: "PUBLISHED" | "DRAFT") {
  return db.validationProcess.findFirst({ where: { status }, include: DEFINITION_INCLUDE });
}

async function rolesWithPermissions(db: Db) {
  const roles = await db.accessRole.findMany({
    include: {
      groups: { include: { group: { include: { permissions: true } } } },
    },
    orderBy: { name: "asc" },
  });
  // Un compte n'agit que si sa portée désigne quelque chose.
  const users = await db.user.findMany({
    where: {
      active: true,
      deletedAt: null,
      OR: [
        { accessRole: { scope: "TOUS" } },
        { accessRole: { scope: "SITE" }, siteId: { not: null } },
        { accessRole: { scope: "EQUIPE" }, teamId: { not: null } },
      ],
    },
    select: {
      accessRoleId: true,
      siteId: true,
      teamId: true,
      team: { select: { siteId: true } },
    },
  });
  return roles.map((role) => {
    const accounts = users.filter((user) => user.accessRoleId === role.id);
    return {
      id: role.id,
      name: role.name,
      scope: role.scope,
      accounts,
      permissions: new Set(
        role.groups.flatMap((link) => link.group.permissions.map((entry) => entry.permissionKey)),
      ),
      activeUsers: accounts.length,
      allSites: role.scope === "TOUS" && accounts.length > 0,
      /** Sites des comptes de portée limitée (un chef d'équipe compte pour le site de son équipe). */
      siteIds: new Set(
        accounts.map((user) => (role.scope === "SITE" ? user.siteId : user.team?.siteId)),
      ),
    };
  });
}

/** Référentiels utilisés par les conditions. */
async function conditionChoices(db: Db) {
  const sites = await db.site.findMany({
    select: {
      id: true,
      name: true,
      active: true,
      // Un seul travailleur suffit à savoir que le site produit des pointages.
      workers: { where: { status: "ACTIVE", deletedAt: null }, select: { id: true }, take: 1 },
    },
    orderBy: { name: "asc" },
  });
  const categories = await db.activityCategory.findMany({
    select: { id: true, label: true, active: true },
    orderBy: { label: "asc" },
  });
  return {
    sites: sites.map(({ workers, ...site }) => ({
      ...site,
      working: site.active && workers.length > 0,
    })),
    categories,
  };
}

type SiteFacts = Awaited<ReturnType<typeof conditionChoices>>["sites"];

type RoleFacts = Awaited<ReturnType<typeof rolesWithPermissions>>;

/** Les rôles tels qu'ils seraient avec ces acteurs. */
function withActors(roles: RoleFacts, actors: readonly ActorRow[]): RoleFacts {
  return roles.map((role) => ({
    ...role,
    permissions: applyActors(role.permissions, role.id, actors),
  }));
}

/** Acteurs qu'écrirait la publication de cette version. */
function actorRows(view: ProcessView, technical: string[]): ActorRow[] {
  const rows = (permissionKey: string, roleIds: string[]) =>
    [...new Set(roleIds)].map((roleId) => ({ permissionKey, roleId }));
  const step = (key: string) => view.steps.find((entry) => entry.key === key)?.roleIds;
  return [
    ...rows(BUILTIN_STEPS[STEP_KEYS.site].permission, step(STEP_KEYS.site) ?? []),
    // Étape retirée : les mêmes personnes finissent les pointages des versions précédentes.
    ...rows(BUILTIN_STEPS[STEP_KEYS.technical].permission, step(STEP_KEYS.technical) ?? technical),
    ...view.actions.flatMap((action) =>
      rows(CHAIN_ACTIONS.find((entry) => entry.key === action.key)!.permission, action.roleIds),
    ),
  ];
}

/** Toutes les raisons qui empêchent de publier ce processus (vide : publiable). */
function publicationProblems(process: ProcessView, roles: RoleFacts, sites: SiteFacts): string[] {
  return [
    ...checkGraph(process.steps, process.transitions),
    ...actorProblems(process, roles, sites),
    ...chainProblems(process, roles),
  ];
}

/** Saisie, bordereau et export : quelqu'un pour les faire, et qui voit ce sur quoi il agit. */
function chainProblems(process: ProcessView, roles: RoleFacts): string[] {
  return process.actions.flatMap((action) => {
    const { reads } = CHAIN_ACTIONS.find((entry) => entry.key === action.key)!;
    const named = roles.filter((role) => action.roleIds.includes(role.id));
    const blind = named
      .filter((role) => !role.permissions.has(reads))
      .map(
        (role) =>
          `Le rôle « ${role.name} » (${action.label}) n'a pas le droit de voir ${reads.startsWith("pointage") ? "les pointages" : "les bordereaux"}.`,
      );
    const capable = named.some((role) => role.activeUsers > 0 && role.permissions.has(reads));
    return capable ? blind : [...blind, `Aucun compte actif ne peut faire « ${action.label} ».`];
  });
}

/** Étapes que personne ne peut faire, ou confiées à un rôle qui ne voit pas les pointages. */
function actorProblems(process: ProcessView, roles: RoleFacts, sites: SiteFacts): string[] {
  const problems: string[] = [];

  // Avec une condition de site, une étape de branche doit avoir quelqu'un pour chaque site qui peut
  // y arriver : les comptes d'un autre site ne voient pas ses pointages.
  const named = new Set(process.transitions.flatMap((entry) => entry.siteId ?? []));
  const routed =
    named.size === 0
      ? []
      : sites
          .filter((site) => site.working || named.has(site.id))
          .map((site) => ({
            ...site,
            reach: stepsReachableFromSite(process.transitions, site.id),
          }));

  for (const step of process.steps) {
    const name = `« ${step.label} »`;
    const actors = stepRoles(step, roles);

    {
      for (const role of actors) {
        if (!role.permissions.has("pointage:lecture")) {
          problems.push(
            `Le rôle « ${role.name} » (étape ${name}) n'a pas le droit de voir les pointages.`,
          );
        }
      }
    }
    const capable = actors.filter(
      (role) => role.activeUsers > 0 && role.permissions.has("pointage:lecture"),
    );
    if (capable.length === 0) {
      problems.push(`Aucun compte actif ne peut faire l'étape ${name}.`);
      continue;
    }
    if (capable.some((role) => role.allSites) || isOnEveryPath(process.transitions, step.key)) {
      continue;
    }
    const uncovered = routed.filter(
      (site) => site.reach.has(step.key) && !capable.some((role) => role.siteIds.has(site.id)),
    );
    if (uncovered.length > 0) {
      problems.push(
        `Aucun compte actif ne peut faire l'étape ${name} pour : ${uncovered.map((site) => site.name).join(", ")}.`,
      );
    }
  }
  return problems;
}

export async function getProcessOverview() {
  return basePrisma.$transaction(async (tx) => {
    const [published, draft, base] = [
      await findByStatus(tx, "PUBLISHED"),
      await findByStatus(tx, "DRAFT"),
      await rolesWithPermissions(tx),
    ];
    const publishedView = published ? serialize(published, base) : null;
    const draftView = draft ? serialize(draft, base) : null;
    // Droits réellement en vigueur : ceux de la version publiée.
    const roles = withActors(base, published?.actors ?? []);
    const { sites, categories } = await conditionChoices(tx);
    // Ce qui ne va pas avec les droits et les comptes d'aujourd'hui : pointages bloqués d'abord.
    const anomalies = [
      ...stuckAnomalies(await loadWaitingGroups(tx), roles),
      ...(publishedView
        ? [
            ...actorProblems(publishedView, roles, sites),
            ...chainProblems(publishedView, roles),
            ...separationAnomalies(publishedView.steps, publishedView.transitions, roles),
          ]
        : []),
    ];
    const technical = holdersOf(roles, BUILTIN_STEPS[STEP_KEYS.technical].permission);
    return {
      published: publishedView,
      anomalies,
      draft: draftView,
      problems: draftView
        ? publicationProblems(draftView, withActors(base, actorRows(draftView, technical)), sites)
        : [],
      sites: sites.map(({ id, name, active }) => ({ id, name, active })),
      categories,
      roles: roles.map((role) => ({
        id: role.id,
        name: role.name,
        activeUsers: role.activeUsers,
        canRead: role.permissions.has("pointage:lecture"),
        canReadBordereaux: role.permissions.has("bordereau:lecture"),
      })),
    };
  });
}

function holdersOf(roles: RoleFacts, permission: string): string[] {
  return roles.filter((role) => role.permissions.has(permission)).map((role) => role.id);
}

/** Écrit les étapes et liens du brouillon. Les étapes historiques gardent la définition du code. */
async function writeDefinition(db: Db, processId: string, input: DraftInput, technical: string[]) {
  const keys = input.steps.map((step) => step.key);
  if (new Set(keys).size !== keys.length) {
    throw new ApiError(422, "DUPLICATE_STEP", "Deux étapes portent la même clé");
  }
  if (!keys.includes(STEP_KEYS.site)) {
    throw new ApiError(422, "SITE_STEP_LOCKED", "La validation site ne peut pas être retirée");
  }
  const known = (key: string | null) => key === null || keys.includes(key);
  if (input.transitions.some((entry) => !known(entry.from) || !known(entry.to))) {
    throw new ApiError(422, "UNKNOWN_STEP", "Un lien désigne une étape absente");
  }

  const roleIds = [
    ...new Set([
      ...input.steps.flatMap((step) => step.roleIds),
      ...input.actions.flatMap((action) => action.roleIds),
    ]),
  ];
  if (roleIds.length > 0) {
    const found = await db.accessRole.count({ where: { id: { in: roleIds } } });
    if (found !== roleIds.length) throw new ApiError(422, "ROLE_NOT_FOUND", "Rôle introuvable");
  }

  const siteIds = [...new Set(input.transitions.flatMap((entry) => entry.siteId ?? []))];
  const categoryIds = [...new Set(input.transitions.flatMap((entry) => entry.categoryId ?? []))];
  if (
    (siteIds.length > 0 &&
      (await db.site.count({ where: { id: { in: siteIds } } })) !== siteIds.length) ||
    (categoryIds.length > 0 &&
      (await db.activityCategory.count({ where: { id: { in: categoryIds } } })) !==
        categoryIds.length)
  ) {
    throw new ApiError(
      422,
      "CONDITION_NOT_FOUND",
      "Site ou activité introuvable dans une condition",
    );
  }

  await db.processTransition.deleteMany({ where: { processId } });
  await db.processStep.deleteMany({ where: { processId } });

  const ids = new Map<string, string>();
  for (const step of input.steps) {
    const id = randomUUID();
    ids.set(step.key, id);
    const builtin = isBuiltinStep(step.key) ? BUILTIN_STEPS[step.key] : null;
    const isSite = step.key === STEP_KEYS.site;
    await db.processStep.create({
      data: {
        id,
        processId,
        key: step.key,
        label: builtin?.label ?? step.label.trim(),
        requiredPermission: builtin?.permission ?? null,
        mode: isSite ? "UNIT" : step.mode,
        requiresBio: isSite,
        onPwa: isSite,
        roles: builtin
          ? undefined
          : { create: [...new Set(step.roleIds)].map((roleId) => ({ roleId })) },
      },
    });
  }
  await db.processActor.deleteMany({ where: { processId } });
  const actors = actorRows(
    {
      steps: input.steps,
      actions: input.actions,
    } as ProcessView,
    technical,
  );
  if (actors.length > 0) {
    await db.processActor.createMany({ data: actors.map((actor) => ({ processId, ...actor })) });
  }
  await db.processTransition.createMany({
    data: input.transitions.map((entry, position) => ({
      processId,
      fromStepId: entry.from ? ids.get(entry.from)! : null,
      toStepId: entry.to ? ids.get(entry.to)! : null,
      siteId: entry.siteId ?? null,
      categoryId: entry.categoryId ?? null,
      position,
    })),
  });
}

function conflict(): ApiError {
  return new ApiError(
    409,
    "DRAFT_CHANGED",
    "Le brouillon a changé entre-temps : rechargez la page",
  );
}

function noDraft(): ApiError {
  return new ApiError(404, "NO_DRAFT", "Aucun brouillon en cours");
}

/** Brouillon copié de la version publiée ; renvoie celui en cours s'il existe. */
export async function createDraft(): Promise<void> {
  try {
    await basePrisma.$transaction(async (tx) => {
      if (await findByStatus(tx, "DRAFT")) return;
      const published = await findByStatus(tx, "PUBLISHED");
      if (!published) throw new ApiError(409, "NO_PROCESS", "Aucun processus publié à copier");
      const { _max } = await tx.validationProcess.aggregate({ _max: { version: true } });
      const draft = await tx.validationProcess.create({
        data: { version: (_max.version ?? 0) + 1, status: "DRAFT" },
      });
      const base = await rolesWithPermissions(tx);
      const effective = withActors(base, published.actors ?? []);
      await writeDefinition(
        tx,
        draft.id,
        serialize(published, base),
        holdersOf(effective, BUILTIN_STEPS[STEP_KEYS.technical].permission),
      );
    });
  } catch (err) {
    // Création simultanée par un autre administrateur : son brouillon fait l'affaire.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") return;
    throw err;
  }
}

export async function saveDraft(input: DraftInput): Promise<void> {
  await basePrisma.$transaction(async (tx) => {
    const draft = await findByStatus(tx, "DRAFT");
    if (!draft) throw noDraft();
    // La validation technique retirée garde ses acteurs précédents.
    const previous = (draft.actors ?? [])
      .filter((a) => a.permissionKey === BUILTIN_STEPS[STEP_KEYS.technical].permission)
      .map((a) => a.roleId);
    await writeDefinition(tx, draft.id, input, previous);
  });
}

export async function discardDraft(): Promise<void> {
  const { count } = await basePrisma.validationProcess.deleteMany({ where: { status: "DRAFT" } });
  if (count === 0) throw noDraft();
}

/**
 * Publie le brouillon : il vaut pour les pointages saisis à partir de maintenant, les autres gardent
 * leur version. `draftId` désigne le brouillon que l'administrateur a sous les yeux.
 */
export async function publishDraft(draftId: string, actor: EditorActor): Promise<void> {
  const { before, after } = await basePrisma.$transaction(async (tx) => {
    const draft = await findByStatus(tx, "DRAFT");
    if (!draft || draft.id !== draftId) throw conflict();
    const base = await rolesWithPermissions(tx);
    const published = await findByStatus(tx, "PUBLISHED");
    const view = serialize(draft, base);
    const rows = draft.actors ?? [];
    // Désigner un acteur revient à lui donner un droit : hors Administrateur, on ne donne que les
    // siens, comme dans la grille des permissions.
    if (actor.roleId !== SYSTEM_ROLE_IDS.ADMIN) {
      const effective = withActors(base, published?.actors ?? []);
      const granted = rows.filter(
        (row) =>
          !effective.some(
            (role) => role.id === row.roleId && role.permissions.has(row.permissionKey),
          ) && !actor.holds(row.permissionKey),
      );
      if (granted.length > 0) {
        throw new ApiError(
          403,
          "ESCALATION",
          "Vous ne pouvez pas désigner un acteur pour une action que vous n'avez pas le droit de faire",
        );
      }
    }
    const { sites } = await conditionChoices(tx);
    const problems = publicationProblems(view, withActors(base, rows), sites);
    if (problems.length > 0) {
      throw new ApiError(422, "PROCESS_INVALID", problems.join(" "), { problems });
    }
    if (published) {
      await tx.validationProcess.update({
        where: { id: published.id },
        data: { status: "ARCHIVED" },
      });
    }
    const { count } = await tx.validationProcess.updateMany({
      where: { id: draft.id, status: "DRAFT" },
      data: { status: "PUBLISHED", publishedAt: new Date(), publishedById: actor.userId },
    });
    if (count === 0) throw conflict();
    return { before: published ? serialize(published, base) : undefined, after: view };
  });

  await writeAuditLog({
    userId: actor.userId,
    action: "PUBLISH",
    entityType: "ValidationProcess",
    entityId: draftId,
    before,
    after: { ...after, status: "PUBLISHED" },
    ip: actor.ip,
    userAgent: actor.userAgent,
  });
}
