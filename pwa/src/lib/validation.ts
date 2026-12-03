import { api } from "./api";
import { db } from "../db/db";
import type { ActivitySummary, Pointage, WorkerSummary } from "./pointages";
import type { TeamSummary } from "./teams";
import { missingWorkerIds } from "./my-pointages";
import { fetchAllCursorPages } from "./pagination";

export interface ValidationBundle {
  pending: Pointage[];
  teams: TeamSummary[];
  activities: ActivitySummary[];
  workers: WorkerSummary[];
}

export function validationCacheKey(userId: string): string {
  return `validation:${userId}`;
}

/**
 * Les travailleurs viennent d'abord du référentiel local ; seuls les manquants sont demandés au
 * serveur, et l'échec d'une fiche n'empêche pas d'afficher les autres.
 */
export async function fetchValidationBundle(): Promise<ValidationBundle> {
  const [pending, teamsResponse, activities] = await Promise.all([
    fetchAllCursorPages<Pointage>("/pointages", { status: "PENDING" }),
    api.get<{ data: TeamSummary[] }>("/teams", { params: { active: "true" } }),
    fetchAllCursorPages<ActivitySummary>("/sub-activities", { active: "true" }),
  ]);

  const local = await db.workers.toArray();
  const known = new Map<string, WorkerSummary>(local.map((worker) => [worker.id, worker]));
  const missing = missingWorkerIds(
    pending.map((pointage) => pointage.workerId),
    known,
  );
  const fetched = await Promise.allSettled(
    missing.map((id) => api.get<WorkerSummary>(`/workers/${id}`).then((r) => r.data)),
  );
  for (const result of fetched) {
    if (result.status === "fulfilled") known.set(result.value.id, result.value);
  }

  return { pending, teams: teamsResponse.data.data, activities, workers: [...known.values()] };
}

export function withoutPointage(bundle: ValidationBundle, pointageId: string): ValidationBundle {
  return { ...bundle, pending: bundle.pending.filter((row) => row.id !== pointageId) };
}

/** Pointages en attente dont la fiche travailleur ou l'activité manque : on ne doit pas les taire. */
export function countUnresolvable(bundle: ValidationBundle): number {
  const workers = new Set(bundle.workers.map((worker) => worker.id));
  const activities = new Set(bundle.activities.map((activity) => activity.id));
  return bundle.pending.filter(
    (row) => !workers.has(row.workerId) || !activities.has(row.subActivityId),
  ).length;
}
