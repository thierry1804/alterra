import { beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.hoisted(() => vi.fn());

vi.mock("./api", () => ({ api: { get } }));

import { fetchTeamsBundle, teamFromLocalWorkers } from "./teams";

const team = (id: string) => ({
  id,
  siteId: "s1",
  name: `Équipe ${id}`,
  chefId: null,
  active: true,
  createdAt: "2026-12-01",
  chef: null,
  memberCount: 1,
});

const worker = (id: string, teamId: string | null) => ({
  id,
  matricule: `MOC-${id}`,
  firstName: "Jean",
  lastName: id,
  teamId,
});

describe("fetchTeamsBundle", () => {
  beforeEach(() => {
    get.mockReset();
    get.mockImplementation(async (url: string) => {
      if (url === "/teams") return { data: { data: [team("t1"), team("t2")] } };
      if (url === "/teams/chef-candidates") return { data: { data: [{ id: "c1" }] } };
      const id = url.replace("/teams/", "");
      return { data: { ...team(id), members: [worker("w1", id)] } };
    });
  });

  it("keeps only the caller's team for a team lead and skips the chef list", async () => {
    const bundle = await fetchTeamsBundle({ isCde: true, isCds: false, teamId: "t2" });

    expect(bundle.teams.map((t) => t.id)).toEqual(["t2"]);
    expect(bundle.details.map((t) => t.id)).toEqual(["t2"]);
    expect(bundle.chefs).toEqual([]);
    expect(get).not.toHaveBeenCalledWith("/teams/chef-candidates");
  });

  it("loads every team and the chef candidates for a service head", async () => {
    const bundle = await fetchTeamsBundle({ isCde: false, isCds: true, teamId: null });

    expect(bundle.teams.map((t) => t.id)).toEqual(["t1", "t2"]);
    expect(bundle.details).toHaveLength(2);
    expect(bundle.chefs).toEqual([{ id: "c1" }]);
  });
});

describe("teamFromLocalWorkers", () => {
  const owner = { teamId: "t1", siteId: "s1" };

  it("builds a read-only team from the workers stored on the device", () => {
    const bundle = teamFromLocalWorkers(owner, [
      worker("w1", "t1"),
      worker("w2", "t2"),
      worker("w3", "t1"),
    ]);

    expect(bundle?.teams).toHaveLength(1);
    expect(bundle?.details[0]?.members.map((m) => m.id)).toEqual(["w1", "w3"]);
    expect(bundle?.details[0]).toMatchObject({
      id: "t1",
      siteId: "s1",
      name: "Mon équipe",
      memberCount: 2,
    });
    expect(bundle?.chefs).toEqual([]);
  });

  it("returns nothing when the user has no team or no worker is stored", () => {
    expect(teamFromLocalWorkers({ teamId: null, siteId: "s1" }, [worker("w1", "t1")])).toBeNull();
    expect(teamFromLocalWorkers(owner, [worker("w2", "t2")])).toBeNull();
    expect(teamFromLocalWorkers(owner, [])).toBeNull();
  });
});
