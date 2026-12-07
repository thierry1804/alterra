import { STEP_KEYS } from "./engine.js";

/**
 * Contrôles de forme d'un processus avant publication, sur tous les chemins. Les étapes sont
 * désignées par leur clé ; les liens d'une même étape sont donnés dans leur ordre d'évaluation.
 */

export interface GraphStep {
  key: string;
  label: string;
}

export interface GraphTransition {
  from: string | null;
  to: string | null;
  siteId?: string | null;
  categoryId?: string | null;
}

function isConditional(entry: GraphTransition): boolean {
  return Boolean(entry.siteId || entry.categoryId);
}

/** La condition de `earlier` englobe celle de `later`, qui ne serait donc jamais suivi. */
function covers(earlier: GraphTransition, later: GraphTransition): boolean {
  return (
    (!earlier.siteId || earlier.siteId === later.siteId) &&
    (!earlier.categoryId || earlier.categoryId === later.categoryId)
  );
}

function outgoing(transitions: GraphTransition[], key: string) {
  return transitions.filter((entry) => entry.from === key);
}

export function checkGraph(steps: GraphStep[], transitions: GraphTransition[]): string[] {
  const problems: string[] = [];
  const labels = new Map(steps.map((step) => [step.key, step.label]));
  const name = (key: string) => `« ${labels.get(key) ?? key} »`;

  const starts = transitions.filter((entry) => entry.from === null);
  if (starts.length !== 1) {
    problems.push("Le processus doit avoir un seul point de départ.");
  } else if (starts[0].to !== STEP_KEYS.site || isConditional(starts[0])) {
    problems.push("La première étape doit être la validation site, sans condition.");
  }

  // Parcours en profondeur de tous les chemins : boucles, impasses et liens mal conditionnés.
  const seen = new Set<string>();
  const path = new Set<string>();
  let loop = false;
  const walk = (key: string) => {
    if (path.has(key)) {
      loop = true;
      return;
    }
    if (seen.has(key)) return;
    seen.add(key);
    path.add(key);
    const links = outgoing(transitions, key);
    const defaults = links.filter((entry) => !isConditional(entry));
    if (links.length === 0) {
      problems.push(`L'étape ${name(key)} ne mène pas à la fin.`);
    } else if (defaults.length === 0) {
      problems.push(`L'étape ${name(key)} n'a pas de suite « dans tous les autres cas ».`);
    } else if (defaults.length > 1) {
      problems.push(`L'étape ${name(key)} a plusieurs suites sans condition.`);
    } else if (links[links.length - 1] !== defaults[0]) {
      problems.push(
        `Étape ${name(key)} : la suite « dans tous les autres cas » doit venir après les conditions.`,
      );
    }
    const conditional = links.filter(isConditional);
    if (conditional.some((link, i) => conditional.slice(0, i).some((e) => covers(e, link)))) {
      problems.push(
        `Étape ${name(key)} : une condition n'est jamais suivie, une précédente la couvre déjà.`,
      );
    }
    for (const link of links) if (link.to !== null) walk(link.to);
    path.delete(key);
  };
  for (const start of starts) if (start.to !== null) walk(start.to);

  if (loop) problems.push("Le processus contient une boucle.");
  for (const step of steps) {
    if (!seen.has(step.key))
      problems.push(`L'étape ${name(step.key)} n'est reliée à aucun chemin.`);
  }
  return problems;
}

/** Étapes qu'un pointage du site `siteId` peut traverser, selon son activité. */
export function stepsReachableFromSite(
  transitions: GraphTransition[],
  siteId: string,
): Set<string> {
  const seen = new Set<string>();
  const walk = (key: string | null) => {
    if (key === null || seen.has(key)) return;
    seen.add(key);
    for (const link of outgoing(transitions, key)) {
      if (link.siteId && link.siteId !== siteId) continue;
      walk(link.to);
      // Ce lien est toujours pris par ce site : les suivants ne sont jamais évalués.
      if (!link.categoryId) break;
    }
  };
  for (const start of transitions.filter((entry) => entry.from === null)) walk(start.to);
  return seen;
}

/** Vrai si tout chemin du départ à la fin passe par l'étape `key`. */
export function isOnEveryPath(transitions: GraphTransition[], key: string): boolean {
  const seen = new Set<string>([key]);
  const reachesEnd = (from: string | null): boolean =>
    outgoing(transitions, from as string).some((link) => {
      if (link.to === null) return true;
      if (seen.has(link.to)) return false;
      seen.add(link.to);
      return reachesEnd(link.to);
    });
  return !reachesEnd(null);
}

/** Ordre de présentation : chaque étape après celles qui y mènent, les branches dans leur ordre. */
export function orderSteps(transitions: GraphTransition[]): string[] {
  const seen = new Set<string>();
  const order: string[] = [];
  const walk = (key: string | null) => {
    if (key === null || seen.has(key)) return;
    seen.add(key);
    for (const link of [...transitions.filter((entry) => entry.from === key)].reverse()) {
      walk(link.to);
    }
    order.unshift(key);
  };
  for (const start of transitions.filter((entry) => entry.from === null)) walk(start.to);
  return order;
}
