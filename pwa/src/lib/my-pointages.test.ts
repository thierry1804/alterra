import { describe, expect, it } from "vitest";
import type { PointagePending } from "../db/db";
import { buildLocalRows, listAvailableDates, missingWorkerIds } from "./my-pointages";

function pending(overrides: Partial<PointagePending>): PointagePending {
  return {
    clientUuid: "u1",
    workerId: "w1",
    subActivityId: "a1",
    quantity: 2,
    date: "2026-12-03",
    createdByClientAt: "2026-12-03T08:00:00.000Z",
    status: "local",
    ...overrides,
  };
}

const activities = new Map([["a1", { unitRate: 30 }]]);

describe("buildLocalRows", () => {
  it("keeps unsent and rejected pointages, newest date first, with a computed amount", () => {
    const rows = buildLocalRows(
      [
        pending({ clientUuid: "u1", date: "2026-12-01" }),
        pending({ clientUuid: "u2", date: "2026-12-03", status: "syncing" }),
        pending({ clientUuid: "u3", date: "2026-12-02", status: "rejected", reason: "Doublon" }),
      ],
      new Set(),
      activities,
    );

    expect(rows.map((row) => [row.clientUuid, row.state, row.amount, row.reason])).toEqual([
      ["u2", "pending", 60, null],
      ["u3", "rejected", 60, "Doublon"],
      ["u1", "pending", 60, null],
    ]);
  });

  it("skips pointages already acknowledged by the server", () => {
    const rows = buildLocalRows(
      [pending({ clientUuid: "u1" }), pending({ clientUuid: "u2", status: "synced" })],
      new Set(["u1"]),
      activities,
    );

    expect(rows).toEqual([]);
  });

  it("leaves the amount empty when the activity is not cached locally", () => {
    const rows = buildLocalRows([pending({ subActivityId: "inconnue" })], new Set(), activities);

    expect(rows[0]?.amount).toBeNull();
  });
});

describe("listAvailableDates", () => {
  it("merges server and local days without duplicates, newest first", () => {
    const local = buildLocalRows(
      [pending({ date: "2026-12-04" }), pending({ clientUuid: "u2", date: "2026-12-03" })],
      new Set(),
      activities,
    );

    expect(
      listAvailableDates(["2026-12-03T00:00:00.000Z", "2026-11-13T00:00:00.000Z"], local),
    ).toEqual(["2026-12-04", "2026-12-03", "2026-11-13"]);
  });
});

describe("missingWorkerIds", () => {
  it("returns each worker absent from the local referential once", () => {
    const known = new Map([["w1", {}]]);

    expect(missingWorkerIds(["w1", "w2", "w2", "w3"], known)).toEqual(["w2", "w3"]);
  });
});
