import { beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.hoisted(() => vi.fn());
const localWorkers = vi.hoisted(() => ({ rows: [] as unknown[] }));

vi.mock("./api", () => ({ api: { get } }));
vi.mock("../db/db", () => ({
  db: { workers: { toArray: vi.fn(async () => localWorkers.rows) } },
}));

import {
  countUnresolvable,
  fetchValidationBundle,
  withoutPointage,
  type ValidationBundle,
} from "./validation";

const pointage = (id: string, workerId: string, subActivityId = "a1") => ({
  id,
  workerId,
  subActivityId,
});

const worker = (id: string) => ({
  id,
  matricule: `MOC-${id}`,
  firstName: "Jean",
  lastName: id,
  teamId: "t1",
});

function page<T>(rows: T[]) {
  return { data: { data: rows, nextCursor: null, hasMore: false } };
}

describe("fetchValidationBundle", () => {
  beforeEach(() => {
    get.mockReset();
    localWorkers.rows = [];
    get.mockImplementation(async (url: string) => {
      if (url === "/pointages") return page([pointage("p1", "w1"), pointage("p2", "w2")]);
      if (url === "/teams") return { data: { data: [{ id: "t1" }] } };
      if (url === "/sub-activities") return page([{ id: "a1", label: "Plantation", unit: "m2" }]);
      return { data: worker(url.replace("/workers/", "")) };
    });
  });

  it("reads known workers locally and only fetches the missing ones", async () => {
    localWorkers.rows = [worker("w1")];

    const bundle = await fetchValidationBundle();

    const workerCalls = get.mock.calls.filter(([url]) => String(url).startsWith("/workers/"));
    expect(workerCalls.map(([url]) => url)).toEqual(["/workers/w2"]);
    expect(bundle.workers.map((row) => row.id).sort()).toEqual(["w1", "w2"]);
  });

  it("keeps the page when one worker request fails", async () => {
    const base = get.getMockImplementation()!;
    get.mockImplementation(async (url: string) => {
      if (url === "/workers/w2") throw new Error("boom");
      return base(url);
    });

    const bundle = await fetchValidationBundle();

    expect(bundle.pending).toHaveLength(2);
    expect(bundle.workers.map((row) => row.id)).toEqual(["w1"]);
    expect(countUnresolvable(bundle)).toBe(1);
  });
});

describe("withoutPointage", () => {
  it("drops only the handled pointage", () => {
    const bundle = {
      pending: [pointage("p1", "w1"), pointage("p2", "w1")],
      teams: [],
      activities: [],
      workers: [],
    } as unknown as ValidationBundle;

    expect(withoutPointage(bundle, "p1").pending.map((row) => row.id)).toEqual(["p2"]);
  });
});

describe("countUnresolvable", () => {
  it("counts pointages missing their worker or their activity", () => {
    const bundle = {
      pending: [pointage("p1", "w1"), pointage("p2", "w9"), pointage("p3", "w1", "a9")],
      teams: [],
      activities: [{ id: "a1" }],
      workers: [{ id: "w1" }],
    } as unknown as ValidationBundle;

    expect(countUnresolvable(bundle)).toBe(2);
  });
});
