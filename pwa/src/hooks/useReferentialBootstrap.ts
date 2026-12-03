import { useEffect } from "react";
import { useAuth } from "./useAuth";
import { ACCESS } from "../components/nav/nav-config";
import { canAccess } from "../lib/permissions";
import { refreshReferentialsIfDue } from "../sync/ReferentialSync";

export function useReferentialBootstrap(): void {
  const { user } = useAuth();
  const userId = user?.id;
  const siteId = user?.siteId;
  const teamId = user?.teamId;
  const eligible =
    canAccess(user, ACCESS.fieldEntry) ||
    canAccess(user, ACCESS.presence) ||
    canAccess(user, ACCESS.teams);

  useEffect(() => {
    if (!userId || !eligible) return;
    const refresh = () => void refreshReferentialsIfDue({ siteId, teamId });
    refresh();
    window.addEventListener("online", refresh);
    return () => window.removeEventListener("online", refresh);
  }, [userId, eligible, siteId, teamId]);
}
