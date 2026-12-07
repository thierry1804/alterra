import { isAxiosError } from "axios";
import { api } from "./api";

export type StepMode = "UNIT" | "LOT";

export const SITE_KEY = "SITE";
export const TECHNICAL_KEY = "TECHNICAL";

export interface ProcessStep {
  key: string;
  label: string;
  mode: StepMode;
  /** Droit exigé (étapes historiques) ; `null` : l'étape est confiée à `roleIds`. */
  requiredPermission: string | null;
  roleIds: string[];
}

export interface ProcessTransition {
  from: string | null;
  to: string | null;
  siteId?: string | null;
  categoryId?: string | null;
}

export type ChainActionKey = "ENTRY" | "BORDEREAU" | "FINANCE" | "DG" | "EXPORT";

/** Action fixe de la chaîne, avant ou après les validations de pointage. */
export interface ChainAction {
  key: ChainActionKey;
  label: string;
  /** Valide ou refuse ; sinon exécute seulement. */
  decides: boolean;
  roleIds: string[];
}

/** Identifiant d'une action fixe dans le schéma, distinct des clés d'étapes. */
export const actionId = (key: ChainActionKey) => `@${key}`;

export interface ProcessDefinition {
  id: string;
  version: number;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  publishedAt: string | null;
  steps: ProcessStep[];
  transitions: ProcessTransition[];
  actions: ChainAction[];
}

export interface ProcessRole {
  id: string;
  name: string;
  activeUsers: number;
  canRead: boolean;
  canReadBordereaux: boolean;
}

export interface ProcessOverview {
  published: ProcessDefinition | null;
  draft: ProcessDefinition | null;
  /** Ce qui empêche de publier le brouillon enregistré. */
  problems: string[];
  /** Ce qui ne va pas avec la version publiée et les pointages en attente. */
  anomalies: string[];
  /** Choix possibles des conditions. */
  sites: Array<{ id: string; name: string; active: boolean }>;
  categories: Array<{ id: string; label: string; active: boolean }>;
  roles: ProcessRole[];
}

export interface AssignedStep {
  key: string;
  label: string;
  pending: number;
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
  byLot: number;
}

/** Rôles désignés pour une étape ou une action. */
export function stepRoles(step: { roleIds: string[] }, roles: ProcessRole[]): ProcessRole[] {
  return roles.filter((role) => step.roleIds.includes(role.id));
}

/** « L'étape suivante dans la liste », quelle qu'elle soit. */
export const NEXT = "NEXT";
/** Fin du processus, dans les listes de choix (`null` dans les liens). */
export const END = "END";

export interface Branch {
  siteId: string | null;
  categoryId: string | null;
  to: string | null;
}

/** Ce qui suit une étape : les conditions dans l'ordre, puis « dans tous les autres cas ». */
export interface StepRoute {
  branches: Branch[];
  /** `NEXT`, la clé d'une étape, ou `null` pour la fin. */
  otherwise: string | null;
}

/** Les étapes absentes mènent simplement à la suivante. */
export type Routes = Record<string, StepRoute>;

export function routeOf(routes: Routes, key: string): StepRoute {
  return routes[key] ?? { branches: [], otherwise: NEXT };
}

function followingKey(steps: Array<{ key: string }>, index: number): string | null {
  return steps[index + 1]?.key ?? null;
}

export function readRoutes(
  steps: Array<{ key: string }>,
  transitions: ProcessTransition[],
): Routes {
  const routes: Routes = {};
  steps.forEach((step, index) => {
    const links = transitions.filter((link) => link.from === step.key);
    const branches = links
      .filter((link) => link.siteId || link.categoryId)
      .map((link) => ({
        siteId: link.siteId ?? null,
        categoryId: link.categoryId ?? null,
        to: link.to,
      }));
    const fallback = links.find((link) => !link.siteId && !link.categoryId);
    const otherwise = !fallback || fallback.to === followingKey(steps, index) ? NEXT : fallback.to;
    if (branches.length > 0 || otherwise !== NEXT) routes[step.key] = { branches, otherwise };
  });
  return routes;
}

/** Départ, puis pour chaque étape ses conditions dans l'ordre et sa suite par défaut. */
export function buildTransitions(
  steps: Array<{ key: string }>,
  routes: Routes = {},
): ProcessTransition[] {
  return [
    { from: null, to: steps[0]?.key ?? null },
    ...steps.flatMap((step, index) => {
      const route = routeOf(routes, step.key);
      return [
        ...route.branches.map((branch) => ({ from: step.key, ...branch })),
        {
          from: step.key,
          to: route.otherwise === NEXT ? followingKey(steps, index) : route.otherwise,
        },
      ];
    }),
  ];
}

/** Oublie une étape retirée : les conditions qui y menaient disparaissent avec elle. */
export function removeRoute(routes: Routes, key: string): Routes {
  return Object.fromEntries(
    Object.entries(routes)
      .filter(([from]) => from !== key)
      .map(([from, route]) => [
        from,
        {
          branches: route.branches.filter((branch) => branch.to !== key),
          otherwise: route.otherwise === key ? NEXT : route.otherwise,
        },
      ]),
  );
}

/** « Site Ambanja, activité Récolte ». */
export function conditionLabel(
  branch: { siteId?: string | null; categoryId?: string | null },
  choices: Pick<ProcessOverview, "sites" | "categories">,
): string {
  const parts = [
    branch.siteId &&
      `site ${choices.sites.find((site) => site.id === branch.siteId)?.name ?? "inconnu"}`,
    branch.categoryId &&
      `activité ${choices.categories.find((entry) => entry.id === branch.categoryId)?.label ?? "inconnue"}`,
  ].filter(Boolean);
  const text = parts.join(", ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Déplace une étape à `index` ; la validation site reste en tête. */
export function moveStep(steps: ProcessStep[], key: string, index: number): ProcessStep[] {
  const step = steps.find((entry) => entry.key === key);
  if (!step || key === SITE_KEY) return steps;
  const others = steps.filter((entry) => entry.key !== key);
  const target = Math.max(1, Math.min(index, others.length));
  return [...others.slice(0, target), step, ...others.slice(target)];
}

export function newStep(): ProcessStep {
  const suffix = Math.random().toString(36).slice(2, 8).toUpperCase();
  return {
    key: `STEP_${suffix}`,
    label: "Nouvelle étape",
    mode: "UNIT",
    requiredPermission: null,
    roleIds: [],
  };
}

export const TECHNICAL_STEP: ProcessStep = {
  key: TECHNICAL_KEY,
  label: "Validation technique",
  mode: "LOT",
  requiredPermission: "pointage:valider_technique",
  roleIds: [],
};

export function apiErrorMessage(err: unknown): string {
  return isAxiosError(err) ? String(err.response?.data?.message ?? "Erreur") : "Erreur";
}

export const processApi = {
  overview: () => api.get<ProcessOverview>("/process").then((r) => r.data),
  createDraft: () => api.post<ProcessOverview>("/process/draft").then((r) => r.data),
  saveDraft: (steps: ProcessStep[], transitions: ProcessTransition[], actions: ChainAction[]) =>
    api
      .put<ProcessOverview>("/process/draft", {
        steps: steps.map(({ key, label, mode, roleIds }) => ({ key, label, mode, roleIds })),
        transitions,
        actions: actions.map(({ key, roleIds }) => ({ key, roleIds })),
      })
      .then((r) => r.data),
  discardDraft: () => api.delete("/process/draft"),
  publish: (draftId: string) =>
    api.post<ProcessOverview>("/process/draft/publish", { draftId }).then((r) => r.data),
};

export const stepApi = {
  assigned: () => api.get<{ data: AssignedStep[] }>("/validation-steps").then((r) => r.data.data),
  lots: (key: string) =>
    api.get<{ data: StepLot[] }>(`/validation-steps/${key}/lots`).then((r) => r.data.data),
  validateLot: (key: string, body: { weekIso: string; siteId: string; subActivityId: string }) =>
    api
      .post<{ validated: number }>(`/validation-steps/${key}/validate-lot`, body)
      .then((r) => r.data),
  approve: (pointageId: string, stepId: string) =>
    api.post(`/pointages/${pointageId}/step-approve`, { stepId }),
  reject: (pointageId: string, stepId: string, rejectionReason: string) =>
    api.post(`/pointages/${pointageId}/step-reject`, { stepId, rejectionReason }),
};
