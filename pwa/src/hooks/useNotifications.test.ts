import { renderHook, act, waitFor } from "@testing-library/react";
import { AxiosError } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => new Map<string, { key: string; value: string }>());
const api = vi.hoisted(() => ({
  fetchNotifications: vi.fn(),
  fetchUnreadCount: vi.fn(),
  markNotificationRead: vi.fn(),
  markAllNotificationsRead: vi.fn(),
}));
const session = vi.hoisted(() => ({ user: { id: "u1" }, isAuthenticated: true }));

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
vi.mock("./useAuth", () => ({ useAuth: () => session }));
vi.mock("../lib/socket", () => ({
  connectSocket: vi.fn(),
  disconnectSocket: vi.fn(),
  isSocketConnected: () => false,
}));
vi.mock("../lib/notifications", () => ({
  ...api,
  NOTIFICATIONS_UPDATED_EVENT: "alterra:notifications-updated",
}));

import { useNotificationList, useUnreadNotificationCount } from "./useNotifications";

const notification = (id: string, readAt: string | null = null) => ({
  id,
  userId: "u1",
  type: "POINTAGE_VALIDATED",
  title: "Pointage validé",
  body: "Votre pointage a été validé.",
  entityType: "pointage",
  entityId: null,
  payload: null,
  readAt,
  createdAt: "2026-12-03T08:00:00.000Z",
});

const page = (...ids: string[]) => ({
  data: ids.map((id) => notification(id)),
  nextCursor: null,
  hasMore: false,
});

const networkError = () => new AxiosError("Network Error");

describe("useNotificationList", () => {
  beforeEach(() => {
    store.clear();
    vi.clearAllMocks();
  });

  it("loads the first page and keeps a local copy", async () => {
    api.fetchNotifications.mockResolvedValue(page("n1", "n2"));

    const { result } = renderHook(() => useNotificationList());
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.items.map((n) => n.id)).toEqual(["n1", "n2"]);
    expect(result.current.stale).toBe(false);
    expect(store.get("cache:notifications:u1")).toBeDefined();
  });

  it("shows the last copy when the network is down", async () => {
    api.fetchNotifications.mockResolvedValueOnce(page("n1"));
    const first = renderHook(() => useNotificationList());
    await waitFor(() => expect(first.result.current.loading).toBe(false));
    first.unmount();

    api.fetchNotifications.mockRejectedValue(networkError());
    const { result } = renderHook(() => useNotificationList());
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.items.map((n) => n.id)).toEqual(["n1"]);
    expect(result.current.stale).toBe(true);
    expect(result.current.unavailable).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it("reports an empty device without raising an error", async () => {
    api.fetchNotifications.mockRejectedValue(networkError());

    const { result } = renderHook(() => useNotificationList());
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.items).toEqual([]);
    expect(result.current.unavailable).toBe(true);
    expect(result.current.error).toBeNull();
  });

  it("keeps a real server failure as an error", async () => {
    const serverError = new AxiosError("500", "ERR_BAD_RESPONSE", undefined, undefined, {
      status: 500,
    } as never);
    api.fetchNotifications.mockRejectedValue(serverError);

    const { result } = renderHook(() => useNotificationList());
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.error).toBe("Impossible de charger les notifications.");
    expect(result.current.unavailable).toBe(false);
  });

  it("does not fail when a notification is opened without network", async () => {
    api.fetchNotifications.mockResolvedValue(page("n1"));
    api.markNotificationRead.mockRejectedValue(networkError());
    const { result } = renderHook(() => useNotificationList());
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.markRead("n1");
    });

    expect(result.current.items[0]?.readAt).toBeNull();
  });

  it("marks a notification as read when the network answers", async () => {
    api.fetchNotifications.mockResolvedValue(page("n1"));
    api.markNotificationRead.mockResolvedValue(notification("n1", "2026-12-03T09:00:00.000Z"));
    const { result } = renderHook(() => useNotificationList());
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.markRead("n1");
    });

    expect(result.current.items[0]?.readAt).toBe("2026-12-03T09:00:00.000Z");
  });
});

describe("useUnreadNotificationCount", () => {
  beforeEach(() => {
    store.clear();
    vi.clearAllMocks();
  });

  it("keeps the last known count when the network is down", async () => {
    api.fetchUnreadCount.mockResolvedValueOnce(4);
    const first = renderHook(() => useUnreadNotificationCount());
    await waitFor(() => expect(first.result.current).toBe(4));
    first.unmount();

    api.fetchUnreadCount.mockRejectedValue(networkError());
    const { result } = renderHook(() => useUnreadNotificationCount());

    await waitFor(() => expect(result.current).toBe(4));
  });
});
