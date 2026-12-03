import { describe, expect, it, vi } from "vitest";
import { dedupeInFlight } from "./in-flight";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("dedupeInFlight", () => {
  it("shares one running task between identical calls", async () => {
    const pending = deferred<string>();
    const task = vi.fn(() => pending.promise);
    const run = dedupeInFlight((key: string) => key, task);

    const first = run("site-1");
    const second = run("site-1");
    pending.resolve("ok");

    expect(await first).toBe("ok");
    expect(await second).toBe("ok");
    expect(task).toHaveBeenCalledTimes(1);
  });

  it("runs separate tasks for different keys", async () => {
    const task = vi.fn(async (key: string) => key);
    const run = dedupeInFlight((key: string) => key, task);

    await Promise.all([run("a"), run("b")]);

    expect(task).toHaveBeenCalledTimes(2);
  });

  it("starts a new task once the previous one is over, even after a failure", async () => {
    const task = vi
      .fn<(key: string) => Promise<string>>()
      .mockRejectedValueOnce(new Error("réseau"))
      .mockResolvedValueOnce("ok");
    const run = dedupeInFlight((key: string) => key, task);

    await expect(run("a")).rejects.toThrow("réseau");
    await expect(run("a")).resolves.toBe("ok");
    expect(task).toHaveBeenCalledTimes(2);
  });
});
