import { Prisma } from "@prisma/client";
import ExcelJS from "exceljs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";
import { signAccessToken } from "../lib/jwt.js";
import { areTokensRevoked, blockUser, resetRedisForTests, getRedis } from "../lib/redis.js";
import {
  applySubActivityRateChange,
  computeRateChangeDates,
  ratesEqual,
  startOfUtcDay,
} from "../services/activities/activity-version.service.js";
import { parseWorkersWorkbook } from "../services/import/workers-import.service.js";
import { SYSTEM_ROLE_IDS } from "../services/access/system-roles.js";

const MOCK_ADMIN_ID = "00000000-0000-4000-8000-000000000001";
const MOCK_SITE_ID = "00000000-0000-4000-8000-000000000010";
const MOCK_ACTIVITY_ID = "00000000-0000-4000-8000-000000000020";
const MOCK_USER_TARGET_ID = "00000000-0000-4000-8000-000000000030";
const MOCK_BLOCKED_USER_ID = "00000000-0000-4000-8000-000000000099";

const MOCK_CATEGORY_ID = "00000000-0000-4000-8000-000000000025";
const MOCK_UNIT_ID = "00000000-0000-4000-8000-000000000026";
const MOCK_CHEF_SERVICE_ID = "00000000-0000-4000-8000-000000000040";
const MOCK_GROUP_KEY = "00000000-0000-4000-8000-000000000060";

const mockActivity = {
  id: MOCK_ACTIVITY_ID,
  categoryId: MOCK_CATEGORY_ID,
  label: "Plantation",
  shortLabel: "plantation",
  unitId: MOCK_UNIT_ID,
  unitRate: new Prisma.Decimal("150.00"),
  validFrom: new Date("2026-01-01"),
  validTo: null,
  siteId: MOCK_SITE_ID,
  groupKey: MOCK_GROUP_KEY,
  active: true,
  createdAt: new Date(),
};

vi.mock("../lib/prisma.js", () => ({
  prisma: {
    site: {
      create: vi.fn(),
      findMany: vi.fn(),
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    team: {
      findMany: vi.fn(),
    },
    activitySubActivity: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    worker: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      count: vi.fn(),
    },
    user: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    $transaction: vi.fn(),
  },
}));

vi.mock("../lib/prisma-base.js", () => ({
  basePrisma: {
    refreshToken: {
      updateMany: vi.fn(),
    },
    auditLog: {
      create: vi.fn(),
    },
  },
}));

vi.mock("../services/storage/presigned-url.service.js", () => ({
  workerPhotoUploadUrl: vi.fn().mockResolvedValue({
    uploadUrl: "https://minio.local/upload",
    photoKey: "workers/x/photo.jpg",
  }),
}));

import { prisma } from "../lib/prisma.js";
import { basePrisma } from "../lib/prisma-base.js";

function adminAuthHeader() {
  return `Bearer ${signAccessToken({
    sub: MOCK_ADMIN_ID,
    roleId: SYSTEM_ROLE_IDS.ADMIN,
    siteId: MOCK_SITE_ID,
    teamId: null,
  })}`;
}

function chefServiceAuthHeader(siteId: string) {
  return `Bearer ${signAccessToken({
    sub: MOCK_CHEF_SERVICE_ID,
    roleId: SYSTEM_ROLE_IDS.CHEF_SERVICE,
    siteId,
    teamId: null,
  })}`;
}

function blockedUserAuthHeader() {
  return `Bearer ${signAccessToken({
    sub: MOCK_BLOCKED_USER_ID,
    roleId: SYSTEM_ROLE_IDS.CHEF_SERVICE,
    siteId: MOCK_SITE_ID,
    teamId: null,
  })}`;
}

async function buildImportBuffer(rows: Record<string, string>[]) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("workers");
  const headers = [
    "matricule",
    "firstName",
    "lastName",
    "mvolaNumber",
    "siteId",
    "hiredAt",
    "status",
  ];
  sheet.addRow(headers);
  for (const row of rows) {
    sheet.addRow(headers.map((h) => row[h] ?? ""));
  }
  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

describe("referentials module", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.$transaction).mockImplementation(async (fn) =>
      typeof fn === "function" ? fn(prisma as never) : fn,
    );
    vi.mocked(basePrisma.refreshToken.updateMany).mockResolvedValue({ count: 2 });
    vi.mocked(basePrisma.auditLog.create).mockResolvedValue({ id: BigInt(1) } as never);
    vi.mocked(prisma.site.findMany).mockResolvedValue([{ id: MOCK_SITE_ID }] as never);
    vi.mocked(prisma.team.findMany).mockResolvedValue([]);
    vi.mocked(prisma.worker.findMany).mockResolvedValue([]);
    vi.mocked(prisma.worker.count).mockResolvedValue(0);
  });

  afterEach(async () => {
    await resetRedisForTests();
  });

  it("POST /sites rejects invalid payload with 422", async () => {
    const app = createApp();
    const res = await request(app)
      .post("/api/v1/sites")
      .set("Authorization", adminAuthHeader())
      .send({ name: "X" });

    expect(res.status).toBe(422);
    expect(res.body.code).toBe("VALIDATION_ERROR");
    expect(prisma.site.create).not.toHaveBeenCalled();
  });

  it("POST /sites rejects invalid shortCode format with 422", async () => {
    const app = createApp();
    const res = await request(app)
      .post("/api/v1/sites")
      .set("Authorization", adminAuthHeader())
      .send({ name: "Manakara", shortCode: "mnk" });

    expect(res.status).toBe(422);
    expect(res.body.code).toBe("VALIDATION_ERROR");
    expect(prisma.site.create).not.toHaveBeenCalled();
  });

  it("returns 401 when blocked user calls protected route", async () => {
    await blockUser(MOCK_BLOCKED_USER_ID);

    const app = createApp();
    const res = await request(app)
      .get("/api/v1/sites")
      .set("Authorization", blockedUserAuthHeader());

    expect(res.status).toBe(401);
    expect(res.body.code).toBe("USER_BLOCKED");
  });

  it("RG-04: applySubActivityRateChange closes previous row and creates new version", async () => {
    const newActivity = {
      ...mockActivity,
      id: "00000000-0000-4000-8000-000000000021",
      unitRate: new Prisma.Decimal("175.00"),
      validFrom: startOfUtcDay(),
    };

    vi.mocked(prisma.activitySubActivity.update).mockResolvedValue({
      ...mockActivity,
      validTo: new Date("2026-07-20"),
      active: false,
    });
    vi.mocked(prisma.activitySubActivity.create).mockResolvedValue(newActivity);

    const result = await applySubActivityRateChange(mockActivity, 175);

    expect(prisma.activitySubActivity.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: MOCK_ACTIVITY_ID },
        data: expect.objectContaining({ active: false, validTo: expect.any(Date) }),
      }),
    );
    expect(prisma.activitySubActivity.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          categoryId: MOCK_CATEGORY_ID,
          label: "Plantation",
          shortLabel: "plantation",
          unitId: MOCK_UNIT_ID,
          siteId: MOCK_SITE_ID,
          unitRate: 175,
          active: true,
        }),
      }),
    );
    expect(result.unitRate.toString()).toBe("175");
  });

  it("GET /sub-activities without an explicit siteId does NOT dedupe by groupKey — a chef de service must still see the global row so pointages already referencing it stay resolvable", async () => {
    const globalRow = { ...mockActivity, id: "00000000-0000-4000-8000-000000000050", siteId: null };
    const siteOverrideRow = {
      ...mockActivity,
      id: "00000000-0000-4000-8000-000000000051",
      siteId: MOCK_SITE_ID,
      unitRate: new Prisma.Decimal("175.00"),
    };
    vi.mocked(prisma.activitySubActivity.findMany).mockResolvedValue([
      globalRow,
      siteOverrideRow,
    ] as never);

    const app = createApp();
    const res = await request(app)
      .get("/api/v1/sub-activities")
      .query({ active: "true" })
      .set("Authorization", chefServiceAuthHeader(MOCK_SITE_ID));

    expect(res.status).toBe(200);
    const ids = res.body.data.map((row: { id: string }) => row.id);
    expect(ids).toContain(globalRow.id);
    expect(ids).toContain(siteOverrideRow.id);
  });

  it("GET /sub-activities?siteId=X dedupes by groupKey, preferring the site override over the global row", async () => {
    const globalRow = { ...mockActivity, id: "00000000-0000-4000-8000-000000000050", siteId: null };
    const siteOverrideRow = {
      ...mockActivity,
      id: "00000000-0000-4000-8000-000000000051",
      siteId: MOCK_SITE_ID,
      unitRate: new Prisma.Decimal("175.00"),
    };
    vi.mocked(prisma.activitySubActivity.findMany).mockResolvedValue([
      globalRow,
      siteOverrideRow,
    ] as never);

    const app = createApp();
    const res = await request(app)
      .get("/api/v1/sub-activities")
      .query({ active: "true", siteId: MOCK_SITE_ID })
      .set("Authorization", adminAuthHeader());

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].id).toBe(siteOverrideRow.id);
  });

  it("RG-04: same-day validFrom closes at validFrom and opens next day", () => {
    const today = startOfUtcDay(new Date("2026-07-21"));
    const { closeDate, openDate } = computeRateChangeDates(today, today);

    expect(closeDate.getTime()).toBe(today.getTime());
    expect(openDate.getUTCDate()).toBe(22);
  });

  it("ratesEqual compares decimal values", () => {
    expect(ratesEqual("150.00", "150")).toBe(true);
    expect(ratesEqual("150.00", "151")).toBe(false);
  });

  it("import dry-run returns errors for invalid row", async () => {
    const buffer = await buildImportBuffer([
      {
        matricule: "",
        firstName: "Jean",
        lastName: "Rakoto",
        mvolaNumber: "123",
        siteId: "not-a-uuid",
        hiredAt: "bad-date",
        status: "ACTIVE",
      },
    ]);

    const preview = await parseWorkersWorkbook(buffer);

    expect(preview.valid).toHaveLength(0);
    expect(preview.errors.length).toBeGreaterThan(0);
    expect(preview.errors.some((e) => e.field === "matricule")).toBe(true);
    expect(preview.errors.some((e) => e.field === "siteId")).toBe(true);
  });

  it("import dry-run detects duplicate matricule in file", async () => {
    const buffer = await buildImportBuffer([
      {
        matricule: "MOC-001",
        firstName: "Jean",
        lastName: "Rakoto",
        mvolaNumber: "0340000001",
        siteId: MOCK_SITE_ID,
        hiredAt: "2026-01-15",
        status: "ACTIVE",
      },
      {
        matricule: "MOC-001",
        firstName: "Paul",
        lastName: "Rabe",
        mvolaNumber: "0340000002",
        siteId: MOCK_SITE_ID,
        hiredAt: "2026-01-16",
        status: "ACTIVE",
      },
    ]);

    const preview = await parseWorkersWorkbook(buffer);

    expect(preview.valid).toHaveLength(0);
    expect(
      preview.errors.some((e) => e.field === "matricule" && e.message.includes("dupliqué")),
    ).toBe(true);
  });

  it("import dry-run detects matricule already in database", async () => {
    vi.mocked(prisma.worker.findMany).mockResolvedValue([
      { matricule: "MOC-EXIST", mvolaNumber: "0349999999" },
    ] as never);

    const buffer = await buildImportBuffer([
      {
        matricule: "MOC-EXIST",
        firstName: "Jean",
        lastName: "Rakoto",
        mvolaNumber: "0340000001",
        siteId: MOCK_SITE_ID,
        hiredAt: "2026-01-15",
        status: "ACTIVE",
      },
    ]);

    const preview = await parseWorkersWorkbook(buffer);

    expect(preview.valid).toHaveLength(0);
    expect(preview.errors.some((e) => e.field === "matricule" && e.message.includes("base"))).toBe(
      true,
    );
  });

  it("POST /workers/import?dryRun=true returns preview errors", async () => {
    const buffer = await buildImportBuffer([
      {
        matricule: "",
        firstName: "Jean",
        lastName: "Rakoto",
        mvolaNumber: "0340000000",
        siteId: MOCK_SITE_ID,
        hiredAt: "2026-01-15",
        status: "ACTIVE",
      },
    ]);

    const app = createApp();
    const res = await request(app)
      .post("/api/v1/workers/import?dryRun=true")
      .set("Authorization", adminAuthHeader())
      .send({ contentBase64: buffer.toString("base64") });

    expect(res.status).toBe(200);
    expect(res.body.errors.length).toBeGreaterThan(0);
  });

  it("POST /workers/import/columns returns suggestedMapping for French headers", async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("workers");
    sheet.addRow(["Prénom", "Nom", "Numéro MVola", "Code site"]);
    sheet.addRow(["Jean", "Rakoto", "0340000001", "MNK"]);
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());

    const app = createApp();
    const res = await request(app)
      .post("/api/v1/workers/import/columns")
      .set("Authorization", adminAuthHeader())
      .send({
        contentBase64: buffer.toString("base64"),
        hasHeaderRow: true,
        referenceRowNumber: 1,
      });

    expect(res.status).toBe(200);
    expect(res.body.suggestedMapping.firstName).toBeTruthy();
    expect(res.body.suggestedMapping.lastName).toBeTruthy();
    expect(res.body.suggestedMapping.mvolaNumber).toBeTruthy();
    expect(res.body.suggestedMapping.siteShortCode).toBeTruthy();
  });

  it("POST /workers/import and /workers/import/columns answer 422 when the file is not a valid xlsx", async () => {
    const notAnXlsx = Buffer.from("ceci n'est pas un classeur Excel").toString("base64");
    const app = createApp();

    const preview = await request(app)
      .post("/api/v1/workers/import?dryRun=true")
      .set("Authorization", adminAuthHeader())
      .send({ contentBase64: notAnXlsx });
    const columns = await request(app)
      .post("/api/v1/workers/import/columns")
      .set("Authorization", adminAuthHeader())
      .send({ contentBase64: notAnXlsx, hasHeaderRow: true, referenceRowNumber: 1 });

    for (const res of [preview, columns]) {
      expect(res.status).toBe(422);
      expect(res.body.code).toBe("INVALID_XLSX");
      expect(res.body.message).toBe("Le fichier n'est pas un classeur Excel (.xlsx) valide");
    }
  });

  it("POST /workers/import?dryRun=false imports valid rows and reports skippedErrors", async () => {
    vi.mocked(prisma.site.findMany).mockResolvedValue([
      { id: MOCK_SITE_ID, shortCode: "MNK" },
    ] as never);
    vi.mocked(prisma.site.findFirst).mockResolvedValue({ id: MOCK_SITE_ID } as never);
    vi.mocked(prisma.worker.create).mockImplementation(
      async ({ data }) =>
        ({
          id: "00000000-0000-4000-8000-000000000111",
          ...data,
        }) as never,
    );

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("workers");
    sheet.addRow(["Prénom", "Nom", "Numéro MVola", "Code site"]);
    sheet.addRow(["Jean", "Rakoto", "0340000001", "MNK"]);
    sheet.addRow(["", "Rabe", "0340000002", "MNK"]);
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());

    const mapping = {
      firstName: "A",
      lastName: "B",
      mvolaNumber: "C",
      siteShortCode: "D",
    };

    const app = createApp();
    const res = await request(app)
      .post("/api/v1/workers/import?dryRun=false")
      .set("Authorization", adminAuthHeader())
      .send({
        contentBase64: buffer.toString("base64"),
        hasHeaderRow: true,
        referenceRowNumber: 1,
        mapping,
      });

    expect(res.status).toBe(201);
    expect(res.body.created).toBeGreaterThanOrEqual(1);
    expect(res.body.skippedErrors).toBeGreaterThanOrEqual(1);
  });

  it("POST /workers/import?dryRun=false returns 422 when no valid rows", async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("workers");
    sheet.addRow(["Prénom", "Nom", "Numéro MVola", "Code site"]);
    sheet.addRow(["", "Rabe", "12", "ZZ"]);
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());

    const app = createApp();
    const res = await request(app)
      .post("/api/v1/workers/import?dryRun=false")
      .set("Authorization", adminAuthHeader())
      .send({
        contentBase64: buffer.toString("base64"),
        hasHeaderRow: true,
        referenceRowNumber: 1,
        mapping: { firstName: "A", lastName: "B", mvolaNumber: "C", siteShortCode: "D" },
      });

    expect(res.status).toBe(422);
    expect(res.body.code).toBe("IMPORT_VALIDATION_FAILED");
  });

  it("POST /users/:id/reset-password revokes refresh tokens and old access tokens without blocking the account", async () => {
    vi.mocked(prisma.user.findFirst).mockResolvedValue({
      id: MOCK_USER_TARGET_ID,
      active: true,
      deletedAt: null,
      accessRoleId: SYSTEM_ROLE_IDS.CHEF_EQUIPE,
    } as never);
    vi.mocked(prisma.user.update).mockResolvedValue({
      id: MOCK_USER_TARGET_ID,
    } as never);

    const app = createApp();
    const res = await request(app)
      .post(`/api/v1/users/${MOCK_USER_TARGET_ID}/reset-password`)
      .set("Authorization", adminAuthHeader());

    expect(res.status).toBe(200);
    expect(basePrisma.refreshToken.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: MOCK_USER_TARGET_ID, revokedAt: null },
      }),
    );

    const redis = await getRedis();
    // Le compte n'est pas bloqué : le nouveau mot de passe fonctionne tout de suite.
    expect(await redis.get(`user:blocked:${MOCK_USER_TARGET_ID}`)).toBeNull();
    // Les jetons d'accès émis avant la réinitialisation sont refusés, ceux émis après sont acceptés.
    const nowSec = Math.floor(Date.now() / 1000);
    expect(await areTokensRevoked(MOCK_USER_TARGET_ID, nowSec - 60)).toBe(true);
    expect(await areTokensRevoked(MOCK_USER_TARGET_ID, nowSec + 1)).toBe(false);
    await redis.del(`user:tokens-valid-after:${MOCK_USER_TARGET_ID}`);
  });

  it("POST /users/:id/deactivate revokes refresh tokens and blocks user in Redis", async () => {
    vi.mocked(prisma.user.findFirst).mockResolvedValue({
      id: MOCK_USER_TARGET_ID,
      active: true,
      deletedAt: null,
      accessRoleId: SYSTEM_ROLE_IDS.CHEF_EQUIPE,
    } as never);
    vi.mocked(prisma.user.update).mockResolvedValue({
      id: MOCK_USER_TARGET_ID,
      active: false,
    } as never);

    const app = createApp();
    const res = await request(app)
      .post(`/api/v1/users/${MOCK_USER_TARGET_ID}/deactivate`)
      .set("Authorization", adminAuthHeader());

    expect(res.status).toBe(200);
    expect(res.body.active).toBe(false);
    expect(basePrisma.refreshToken.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: MOCK_USER_TARGET_ID, revokedAt: null },
      }),
    );

    const redis = await getRedis();
    expect(await redis.get(`user:blocked:${MOCK_USER_TARGET_ID}`)).toBe("1");
  });
});
