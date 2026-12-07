import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";
import {
  fetchActivityRequests,
  fetchClarificationRequests,
  fetchWorkerRequests,
} from "../lib/workflows";
import { useSiteScope } from "../lib/site-scope";
import { hasPermission } from "../lib/permissions";
import { useAuth } from "./useAuth";

export interface NavCounts {
  requests: number;
  pointages: number;
  payments: number;
  technical: number;
  bordereaux: number;
  export: number;
  /** Étapes ajoutées du processus confiées au rôle. */
  steps: number;
  hasSteps: boolean;
  /** Des rapports personnalisés sont visibles par l'utilisateur. */
  hasReports: boolean;
}

const REFRESH_MS = 60_000;

/** Ce qui attend un geste : demandes, pointages à valider, validations techniques, bordereaux à valider ou à exporter. */
export function useNavCounts(): NavCounts {
  const { user } = useAuth();
  const decidesRequests = hasPermission(user, "demande:decider");
  const [siteId] = useSiteScope();

  const pending = useQuery({
    queryKey: ["nav", "counts", siteId],
    queryFn: () =>
      api
        .get<Omit<NavCounts, "requests">>("/nav/counts", {
          params: { siteId: siteId || undefined },
        })
        .then((r) => r.data),
    refetchInterval: REFRESH_MS,
    staleTime: REFRESH_MS,
    enabled: Boolean(user),
  });

  const requests = useQuery({
    queryKey: ["nav", "pending-requests"],
    queryFn: async () => {
      const [activities, workers, clarifications] = await Promise.all([
        fetchActivityRequests("PENDING"),
        fetchWorkerRequests("PENDING"),
        fetchClarificationRequests("OPEN"),
      ]);
      return activities.length + workers.length + clarifications.length;
    },
    refetchInterval: REFRESH_MS,
    staleTime: REFRESH_MS,
    enabled: decidesRequests,
  });

  return {
    requests: requests.data ?? 0,
    pointages: pending.data?.pointages ?? 0,
    payments: pending.data?.payments ?? 0,
    technical: pending.data?.technical ?? 0,
    bordereaux: pending.data?.bordereaux ?? 0,
    export: pending.data?.export ?? 0,
    steps: pending.data?.steps ?? 0,
    hasSteps: pending.data?.hasSteps ?? false,
    hasReports: pending.data?.hasReports ?? false,
  };
}
