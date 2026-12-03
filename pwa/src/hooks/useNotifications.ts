import { useCallback, useEffect, useState } from "react";
import { useAuth } from "./useAuth";
import { STALE_AFTER_MS, cachedFetch, isNetworkError } from "../lib/offline-cache";
import {
  fetchNotifications,
  fetchUnreadCount,
  markAllNotificationsRead,
  markNotificationRead,
  NOTIFICATIONS_UPDATED_EVENT,
  type AppNotification,
} from "../lib/notifications";
import { connectSocket, disconnectSocket, isSocketConnected } from "../lib/socket";

const POLL_INTERVAL_MS = 60_000;

export function useUnreadNotificationCount(): number {
  const { user, isAuthenticated } = useAuth();
  const [count, setCount] = useState(0);

  const refresh = useCallback(async () => {
    if (!isAuthenticated || !user) {
      setCount(0);
      return;
    }
    try {
      const { data } = await cachedFetch(`unread-count:${user.id}`, fetchUnreadCount);
      setCount(data);
    } catch {
      // prochain poll
    }
  }, [isAuthenticated, user]);

  useEffect(() => {
    if (!isAuthenticated) {
      disconnectSocket();
      setCount(0);
      return;
    }
    connectSocket();
    void refresh();

    const interval = setInterval(() => {
      if (!isSocketConnected()) void refresh();
    }, POLL_INTERVAL_MS);

    window.addEventListener("focus", refresh);
    window.addEventListener(NOTIFICATIONS_UPDATED_EVENT, refresh);

    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", refresh);
      window.removeEventListener(NOTIFICATIONS_UPDATED_EVENT, refresh);
    };
  }, [isAuthenticated, refresh]);

  return count;
}

type NotificationPage = Awaited<ReturnType<typeof fetchNotifications>>;

export function useNotificationList() {
  const { user, isAuthenticated } = useAuth();
  const [items, setItems] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [stale, setStale] = useState(false);
  const [unavailable, setUnavailable] = useState(false);

  const load = useCallback(
    async (cursor?: string, opts?: { silent?: boolean }) => {
      if (!isAuthenticated || !user) {
        setItems([]);
        setLoading(false);
        return;
      }
      if (!opts?.silent) {
        setLoading(true);
        setError(null);
      }
      try {
        if (cursor) {
          const page = await fetchNotifications(cursor);
          setItems((prev) => [...prev, ...page.data]);
          setNextCursor(page.nextCursor);
          setHasMore(page.hasMore);
          return;
        }
        const applyFirstPage = (page: NotificationPage) => {
          setItems(page.data);
          setNextCursor(page.nextCursor);
          setHasMore(page.hasMore);
        };
        const {
          data: page,
          stale: isStale,
          slow,
        } = await cachedFetch(`notifications:${user.id}`, () => fetchNotifications(), {
          staleAfterMs: STALE_AFTER_MS,
          onFresh: (fresh) => {
            applyFirstPage(fresh);
            setStale(false);
          },
        });
        if (opts?.silent && slow) return;
        applyFirstPage(page);
        setStale(isStale);
        setUnavailable(false);
      } catch (err) {
        if (isNetworkError(err) && !cursor) {
          setUnavailable(true);
        } else if (!opts?.silent) {
          setError(
            isNetworkError(err)
              ? "Pas de réseau : la suite s'affichera dès le retour du réseau."
              : "Impossible de charger les notifications.",
          );
        }
      } finally {
        if (!opts?.silent) setLoading(false);
      }
    },
    [isAuthenticated, user],
  );

  useEffect(() => {
    void load();
    const onUpdate = () => void load(undefined, { silent: true });
    window.addEventListener(NOTIFICATIONS_UPDATED_EVENT, onUpdate);
    return () => {
      window.removeEventListener(NOTIFICATIONS_UPDATED_EVENT, onUpdate);
    };
  }, [load]);

  const markRead = useCallback(async (id: string) => {
    try {
      const updated = await markNotificationRead(id);
      setItems((prev) => prev.map((n) => (n.id === id ? updated : n)));
    } catch (err) {
      if (!isNetworkError(err)) throw err;
    }
  }, []);

  const markAll = useCallback(async () => {
    try {
      await markAllNotificationsRead();
      setItems((prev) =>
        prev.map((n) => (n.readAt ? n : { ...n, readAt: new Date().toISOString() })),
      );
    } catch (err) {
      if (!isNetworkError(err)) throw err;
      setError("Pas de réseau : « Tout lire » sera possible dès le retour du réseau.");
    }
  }, []);

  return {
    items,
    loading,
    error,
    hasMore,
    stale,
    unavailable,
    nextCursor,
    loadMore: () => (nextCursor ? load(nextCursor) : undefined),
    refresh: () => load(),
    markRead,
    markAll,
  };
}
