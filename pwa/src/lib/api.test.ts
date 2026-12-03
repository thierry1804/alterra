import { AxiosError, type InternalAxiosRequestConfig } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./session", () => ({
  getMemoryAccessToken: () => "ancien-jeton",
  updatePersistedAccessToken: vi.fn(),
  clearPersistedSession: vi.fn(),
}));

import { LONG_REQUEST_TIMEOUT_MS, REQUEST_TIMEOUT_MS, api } from "./api";
import { isNetworkError } from "./offline-cache";

function rejectWith(config: InternalAxiosRequestConfig, status?: number): Promise<never> {
  const response = status ? { status, statusText: "", headers: {}, config, data: {} } : undefined;
  return Promise.reject(new AxiosError("échec", undefined, config, undefined, response));
}

describe("api refresh interceptor", () => {
  beforeEach(() => {
    api.defaults.adapter = undefined;
  });

  it("surfaces a network error when the session refresh cannot reach the server", async () => {
    const calls: string[] = [];
    api.defaults.adapter = (config) => {
      calls.push(config.url ?? "");
      return config.url === "/auth/refresh" ? rejectWith(config) : rejectWith(config, 401);
    };

    const error = await api.get("/pointages").catch((err: unknown) => err);

    expect(calls).toEqual(["/pointages", "/auth/refresh"]);
    expect(isNetworkError(error)).toBe(true);
  });

  it("keeps the 401 when the refresh answers with a server error", async () => {
    api.defaults.adapter = (config) =>
      config.url === "/auth/refresh" ? rejectWith(config, 500) : rejectWith(config, 401);

    const error = await api.get("/pointages").catch((err: unknown) => err);

    expect(isNetworkError(error)).toBe(false);
    expect((error as AxiosError).response?.status).toBe(401);
  });
});

describe("api timeouts", () => {
  beforeEach(() => {
    api.defaults.adapter = undefined;
  });

  it("applies a default timeout and keeps uploads longer", () => {
    expect(api.defaults.timeout).toBe(REQUEST_TIMEOUT_MS);
    expect(LONG_REQUEST_TIMEOUT_MS).toBeGreaterThan(REQUEST_TIMEOUT_MS);
  });

  it("treats a timed-out request as a network error so the offline copy is used", async () => {
    api.defaults.adapter = (config) =>
      Promise.reject(new AxiosError("timeout of 20000ms exceeded", "ECONNABORTED", config));

    const error = await api.get("/pointages").catch((err: unknown) => err);

    expect(isNetworkError(error)).toBe(true);
  });

  it("passes a per-request timeout through to the adapter", async () => {
    let seen: number | undefined;
    api.defaults.adapter = (config) => {
      seen = config.timeout;
      return Promise.resolve({ data: {}, status: 200, statusText: "", headers: {}, config });
    };

    await api.post("/pointages/photo", new ArrayBuffer(1), { timeout: LONG_REQUEST_TIMEOUT_MS });

    expect(seen).toBe(LONG_REQUEST_TIMEOUT_MS);
  });
});
