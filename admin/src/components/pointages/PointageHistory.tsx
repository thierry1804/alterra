import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";

const LABELS = {
  ENTERED: "Saisie sur le terrain",
  RECEIVED: "Reçu par le serveur",
  BIO_CHECK: "Contrôle biométrique",
  CLARIFICATION_ASKED: "Précision demandée",
  CLARIFICATION_ANSWERED: "Précision apportée",
  CLARIFICATION_CLOSED: "Demande de précision clôturée",
  REJECTED: "Rejeté",
  RESUBMITTED: "Corrigé et renvoyé",
  CORRECTED: "Corrigé",
  SITE_VALIDATED: "Validé par le site",
  TECHNICAL_VALIDATED: "Validation technique",
  STEP_VALIDATED: "Étape validée",
  BORDEREAU_GENERATED: "Intégré à un bordereau",
  BORDEREAU_RETURNED: "Bordereau renvoyé",
  FINANCE_VALIDATED: "Validation finance",
  DG_VALIDATED: "Validation DG",
  EXPORTED: "Exporté vers MVola",
} as const;

const DOTS: Partial<Record<keyof typeof LABELS, string>> = {
  REJECTED: "bg-red-500",
  BORDEREAU_RETURNED: "bg-red-500",
  CLARIFICATION_ASKED: "bg-amber-500",
  SITE_VALIDATED: "bg-emerald-600",
  TECHNICAL_VALIDATED: "bg-emerald-600",
  STEP_VALIDATED: "bg-emerald-600",
  FINANCE_VALIDATED: "bg-emerald-600",
  DG_VALIDATED: "bg-emerald-600",
};

interface HistoryEvent {
  type: keyof typeof LABELS;
  at: string;
  actor: { firstName: string; lastName: string } | null;
  comment?: string;
  detail?: string;
}

function formatDateTime(value: string): string {
  return new Date(value).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
}

export default function PointageHistory({ pointageId }: { pointageId: string }) {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["pointage-history", pointageId],
    queryFn: () =>
      api
        .get<{ events: HistoryEvent[] }>(`/pointages/${pointageId}/history`)
        .then((r) => r.data.events),
  });

  if (isLoading) return <p className="text-sm text-zinc-500">Chargement de l'historique…</p>;
  if (isError || !data) {
    return (
      <p className="text-sm text-red-700">
        Historique indisponible.{" "}
        <button type="button" className="underline" onClick={() => void refetch()}>
          Réessayer
        </button>
      </p>
    );
  }

  return (
    <ol className="space-y-3 border-l border-zinc-200 pl-4 text-sm">
      {data.map((event, index) => (
        <li key={`${event.type}-${event.at}-${index}`} className="relative">
          <span
            className={`absolute -left-[1.3125rem] top-1.5 h-2.5 w-2.5 rounded-full ring-2 ring-white ${DOTS[event.type] ?? "bg-zinc-400"}`}
            aria-hidden
          />
          <p className="font-medium text-zinc-900">
            {LABELS[event.type] ?? event.type}
            {event.detail ? <span className="font-normal"> · {event.detail}</span> : null}
          </p>
          <p className="text-xs text-zinc-500">
            {formatDateTime(event.at)}
            {event.actor ? ` · ${event.actor.firstName} ${event.actor.lastName}` : ""}
          </p>
          {event.comment && <p className="text-zinc-600">« {event.comment} »</p>}
        </li>
      ))}
    </ol>
  );
}
