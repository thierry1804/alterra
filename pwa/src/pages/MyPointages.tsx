import { isOwnedByCurrentUser } from "../lib/local-owner";
import { useUnsavedWork } from "../lib/unsaved-work";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { useAuth } from "../hooks/useAuth";
import { useSyncState } from "../hooks/useSyncState";
import { api } from "../lib/api";
import { db } from "../db/db";
import {
  fetchMyPointages,
  formatPointageAmount,
  pointageStatusClass,
  POINTAGE_STATUS_LABELS,
  type Pointage,
  type WorkerSummary,
} from "../lib/pointages";
import { uploadPointagePhoto } from "../lib/pointage-photo";
import { STALE_AFTER_MS, cachedFetch, isNetworkError } from "../lib/offline-cache";
import { buildLocalRows, listAvailableDates, missingWorkerIds } from "../lib/my-pointages";
import { workflowErrorMessage } from "../lib/workflows";
import PhotoCapture from "../components/pointage/PhotoCapture";
import Button from "../components/ui/Button";
import IconButton from "../components/ui/IconButton";
import PageHeader from "../components/ui/PageHeader";
import SearchPicker from "../components/ui/SearchPicker";
import { parcelKeywords, parcelLabel } from "../lib/parcels";
import { getRecentParcelIds, rememberParcel } from "../lib/recent-parcels";
import { cn } from "../lib/cn";
import { LoadingScreen, EmptyHint } from "../components/ui/feedback";
import { IconSync } from "../components/icons";
import { POINTAGES_UPDATED_EVENT } from "../hooks/useRejectedCount";

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString("fr-MG", { day: "2-digit", month: "short" });
}

interface EditDraft {
  quantity: string;
  subActivityId: string;
  parcelleId: string;
  date: string;
  resubmitReason: string;
  photoBlob: Blob | null;
  photoPreview: string | null;
}

export default function MyPointages() {
  const { user } = useAuth();
  const liveActivities = useLiveQuery(() => db.activities.filter((a) => a.active).toArray(), []);
  const activities = useMemo(() => liveActivities ?? [], [liveActivities]);
  const liveParcelles = useLiveQuery(() => db.parcelles.toArray(), []);
  const liveZones = useLiveQuery(() => db.zones.toArray(), []);
  const parcelleOptions = useMemo(() => {
    const zoneNames = new Map((liveZones ?? []).map((z) => [z.id, z.name]));
    return (liveParcelles ?? [])
      .filter((p) => !user?.siteId || p.siteId === user.siteId)
      .map((p) => ({
        id: p.id,
        label: `${zoneNames.get(p.zoneId) ?? ""} · ${parcelLabel(p)}`,
        keywords: [...parcelKeywords(p), zoneNames.get(p.zoneId) ?? ""],
      }))
      .sort((a, b) => a.label.localeCompare(b.label, "fr", { numeric: true }));
  }, [liveParcelles, liveZones, user?.siteId]);

  const liveRecentParcelIds = useLiveQuery(() => getRecentParcelIds(), []);
  const recentParcelIds = liveRecentParcelIds ?? [];
  const allActivities = useLiveQuery(() => db.activities.toArray(), []);
  const liveWorkers = useLiveQuery(() => db.workers.toArray(), []);
  const livePending = useLiveQuery(
    async () => (await db.pointages.toArray()).filter(isOwnedByCurrentUser),
    [],
  );
  const liveSynced = useLiveQuery(() => db.pointings_synced.toArray(), []);
  const sync = useSyncState();

  const [pointages, setPointages] = useState<Pointage[]>([]);
  const [extraWorkers, setExtraWorkers] = useState<Map<string, WorkerSummary>>(new Map());
  const [source, setSource] = useState<"fresh" | "stale" | "unavailable">("fresh");
  const hasLoaded = useRef(false);
  const inFlight = useRef(false);
  const requestedWorkers = useRef(new Set<string>());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, EditDraft>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [dateFilter, setDateFilter] = useState<string | null>(null);

  useUnsavedWork(Object.keys(drafts).length > 0);

  const loadData = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!user) return;
      if (opts?.silent && inFlight.current) return;
      inFlight.current = true;
      if (!opts?.silent) {
        setLoading(true);
        setError(null);
      }
      try {
        const {
          data: rows,
          stale,
          slow,
        } = await cachedFetch(`my-pointages:${user.id}`, () => fetchMyPointages(user.id), {
          staleAfterMs: STALE_AFTER_MS,
          onFresh: (fresh) => {
            setPointages(fresh);
            setSource("fresh");
          },
        });
        if (opts?.silent && slow) return;
        hasLoaded.current = true;
        setPointages(rows);
        setSource(stale ? "stale" : "fresh");
      } catch (err) {
        if (isNetworkError(err)) {
          setSource(hasLoaded.current ? "stale" : "unavailable");
        } else if (!opts?.silent) {
          setError(workflowErrorMessage(err, "Chargement de vos pointages échoué."));
        }
      } finally {
        inFlight.current = false;
        if (!opts?.silent) setLoading(false);
      }
    },
    [user],
  );

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Pas de push : on repolle en tâche de fond pour refléter une validation/un rejet sans recharger.
  useEffect(() => {
    const interval = setInterval(() => void loadData({ silent: true }), 20_000);
    const onFocus = () => void loadData({ silent: true });
    window.addEventListener("focus", onFocus);
    window.addEventListener(POINTAGES_UPDATED_EVENT, onFocus);
    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener(POINTAGES_UPDATED_EVENT, onFocus);
    };
  }, [loadData]);

  const previousSync = useRef({ online: sync.online, pendingCount: sync.pendingCount });
  useEffect(() => {
    const previous = previousSync.current;
    previousSync.current = { online: sync.online, pendingCount: sync.pendingCount };
    if ((!previous.online && sync.online) || sync.pendingCount < previous.pendingCount) {
      void loadData({ silent: true });
    }
  }, [sync.online, sync.pendingCount, loadData]);

  const workersMap = useMemo(() => {
    const map = new Map<string, { firstName: string; lastName: string }>(extraWorkers);
    for (const worker of liveWorkers ?? []) map.set(worker.id, worker);
    return map;
  }, [extraWorkers, liveWorkers]);

  useEffect(() => {
    if (liveWorkers === undefined) return;
    const known = new Map(liveWorkers.map((worker) => [worker.id, worker]));
    const missing = missingWorkerIds(
      pointages.map((pointage) => pointage.workerId),
      known,
    ).filter((id) => !requestedWorkers.current.has(id));
    if (missing.length === 0) return;
    missing.forEach((id) => requestedWorkers.current.add(id));
    void Promise.allSettled(
      missing.map((id) => api.get<WorkerSummary>(`/workers/${id}`).then((r) => r.data)),
    ).then((results) => {
      const found = results.flatMap((result) =>
        result.status === "fulfilled" ? [result.value] : [],
      );
      if (found.length > 0) {
        setExtraWorkers(
          (current) => new Map([...current, ...found.map((w) => [w.id, w] as const)]),
        );
      }
    });
  }, [pointages, liveWorkers]);

  const activitiesMap = useMemo(() => new Map(activities.map((a) => [a.id, a])), [activities]);

  // Dates ayant au moins un pointage, les plus récentes d'abord — la plus récente est la sélection
  // par défaut (dernière date avec pointage), sans jamais proposer une date vide.
  const localRows = useMemo(
    () =>
      buildLocalRows(
        livePending ?? [],
        new Set((liveSynced ?? []).map((row) => row.clientUuid)),
        new Map((allActivities ?? []).map((activity) => [activity.id, activity])),
      ),
    [livePending, liveSynced, allActivities],
  );

  const availableDates = useMemo(
    () =>
      listAvailableDates(
        pointages.map((p) => p.date),
        localRows,
      ),
    [pointages, localRows],
  );

  useEffect(() => {
    if (dateFilter === null && availableDates.length > 0) {
      setDateFilter(availableDates[0]);
    }
  }, [availableDates, dateFilter]);

  const visiblePointages = useMemo(
    () => (dateFilter ? pointages.filter((p) => p.date.slice(0, 10) === dateFilter) : pointages),
    [pointages, dateFilter],
  );

  const visibleLocalRows = useMemo(
    () =>
      dateFilter ? localRows.filter((row) => row.date.slice(0, 10) === dateFilter) : localRows,
    [localRows, dateFilter],
  );

  function formatDateLong(value: string): string {
    return new Date(value).toLocaleDateString("fr-MG", {
      weekday: "short",
      day: "2-digit",
      month: "short",
    });
  }

  function draftFor(pointage: Pointage): EditDraft {
    return (
      drafts[pointage.id] ?? {
        quantity: pointage.quantity,
        subActivityId: pointage.subActivityId,
        parcelleId: pointage.parcelleId ?? "",
        date: pointage.date.slice(0, 10),
        resubmitReason: "",
        photoBlob: null,
        photoPreview: null,
      }
    );
  }

  function updateDraft(pointage: Pointage, patch: Partial<EditDraft>) {
    setDrafts((current) => ({
      ...current,
      [pointage.id]: { ...draftFor(pointage), ...patch },
    }));
  }

  async function handleResubmit(pointage: Pointage) {
    const draft = draftFor(pointage);
    if (parcelleOptions.length > 0 && !draft.parcelleId) {
      setError("Choisissez la zone et la parcelle (ou la pépinière) avant de renvoyer.");
      return;
    }
    if (draft.resubmitReason.trim().length < 10) {
      setError("Expliquez la correction en au moins 10 caractères.");
      return;
    }

    setBusyId(pointage.id);
    setError(null);
    setMessage(null);
    try {
      const photoKey = draft.photoBlob ? await uploadPointagePhoto(draft.photoBlob) : undefined;

      await api.patch(`/pointages/${pointage.id}/resubmit`, {
        quantity: Number(draft.quantity),
        subActivityId: draft.subActivityId,
        parcelleId: draft.parcelleId || undefined,
        date: draft.date,
        photoKey,
        resubmitReason: draft.resubmitReason.trim(),
      });

      if (draft.parcelleId) await rememberParcel(draft.parcelleId);
      setMessage("Pointage corrigé et renvoyé pour validation.");
      setDrafts((current) => {
        const next = { ...current };
        delete next[pointage.id];
        return next;
      });
      setOpenId(null);
      await loadData();
      window.dispatchEvent(new Event(POINTAGES_UPDATED_EVENT));
    } catch (err) {
      setError(workflowErrorMessage(err, "Envoi de la correction échoué."));
    } finally {
      setBusyId(null);
    }
  }

  if (loading) {
    return <LoadingScreen label="Chargement de vos pointages…" />;
  }

  return (
    <div className="space-y-4 p-4">
      <PageHeader
        title="Mes pointages"
        subtitle="Suivez vos saisies. Un rejet se corrige et se renvoie."
        action={<IconButton icon={IconSync} label="Actualiser" onClick={() => void loadData()} />}
      />

      {availableDates.length > 0 && (
        <div
          className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1"
          role="tablist"
          aria-label="Jour de saisie"
        >
          {availableDates.slice(0, 14).map((d) => {
            const selected = (dateFilter ?? availableDates[0]) === d;
            return (
              <button
                key={d}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setDateFilter(d)}
                className={cn(
                  "alterra-focus min-h-9 shrink-0 rounded-full border px-3.5 text-sm font-medium capitalize",
                  selected
                    ? "border-zinc-900 bg-zinc-900 text-white"
                    : "border-zinc-200 bg-white text-zinc-700",
                )}
              >
                {formatDateLong(d)}
              </button>
            );
          })}
        </div>
      )}

      {source === "stale" && (
        <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Hors connexion : liste enregistrée sur cet appareil, mise à jour dès le retour du réseau.
        </p>
      )}
      {source === "unavailable" && (
        <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Hors connexion : l&apos;historique n&apos;est pas encore enregistré sur cet appareil. Vos
          saisies en attente restent visibles.
        </p>
      )}

      {visiblePointages.length + visibleLocalRows.length > 0 && (
        <div className="rounded-2xl bg-brand-tint p-4">
          <p className="text-xs font-semibold text-brand">
            {visiblePointages.filter((row) => row.status === "VALIDATED").length} validé(s) sur{" "}
            {visiblePointages.length + visibleLocalRows.length}
          </p>
          <p className="alterra-display alterra-num text-3xl font-extrabold text-brand">
            {formatPointageAmount(
              visiblePointages.reduce((total, row) => total + Number(row.amount), 0) +
                visibleLocalRows.reduce(
                  (total, row) => total + (row.state === "pending" ? (row.amount ?? 0) : 0),
                  0,
                ),
            )}
          </p>
        </div>
      )}

      {error && (
        <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}
      {message && (
        <p className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          {message}
        </p>
      )}

      {pointages.length === 0 && localRows.length === 0 ? (
        <EmptyHint>
          {source === "unavailable"
            ? "Historique indisponible hors connexion."
            : "Aucun pointage saisi pour le moment."}
        </EmptyHint>
      ) : visiblePointages.length === 0 && visibleLocalRows.length === 0 ? (
        <EmptyHint>Aucun pointage pour cette date.</EmptyHint>
      ) : (
        <ul className="space-y-2">
          {visibleLocalRows.map((row) => {
            const worker = workersMap.get(row.workerId);
            const activity = activitiesMap.get(row.subActivityId);
            const rejected = row.state === "rejected";
            return (
              <li key={row.key} className="rounded-2xl border border-zinc-200 bg-white p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-zinc-900">
                      {worker ? `${worker.firstName} ${worker.lastName}` : row.workerId}
                    </p>
                    <p className="text-xs text-zinc-600">
                      {activity?.label ?? row.subActivityId} · {formatDate(row.date)}
                      {row.amount === null ? "" : ` · ${formatPointageAmount(row.amount)}`}
                    </p>
                    {rejected && row.reason && (
                      <p className="mt-1 text-xs text-red-700">Rejet : {row.reason}</p>
                    )}
                  </div>
                  <span
                    className={cn(
                      "shrink-0 rounded-full border px-2 py-0.5 text-xs font-medium",
                      rejected
                        ? "border-red-200 bg-red-50 text-red-800"
                        : "border-amber-200 bg-amber-50 text-amber-900",
                    )}
                  >
                    {rejected ? "Rejeté à l'envoi" : "À envoyer"}
                  </span>
                </div>
              </li>
            );
          })}
          {visiblePointages.map((pointage) => {
            const worker = workersMap.get(pointage.workerId);
            const activity = activitiesMap.get(pointage.subActivityId);
            const isOpen = openId === pointage.id;
            const isRejected = pointage.status === "REJECTED";
            const draft = draftFor(pointage);

            return (
              <li key={pointage.id} className="rounded-2xl border border-zinc-200 bg-white p-3">
                <button
                  type="button"
                  className="flex w-full items-start justify-between gap-3 text-left"
                  onClick={() => setOpenId(isOpen ? null : pointage.id)}
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-zinc-900">
                      {worker ? `${worker.firstName} ${worker.lastName}` : pointage.workerId}
                    </p>
                    <p className="text-xs text-zinc-600">
                      {activity?.label ?? pointage.subActivityId} · {formatDate(pointage.date)} ·{" "}
                      {formatPointageAmount(pointage.amount)}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full border px-2 py-0.5 text-xs font-medium ${pointageStatusClass(pointage.status)}`}
                  >
                    {POINTAGE_STATUS_LABELS[pointage.status]}
                  </span>
                </button>

                {isOpen && !isRejected && (
                  <div className="mt-3 space-y-1 border-t border-zinc-200 pt-3 text-sm">
                    {pointage.status === "VALIDATED" && pointage.validatedAt && (
                      <p className="text-zinc-600">Validé le {formatDate(pointage.validatedAt)}</p>
                    )}
                    {pointage.status === "PENDING" && (
                      <p className="text-zinc-500">En attente de validation.</p>
                    )}
                    {pointage.status === "NEEDS_CLARIFICATION" && (
                      <p className="text-amber-800">
                        Une précision a été demandée - voir l&apos;onglet Précisions.
                      </p>
                    )}
                  </div>
                )}

                {isOpen && isRejected && (
                  <div className="mt-3 space-y-3 border-t border-red-200 pt-3">
                    <p className="text-xs text-red-700">Rejet : {pointage.rejectionReason}</p>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label className="text-xs text-zinc-600">Quantité</label>
                        <input
                          type="number"
                          min="0.01"
                          step="0.01"
                          value={draft.quantity}
                          onChange={(e) => updateDraft(pointage, { quantity: e.target.value })}
                          className="w-full rounded-md border border-zinc-300 px-2 py-1.5 text-sm"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-xs text-zinc-600">Date</label>
                        <input
                          type="date"
                          value={draft.date}
                          onChange={(e) => updateDraft(pointage, { date: e.target.value })}
                          className="w-full rounded-md border border-zinc-300 px-2 py-1.5 text-sm"
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs text-zinc-600">Activité</label>
                      <select
                        value={draft.subActivityId}
                        onChange={(e) => updateDraft(pointage, { subActivityId: e.target.value })}
                        className="w-full rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-sm"
                      >
                        {activity && !activitiesMap.has(activity.id) && (
                          <option value={activity.id}>{activity.label}</option>
                        )}
                        {activities.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    {parcelleOptions.length > 0 && (
                      <SearchPicker
                        label="Zone et parcelle"
                        placeholder="Choisir la parcelle"
                        searchPlaceholder="Code, nom ou zone…"
                        options={parcelleOptions}
                        value={draft.parcelleId}
                        recentIds={recentParcelIds}
                        onChange={(parcelleId) => updateDraft(pointage, { parcelleId })}
                      />
                    )}

                    <PhotoCapture
                      label="Photo"
                      previewUrl={draft.photoPreview}
                      workerName={worker ? `${worker.firstName} ${worker.lastName}` : undefined}
                      onCapture={(blob) =>
                        updateDraft(pointage, {
                          photoBlob: blob,
                          photoPreview: URL.createObjectURL(blob),
                        })
                      }
                      onClear={() => updateDraft(pointage, { photoBlob: null, photoPreview: null })}
                    />

                    <div className="space-y-1">
                      <label className="text-xs text-zinc-600">
                        Explication de la correction (min. 10 caractères)
                      </label>
                      <textarea
                        value={draft.resubmitReason}
                        onChange={(e) => updateDraft(pointage, { resubmitReason: e.target.value })}
                        className="min-h-16 w-full rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-sm"
                      />
                    </div>

                    <Button
                      type="button"
                      className="w-full"
                      disabled={busyId === pointage.id}
                      onClick={() => void handleResubmit(pointage)}
                    >
                      {busyId === pointage.id ? "Envoi…" : "Corriger et renvoyer"}
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
