import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../lib/api";
import TeamGroup, { type TeamGroupItem } from "../components/validation/TeamGroup";
import RejectDialog from "../components/ui/RejectDialog";
import Button from "../components/ui/Button";
import IconButton from "../components/ui/IconButton";
import { IconSync } from "../components/icons";
import ContextHelp, { GlossaryTerm } from "../components/ui/ContextHelp";
import PageHeader from "../components/ui/PageHeader";
import { cn } from "../lib/cn";
import { apiErrorMessage } from "../lib/errors";
import { syncBiometricTemplatesFromServer } from "../services/biometric/TemplateCache";
import { useAppSettings } from "../hooks/useAppSettings";
import { useAuth } from "../hooks/useAuth";
import { STALE_AFTER_MS, cachedFetch, updateCached } from "../lib/offline-cache";
import {
  countUnresolvable,
  fetchValidationBundle,
  validationCacheKey,
  withoutPointage,
  type ValidationBundle,
} from "../lib/validation";

export default function Validation() {
  const { bioValidationRequired } = useAppSettings();
  const { user } = useAuth();
  const userId = user?.id;
  const [bundle, setBundle] = useState<ValidationBundle | null>(null);
  const [stale, setStale] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Pointages déjà traités pendant la session : une réponse lente ne doit pas les ramener.
  const handledIds = useRef(new Set<string>());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [bulkTeamKey, setBulkTeamKey] = useState<string | null>(null);
  const [bulkProgress, setBulkProgress] = useState<{ done: number; total: number } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<{
    pointageId: string;
    workerName: string;
  } | null>(null);

  const loadData = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!userId) return;
      if (!opts?.silent) {
        setLoading(true);
        setLoadError(null);
      }
      const apply = (value: ValidationBundle, isStale: boolean) => {
        const pending = value.pending.filter((row) => !handledIds.current.has(row.id));
        setBundle({ ...value, pending });
        setStale(isStale);
        setLoadError(null);
      };
      try {
        void syncBiometricTemplatesFromServer().catch(() => undefined);
        const { data, stale: isStale } = await cachedFetch(
          validationCacheKey(userId),
          fetchValidationBundle,
          { staleAfterMs: STALE_AFTER_MS, onFresh: (fresh) => apply(fresh, false) },
        );
        apply(data, isStale);
      } catch {
        // En repoll silencieux, on n'affiche pas d'erreur — la prochaine tentative réessaiera.
        if (!opts?.silent) setLoadError("Impossible de charger les pointages en attente.");
      } finally {
        if (!opts?.silent) setLoading(false);
      }
    },
    [userId],
  );

  /** Retire un pointage traité de l'écran et de la copie locale, après succès côté serveur. */
  const markHandled = useCallback(
    (pointageId: string) => {
      handledIds.current.add(pointageId);
      setBundle((current) => (current ? withoutPointage(current, pointageId) : current));
      if (userId) {
        void updateCached<ValidationBundle>(validationCacheKey(userId), (copy) =>
          withoutPointage(copy, pointageId),
        );
      }
    },
    [userId],
  );

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Pas de push : on repolle pour voir sans recharger les pointages resynchronisés par le terrain.
  useEffect(() => {
    const interval = setInterval(() => {
      if (!rejectTarget && !bulkProgress) void loadData({ silent: true });
    }, 20_000);
    const onFocus = () => {
      if (!rejectTarget && !bulkProgress) void loadData({ silent: true });
    };
    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onFocus);
    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onFocus);
    };
  }, [loadData, rejectTarget, bulkProgress]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && rejectTarget) {
        setRejectTarget(null);
      }
      if (event.key === "r" || event.key === "R") {
        const target = event.target as HTMLElement | null;
        if (target?.tagName === "INPUT" || target?.tagName === "TEXTAREA") return;
        void loadData();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [loadData, rejectTarget]);

  const pointages = useMemo(() => bundle?.pending ?? [], [bundle]);
  const workersMap = useMemo(
    () => new Map((bundle?.workers ?? []).map((worker) => [worker.id, worker])),
    [bundle],
  );
  const activitiesMap = useMemo(
    () => new Map((bundle?.activities ?? []).map((activity) => [activity.id, activity])),
    [bundle],
  );
  const teamsMap = useMemo(
    () => new Map((bundle?.teams ?? []).map((team) => [team.id, team])),
    [bundle],
  );
  const unresolvableCount = useMemo(() => (bundle ? countUnresolvable(bundle) : 0), [bundle]);

  const [bioFilter, setBioFilter] = useState<"all" | "ok" | "review">("all");
  const bioOkCount = pointages.filter((row) => row.bioCheck?.result === "OK").length;

  const groupedTeams = useMemo(() => {
    const groups = new Map<string, TeamGroupItem[]>();

    pointages.forEach((pointage) => {
      const result = pointage.bioCheck?.result;
      if (bioFilter === "ok" && result !== "OK") return;
      if (bioFilter === "review" && result === "OK") return;
      const worker = workersMap.get(pointage.workerId);
      const activity = activitiesMap.get(pointage.subActivityId);
      if (!worker || !activity) return;

      const teamKey = worker.teamId ?? "none";
      const current = groups.get(teamKey) ?? [];
      current.push({ pointage, worker, activity });
      groups.set(teamKey, current);
    });

    return [...groups.entries()]
      .map(([teamKey, items]) => {
        const team = teamKey === "none" ? null : teamsMap.get(teamKey);
        const chef = team?.chef;
        const teamLabel =
          teamKey === "none"
            ? "Sans équipe"
            : (team?.name ?? (chef ? `Équipe ${chef.lastName}` : `Équipe ${teamKey.slice(0, 8)}`));

        return {
          teamKey,
          teamLabel,
          items: items.sort((a, b) => a.worker.lastName.localeCompare(b.worker.lastName)),
        };
      })
      .sort((a, b) => a.teamLabel.localeCompare(b.teamLabel));
  }, [bioFilter, pointages, workersMap, activitiesMap, teamsMap]);

  async function handleValidate(pointageId: string) {
    if (stale) return;
    setBusyId(pointageId);
    setMessage(null);
    setError(null);
    try {
      await api.patch(`/pointages/${pointageId}/validate`);
      markHandled(pointageId);
      setMessage("Pointage validé.");
    } catch (err) {
      setError(apiErrorMessage(err, "Validation échouée."));
    } finally {
      setBusyId(null);
    }
  }

  async function handleValidateTeam(_teamKey: string, items: TeamGroupItem[]) {
    if (stale) return;
    // Bypass admin (Paramètres) : tout pointage en attente devient éligible, le serveur ne
    // réclamera pas de contrôle bio non plus (assertBioOkForValidation côté backend).
    const eligible = bioValidationRequired
      ? items.filter(({ pointage }) => pointage.bioCheck?.result === "OK")
      : items;
    if (eligible.length === 0) {
      setError("Aucun pointage bio OK dans cette équipe - lancez les contrôles bio d'abord.");
      return;
    }

    setBulkTeamKey(_teamKey);
    setBulkProgress({ done: 0, total: eligible.length });
    setMessage(null);
    setError(null);

    let validated = 0;
    let skipped = 0;

    for (const { pointage } of eligible) {
      try {
        await api.patch(`/pointages/${pointage.id}/validate`);
        markHandled(pointage.id);
        validated += 1;
      } catch {
        skipped += 1;
      }
      setBulkProgress({ done: validated + skipped, total: eligible.length });
    }

    setBulkTeamKey(null);
    setBulkProgress(null);
    setMessage(
      `${validated} pointage(s) validé(s)` +
        (skipped > 0 ? ` · ${skipped} non validé(s) (bio ou erreur serveur)` : ""),
    );
  }

  function openRejectDialog(pointageId: string) {
    if (stale) return;
    const worker = workersMap.get(
      pointages.find((pointage) => pointage.id === pointageId)?.workerId ?? "",
    );
    setRejectTarget({
      pointageId,
      workerName: worker ? `${worker.firstName} ${worker.lastName}` : "ce travailleur",
    });
  }

  async function handleRejectConfirm(reason: string) {
    if (!rejectTarget || stale) return;

    setBusyId(rejectTarget.pointageId);
    setMessage(null);
    setError(null);
    try {
      await api.patch(`/pointages/${rejectTarget.pointageId}/reject`, {
        rejectionReason: reason,
      });
      markHandled(rejectTarget.pointageId);
      setMessage("Pointage rejeté.");
      setRejectTarget(null);
    } catch (err) {
      setError(apiErrorMessage(err, "Rejet échoué."));
    } finally {
      setBusyId(null);
    }
  }

  if (loading) {
    return <p className="p-4 text-sm text-zinc-600">Chargement des pointages…</p>;
  }

  return (
    <div className="space-y-4 p-4">
      <PageHeader
        title="Validation"
        subtitle="Pointages en attente par équipe. Contrôle bio requis."
        help={
          <ContextHelp id="validation" title="Comment valider ?">
            <GlossaryTerm term="Bio OK">
              Contrôle biométrique réussi - requis avant validation du paiement.
            </GlossaryTerm>
            <GlossaryTerm term="MOC">
              Main-d&apos;œuvre communautaire - travailleur du programme.
            </GlossaryTerm>
            <p>Raccourci clavier : touche R pour actualiser la liste.</p>
          </ContextHelp>
        }
        action={
          <IconButton icon={IconSync} label="Actualiser la liste" onClick={() => void loadData()} />
        }
      />

      {bioValidationRequired && pointages.length > 0 && (
        <div className="flex gap-2 overflow-x-auto" role="tablist" aria-label="Filtre contrôle bio">
          {(
            [
              { value: "all", label: `À valider ${pointages.length}` },
              { value: "ok", label: `Bio OK ${bioOkCount}` },
              { value: "review", label: `À contrôler ${pointages.length - bioOkCount}` },
            ] as const
          ).map((chip) => (
            <button
              key={chip.value}
              type="button"
              role="tab"
              aria-selected={bioFilter === chip.value}
              onClick={() => setBioFilter(chip.value)}
              className={cn(
                "alterra-focus min-h-9 shrink-0 rounded-full border px-3.5 text-sm font-medium",
                bioFilter === chip.value
                  ? "border-zinc-900 bg-zinc-900 text-white"
                  : "border-zinc-200 bg-white text-zinc-700",
              )}
            >
              {chip.label}
            </button>
          ))}
        </div>
      )}

      {error && (
        <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}
      {loadError && (
        <div className="space-y-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          <p>{loadError}</p>
          <Button type="button" variant="outline" size="sm" onClick={() => void loadData()}>
            Réessayer
          </Button>
        </div>
      )}
      {stale && (
        <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Hors ligne : données du dernier chargement. Validation et rejet reprennent au retour du
          réseau.
        </p>
      )}
      {unresolvableCount > 0 && (
        <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          {unresolvableCount} pointage(s) en attente ne peuvent pas être affichés (fiche du
          travailleur ou activité introuvable). Actualisez avec le réseau.
        </p>
      )}
      {message && (
        <p className="rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm text-zinc-700">
          {message}
        </p>
      )}

      {bundle && groupedTeams.length === 0 && unresolvableCount === 0 && (
        <div className="rounded-md border border-zinc-200 bg-zinc-50 p-4 text-sm text-zinc-700">
          <p className="font-medium text-zinc-900">
            {pointages.length > 0 ? "Aucun pointage pour ce filtre." : "Tout est validé."}
          </p>
          <p className="mt-1 text-zinc-600">
            {pointages.length > 0
              ? "Choisissez « À valider » pour tout voir."
              : "Les nouveaux pointages des chefs d'équipe apparaîtront ici."}
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-3"
            onClick={() => void loadData()}
          >
            Actualiser
          </Button>
        </div>
      )}

      {groupedTeams.map((group) => (
        <TeamGroup
          key={group.teamKey}
          teamKey={group.teamKey}
          teamLabel={group.teamLabel}
          items={group.items}
          bioValidationRequired={bioValidationRequired}
          busyId={busyId}
          readOnly={stale}
          bulkBusy={bulkTeamKey === group.teamKey}
          bulkProgress={bulkTeamKey === group.teamKey ? bulkProgress : null}
          onValidate={(pointageId) => void handleValidate(pointageId)}
          onReject={openRejectDialog}
          onValidateTeam={(teamKey, items) => void handleValidateTeam(teamKey, items)}
        />
      ))}

      <RejectDialog
        open={rejectTarget !== null}
        workerName={rejectTarget?.workerName ?? ""}
        busy={busyId === rejectTarget?.pointageId}
        onConfirm={(reason) => void handleRejectConfirm(reason)}
        onCancel={() => setRejectTarget(null)}
      />
    </div>
  );
}
