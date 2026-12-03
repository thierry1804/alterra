import { api } from "./api";
import { fetchAllCursorPages } from "./pagination";
import type { ActivitySummary, Pointage, WorkerSummary } from "./pointages";
import type { TeamSummary } from "./teams";
import {
  fetchAllClarificationRequests,
  fetchAllWorkerRequests,
  type ClarificationRequestRow,
  type WorkerRequestRow,
} from "./workflows";

/**
 * Chargeurs et clés des copies locales (voir `cachedFetch`) partagés entre les écrans et le
 * préchargement : une clé différente d'un côté et de l'autre rendrait le préchargement inutile.
 */

export const OFFLINE_COPY_KEYS = {
  activityRequests: "activity-requests",
  activityCategories: "activity-categories",
  units: "units",
  workerRequests: "worker-requests",
} as const;

export function clarificationsCopyKey(isCds: boolean): string {
  return `clarifications:${isCds ? "cds" : "cde"}`;
}

export function notificationsCopyKey(userId: string): string {
  return `notifications:${userId}`;
}

export interface ActivityCategoryOption {
  id: string;
  code: string;
  label: string;
  active: boolean;
}

export interface UnitOption {
  id: string;
  code: string;
  label: string;
  active: boolean;
}

export function fetchActivityCategories(): Promise<ActivityCategoryOption[]> {
  return fetchAllCursorPages<ActivityCategoryOption>("/activity-categories");
}

export function fetchUnits(): Promise<UnitOption[]> {
  return fetchAllCursorPages<UnitOption>("/units");
}

export async function fetchWorkerRequestsBundle(): Promise<{
  requests: WorkerRequestRow[];
  teams: TeamSummary[];
}> {
  const [requests, teamsResponse] = await Promise.all([
    fetchAllWorkerRequests(),
    api.get<{ data: TeamSummary[] }>("/teams", { params: { active: "true" } }),
  ]);
  return { requests, teams: teamsResponse.data.data };
}

export interface ClarificationsBundle {
  clarifications: ClarificationRequestRow[];
  pending: Pointage[];
  workers: WorkerSummary[];
  activities: ActivitySummary[];
}

export async function fetchClarificationsBundle(isCds: boolean): Promise<ClarificationsBundle> {
  const clarifications = await fetchAllClarificationRequests();
  if (!isCds) return { clarifications, pending: [], workers: [], activities: [] };

  const pending = await fetchAllCursorPages<Pointage>("/pointages", { status: "PENDING" });
  const workerIds = [...new Set(pending.map((pointage) => pointage.workerId))];
  const workers = await Promise.all(
    workerIds.map((id) => api.get<WorkerSummary>(`/workers/${id}`).then((r) => r.data)),
  );
  const activities = await fetchAllCursorPages<ActivitySummary>("/sub-activities", {
    active: "true",
  });
  return { clarifications, pending, workers, activities };
}
