import { AxiosError, type InternalAxiosRequestConfig } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./session", () => ({
  getMemoryAccessToken: () => "ancien-jeton",
  updatePersistedAccessToken: vi.fn(),
  clearPersistedSession: vi.fn(),
}));

import { api } from "./api";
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
