import { AxiosError } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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

import { cachedFetch, isNetworkError, updateCached } from "./offline-cache";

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

describe("cachedFetch with a slow network", () => {
  beforeEach(() => {
    store.clear();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function deferred<T>() {
    let resolve!: (value: T) => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  }

  it("returns the local copy once the delay is over, then hands over the fresh data", async () => {
    await cachedFetch("k", async () => ["ancien"]);
    const pending = deferred<string[]>();
    const onFresh = vi.fn();

    const answer = cachedFetch("k", () => pending.promise, { staleAfterMs: 10_000, onFresh });
    await vi.advanceTimersByTimeAsync(10_000);

    await expect(answer).resolves.toEqual({ data: ["ancien"], stale: true, slow: true });
    expect(onFresh).not.toHaveBeenCalled();

    pending.resolve(["frais"]);
    await vi.advanceTimersByTimeAsync(0);

    expect(onFresh).toHaveBeenCalledWith(["frais"]);
    expect(store.get("cache:k")?.value).toBe('["frais"]');
  });

  it("answers with fresh data without waiting when the network is fast", async () => {
    await cachedFetch("k", async () => ["ancien"]);
    const onFresh = vi.fn();

    const result = await cachedFetch("k", async () => ["frais"], {
      staleAfterMs: 10_000,
      onFresh,
    });
    await vi.advanceTimersByTimeAsync(20_000);

    expect(result).toEqual({ data: ["frais"], stale: false });
    expect(onFresh).not.toHaveBeenCalled();
  });

  it("keeps waiting when there is no local copy to fall back on", async () => {
    const pending = deferred<string[]>();

    const answer = cachedFetch("k", () => pending.promise, { staleAfterMs: 10_000 });
    await vi.advanceTimersByTimeAsync(30_000);
    pending.resolve(["premier chargement"]);

    await expect(answer).resolves.toEqual({ data: ["premier chargement"], stale: false });
  });

  it("falls back to the copy when the late request ends in a network error", async () => {
    await cachedFetch("k", async () => ["ancien"]);
    const pending = deferred<string[]>();
    const onFresh = vi.fn();

    const answer = cachedFetch("k", () => pending.promise, { staleAfterMs: 10_000, onFresh });
    await vi.advanceTimersByTimeAsync(10_000);
    await answer;
    pending.reject(networkError());
    await vi.advanceTimersByTimeAsync(0);

    expect(onFresh).not.toHaveBeenCalled();
    expect(store.get("cache:k")?.value).toBe('["ancien"]');
  });

  it("does not delay anything when no delay is requested", async () => {
    await cachedFetch("k", async () => ["ancien"]);
    const pending = deferred<string[]>();
    let settled = false;

    const answer = cachedFetch("k", () => pending.promise).then((value) => {
      settled = true;
      return value;
    });
    await vi.advanceTimersByTimeAsync(60_000);

    expect(settled).toBe(false);
    pending.resolve(["frais"]);
    await expect(answer).resolves.toEqual({ data: ["frais"], stale: false });
  });
});

describe("updateCached", () => {
  beforeEach(() => {
    store.clear();
  });

  it("rewrites an existing copy", async () => {
    await cachedFetch("k", async () => [1, 2, 3]);

    await updateCached<number[]>("k", (rows) => rows.filter((row) => row !== 2));

    expect(store.get("cache:k")?.value).toBe("[1,3]");
  });

  it("does nothing without a copy", async () => {
    await updateCached<number[]>("absent", (rows) => rows);

    expect(store.has("cache:absent")).toBe(false);
  });

  it("never throws when the copy is unreadable", async () => {
    store.set("cache:bad", { key: "cache:bad", value: "{not json" });

    await expect(updateCached("bad", (value) => value)).resolves.toBeUndefined();
    expect(store.get("cache:bad")?.value).toBe("{not json");
  });
});
