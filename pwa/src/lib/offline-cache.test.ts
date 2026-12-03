import { AxiosError } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => new Map<string, { key: string; value: string }>());

vi.mock("../db/db", () => ({
  db: {
    settings: {
      put: vi.fn(async (row: { key: string; value: string }) => {
        store.set(row.key, row);
      }),
      get: vi.fn(async (key: string) => store.get(key)),
    },
  },
}));

import { cachedFetch, isNetworkError } from "./offline-cache";

function networkError(): AxiosError {
  return new AxiosError("Network Error");
}

describe("cachedFetch", () => {
  beforeEach(() => {
    store.clear();
  });

  it("returns fresh data and keeps a local copy", async () => {
    const result = await cachedFetch("k", async () => [1, 2]);

    expect(result).toEqual({ data: [1, 2], stale: false });
    expect(store.get("cache:k")?.value).toBe("[1,2]");
  });

  it("falls back to the last copy when the network is down", async () => {
    await cachedFetch("k", async () => [1, 2]);

    const result = await cachedFetch("k", async () => {
      throw networkError();
    });

    expect(result).toEqual({ data: [1, 2], stale: true });
  });

  it("rethrows the network error when nothing was cached yet", async () => {
    await expect(
      cachedFetch("k", async () => {
        throw networkError();
      }),
    ).rejects.toBeInstanceOf(AxiosError);
  });

  it("never hides a server answer behind a stale copy", async () => {
    await cachedFetch("k", async () => [1, 2]);
    const serverError = new AxiosError("403", "ERR_BAD_REQUEST", undefined, undefined, {
      status: 403,
    } as never);

    await expect(
      cachedFetch("k", async () => {
        throw serverError;
      }),
    ).rejects.toBe(serverError);
    expect(isNetworkError(serverError)).toBe(false);
  });
});
