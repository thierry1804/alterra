import { WorkerStatus } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";
import { signAccessToken } from "../lib/jwt.js";
import { resetRedisForTests } from "../lib/redis.js";
import { SYSTEM_ROLE_IDS } from "../services/access/system-roles.js";

const MOCK_CDS_ID = "00000000-0000-4000-8000-000000000002";
const MOCK_CDE_ID = "00000000-0000-4000-8000-000000000003";
const MOCK_SITE_ID = "00000000-0000-4000-8000-000000000010";
const MOCK_TEAM_ID = "00000000-0000-4000-8000-000000000040";
const MOCK_WORKER_ID = "00000000-0000-4000-8000-000000000060";

vi.mock("../lib/prisma.js", () => ({
  prisma: {
    team: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    user: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
    },
  },
  basePrisma: {
    user: {
      findFirst: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    worker: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn(),
    },
  },
}));

vi.mock("../lib/prisma-base.js", () => ({
  basePrisma: {
    user: {
      findFirst: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    worker: {
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    auditLog: {
      create: vi.fn(),
    },
  },
}));

vi.mock("../services/audit/audit.service.js", () => ({
  writeAuditLog: vi.fn(),
}));

import { prisma, basePrisma } from "../lib/prisma.js";

function cdsToken() {
  return signAccessToken({
    sub: MOCK_CDS_ID,
    roleId: SYSTEM_ROLE_IDS.CHEF_SERVICE,
    siteId: MOCK_SITE_ID,
    teamId: null,
  });
}

function cdeToken(teamId = MOCK_TEAM_ID) {
  return signAccessToken({
    sub: MOCK_CDE_ID,
    roleId: SYSTEM_ROLE_IDS.CHEF_EQUIPE,
    siteId: MOCK_SITE_ID,
    teamId,
  });
}

const mockTeam = {
  id: MOCK_TEAM_ID,
  siteId: MOCK_SITE_ID,
  name: "MNK-1",
  chefId: MOCK_CDE_ID,
  active: true,
  createdAt: new Date(),
  workers: [
    {
      id: MOCK_WORKER_ID,
      matricule: "MOC-MNK-01",
      firstName: "MOC",
      lastName: "Test",
      teamId: MOCK_TEAM_ID,
    },
  ],
};

describe("teams routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRedisForTests();
  });

  it("GET /teams lists teams for CDS", async () => {
    vi.mocked(prisma.team.findMany).mockResolvedValue([
      {
        ...mockTeam,
        _count: { workers: 1 },
      },
    ] as never);
    vi.mocked(prisma.user.findMany).mockResolvedValue([
      {
        id: MOCK_CDE_ID,
        firstName: "Chef",
        lastName: "Equipe",
        email: "cde@alterra.test",
      },
    ] as never);

    const app = createApp();
    const res = await request(app)
      .get("/api/v1/teams")
      .set("Authorization", `Bearer ${cdsToken()}`);

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].memberCount).toBe(1);
  });

  it("GET /teams resolves the chef of each team, null when absent or deleted", async () => {
    const CHEF_OK = "00000000-0000-4000-8000-0000000000a1";
    const CHEF_DELETED = "00000000-0000-4000-8000-0000000000a2";
    const createdAt = new Date("2026-01-01T00:00:00.000Z");
    const team = (id: string, name: string, chefId: string | null, workers: number) => ({
      id,
      siteId: MOCK_SITE_ID,
      name,
      chefId,
      active: true,
      createdAt,
      _count: { workers },
    });
    vi.mocked(prisma.team.findMany).mockResolvedValue([
      team("00000000-0000-4000-8000-0000000000b1", "A", CHEF_OK, 3),
      team("00000000-0000-4000-8000-0000000000b2", "B", null, 0),
      team("00000000-0000-4000-8000-0000000000b3", "C", CHEF_DELETED, 1),
    ] as never);
    vi.mocked(prisma.user.findFirst).mockImplementation((async (args: { where: { id: string } }) =>
      args.where.id === CHEF_OK
        ? { id: CHEF_OK, firstName: "Ana", lastName: "Rakoto", email: "ana@alterra.test" }
        : null) as never);
    vi.mocked(prisma.user.findMany).mockImplementation((async (args: {
      where: { id: { in: string[] } };
    }) =>
      args.where.id.in.includes(CHEF_OK)
        ? [{ id: CHEF_OK, firstName: "Ana", lastName: "Rakoto", email: "ana@alterra.test" }]
        : []) as never);

    const res = await request(createApp())
      .get("/api/v1/teams")
      .set("Authorization", `Bearer ${cdsToken()}`);

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([
      {
        id: "00000000-0000-4000-8000-0000000000b1",
        siteId: MOCK_SITE_ID,
        name: "A",
        chefId: CHEF_OK,
        active: true,
        createdAt: createdAt.toISOString(),
        chef: { id: CHEF_OK, firstName: "Ana", lastName: "Rakoto", email: "ana@alterra.test" },
        memberCount: 3,
      },
      {
        id: "00000000-0000-4000-8000-0000000000b2",
        siteId: MOCK_SITE_ID,
        name: "B",
        chefId: null,
        active: true,
        createdAt: createdAt.toISOString(),
        chef: null,
        memberCount: 0,
      },
      {
        id: "00000000-0000-4000-8000-0000000000b3",
        siteId: MOCK_SITE_ID,
        name: "C",
        chefId: CHEF_DELETED,
        active: true,
        createdAt: createdAt.toISOString(),
        chef: null,
        memberCount: 1,
      },
    ]);
  });

  it("GET /teams loads all chefs in a single query", async () => {
    const createdAt = new Date("2026-01-01T00:00:00.000Z");
    const teams = Array.from({ length: 5 }, (_, i) => ({
      id: `00000000-0000-4000-8000-0000000001${i}0`,
      siteId: MOCK_SITE_ID,
      name: `T${i}`,
      chefId: `00000000-0000-4000-8000-0000000002${i}0`,
      active: true,
      createdAt,
      _count: { workers: 0 },
    }));
    vi.mocked(prisma.team.findMany).mockResolvedValue(teams as never);
    vi.mocked(prisma.user.findFirst).mockResolvedValue(null as never);
    vi.mocked(prisma.user.findMany).mockResolvedValue([] as never);

    const res = await request(createApp())
      .get("/api/v1/teams")
      .set("Authorization", `Bearer ${cdsToken()}`);

    expect(res.status).toBe(200);
    expect(prisma.user.findFirst).not.toHaveBeenCalled();
    expect(prisma.user.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: { in: teams.map((team) => team.chefId) }, deletedAt: null },
      }),
    );
  });

  it("POST /teams creates team for CDS", async () => {
    vi.mocked(prisma.team.create).mockResolvedValue(mockTeam as never);
    vi.mocked(prisma.team.findFirst).mockResolvedValue(mockTeam as never);
    vi.mocked(prisma.user.findFirst).mockResolvedValue({
      id: MOCK_CDE_ID,
      firstName: "Chef",
      lastName: "Equipe",
      email: "cde@alterra.test",
      teamId: MOCK_TEAM_ID,
    } as never);

    const app = createApp();
    const res = await request(app)
      .post("/api/v1/teams")
      .set("Authorization", `Bearer ${cdsToken()}`)
      .send({ name: "MNK-4" });

    expect(res.status).toBe(201);
    expect(prisma.team.create).toHaveBeenCalled();
    expect(res.body.name).toBe("MNK-1");
  });

  it("POST /teams rejects CDE", async () => {
    const app = createApp();
    const res = await request(app)
      .post("/api/v1/teams")
      .set("Authorization", `Bearer ${cdeToken()}`)
      .send({ name: "MNK-9" });

    expect(res.status).toBe(403);
  });

  it("POST /teams/:id/members adds worker for CDE on own team", async () => {
    vi.mocked(prisma.team.findFirst).mockResolvedValue(mockTeam as never);
    vi.mocked(basePrisma.worker.findFirst).mockResolvedValue({
      id: "00000000-0000-4000-8000-000000000061",
      siteId: MOCK_SITE_ID,
      teamId: null,
      status: WorkerStatus.ACTIVE,
      deletedAt: null,
    } as never);
    vi.mocked(basePrisma.worker.update).mockResolvedValue({
      id: "00000000-0000-4000-8000-000000000061",
      teamId: MOCK_TEAM_ID,
    } as never);

    const app = createApp();
    const res = await request(app)
      .post(`/api/v1/teams/${MOCK_TEAM_ID}/members`)
      .set("Authorization", `Bearer ${cdeToken()}`)
      .send({ workerId: "00000000-0000-4000-8000-000000000061" });

    expect(res.status).toBe(201);
    expect(basePrisma.worker.update).toHaveBeenCalled();
  });

  it("GET /teams/:id/eligible-workers returns site workers outside the RLS team scope (CDE)", async () => {
    vi.mocked(prisma.team.findFirst).mockResolvedValue(mockTeam as never);
    const unassignedWorker = {
      id: "00000000-0000-4000-8000-000000000062",
      matricule: "MOC-MNK-02",
      firstName: "Nouveau",
      lastName: "Moc",
      teamId: null,
    };
    vi.mocked(basePrisma.worker.findMany).mockResolvedValue([unassignedWorker] as never);

    const app = createApp();
    const res = await request(app)
      .get(`/api/v1/teams/${MOCK_TEAM_ID}/eligible-workers`)
      .set("Authorization", `Bearer ${cdeToken()}`);

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([unassignedWorker]);
    // Doit interroger basePrisma (hors RLS) : le prisma scopé filtrerait déjà sur teamId=équipe
    // de l'appelant, ce qui masquerait justement les travailleurs libres qu'on veut faire remonter.
    expect(basePrisma.worker.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ siteId: MOCK_SITE_ID }) }),
    );
  });

  it("GET /teams/:id/eligible-workers excludes workers already on another team for CDE", async () => {
    vi.mocked(prisma.team.findFirst).mockResolvedValue(mockTeam as never);
    vi.mocked(basePrisma.worker.findMany).mockResolvedValue([] as never);

    const app = createApp();
    const res = await request(app)
      .get(`/api/v1/teams/${MOCK_TEAM_ID}/eligible-workers`)
      .set("Authorization", `Bearer ${cdeToken()}`);

    expect(res.status).toBe(200);
    expect(basePrisma.worker.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          OR: [{ teamId: null }, { teamId: MOCK_TEAM_ID }],
        }),
      }),
    );
  });

  it("GET /teams/:id/eligible-workers keeps site-wide visibility for CDS (transfer between teams)", async () => {
    vi.mocked(prisma.team.findFirst).mockResolvedValue(mockTeam as never);
    vi.mocked(basePrisma.worker.findMany).mockResolvedValue([] as never);

    const app = createApp();
    const res = await request(app)
      .get(`/api/v1/teams/${MOCK_TEAM_ID}/eligible-workers`)
      .set("Authorization", `Bearer ${cdsToken()}`);

    expect(res.status).toBe(200);
    const where = vi.mocked(basePrisma.worker.findMany).mock.calls[0]![0]!.where as Record<
      string,
      unknown
    >;
    expect(where.OR).toBeUndefined();
  });

  it("GET /teams/:id/eligible-workers rejects CDE for another team", async () => {
    vi.mocked(prisma.team.findFirst).mockResolvedValue(mockTeam as never);

    const app = createApp();
    const res = await request(app)
      .get(`/api/v1/teams/${MOCK_TEAM_ID}/eligible-workers`)
      .set("Authorization", `Bearer ${cdeToken("00000000-0000-4000-8000-000000000099")}`);

    expect(res.status).toBe(403);
    expect(basePrisma.worker.findMany).not.toHaveBeenCalled();
  });

  it("DELETE /teams/:id/members/:workerId removes worker", async () => {
    vi.mocked(prisma.team.findFirst).mockResolvedValue(mockTeam as never);
    vi.mocked(basePrisma.worker.findFirst).mockResolvedValue({
      id: MOCK_WORKER_ID,
      teamId: MOCK_TEAM_ID,
      deletedAt: null,
    } as never);
    vi.mocked(basePrisma.worker.update).mockResolvedValue({
      id: MOCK_WORKER_ID,
      teamId: null,
    } as never);

    const app = createApp();
    const res = await request(app)
      .delete(`/api/v1/teams/${MOCK_TEAM_ID}/members/${MOCK_WORKER_ID}`)
      .set("Authorization", `Bearer ${cdeToken()}`);

    expect(res.status).toBe(200);
    expect(basePrisma.worker.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { teamId: null } }),
    );
  });

  it("GET /teams/chef-candidates returns CDE users for CDS", async () => {
    vi.mocked(prisma.user.findMany).mockResolvedValue([
      {
        id: MOCK_CDE_ID,
        firstName: "Chef",
        lastName: "Equipe",
        email: "cde@alterra.test",
        teamId: MOCK_TEAM_ID,
      },
    ] as never);

    const app = createApp();
    const res = await request(app)
      .get("/api/v1/teams/chef-candidates")
      .set("Authorization", `Bearer ${cdsToken()}`);

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
  });
});
