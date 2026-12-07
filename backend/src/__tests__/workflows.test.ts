import { ClarificationStatus, Prisma, RequestStatus } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";
import { signAccessToken } from "../lib/jwt.js";
import { resetRedisForTests } from "../lib/redis.js";
import { SYSTEM_ROLE_IDS } from "../services/access/system-roles.js";

const MOCK_CDS_ID = "00000000-0000-4000-8000-000000000002";
const MOCK_ADMIN_ID = "00000000-0000-4000-8000-000000000001";
const MOCK_CDE_ID = "00000000-0000-4000-8000-000000000003";
const MOCK_SITE_ID = "00000000-0000-4000-8000-000000000010";
const MOCK_TEAM_ID = "00000000-0000-4000-8000-000000000040";
const MOCK_POINTAGE_ID = "00000000-0000-4000-8000-000000000070";
const MOCK_ACTIVITY_REQ_ID = "00000000-0000-4000-8000-000000000080";
const MOCK_CLAR_ID = "00000000-0000-4000-8000-000000000081";

vi.mock("../lib/prisma.js", () => ({
  prisma: {
    activityRequest: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    workerRequest: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    validationProcess: { findFirst: vi.fn() },
    clarificationRequest: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    activitySubActivity: {
      create: vi.fn(),
    },
    worker: {
      count: vi.fn(),
      create: vi.fn(),
    },
    site: {
      findUniqueOrThrow: vi.fn(),
    },
    team: {
      findUnique: vi.fn(),
    },
    user: {
      findUnique: vi.fn(),
    },
    pointage: {
      findUnique: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    $transaction: vi.fn(),
  },
}));

vi.mock("../lib/prisma-base.js", () => ({
  basePrisma: {
    auditLog: {
      create: vi.fn(),
    },
  },
}));

vi.mock("../services/audit/audit.service.js", () => ({
  writeAuditLog: vi.fn(),
}));

vi.mock("../services/notifications/notify-helpers.js", () => ({
  notifyClarificationOpen: vi.fn(),
  notifyClarificationAnswered: vi.fn(),
  notifyClarificationClosed: vi.fn(),
  notifyActivityRequestDecided: vi.fn(),
  notifyWorkerRequestDecided: vi.fn(),
}));

vi.mock("../services/storage/presigned-url.service.js", () => ({
  uploadWorkflowPhotoDirect: vi.fn(),
  getPhotoStream: vi.fn(),
}));

import { Readable } from "node:stream";
import { prisma } from "../lib/prisma.js";
import { getPhotoStream } from "../services/storage/presigned-url.service.js";

function cdsToken() {
  return signAccessToken({
    sub: MOCK_CDS_ID,
    roleId: SYSTEM_ROLE_IDS.CHEF_SERVICE,
    siteId: MOCK_SITE_ID,
    teamId: null,
  });
}

function adminToken() {
  return signAccessToken({
    sub: MOCK_ADMIN_ID,
    roleId: SYSTEM_ROLE_IDS.ADMIN,
    siteId: null,
    teamId: null,
  });
}

function cdeToken() {
  return signAccessToken({
    sub: MOCK_CDE_ID,
    roleId: SYSTEM_ROLE_IDS.CHEF_EQUIPE,
    siteId: MOCK_SITE_ID,
    teamId: MOCK_TEAM_ID,
  });
}

describe("workflows routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRedisForTests();
    vi.mocked(prisma.$transaction).mockImplementation(async (fn) =>
      typeof fn === "function" ? fn(prisma as never) : fn,
    );
  });

  it("POST /activity-requests creates pending request", async () => {
    vi.mocked(prisma.activityRequest.create).mockResolvedValue({
      id: MOCK_ACTIVITY_REQ_ID,
      status: RequestStatus.PENDING,
      proposedLabel: "Plantation bambou",
    } as never);

    const app = createApp();
    const res = await request(app)
      .post("/api/v1/activity-requests")
      .set("Authorization", `Bearer ${cdsToken()}`)
      .send({
        categoryId: "00000000-0000-4000-8000-000000000025",
        proposedLabel: "Plantation bambou",
        unitId: "00000000-0000-4000-8000-000000000026",
        proposedRate: 120,
        justification: "Nouvelle activité saisonnière sur le versant nord",
      });

    expect(res.status).toBe(201);
    expect(res.body.status).toBe("PENDING");
  });

  it("PATCH /activity-requests/:id/decision approves and creates activity", async () => {
    vi.mocked(prisma.activityRequest.findFirst).mockResolvedValue({
      id: MOCK_ACTIVITY_REQ_ID,
      status: RequestStatus.PENDING,
      categoryId: "00000000-0000-4000-8000-000000000025",
      proposedLabel: "Plantation bambou",
      unitId: "00000000-0000-4000-8000-000000000026",
      proposedRate: new Prisma.Decimal("120"),
      siteId: MOCK_SITE_ID,
    } as never);
    vi.mocked(prisma.activitySubActivity.create).mockResolvedValue({
      id: "00000000-0000-4000-8000-000000000090",
    } as never);
    vi.mocked(prisma.activityRequest.update).mockResolvedValue({
      id: MOCK_ACTIVITY_REQ_ID,
      status: RequestStatus.APPROVED,
      createdSubActivityId: "00000000-0000-4000-8000-000000000090",
    } as never);

    const app = createApp();
    const res = await request(app)
      .patch(`/api/v1/activity-requests/${MOCK_ACTIVITY_REQ_ID}/decision`)
      .set("Authorization", `Bearer ${adminToken()}`)
      .send({ decision: "APPROVED" });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("APPROVED");
    expect(prisma.activitySubActivity.create).toHaveBeenCalled();
  });

  it("POST /clarification-requests sets pointage NEEDS_CLARIFICATION", async () => {
    vi.mocked(prisma.pointage.findUnique).mockResolvedValue({
      id: MOCK_POINTAGE_ID,
      workerId: "worker-1",
      worker: { siteId: MOCK_SITE_ID, teamId: MOCK_TEAM_ID },
    } as never);
    vi.mocked(prisma.clarificationRequest.create).mockResolvedValue({
      id: MOCK_CLAR_ID,
      status: ClarificationStatus.OPEN,
    } as never);
    vi.mocked(prisma.pointage.updateMany).mockResolvedValue({ count: 1 });

    const app = createApp();
    const res = await request(app)
      .post("/api/v1/clarification-requests")
      .set("Authorization", `Bearer ${cdsToken()}`)
      .send({
        pointageId: MOCK_POINTAGE_ID,
        question: "Merci de préciser la parcelle exacte pour ce pointage",
        requestedPhoto: true,
      });

    expect(res.status).toBe(201);
    expect(prisma.pointage.updateMany).toHaveBeenCalledWith({
      where: { id: MOCK_POINTAGE_ID, bordereauId: null },
      data: { status: "NEEDS_CLARIFICATION" },
    });
  });

  it("POST /clarification-requests refuses a pointage already in a bordereau", async () => {
    vi.mocked(prisma.pointage.findUnique).mockResolvedValue({
      id: MOCK_POINTAGE_ID,
      workerId: "worker-1",
      worker: { siteId: MOCK_SITE_ID, teamId: MOCK_TEAM_ID },
    } as never);
    vi.mocked(prisma.pointage.updateMany).mockResolvedValueOnce({ count: 0 });

    const res = await request(createApp())
      .post("/api/v1/clarification-requests")
      .set("Authorization", `Bearer ${cdsToken()}`)
      .send({
        pointageId: MOCK_POINTAGE_ID,
        question: "Merci de préciser la parcelle exacte pour ce pointage",
      });

    expect(res.status).toBe(409);
    expect(res.body.code).toBe("IN_BORDEREAU");
  });

  it("PATCH /clarification-requests/:id/answer moves to ANSWERED", async () => {
    vi.mocked(prisma.clarificationRequest.findUnique).mockResolvedValue({
      id: MOCK_CLAR_ID,
      status: ClarificationStatus.OPEN,
      requestedPhoto: false,
      pointage: { worker: { teamId: MOCK_TEAM_ID, siteId: MOCK_SITE_ID } },
    } as never);
    vi.mocked(prisma.clarificationRequest.findFirst).mockResolvedValue({
      id: MOCK_CLAR_ID,
      status: ClarificationStatus.OPEN,
    } as never);
    vi.mocked(prisma.clarificationRequest.update).mockResolvedValue({
      id: MOCK_CLAR_ID,
      status: ClarificationStatus.ANSWERED,
    } as never);

    const app = createApp();
    const res = await request(app)
      .patch(`/api/v1/clarification-requests/${MOCK_CLAR_ID}/answer`)
      .set("Authorization", `Bearer ${cdeToken()}`)
      .send({ answerText: "Parcelle P-12, photo jointe demain matin" });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ANSWERED");
  });

  it("PATCH /clarification-requests/:id/close reverts a NEEDS_CLARIFICATION pointage to PENDING", async () => {
    vi.mocked(prisma.clarificationRequest.findFirst).mockResolvedValue({
      id: MOCK_CLAR_ID,
      status: ClarificationStatus.ANSWERED,
      pointageId: MOCK_POINTAGE_ID,
      pointage: { worker: { siteId: MOCK_SITE_ID, teamId: MOCK_TEAM_ID } },
    } as never);
    vi.mocked(prisma.clarificationRequest.findUnique).mockResolvedValue({
      id: MOCK_CLAR_ID,
      status: ClarificationStatus.ANSWERED,
      pointageId: MOCK_POINTAGE_ID,
      pointage: { worker: { siteId: MOCK_SITE_ID, teamId: MOCK_TEAM_ID } },
    } as never);
    vi.mocked(prisma.clarificationRequest.update).mockResolvedValue({
      id: MOCK_CLAR_ID,
      status: ClarificationStatus.CLOSED,
    } as never);
    vi.mocked(prisma.pointage.updateMany).mockResolvedValue({ count: 1 });

    const app = createApp();
    const res = await request(app)
      .patch(`/api/v1/clarification-requests/${MOCK_CLAR_ID}/close`)
      .set("Authorization", `Bearer ${adminToken()}`);

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("CLOSED");
    expect(prisma.pointage.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: MOCK_POINTAGE_ID, status: "NEEDS_CLARIFICATION" },
        data: { status: "PENDING", technicalValidatedAt: null, technicalValidatedById: null },
      }),
    );
  });

  it("PATCH /clarification-requests/:id/close does not revert a pointage already validated in the meantime", async () => {
    vi.mocked(prisma.clarificationRequest.findFirst).mockResolvedValue({
      id: MOCK_CLAR_ID,
      status: ClarificationStatus.ANSWERED,
      pointageId: MOCK_POINTAGE_ID,
      pointage: { worker: { siteId: MOCK_SITE_ID, teamId: MOCK_TEAM_ID } },
    } as never);
    vi.mocked(prisma.clarificationRequest.findUnique).mockResolvedValue({
      id: MOCK_CLAR_ID,
      status: ClarificationStatus.ANSWERED,
      pointageId: MOCK_POINTAGE_ID,
      pointage: { worker: { siteId: MOCK_SITE_ID, teamId: MOCK_TEAM_ID } },
    } as never);
    vi.mocked(prisma.clarificationRequest.update).mockResolvedValue({
      id: MOCK_CLAR_ID,
      status: ClarificationStatus.CLOSED,
    } as never);
    // Le pointage a déjà été validé entre-temps : le where ne matche plus rien.
    vi.mocked(prisma.pointage.updateMany).mockResolvedValue({ count: 0 });

    const app = createApp();
    const res = await request(app)
      .patch(`/api/v1/clarification-requests/${MOCK_CLAR_ID}/close`)
      .set("Authorization", `Bearer ${adminToken()}`);

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("CLOSED");
    expect(prisma.pointage.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: MOCK_POINTAGE_ID, status: "NEEDS_CLARIFICATION" },
      }),
    );
  });

  it("GET /clarification-requests/:id/photo returns 404 without answerPhotoKey", async () => {
    vi.mocked(prisma.clarificationRequest.findFirst).mockResolvedValue({
      id: MOCK_CLAR_ID,
      answerPhotoKey: null,
      status: ClarificationStatus.ANSWERED,
    } as never);

    const app = createApp();
    const res = await request(app)
      .get(`/api/v1/clarification-requests/${MOCK_CLAR_ID}/photo`)
      .set("Authorization", `Bearer ${cdsToken()}`);

    expect(res.status).toBe(404);
    expect(res.body.code).toBe("NO_PHOTO");
  });

  it("GET /clarification-requests/:id/photo streams jpeg when key present", async () => {
    vi.mocked(prisma.clarificationRequest.findFirst).mockResolvedValue({
      id: MOCK_CLAR_ID,
      answerPhotoKey: "workflows/clarifications/abc.jpg",
      status: ClarificationStatus.ANSWERED,
    } as never);
    vi.mocked(getPhotoStream).mockResolvedValue(Readable.from([Buffer.from("fake-jpeg")]) as never);

    const app = createApp();
    const res = await request(app)
      .get(`/api/v1/clarification-requests/${MOCK_CLAR_ID}/photo`)
      .set("Authorization", `Bearer ${cdsToken()}`);

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/image\/jpeg/);
  });

  it("PATCH /activity-requests/:id/complement keeps request pending with comment", async () => {
    vi.mocked(prisma.activityRequest.findUnique).mockResolvedValue({
      id: MOCK_ACTIVITY_REQ_ID,
      status: RequestStatus.PENDING,
    } as never);
    vi.mocked(prisma.activityRequest.findFirst).mockResolvedValue({
      id: MOCK_ACTIVITY_REQ_ID,
      status: RequestStatus.PENDING,
    } as never);
    vi.mocked(prisma.activityRequest.update).mockResolvedValue({
      id: MOCK_ACTIVITY_REQ_ID,
      status: RequestStatus.PENDING,
      decisionReason: "Préciser la parcelle concernée",
    } as never);

    const app = createApp();
    const res = await request(app)
      .patch(`/api/v1/activity-requests/${MOCK_ACTIVITY_REQ_ID}/complement`)
      .set("Authorization", `Bearer ${adminToken()}`)
      .send({ comment: "Préciser la parcelle concernée" });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("PENDING");
    expect(res.body.decisionReason).toBe("Préciser la parcelle concernée");
  });
});
