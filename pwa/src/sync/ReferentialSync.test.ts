import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  workersCount: 0,
  settings: new Map<string, string>(),
}));

vi.mock("../lib/api", () => ({ api: { get: vi.fn() } }));
vi.mock("../db/db", () => ({
  db: { workers: { count: async () => db.workersCount } },
  getSetting: async (key: string) => db.settings.get(key),
  setSetting: async (key: string, value: string) => {
    db.settings.set(key, value);
  },
}));

import {
  REFERENTIALS_MAX_AGE_MS,
  isReferentialSyncDue,
  refreshReferentialsIfDue,
} from "./ReferentialSync";

const NOW = Date.parse("2026-12-03T12:00:00.000Z");
const minutesAgo = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();

describe("isReferentialSyncDue", () => {
  it("is due when the device holds no worker, whatever the last sync date", () => {
    expect(isReferentialSyncDue({ workerCount: 0, syncedAt: minutesAgo(1), now: NOW })).toBe(true);
  });

  it("is due when it never ran", () => {
    expect(isReferentialSyncDue({ workerCount: 7, syncedAt: undefined, now: NOW })).toBe(true);
  });

  it("is not due while the last sync is recent and data is present", () => {
    expect(isReferentialSyncDue({ workerCount: 7, syncedAt: minutesAgo(3), now: NOW })).toBe(false);
  });

  it("is due once the data is older than the maximum age", () => {
    const old = minutesAgo(REFERENTIALS_MAX_AGE_MS / 60_000 + 1);
    expect(isReferentialSyncDue({ workerCount: 7, syncedAt: old, now: NOW })).toBe(true);
  });

  it("is due when the stored date is unreadable or in the future", () => {
    expect(isReferentialSyncDue({ workerCount: 7, syncedAt: "n'importe quoi", now: NOW })).toBe(
      true,
    );
    expect(
      isReferentialSyncDue({
        workerCount: 7,
        syncedAt: new Date(NOW + 3_600_000).toISOString(),
        now: NOW,
      }),
    ).toBe(true);
  });
});

describe("refreshReferentialsIfDue", () => {
  beforeEach(() => {
    db.workersCount = 7;
    db.settings.clear();
    db.settings.set("referentialsSyncedAt", new Date().toISOString());
  });

  it("does nothing while the device is offline", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    db.workersCount = 0;

    await expect(refreshReferentialsIfDue({ siteId: "s1", teamId: "t1" })).resolves.toBeNull();
  });

  it("does nothing when the data is recent", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);

    await expect(refreshReferentialsIfDue({ siteId: "s1", teamId: "t1" })).resolves.toBeNull();
  });

  it("never throws when the synchronisation fails", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
    db.workersCount = 0;

    await expect(refreshReferentialsIfDue({ siteId: "s1", teamId: "t1" })).resolves.toBeNull();
  });
});
