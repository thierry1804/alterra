import { useEffect, useRef } from "react";
import { useAuth } from "./useAuth";
import { refreshOfflineCopiesIfDue } from "../lib/offline-prefetch";

/** Prépare les copies hors ligne à la connexion et au retour du réseau, sans bloquer l'écran. */
export function useOfflineCopiesPrefetch(): void {
  const { user } = useAuth();
  const userRef = useRef(user);
  userRef.current = user;
  const userId = user?.id;

  useEffect(() => {
    if (!userId) return;
    const refresh = () => {
      if (userRef.current) void refreshOfflineCopiesIfDue(userRef.current).catch(() => undefined);
    };
    refresh();
    window.addEventListener("online", refresh);
    return () => window.removeEventListener("online", refresh);
  }, [userId]);
}
