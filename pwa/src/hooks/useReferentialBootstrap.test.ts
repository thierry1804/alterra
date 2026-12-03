import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const refresh = vi.hoisted(() => vi.fn());
const session = vi.hoisted(() => ({ user: null as unknown }));

vi.mock("./useAuth", () => ({ useAuth: () => session }));
vi.mock("../sync/ReferentialSync", () => ({ refreshReferentialsIfDue: refresh }));

import { useReferentialBootstrap } from "./useReferentialBootstrap";

const teamLead = {
  id: "u1",
  permissions: ["pointage:saisie", "presence:saisie", "equipe:lecture"],
  scope: "EQUIPE",
  siteId: "s1",
  teamId: "t1",
};

describe("useReferentialBootstrap", () => {
  beforeEach(() => {
    refresh.mockReset();
    refresh.mockResolvedValue(null);
  });

  it("refreshes the referentials as soon as a field user is signed in", () => {
    session.user = teamLead;

    renderHook(() => useReferentialBootstrap());

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledWith({ siteId: "s1", teamId: "t1" });
  });

  it("refreshes again when the network comes back", () => {
    session.user = teamLead;
    renderHook(() => useReferentialBootstrap());

    window.dispatchEvent(new Event("online"));

    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("does nothing when nobody is signed in", () => {
    session.user = null;

    renderHook(() => useReferentialBootstrap());
    window.dispatchEvent(new Event("online"));

    expect(refresh).not.toHaveBeenCalled();
  });

  it("does nothing for a user without any field access", () => {
    session.user = { ...teamLead, permissions: ["rapport:lecture"], scope: "TOUS" };

    renderHook(() => useReferentialBootstrap());

    expect(refresh).not.toHaveBeenCalled();
  });

  it("stops listening once the user leaves", () => {
    session.user = teamLead;
    const { unmount } = renderHook(() => useReferentialBootstrap());
    unmount();

    window.dispatchEvent(new Event("online"));

    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
