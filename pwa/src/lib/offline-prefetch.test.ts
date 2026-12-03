import { AxiosError } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

const cachedFetch = vi.hoisted(() => vi.fn());
const settings = vi.hoisted(() => new Map<string, string>());

vi.mock("../db/db", () => ({
  getSetting: vi.fn(async (key: string) => settings.get(key)),
  setSetting: vi.fn(async (key: string, value: string) => {
    settings.set(key, value);
  }),
}));
vi.mock("./offline-cache", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./offline-cache")>()),
  cachedFetch,
}));
vi.mock("./offline-copies", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./offline-copies")>()),
  fetchClarificationsBundle: vi.fn(),
  fetchWorkerRequestsBundle: vi.fn(),
  fetchActivityCategories: vi.fn(),
  fetchUnits: vi.fn(),
}));
vi.mock("./workflows", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./workflows")>()),
  fetchAllActivityRequests: vi.fn(),
}));
vi.mock("./notifications", () => ({ fetchNotifications: vi.fn() }));
vi.mock("./teams", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./teams")>()),
  fetchTeamsBundle: vi.fn(),
}));
vi.mock("./validation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./validation")>()),
  fetchValidationBundle: vi.fn(),
}));

import {
  OFFLINE_COPIES_MAX_AGE_MS,
  isOfflinePrefetchDue,
  offlineCopyTasks,
  refreshOfflineCopiesIfDue,
} from "./offline-prefetch";
import type { AuthUser } from "./session";

const chefDeService = {
  id: "cds1",
  scope: "SITE",
  siteId: "s1",
  teamId: null,
  permissions: [
    "precision:lecture",
    "precision:creer",
    "pointage:valider_site",
    "equipe:lecture",
    "equipe:ecriture",
    "demande:creer",
  ],
} as unknown as AuthUser;

const chefDEquipe = {
  id: "cde1",
  scope: "EQUIPE",
  siteId: "s1",
  teamId: "t1",
  permissions: ["precision:lecture", "precision:repondre", "pointage:saisie", "equipe:lecture"],
} as unknown as AuthUser;

const keys = (user: AuthUser) => offlineCopyTasks(user).map((task) => task.key);

describe("offlineCopyTasks", () => {
  it("prepares every screen a chef de service can open, except the closing report", () => {
    expect(keys(chefDeService)).toEqual([
      "clarifications:cds",
      "validation:cds1",
      "teams:cds1",
      "activity-requests",
      "activity-categories",
      "units",
      "worker-requests",
      "notifications:cds1",
    ]);
  });

  it("prepares the messages of a chef d'équipe, with the same key the screen reads", () => {
    expect(keys(chefDEquipe)).toEqual(["clarifications:cde", "teams:cde1", "notifications:cde1"]);
  });

  it("never prepares a screen the user has no permission for", () => {
    const readOnly = { ...chefDEquipe, permissions: [] } as unknown as AuthUser;

    expect(keys(readOnly)).toEqual(["notifications:cde1"]);
  });
});

describe("isOfflinePrefetchDue", () => {
  const now = Date.parse("2026-12-03T12:00:00Z");

  it("is due without a previous run", () => {
    expect(isOfflinePrefetchDue({ stampedAt: undefined, now })).toBe(true);
  });

  it("is not due within the delay", () => {
    const recent = new Date(now - OFFLINE_COPIES_MAX_AGE_MS + 1000).toISOString();

    expect(isOfflinePrefetchDue({ stampedAt: recent, now })).toBe(false);
  });

  it("is due once the delay has passed, or when the clock went backwards", () => {
    const old = new Date(now - OFFLINE_COPIES_MAX_AGE_MS).toISOString();
    const future = new Date(now + 60_000).toISOString();

    expect(isOfflinePrefetchDue({ stampedAt: old, now })).toBe(true);
    expect(isOfflinePrefetchDue({ stampedAt: future, now })).toBe(true);
  });
});

describe("refreshOfflineCopiesIfDue", () => {
  beforeEach(() => {
    cachedFetch.mockReset();
    cachedFetch.mockResolvedValue({ data: null, stale: false });
    settings.clear();
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
  });

  it("does nothing while offline", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);

    expect(await refreshOfflineCopiesIfDue(chefDEquipe)).toBe(false);
    expect(cachedFetch).not.toHaveBeenCalled();
  });

  it("fills every copy then remembers when, so the next call is skipped", async () => {
    expect(await refreshOfflineCopiesIfDue(chefDEquipe)).toBe(true);
    expect(cachedFetch.mock.calls.map(([key]) => key)).toEqual(keys(chefDEquipe));
    expect(settings.has("cache:prefetched-at:cde1")).toBe(true);

    cachedFetch.mockClear();
    expect(await refreshOfflineCopiesIfDue(chefDEquipe)).toBe(false);
    expect(cachedFetch).not.toHaveBeenCalled();
  });

  it("stops at the first network failure and will try again next time", async () => {
    cachedFetch.mockRejectedValueOnce(new AxiosError("Network Error"));

    expect(await refreshOfflineCopiesIfDue(chefDEquipe)).toBe(false);
    expect(cachedFetch).toHaveBeenCalledTimes(1);
    expect(settings.has("cache:prefetched-at:cde1")).toBe(false);
  });

  it("does not count a pass as done when the network failed behind an old copy", async () => {
    cachedFetch.mockResolvedValueOnce({ data: null, stale: true });

    expect(await refreshOfflineCopiesIfDue(chefDEquipe)).toBe(false);
    expect(cachedFetch).toHaveBeenCalledTimes(1);
    expect(settings.has("cache:prefetched-at:cde1")).toBe(false);
  });

  it("keeps preparing the other copies when the server refuses one of them", async () => {
    cachedFetch.mockRejectedValueOnce(
      new AxiosError("refusé", undefined, undefined, undefined, {
        status: 403,
        statusText: "",
        headers: {},
        config: {} as never,
        data: {},
      }),
    );

    expect(await refreshOfflineCopiesIfDue(chefDEquipe)).toBe(true);
    expect(cachedFetch).toHaveBeenCalledTimes(keys(chefDEquipe).length);
  });
});
