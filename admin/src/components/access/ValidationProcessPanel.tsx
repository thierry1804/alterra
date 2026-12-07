import { useQuery } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ChevronDown, ChevronUp, Pencil } from "lucide-react";
import { processApi, stepRoles } from "../../lib/process";
import ProcessCanvas from "../process/ProcessCanvas";
import { Button } from "../ui/button";
import { QueryError } from "../ui/QueryError";

/** Le processus publié et ses anomalies, au-dessus de la grille des permissions. */
export default function ValidationProcessPanel() {
  const { data, isError, refetch } = useQuery({
    queryKey: ["process"],
    queryFn: processApi.overview,
  });
  const [open, setOpen] = useState(true);
  const roles = data?.roles;

  const actors = useCallback(
    (step: { roleIds: string[] }) => {
      const names = stepRoles(step, roles ?? []).map((role) =>
        role.activeUsers > 0 ? role.name : `${role.name} (aucun compte)`,
      );
      return names.length > 0 ? names.join(", ") : "Aucun rôle autorisé";
    },
    [roles],
  );

  if (isError) return <QueryError what="le processus" onRetry={() => void refetch()} />;
  if (!data) return <p className="text-sm text-muted">Chargement du processus…</p>;

  const { published, anomalies } = data;
  return (
    <section
      aria-labelledby="process-panel-title"
      className="space-y-3 rounded-lg border border-zinc-200 bg-white p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 id="process-panel-title" className="text-sm font-semibold text-zinc-900">
            Processus de validation{published ? ` (version ${published.version})` : ""}
          </h2>
          <p className="text-sm text-muted">
            Qui peut faire chaque étape, d'après les droits enregistrés.{" "}
            <Link
              to="/processus"
              className="alterra-focus inline-flex items-center gap-1 underline"
            >
              <Pencil className="h-3 w-3" aria-hidden /> Modifier le processus
            </Link>
          </p>
        </div>
        {published && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            aria-expanded={open}
            onClick={() => setOpen((value) => !value)}
          >
            {open ? (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden />
            )}
            {open ? "Masquer le schéma" : "Afficher le schéma"}
          </Button>
        )}
      </div>

      {anomalies.length > 0 ? (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <p className="flex items-center gap-1.5 font-semibold">
            <AlertTriangle className="h-4 w-4" aria-hidden />
            {anomalies.length > 1 ? `${anomalies.length} anomalies` : "1 anomalie"}
          </p>
          <ul aria-label="Anomalies du processus" className="list-disc pl-5">
            {anomalies.map((anomaly) => (
              <li key={anomaly}>{anomaly}</li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="text-sm text-muted">Aucune anomalie.</p>
      )}

      {!published ? (
        <p className="text-sm text-muted">Aucun processus publié.</p>
      ) : (
        open && (
          <ProcessCanvas
            embedded
            steps={published.steps}
            transitions={published.transitions}
            choices={data}
            actions={published.actions}
            actors={actors}
          />
        )
      )}
    </section>
  );
}
