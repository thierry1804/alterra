import type { ActivityRecord, PointagePending } from "../db/db";

export interface LocalPointageRow {
  key: string;
  clientUuid: string;
  workerId: string;
  subActivityId: string;
  quantity: number;
  amount: number | null;
  date: string;
  state: "pending" | "rejected";
  reason: string | null;
}

export function buildLocalRows(
  pending: readonly PointagePending[],
  syncedClientUuids: ReadonlySet<string>,
  activitiesById: ReadonlyMap<string, Pick<ActivityRecord, "unitRate">>,
): LocalPointageRow[] {
  return pending
    .filter((row) => row.status !== "synced" && !syncedClientUuids.has(row.clientUuid))
    .map((row) => {
      const rate = activitiesById.get(row.subActivityId)?.unitRate;
      return {
        key: `local:${row.clientUuid}`,
        clientUuid: row.clientUuid,
        workerId: row.workerId,
        subActivityId: row.subActivityId,
        quantity: row.quantity,
        amount: rate === undefined ? null : row.quantity * rate,
        date: row.date,
        state: row.status === "rejected" ? ("rejected" as const) : ("pending" as const),
        reason: row.reason ?? null,
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date));
}

export function listAvailableDates(
  serverDates: readonly string[],
  localRows: readonly LocalPointageRow[],
): string[] {
  const days = new Set<string>();
  for (const date of serverDates) days.add(date.slice(0, 10));
  for (const row of localRows) days.add(row.date.slice(0, 10));
  return [...days].sort((a, b) => b.localeCompare(a));
}

export function missingWorkerIds(
  workerIds: readonly string[],
  known: ReadonlyMap<string, unknown>,
): string[] {
  return [...new Set(workerIds)].filter((id) => !known.has(id));
}
