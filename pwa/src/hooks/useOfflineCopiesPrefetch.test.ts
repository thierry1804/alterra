import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const refresh = vi.hoisted(() => vi.fn());
const session = vi.hoisted(() => ({ user: null as unknown }));

vi.mock("./useAuth", () => ({ useAuth: () => session }));
vi.mock("../lib/offline-prefetch", () => ({ refreshOfflineCopiesIfDue: refresh }));

import { useOfflineCopiesPrefetch } from "./useOfflineCopiesPrefetch";

describe("useOfflineCopiesPrefetch", () => {
  beforeEach(() => {
    refresh.mockReset();
    refresh.mockResolvedValue(true);
    session.user = null;
  });

  it("stays idle while nobody is signed in", () => {
    renderHook(() => useOfflineCopiesPrefetch());

    expect(refresh).not.toHaveBeenCalled();
  });

  it("prepares the copies as soon as a user is signed in", () => {
    session.user = { id: "u1" };

    renderHook(() => useOfflineCopiesPrefetch());

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledWith({ id: "u1" });
  });

  it("prepares them again when the network comes back, and stops after unmount", () => {
    session.user = { id: "u1" };
    const { unmount } = renderHook(() => useOfflineCopiesPrefetch());

    window.dispatchEvent(new Event("online"));
    expect(refresh).toHaveBeenCalledTimes(2);

    unmount();
    window.dispatchEvent(new Event("online"));
    expect(refresh).toHaveBeenCalledTimes(2);
  });
});
