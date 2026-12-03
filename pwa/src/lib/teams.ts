import { api } from "./api";
import { hasPermission } from "./permissions";
import type { AuthUser } from "./session";

export interface TeamChef {
  id: string;
  firstName: string;
  lastName: string;
  email: string | null;
  teamId?: string | null;
}

export interface TeamMember {
  id: string;
  matricule: string;
  firstName: string;
  lastName: string;
  teamId: string | null;
}

export interface TeamSummary {
  id: string;
  siteId: string;
  name: string;
  chefId: string | null;
  active: boolean;
  createdAt: string;
  chef: TeamChef | null;
  memberCount: number;
}

export interface TeamDetail extends TeamSummary {
  members: TeamMember[];
}

export interface WorkerSearchHit {
  id: string;
  matricule: string;
  firstName: string;
  lastName: string;
  teamId: string | null;
}

export interface TeamsBundle {
  teams: TeamSummary[];
  details: TeamDetail[];
  chefs: TeamSummary["chef"][];
}

export async function fetchTeamsBundle(options: {
  isCde: boolean;
  isCds: boolean;
  teamId: string | null | undefined;
}): Promise<TeamsBundle> {
  const list = await api.get<{ data: TeamSummary[] }>("/teams", { params: { active: "true" } });
  const teams = options.isCde
    ? list.data.data.filter((team) => team.id === options.teamId)
    : list.data.data;
  const details = await Promise.all(
    teams.map((team) => api.get<TeamDetail>(`/teams/${team.id}`).then((r) => r.data)),
  );
  const chefs = options.isCds
    ? (await api.get<{ data: TeamSummary["chef"][] }>("/teams/chef-candidates")).data.data
    : [];
  return { teams, details, chefs };
}

export function teamFromLocalWorkers(
  owner: { teamId: string | null | undefined; siteId: string | null | undefined },
  workers: readonly TeamMember[],
): TeamsBundle | null {
  if (!owner.teamId) return null;
  const members = workers
    .filter((worker) => worker.teamId === owner.teamId)
    .map((worker) => ({
      id: worker.id,
      matricule: worker.matricule,
      firstName: worker.firstName,
      lastName: worker.lastName,
      teamId: worker.teamId,
    }));
  if (members.length === 0) return null;
  const detail: TeamDetail = {
    id: owner.teamId,
    siteId: owner.siteId ?? "",
    name: "Mon équipe",
    chefId: null,
    active: true,
    createdAt: "",
    chef: null,
    memberCount: members.length,
    members,
  };
  return { teams: [detail], details: [detail], chefs: [] };
}

export function teamsCopyKey(userId: string | undefined): string {
  return `teams:${userId ?? "anonyme"}`;
}

/** Le chef de service gère les équipes ; le chef d'équipe ne gère que les membres de la sienne. */
export function teamRoles(user: AuthUser | null | undefined): { isCds: boolean; isCde: boolean } {
  const isCds = hasPermission(user, "equipe:ecriture");
  return { isCds, isCde: hasPermission(user, "equipe:membres") && !isCds };
}
