import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isAxiosError } from "axios";
import { useAuth } from "../hooks/useAuth";
import { hasPermission } from "../lib/permissions";
import { api } from "../lib/api";
import { db } from "../db/db";
import { STALE_AFTER_MS, cachedFetch, isNetworkError } from "../lib/offline-cache";
import {
  fetchTeamsBundle,
  teamFromLocalWorkers,
  type TeamDetail,
  type TeamSummary,
  type WorkerSearchHit,
} from "../lib/teams";
import { useSyncState } from "../hooks/useSyncState";
import Button from "../components/ui/Button";
import IconButton from "../components/ui/IconButton";
import PageHeader from "../components/ui/PageHeader";
import StickyAction from "../components/ui/StickyAction";
import { LoadingScreen, EmptyHint } from "../components/ui/feedback";
import { IconSync, IconAdd, IconTrash } from "../components/icons";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import { syncReferentials } from "../sync/ReferentialSync";

function memberLabel(member: { firstName: string; lastName: string; matricule: string }): string {
  return `${member.lastName} ${member.firstName} (${member.matricule})`;
}

function errorMessage(err: unknown, fallback: string): string {
  if (isNetworkError(err)) return "Pas de réseau : action impossible pour le moment.";
  if (isAxiosError(err)) {
    const code = err.response?.data?.code as string | undefined;
    const message = err.response?.data?.message as string | undefined;
    if (message) return message;
    if (code === "DUPLICATE") return "Ce nom d'équipe existe déjà.";
    if (code === "FORBIDDEN") return "Action non autorisée.";
  }
  return fallback;
}

interface MemberSearchProps {
  teamId: string;
  existingMemberIds: Set<string>;
  onAdd: (workerId: string) => Promise<void>;
  disabled?: boolean;
}

function MemberSearch({ teamId, existingMemberIds, onAdd, disabled }: MemberSearchProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<WorkerSearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (query.trim().length < 2) {
      setResults([]);
      return;
    }

    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const response = await api.get<{ data: WorkerSearchHit[] }>(
          `/teams/${teamId}/eligible-workers`,
          { params: { q: query.trim(), take: 20 } },
        );
        setResults(
          response.data.data.filter(
            (worker) => !existingMemberIds.has(worker.id) && worker.teamId !== teamId,
          ),
        );
      } catch {
        setResults([]);
      } finally {
        setSearching(false);
      }
    }, 300);

    return () => window.clearTimeout(timer);
  }, [query, teamId, existingMemberIds]);

  async function handleAdd(workerId: string) {
    setBusyId(workerId);
    try {
      await onAdd(workerId);
      setQuery("");
      setResults([]);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-2">
      <label className="block text-xs font-medium text-zinc-600" htmlFor={`search-${teamId}`}>
        Ajouter un travailleur
      </label>
      <input
        id={`search-${teamId}`}
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Nom, matricule ou Mvola…"
        disabled={disabled}
        className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm"
      />
      {searching && <p className="text-xs text-zinc-500">Recherche…</p>}
      {results.length > 0 && (
        <ul className="divide-y divide-zinc-200 rounded-md border border-zinc-200 bg-white">
          {results.map((worker) => (
            <li key={worker.id} className="flex items-center justify-between gap-2 px-3 py-1.5">
              <span className="text-sm text-zinc-800">{memberLabel(worker)}</span>
              <IconButton
                icon={IconAdd}
                label={`Ajouter ${memberLabel(worker)}`}
                variant="brand"
                disabled={busyId === worker.id || disabled}
                onClick={() => void handleAdd(worker.id)}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

interface TeamCardProps {
  team: TeamDetail;
  canEditStructure: boolean;
  chefs: TeamSummary["chef"][];
  readOnly: boolean;
  onRefresh: () => Promise<void>;
  onSyncCache: () => Promise<void>;
}

type TeamConfirmAction =
  { type: "deactivate" } | { type: "remove"; workerId: string; workerName: string };

function TeamCard({
  team,
  canEditStructure,
  chefs,
  readOnly,
  onRefresh,
  onSyncCache,
}: TeamCardProps) {
  const [expanded, setExpanded] = useState(!canEditStructure);
  const [name, setName] = useState(team.name);
  const [chefId, setChefId] = useState(team.chefId ?? "");
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [members, setMembers] = useState(team.members);
  const [confirmAction, setConfirmAction] = useState<TeamConfirmAction | null>(null);
  const panelId = `team-panel-${team.id}`;

  useEffect(() => {
    setName(team.name);
    setChefId(team.chefId ?? "");
    setMembers(team.members);
  }, [team]);

  const memberIds = useMemo(() => new Set(members.map((member) => member.id)), [members]);

  async function saveStructure() {
    setBusy(true);
    setLocalError(null);
    try {
      await api.patch(`/teams/${team.id}`, {
        name: name.trim(),
        chefId: chefId || null,
      });
      await onRefresh();
    } catch (err) {
      setLocalError(errorMessage(err, "Mise à jour échouée."));
    } finally {
      setBusy(false);
    }
  }

  async function deactivateTeam() {
    setBusy(true);
    setLocalError(null);
    try {
      await api.delete(`/teams/${team.id}`);
      setConfirmAction(null);
      await onRefresh();
    } catch (err) {
      setLocalError(errorMessage(err, "Désactivation échouée."));
    } finally {
      setBusy(false);
    }
  }

  async function addMember(workerId: string) {
    setLocalError(null);
    try {
      await api.post(`/teams/${team.id}/members`, { workerId });
      const detail = await api.get<TeamDetail>(`/teams/${team.id}`);
      setMembers(detail.data.members);
      await onSyncCache();
      await onRefresh();
    } catch (err) {
      setLocalError(errorMessage(err, "Ajout échoué."));
      throw err;
    }
  }

  async function removeMember(workerId: string) {
    setBusy(true);
    setLocalError(null);
    try {
      await api.delete(`/teams/${team.id}/members/${workerId}`);
      setMembers((current) => current.filter((member) => member.id !== workerId));
      setConfirmAction(null);
      await onSyncCache();
      await onRefresh();
    } catch (err) {
      setLocalError(errorMessage(err, "Retrait échoué."));
    } finally {
      setBusy(false);
    }
  }

  function handleConfirmAction() {
    if (!confirmAction) return;
    if (confirmAction.type === "deactivate") {
      void deactivateTeam();
      return;
    }
    void removeMember(confirmAction.workerId);
  }

  return (
    <section className="rounded-md border border-zinc-200 bg-white">
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={panelId}
        onClick={() => setExpanded((value) => !value)}
        className="flex w-full min-h-11 items-center justify-between gap-3 px-4 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-ring"
      >
        <div>
          <p className="text-sm font-medium text-zinc-900">{team.name}</p>
          <p className="text-xs text-zinc-600">
            {members.length} travailleur(s)
            {team.chef ? ` · Chef : ${team.chef.lastName} ${team.chef.firstName}` : ""}
            {!team.active ? " · Inactive" : ""}
          </p>
        </div>
        <span className="shrink-0 text-xs font-medium text-zinc-600">
          {expanded ? "Masquer" : "Gérer"}
        </span>
      </button>

      {expanded && (
        <div id={panelId} className="space-y-4 border-t border-zinc-200 px-4 py-4">
          {localError && (
            <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {localError}
            </p>
          )}

          {canEditStructure && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  className="block text-xs font-medium text-zinc-600"
                  htmlFor={`name-${team.id}`}
                >
                  Nom
                </label>
                <input
                  id={`name-${team.id}`}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  className="mt-1 w-full rounded-md border border-zinc-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label
                  className="block text-xs font-medium text-zinc-600"
                  htmlFor={`chef-${team.id}`}
                >
                  Chef d'équipe
                </label>
                <select
                  id={`chef-${team.id}`}
                  value={chefId}
                  onChange={(event) => setChefId(event.target.value)}
                  className="mt-1 w-full rounded-md border border-zinc-300 px-3 py-2 text-sm"
                >
                  <option value="">- Aucun -</option>
                  {chefs.map((chef) =>
                    chef ? (
                      <option key={chef.id} value={chef.id}>
                        {chef.lastName} {chef.firstName}
                        {chef.teamId && chef.teamId !== team.id ? " (autre équipe)" : ""}
                      </option>
                    ) : null,
                  )}
                </select>
              </div>
              <div className="flex flex-wrap gap-2 sm:col-span-2">
                <Button
                  type="button"
                  disabled={busy || readOnly || !name.trim()}
                  onClick={() => void saveStructure()}
                >
                  Enregistrer
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy || readOnly}
                  onClick={() => setConfirmAction({ type: "deactivate" })}
                >
                  Désactiver
                </Button>
              </div>
            </div>
          )}

          <div>
            <p className="text-xs font-medium text-zinc-600">Membres</p>
            {members.length === 0 ? (
              <p className="mt-2 text-sm text-zinc-600">Aucun travailleur dans cette équipe.</p>
            ) : (
              <ul className="mt-2 divide-y divide-zinc-200 rounded-md border border-zinc-200">
                {members.map((member) => (
                  <li
                    key={member.id}
                    className="flex items-center justify-between gap-2 px-3 py-1.5"
                  >
                    <span className="text-sm text-zinc-800">{memberLabel(member)}</span>
                    <IconButton
                      icon={IconTrash}
                      label={`Retirer ${member.firstName} ${member.lastName}`}
                      variant="destructive"
                      disabled={busy || readOnly}
                      onClick={() =>
                        setConfirmAction({
                          type: "remove",
                          workerId: member.id,
                          workerName: `${member.firstName} ${member.lastName}`,
                        })
                      }
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>

          <MemberSearch
            teamId={team.id}
            existingMemberIds={memberIds}
            onAdd={addMember}
            disabled={busy || readOnly || !team.active}
          />
        </div>
      )}

      <ConfirmDialog
        open={confirmAction !== null}
        title={
          confirmAction?.type === "deactivate"
            ? "Désactiver l'équipe ?"
            : "Retirer ce travailleur ?"
        }
        description={
          confirmAction?.type === "deactivate"
            ? `L'équipe « ${team.name} » ne sera plus active. Les travailleurs restent dans le référentiel.`
            : confirmAction?.type === "remove"
              ? `${confirmAction.workerName} sera retiré de l'équipe « ${team.name} ».`
              : ""
        }
        confirmLabel={confirmAction?.type === "deactivate" ? "Désactiver" : "Retirer"}
        destructive
        busy={busy}
        onConfirm={handleConfirmAction}
        onCancel={() => setConfirmAction(null)}
      />
    </section>
  );
}

export default function TeamManagement() {
  const { user } = useAuth();
  const isCds = hasPermission(user, "equipe:ecriture");
  const isCde = hasPermission(user, "equipe:membres") && !isCds;

  const [teams, setTeams] = useState<TeamSummary[]>([]);
  const [teamDetails, setTeamDetails] = useState<Map<string, TeamDetail>>(new Map());
  const [chefs, setChefs] = useState<TeamSummary["chef"][]>([]);
  const sync = useSyncState();
  const [source, setSource] = useState<"fresh" | "stale" | "local" | "unavailable">("fresh");
  const hasLoaded = useRef(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [newTeamName, setNewTeamName] = useState("");
  const [newTeamChefId, setNewTeamChefId] = useState("");
  const [creating, setCreating] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);

  const syncCache = useCallback(async () => {
    if (!user?.siteId) return;
    await syncReferentials({ siteId: user.siteId, teamId: user.teamId });
  }, [user?.siteId, user?.teamId]);

  const applyBundle = useCallback(
    (bundle: { teams: TeamSummary[]; details: TeamDetail[]; chefs: TeamSummary["chef"][] }) => {
      setTeams(bundle.teams);
      setTeamDetails(new Map(bundle.details.map((detail) => [detail.id, detail])));
      setChefs(bundle.chefs);
    },
    [],
  );

  const loadTeams = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!opts?.silent) {
        setLoading(true);
        setError(null);
      }
      try {
        const { data, stale, slow } = await cachedFetch(
          `teams:${user?.id ?? "anonyme"}`,
          () => fetchTeamsBundle({ isCde, isCds, teamId: user?.teamId }),
          {
            staleAfterMs: STALE_AFTER_MS,
            onFresh: (fresh) => {
              applyBundle(fresh);
              setSource("fresh");
            },
          },
        );
        if (opts?.silent && slow) return;
        hasLoaded.current = true;
        applyBundle(data);
        setSource(stale ? "stale" : "fresh");
      } catch (err) {
        if (!isNetworkError(err)) {
          if (!opts?.silent) setError(errorMessage(err, "Chargement des équipes échoué."));
        } else if (hasLoaded.current) {
          setSource("stale");
        } else {
          const workers = await db.workers.toArray().catch(() => []);
          const local = isCde
            ? teamFromLocalWorkers({ teamId: user?.teamId, siteId: user?.siteId }, workers)
            : null;
          if (local) {
            applyBundle(local);
            setSource("local");
          } else {
            setSource("unavailable");
          }
        }
      } finally {
        if (!opts?.silent) setLoading(false);
      }
    },
    [isCde, isCds, user?.id, user?.teamId, user?.siteId, applyBundle],
  );

  useEffect(() => {
    void loadTeams();
  }, [loadTeams]);

  const previousOnline = useRef(sync.online);
  useEffect(() => {
    const wasOnline = previousOnline.current;
    previousOnline.current = sync.online;
    if (!wasOnline && sync.online) void loadTeams({ silent: true });
  }, [sync.online, loadTeams]);

  const readOnly = source !== "fresh";

  async function createTeam() {
    if (!newTeamName.trim()) return;
    setCreating(true);
    setError(null);
    setMessage(null);
    try {
      await api.post("/teams", {
        name: newTeamName.trim(),
        chefId: newTeamChefId || null,
      });
      setNewTeamName("");
      setNewTeamChefId("");
      setMessage("Équipe créée.");
      setCreateOpen(false);
      await loadTeams();
      await syncCache();
    } catch (err) {
      setError(errorMessage(err, "Création échouée."));
    } finally {
      setCreating(false);
    }
  }

  if (loading) {
    return <LoadingScreen label="Chargement des équipes…" />;
  }

  return (
    <div className="space-y-4 p-4">
      <PageHeader
        title={isCds ? "Équipes" : "Mon équipe"}
        subtitle={
          isCds
            ? `${teams.length} équipe(s) sur le site.`
            : "Ajoutez ou retirez les travailleurs de votre équipe."
        }
        action={<IconButton icon={IconSync} label="Actualiser" onClick={() => void loadTeams()} />}
      />

      {(source === "stale" || source === "local") && (
        <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Hors connexion :{" "}
          {source === "stale"
            ? "équipe enregistrée sur cet appareil."
            : "travailleurs enregistrés sur cet appareil."}{" "}
          Les modifications seront possibles dès le retour du réseau.
        </p>
      )}
      {source === "unavailable" && (
        <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Hors connexion : les équipes ne sont pas encore enregistrées sur cet appareil.
        </p>
      )}

      {error && (
        <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}
      {message && (
        <p className="rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm text-zinc-700">
          {message}
        </p>
      )}

      {isCds && createOpen && (
        <section className="rounded-2xl border border-zinc-200 bg-white p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-900">Nouvelle équipe</h2>
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="alterra-focus min-h-9 rounded-full px-3 text-sm font-medium text-zinc-600"
            >
              Annuler
            </button>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-zinc-600" htmlFor="new-team-name">
                Nom
              </label>
              <input
                id="new-team-name"
                value={newTeamName}
                onChange={(event) => setNewTeamName(event.target.value)}
                placeholder="Ex. MNK-4"
                className="mt-1 w-full rounded-md border border-zinc-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-600" htmlFor="new-team-chef">
                Chef d'équipe (optionnel)
              </label>
              <select
                id="new-team-chef"
                value={newTeamChefId}
                onChange={(event) => setNewTeamChefId(event.target.value)}
                className="mt-1 w-full rounded-md border border-zinc-300 px-3 py-2 text-sm"
              >
                <option value="">- Aucun -</option>
                {chefs.map((chef) =>
                  chef ? (
                    <option key={chef.id} value={chef.id}>
                      {chef.lastName} {chef.firstName}
                      {chef.teamId ? " (équipe assignée)" : ""}
                    </option>
                  ) : null,
                )}
              </select>
            </div>
          </div>
          <Button
            type="button"
            className="mt-3"
            disabled={creating || !newTeamName.trim()}
            onClick={() => void createTeam()}
          >
            Créer l'équipe
          </Button>
        </section>
      )}

      {teams.length === 0 && source !== "unavailable" && (
        <EmptyHint>Aucune équipe active sur ce site.</EmptyHint>
      )}

      <div className="space-y-3">
        {teams.map((team) => {
          const detail = teamDetails.get(team.id);
          if (!detail) return null;
          return (
            <TeamCard
              key={team.id}
              team={detail}
              canEditStructure={isCds}
              chefs={chefs}
              readOnly={readOnly}
              onRefresh={() => loadTeams({ silent: true })}
              onSyncCache={syncCache}
            />
          );
        })}
      </div>

      {isCds && !createOpen && !readOnly && (
        <StickyAction>
          <Button
            size="lg"
            className="w-full gap-2 rounded-2xl bg-[color:var(--color-earth)] shadow-lg hover:opacity-90"
            onClick={() => setCreateOpen(true)}
          >
            Nouvelle équipe
          </Button>
        </StickyAction>
      )}
    </div>
  );
}
