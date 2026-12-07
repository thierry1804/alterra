import ExcelJS from "exceljs";
import xlsx from "node-xlsx";
import { PaymentCycle, PaymentStatus, Prisma } from "@prisma/client";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";
import { signAccessToken } from "../lib/jwt.js";
import { buildMvolaDescription } from "../services/payments/mvola-description.js";
import { exportMvolaPayments } from "../services/payments/mvola-export.service.js";
import { resolvePeriod } from "../lib/period-iso.js";
import { setRoleAccessLoader } from "../services/access/access.service.js";
import {
  SYSTEM_ROLE_IDS,
  SYSTEM_ROLES,
  systemRolePermissions,
} from "../services/access/system-roles.js";

const MOCK_ADMIN_ID = "00000000-0000-4000-8000-000000000001";
const MOCK_WORKER_ID = "00000000-0000-4000-8000-000000000040";
const MOCK_SITE_ID = "00000000-0000-4000-8000-000000000010";
const MOCK_PAYMENT_ID = "00000000-0000-4000-8000-000000000080";
const MOCK_ACTIVITY_ID = "00000000-0000-4000-8000-000000000090";
const MOCK_BORDEREAU_ID = "00000000-0000-4000-8000-0000000000c0";

const mockWorker = {
  id: MOCK_WORKER_ID,
  matricule: "MOC-001",
  legacyMocId: 84,
  firstName: "Rakoto",
  lastName: "Jean",
  birthDate: null,
  maritalStatus: null,
  childrenCount: null,
  mvolaNumber: "0341234567",
  cinNumber: null,
  photoKey: null,
  siteId: MOCK_SITE_ID,
  site: {
    id: MOCK_SITE_ID,
    name: "Manakara",
    shortCode: "MNK",
    location: null,
    geoLat: null,
    geoLng: null,
    active: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  },
  teamId: null,
  status: "ACTIVE",
  hiredAt: new Date("2026-01-01"),
  createdAt: new Date(),
  updatedAt: new Date(),
  deletedAt: null,
};

const mockPayment = {
  id: MOCK_PAYMENT_ID,
  workerId: MOCK_WORKER_ID,
  periodIso: "S29",
  bordereau: 12,
  cycle: PaymentCycle.WEEKLY,
  amount: new Prisma.Decimal("125000"),
  isiAmount: new Prisma.Decimal("6250"),
  netAmount: new Prisma.Decimal("118750"),
  bordereauId: MOCK_BORDEREAU_ID,
  bordereauRef: { id: MOCK_BORDEREAU_ID, status: "DG_VALIDATED" },
  adjustments: [],
  description: "Jean Rakoto TROUAISON S29 12 MNK ACT01 84",
  bioValid: true,
  status: PaymentStatus.PENDING,
  exportedAt: null,
  paidAt: null,
  failureReason: null,
  correctionReason: null,
  originalAmount: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  worker: mockWorker,
};

vi.mock("../lib/prisma.js", () => ({
  prisma: {
    payment: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      deleteMany: vi.fn(),
      createMany: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    pointage: {
      findMany: vi.fn(),
      updateMany: vi.fn(),
    },
    bordereau: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      deleteMany: vi.fn(),
      groupBy: vi.fn().mockResolvedValue([]),
    },
    site: {
      findMany: vi.fn(),
    },
    paymentAdjustment: {
      findMany: vi.fn(),
      create: vi.fn(),
    },
    mvolaExportBatch: {
      findFirst: vi.fn(),
      create: vi.fn(),
    },
    biometricCheck: {
      findFirst: vi.fn(),
    },
    appSetting: {
      findUnique: vi.fn(),
    },
    $transaction: vi.fn(),
  },
}));

vi.mock("../services/payments/bordereau-invoice.service.js", () => ({
  ensureInvoiceQuietly: vi.fn().mockResolvedValue(undefined),
  getInvoiceTotals: vi.fn().mockResolvedValue(null),
  openInvoice: vi.fn(),
  regenerateInvoice: vi.fn(),
}));

vi.mock("../lib/prisma-base.js", () => ({
  basePrisma: {
    auditLog: {
      create: vi.fn(),
    },
  },
}));

vi.mock("../services/storage/minio.js", () => ({
  minioClient: {
    putObject: vi.fn().mockResolvedValue(undefined),
  },
  BUCKETS: { reports: "rapports-pdf" },
}));

import { prisma } from "../lib/prisma.js";
import { basePrisma } from "../lib/prisma-base.js";
import { minioClient } from "../services/storage/minio.js";
import { ensureInvoiceQuietly } from "../services/payments/bordereau-invoice.service.js";

function adminAuthHeader() {
  return `Bearer ${signAccessToken({
    sub: MOCK_ADMIN_ID,
    roleId: SYSTEM_ROLE_IDS.ADMIN,
    siteId: null,
    teamId: null,
  })}`;
}

function buildMvolaReleve(dataRows: unknown[][]): Buffer {
  const sheetData: unknown[][] = [
    ["RELEVE DE TRANSACTIONS MVOLA"],
    ["COMPTE : 0382019280 - LOHASAHA MADAGASCO ALTERRA"],
    ["PERIODE : 01/07/2026 - 31/07/2026"],
    ["SOLDE INITIAL : 429452908"],
    ["SOLDE FINAL : 592181001"],
    [],
    [
      "DATE - HEURE",
      "REFERENCE",
      "INITIATEUR",
      "DESTINATAIRE",
      "TYPE - TRANSACTION",
      "DESCRIPTION",
      "MONTANT",
    ],
    ...dataRows,
  ];
  return xlsx.build([{ name: "Sheet1", data: sheetData, options: {} }]);
}

describe("Payments helpers", () => {
  it("resolvePeriod accepts 2026-W29 and S29", () => {
    const full = resolvePeriod("2026-W29");
    expect(full.shortPeriod).toBe("S29");
    expect(full.weekIso).toBe("2026-W29");

    const short = resolvePeriod("S29", PaymentCycle.WEEKLY, 2026);
    expect(short.shortPeriod).toBe("S29");
    expect(short.weekIso).toBe("2026-W29");
  });

  it("buildMvolaDescription matches the real Selfcare export grammar", () => {
    const description = buildMvolaDescription(
      "Andoniaina Myriame",
      "Remblayge",
      "32",
      2,
      "VLB",
      "act04",
      40,
    );
    expect(description).toBe("Andoniaina Myriame REMBLAYGE S32 2 VLB ACT04 40");
  });

  it("buildMvolaDescription omits the matricule when absent (clé de secours)", () => {
    const description = buildMvolaDescription(
      "Bakolinirina Marie",
      "Fauchage",
      "27",
      2,
      "MNK",
      "act07",
    );
    expect(description).toBe("Bakolinirina Marie FAUCHAGE S27 2 MNK ACT07");
  });

  it("buildMvolaDescription truncates the nom to 18 characters", () => {
    const maxLen = Number(process.env.MVOLA_NOM_MAX_LEN ?? 18);
    const description = buildMvolaDescription(
      "Randriamanjatoarivelo Jules",
      "Parefeux",
      "28",
      10,
      "MGT",
      "act07",
      17,
    );
    const [nom] = description.split(" PAREFEUX");
    expect(nom.length).toBeLessThanOrEqual(maxLen);
  });
});

describe("Payments API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(basePrisma.auditLog.create).mockResolvedValue({ id: BigInt(1) } as never);
    vi.mocked(prisma.$transaction).mockImplementation(async (fn) =>
      typeof fn === "function" ? fn(prisma as never) : fn,
    );
    vi.mocked(prisma.paymentAdjustment.findMany).mockResolvedValue([]);
    vi.mocked(prisma.bordereau.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.bordereau.create).mockResolvedValue({
      id: MOCK_BORDEREAU_ID,
      version: 1,
      number: 1,
    } as never);
    vi.mocked(prisma.bordereau.updateMany).mockResolvedValue({ count: 0 });
    vi.mocked(prisma.bordereau.deleteMany).mockResolvedValue({ count: 0 });
    vi.mocked(prisma.pointage.updateMany).mockResolvedValue({ count: 0 });
    vi.mocked(prisma.site.findMany).mockResolvedValue([
      { id: MOCK_SITE_ID, shortCode: "MNK" },
    ] as never);
    vi.mocked(prisma.mvolaExportBatch.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.mvolaExportBatch.create).mockResolvedValue({
      id: "00000000-0000-4000-8000-0000000000b1",
      version: 1,
    } as never);
  });

  it("POST /payments/generate aggregates validated pointages", async () => {
    vi.mocked(prisma.payment.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.pointage.findMany).mockResolvedValue([
      {
        workerId: MOCK_WORKER_ID,
        amount: new Prisma.Decimal("75000"),
        quantity: new Prisma.Decimal("5"),
        unitRateSnapshot: new Prisma.Decimal("15000"),
        subActivityId: MOCK_ACTIVITY_ID,
        subActivity: { shortLabel: "trouaison", category: { code: "ACT02" } },
        worker: mockWorker,
      },
      {
        workerId: MOCK_WORKER_ID,
        amount: new Prisma.Decimal("50000"),
        quantity: new Prisma.Decimal("7"),
        unitRateSnapshot: new Prisma.Decimal("7142.857"),
        subActivityId: MOCK_ACTIVITY_ID,
        subActivity: { shortLabel: "trouaison", category: { code: "ACT02" } },
        worker: mockWorker,
      },
    ] as never);
    vi.mocked(prisma.biometricCheck.findFirst).mockResolvedValue({
      result: "OK",
    } as never);
    vi.mocked(prisma.payment.count).mockResolvedValue(0);
    vi.mocked(prisma.payment.deleteMany).mockResolvedValue({ count: 0 });
    vi.mocked(prisma.payment.createMany).mockResolvedValue({ count: 1 });
    vi.mocked(prisma.payment.findMany).mockResolvedValue([mockPayment] as never);

    const app = createApp();
    const res = await request(app)
      .post("/api/v1/payments/generate")
      .set("Authorization", adminAuthHeader())
      .send({ periodIso: "2026-W29" });

    expect(prisma.pointage.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: "VALIDATED",
          processCompletedAt: { not: null },
          currentStepId: null,
        }),
      }),
    );

    expect(res.status).toBe(201);
    expect(res.body.created).toBe(1);
    expect(res.body.periodIso).toBe("S29");
    expect(prisma.payment.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          amount: new Prisma.Decimal("125000"),
          isiAmount: new Prisma.Decimal("6250"),
          netAmount: new Prisma.Decimal("118750"),
        }),
      ],
    });
    expect(prisma.bordereau.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ amountDecimals: 0 }),
      }),
    );
  });

  it("POST /payments/generate rounds every line to the configured decimals before summing", async () => {
    vi.mocked(prisma.appSetting.findUnique).mockResolvedValue({
      isiRate: new Prisma.Decimal("0.05"),
      amountDecimals: 1,
    } as never);
    vi.mocked(prisma.payment.findFirst).mockResolvedValue(null);
    const line = (amount: string, rate: string) => ({
      workerId: MOCK_WORKER_ID,
      amount: new Prisma.Decimal(amount),
      quantity: new Prisma.Decimal("1"),
      unitRateSnapshot: new Prisma.Decimal(rate),
      subActivityId: MOCK_ACTIVITY_ID,
      subActivity: { shortLabel: "trouaison", category: { code: "ACT02" } },
      worker: mockWorker,
    });
    // Deux tarifs = deux lignes : 100,04 -> 100,0 (ISI 5,0) et 100,06 -> 100,1 (ISI 5,0 : 5,005 arrondi).
    vi.mocked(prisma.pointage.findMany).mockResolvedValue([
      line("100.04", "10.004"),
      line("100.06", "10.006"),
    ] as never);
    vi.mocked(prisma.biometricCheck.findFirst).mockResolvedValue({ result: "OK" } as never);
    vi.mocked(prisma.payment.count).mockResolvedValue(0);
    vi.mocked(prisma.payment.deleteMany).mockResolvedValue({ count: 0 });
    vi.mocked(prisma.payment.createMany).mockResolvedValue({ count: 1 });
    vi.mocked(prisma.payment.findMany).mockResolvedValue([mockPayment] as never);

    const res = await request(createApp())
      .post("/api/v1/payments/generate")
      .set("Authorization", adminAuthHeader())
      .send({ periodIso: "2026-W29" });

    expect(res.status).toBe(201);
    expect(prisma.payment.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          amount: new Prisma.Decimal("200.1"),
          isiAmount: new Prisma.Decimal("10"),
          netAmount: new Prisma.Decimal("190.1"),
        }),
      ],
    });
    expect(prisma.bordereau.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ amountDecimals: 1 }) }),
    );
  });

  it("POST /payments/generate returns PAY_CONFLICT when exported exists", async () => {
    vi.mocked(prisma.payment.findFirst).mockResolvedValue({
      id: MOCK_PAYMENT_ID,
      status: PaymentStatus.EXPORTED,
    } as never);

    const app = createApp();
    const res = await request(app)
      .post("/api/v1/payments/generate")
      .set("Authorization", adminAuthHeader())
      .send({ periodIso: "2026-W29" });

    expect(res.status).toBe(409);
    expect(res.body.code).toBe("PAY_CONFLICT");
  });

  it("POST /payments/generate returns PAY_HAS_CORRECTIONS when a manual correction would be erased", async () => {
    vi.mocked(prisma.payment.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.payment.count).mockResolvedValue(1);

    const app = createApp();
    const res = await request(app)
      .post("/api/v1/payments/generate")
      .set("Authorization", adminAuthHeader())
      .send({ periodIso: "2026-W29" });

    expect(res.status).toBe(409);
    expect(res.body.code).toBe("PAY_HAS_CORRECTIONS");
    expect(prisma.payment.deleteMany).not.toHaveBeenCalled();
  });

  it("POST /payments/generate proceeds and overwrites corrections when force is true", async () => {
    vi.mocked(prisma.payment.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.payment.count).mockResolvedValue(1);
    vi.mocked(prisma.pointage.findMany).mockResolvedValue([
      {
        workerId: MOCK_WORKER_ID,
        amount: new Prisma.Decimal("75000"),
        quantity: new Prisma.Decimal("5"),
        unitRateSnapshot: new Prisma.Decimal("15000"),
        subActivityId: MOCK_ACTIVITY_ID,
        subActivity: { shortLabel: "trouaison", category: { code: "ACT02" } },
        worker: mockWorker,
      },
    ] as never);
    vi.mocked(prisma.biometricCheck.findFirst).mockResolvedValue({ result: "OK" } as never);
    vi.mocked(prisma.payment.deleteMany).mockResolvedValue({ count: 1 });
    vi.mocked(prisma.payment.createMany).mockResolvedValue({ count: 1 });
    vi.mocked(prisma.payment.findMany).mockResolvedValue([mockPayment] as never);

    const app = createApp();
    const res = await request(app)
      .post("/api/v1/payments/generate")
      .set("Authorization", adminAuthHeader())
      .send({ periodIso: "2026-W29", force: true });

    expect(res.status).toBe(201);
    expect(prisma.payment.deleteMany).toHaveBeenCalled();
  });

  it("GET /payments/:period/export returns xlsx and marks EXPORTED", async () => {
    vi.mocked(prisma.payment.findMany).mockResolvedValue([mockPayment] as never);
    vi.mocked(prisma.payment.updateMany).mockResolvedValue({ count: 1 });

    const app = createApp();
    const res = await request(app)
      .get("/api/v1/payments/S29/export")
      .set("Authorization", adminAuthHeader());

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("spreadsheetml");
    expect(res.headers["x-alterra-exported-count"]).toBe("1");
    expect(minioClient.putObject).toHaveBeenCalled();
    expect(prisma.payment.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ status: PaymentStatus.PENDING }),
        data: expect.objectContaining({ status: PaymentStatus.EXPORTED }),
      }),
    );
    expect(basePrisma.auditLog.create).toHaveBeenCalled();
  });

  it("GET /payments/:period/export rejects a concurrent double export (EXPORT_CONFLICT)", async () => {
    vi.mocked(prisma.payment.findMany).mockResolvedValue([mockPayment] as never);
    // La revendication atomique ne trouve plus la ligne PENDING : un autre export l'a déjà prise.
    vi.mocked(prisma.payment.updateMany).mockResolvedValue({ count: 0 });

    const app = createApp();
    const res = await request(app)
      .get("/api/v1/payments/S29/export")
      .set("Authorization", adminAuthHeader());

    expect(res.status).toBe(409);
    expect(res.body.code).toBe("EXPORT_CONFLICT");
    expect(minioClient.putObject).not.toHaveBeenCalled();
  });

  it("exportMvolaPayments reverts the claim to PENDING when file generation fails after the claim", async () => {
    vi.mocked(prisma.payment.findMany).mockResolvedValue([mockPayment] as never);
    vi.mocked(prisma.payment.updateMany).mockResolvedValue({ count: 1 });
    vi.mocked(minioClient.putObject).mockRejectedValueOnce(new Error("MinIO down"));

    await expect(exportMvolaPayments("S29", { userId: MOCK_ADMIN_ID })).rejects.toThrow(
      "MinIO down",
    );

    expect(prisma.payment.updateMany).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        where: expect.objectContaining({ status: PaymentStatus.EXPORTED }),
        data: expect.objectContaining({ status: PaymentStatus.PENDING, exportedAt: null }),
      }),
    );
  });

  it("exportMvolaPayments omits the header row by default", async () => {
    vi.mocked(prisma.payment.findMany).mockResolvedValue([mockPayment] as never);
    vi.mocked(prisma.payment.updateMany).mockResolvedValue({ count: 1 });

    const result = await exportMvolaPayments("S29", { userId: MOCK_ADMIN_ID });

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(result.buffer);
    const sheet = workbook.getWorksheet("Paiements")!;
    expect(sheet.rowCount).toBe(1);
    expect(sheet.getRow(1).getCell(1).value).toBe(mockWorker.mvolaNumber);
  });

  it("exportMvolaPayments keeps the header row when includeHeader is true", async () => {
    vi.mocked(prisma.payment.findMany).mockResolvedValue([mockPayment] as never);
    vi.mocked(prisma.payment.updateMany).mockResolvedValue({ count: 1 });

    const result = await exportMvolaPayments("S29", {
      userId: MOCK_ADMIN_ID,
      includeHeader: true,
    });

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(result.buffer);
    const sheet = workbook.getWorksheet("Paiements")!;
    expect(sheet.rowCount).toBe(2);
    expect(sheet.getRow(1).getCell(1).value).toBe("Numéro téléphone");
    expect(sheet.getRow(2).getCell(1).value).toBe(mockWorker.mvolaNumber);
  });

  it("exportMvolaPayments writes the net with the configured number of decimals", async () => {
    vi.mocked(prisma.appSetting.findUnique).mockResolvedValue({
      isiRate: new Prisma.Decimal("0.05"),
      amountDecimals: 2,
    } as never);
    vi.mocked(prisma.payment.findMany).mockResolvedValue([
      { ...mockPayment, netAmount: new Prisma.Decimal("118750") },
    ] as never);
    vi.mocked(prisma.payment.updateMany).mockResolvedValue({ count: 1 });

    const result = await exportMvolaPayments("S29", { userId: MOCK_ADMIN_ID });

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(result.buffer);
    const cell = workbook.getWorksheet("Paiements")!.getRow(1).getCell(3);
    expect(cell.value).toBe(118750);
    expect(cell.numFmt).toBe("0.00");
  });

  it("exportMvolaPayments never hides the decimals of an amount that already has some", async () => {
    vi.mocked(prisma.appSetting.findUnique).mockResolvedValue({
      isiRate: new Prisma.Decimal("0.05"),
      amountDecimals: 0,
    } as never);
    vi.mocked(prisma.payment.findMany).mockResolvedValue([
      { ...mockPayment, netAmount: new Prisma.Decimal("118750.5") },
    ] as never);
    vi.mocked(prisma.payment.updateMany).mockResolvedValue({ count: 1 });

    const result = await exportMvolaPayments("S29", { userId: MOCK_ADMIN_ID });

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(result.buffer);
    const cell = workbook.getWorksheet("Paiements")!.getRow(1).getCell(3);
    expect(cell.value).toBe(118750.5);
    expect(cell.numFmt).toBe("0.0");
  });

  it("exportMvolaPayments only reads the requested year (referenceYear in the filter)", async () => {
    vi.mocked(prisma.payment.findMany).mockResolvedValue([mockPayment] as never);
    vi.mocked(prisma.payment.updateMany).mockResolvedValue({ count: 1 });

    await exportMvolaPayments("S29", { userId: MOCK_ADMIN_ID, referenceYear: 2091 });

    expect(prisma.payment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          periodIso: "S29",
          referenceYear: 2091,
          status: "PENDING",
        }),
      }),
    );
  });

  it("exportMvolaPayments writes 3 columns with the net amount and no biometric column", async () => {
    vi.mocked(prisma.payment.findMany).mockResolvedValue([mockPayment] as never);
    vi.mocked(prisma.payment.updateMany).mockResolvedValue({ count: 1 });

    const result = await exportMvolaPayments("S29", { userId: MOCK_ADMIN_ID, includeHeader: true });

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(result.buffer);
    const sheet = workbook.getWorksheet("Paiements")!;
    expect(sheet.columnCount).toBe(3);
    const header = [1, 2, 3].map((c) => sheet.getRow(1).getCell(c).value);
    expect(header).toEqual(["Numéro téléphone", "Description", "Montant"]);
    expect(sheet.getRow(2).getCell(3).value).toBe(118750);
    expect(result.totalAmount).toBe("118750");
  });

  it("GET /payments/:period/export scopes to siteId when a site is selected", async () => {
    vi.mocked(prisma.payment.findMany).mockResolvedValue([mockPayment] as never);
    vi.mocked(prisma.payment.updateMany).mockResolvedValue({ count: 1 });

    const app = createApp();
    const res = await request(app)
      .get("/api/v1/payments/S29/export")
      .query({ siteId: MOCK_SITE_ID })
      .set("Authorization", adminAuthHeader());

    expect(res.status).toBe(200);
    expect(prisma.payment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ worker: { siteId: MOCK_SITE_ID } }),
      }),
    );
  });

  it("DELETE /payments/:period only deletes the selected site's pending lines", async () => {
    vi.mocked(prisma.payment.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.payment.findMany).mockResolvedValue([mockPayment] as never);
    vi.mocked(prisma.payment.deleteMany).mockResolvedValue({ count: 1 });

    const app = createApp();
    const res = await request(app)
      .delete("/api/v1/payments/S29")
      .query({ siteId: MOCK_SITE_ID })
      .set("Authorization", adminAuthHeader());

    expect(res.status).toBe(200);
    expect(res.body.deleted).toBe(1);
    expect(prisma.payment.deleteMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ worker: { siteId: MOCK_SITE_ID } }),
      }),
    );
    expect(prisma.payment.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ worker: { siteId: MOCK_SITE_ID } }),
      }),
    );
  });

  it("DELETE /payments/:period deletes across all sites when no siteId is given", async () => {
    vi.mocked(prisma.payment.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.payment.findMany).mockResolvedValue([mockPayment] as never);
    vi.mocked(prisma.payment.deleteMany).mockResolvedValue({ count: 1 });

    const app = createApp();
    const res = await request(app)
      .delete("/api/v1/payments/S29")
      .set("Authorization", adminAuthHeader());

    expect(res.status).toBe(200);
    const deleteArgs = vi.mocked(prisma.payment.deleteMany).mock.calls[0][0];
    expect(deleteArgs.where).not.toHaveProperty("worker");
  });

  it("GET /payments/:period/export refuses the whole bordereau when a line is blocked", async () => {
    vi.mocked(prisma.payment.findMany).mockResolvedValue([
      { ...mockPayment, bioValid: false },
    ] as never);

    const res = await request(createApp())
      .get("/api/v1/payments/S29/export")
      .set("Authorization", adminAuthHeader());

    expect(res.status).toBe(422);
    expect(res.body.code).toBe("EXPORT_BLOCKED");
    expect(res.body.details.lines[0].reason).toBe("Biométrie non validée");
    expect(prisma.payment.updateMany).not.toHaveBeenCalled();
  });

  it("GET /payments/:period/export refuses a bordereau that is not fully validated", async () => {
    for (const status of ["GENERATED", "FINANCE_VALIDATED"]) {
      vi.mocked(prisma.payment.findMany).mockResolvedValue([
        { ...mockPayment, bordereauRef: { id: MOCK_BORDEREAU_ID, status } },
      ] as never);

      const res = await request(createApp())
        .get("/api/v1/payments/S29/export")
        .set("Authorization", adminAuthHeader());

      expect(res.status).toBe(409);
      expect(res.body.code).toBe("BORDEREAU_NOT_VALIDATED");
    }
    expect(prisma.payment.updateMany).not.toHaveBeenCalled();
    expect(minioClient.putObject).not.toHaveBeenCalled();
  });

  it("GET /payments/:period/export asks for one bordereau at a time", async () => {
    vi.mocked(prisma.payment.findMany).mockResolvedValue([
      mockPayment,
      { ...mockPayment, id: "other", bordereauId: "00000000-0000-4000-8000-0000000000c1" },
    ] as never);

    const res = await request(createApp())
      .get("/api/v1/payments/S29/export")
      .set("Authorization", adminAuthHeader());

    expect(res.status).toBe(422);
    expect(res.body.code).toBe("SITE_REQUIRED");
  });

  it("marks the bordereau as exported with the author and the date", async () => {
    vi.mocked(prisma.payment.findMany).mockResolvedValue([mockPayment] as never);
    vi.mocked(prisma.payment.updateMany).mockResolvedValue({ count: 1 });

    const res = await request(createApp())
      .get("/api/v1/payments/S29/export")
      .set("Authorization", adminAuthHeader());

    expect(res.status).toBe(200);
    expect(prisma.bordereau.update).toHaveBeenCalledWith({
      where: { id: MOCK_BORDEREAU_ID },
      data: expect.objectContaining({ status: "EXPORTED", exportedById: MOCK_ADMIN_ID }),
    });
    expect(prisma.mvolaExportBatch.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ bordereauId: MOCK_BORDEREAU_ID }),
    });
    expect(basePrisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: "EXPORT_BORDEREAU", entityType: "Bordereau" }),
      }),
    );
  });

  it("POST /payments/:period/regenerate-export rejects when no previous export exists", async () => {
    vi.mocked(prisma.mvolaExportBatch.findFirst).mockResolvedValue(null);

    const app = createApp();
    const res = await request(app)
      .post("/api/v1/payments/S29/regenerate-export")
      .set("Authorization", adminAuthHeader());

    expect(res.status).toBe(404);
    expect(res.body.code).toBe("NO_PREVIOUS_EXPORT");
  });

  it("POST /payments/:period/regenerate-export reissues EXPORTED/FAILED lines as a new version, excludes CONFIRME", async () => {
    vi.mocked(prisma.mvolaExportBatch.findFirst).mockResolvedValue({
      id: "00000000-0000-4000-8000-0000000000b1",
      periodIso: "S29",
      referenceYear: null,
      version: 1,
    } as never);
    vi.mocked(prisma.mvolaExportBatch.create).mockResolvedValue({
      id: "00000000-0000-4000-8000-0000000000b2",
      version: 2,
    } as never);
    // Mélange volontaire : une ligne jamais rapprochée (reconciliationStatus null — doit être
    // reprise, régression couverte ici) et une ligne déjà confirmée payée (doit être exclue).
    const neverReconciled = {
      ...mockPayment,
      id: "00000000-0000-4000-8000-000000000081",
      status: PaymentStatus.EXPORTED,
      reconciliationStatus: null,
    };
    const confirmedPaid = {
      ...mockPayment,
      id: "00000000-0000-4000-8000-000000000082",
      status: PaymentStatus.EXPORTED,
      reconciliationStatus: "CONFIRME",
    };
    vi.mocked(prisma.payment.findMany).mockResolvedValue([neverReconciled, confirmedPaid] as never);
    vi.mocked(prisma.payment.updateMany).mockResolvedValue({ count: 1 });

    const app = createApp();
    const res = await request(app)
      .post("/api/v1/payments/S29/regenerate-export")
      .set("Authorization", adminAuthHeader());

    expect(res.status).toBe(200);
    expect(res.headers["x-alterra-version"]).toBe("2");
    expect(res.headers["x-alterra-exported-count"]).toBe("1");
    expect(prisma.payment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: { in: [PaymentStatus.EXPORTED, PaymentStatus.FAILED] },
        }),
      }),
    );
    expect(prisma.mvolaExportBatch.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ version: 2 }) }),
    );
    expect(prisma.payment.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: { in: [neverReconciled.id] } },
        data: expect.objectContaining({
          status: PaymentStatus.EXPORTED,
          exportBatchId: "00000000-0000-4000-8000-0000000000b2",
        }),
      }),
    );
  });

  it("POST /payments/import-status confirme une ligne via la clé site|semaine|bordereau|matricule", async () => {
    const exportedPayment = { ...mockPayment, status: PaymentStatus.EXPORTED };

    vi.mocked(prisma.payment.findMany).mockImplementation(({ where }: { where: unknown }) => {
      const w = where as { status?: string; mvolaReference?: unknown };
      if (w.status === PaymentStatus.EXPORTED) return Promise.resolve([exportedPayment] as never);
      return Promise.resolve([] as never);
    });
    vi.mocked(prisma.payment.update).mockResolvedValue({
      ...exportedPayment,
      status: PaymentStatus.PAID,
    } as never);

    const buffer = buildMvolaReleve([
      [
        "2026-07-15 10:00:00",
        "3117400001",
        "'0382019280",
        "'0341234567",
        "Transfert d'argent",
        "jean rakoto trouaison s29 12 mnk act01 84",
        "- 118750.00",
      ],
    ]);

    const app = createApp();
    const res = await request(app)
      .post("/api/v1/payments/import-status")
      .set("Authorization", adminAuthHeader())
      .send({ contentBase64: buffer.toString("base64") });

    expect(res.status).toBe(200);
    expect(res.body.confirme).toBe(1);
    expect(prisma.payment.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: PaymentStatus.PAID }),
      }),
    );
  });

  it("POST /payments/import-status ne retraite pas une référence déjà rapprochée", async () => {
    vi.mocked(prisma.payment.findMany).mockImplementation(({ where }: { where: unknown }) => {
      const w = where as { status?: string; mvolaReference?: unknown };
      if (w.status === PaymentStatus.EXPORTED) return Promise.resolve([] as never);
      if (w.mvolaReference) {
        return Promise.resolve([{ id: mockPayment.id, mvolaReference: "3117400001" }] as never);
      }
      return Promise.resolve([] as never);
    });

    const buffer = buildMvolaReleve([
      [
        "2026-07-15 10:00:00",
        "3117400001",
        "'0382019280",
        "'0341234567",
        "Transfert d'argent",
        "jean rakoto trouaison s29 12 mnk act01 84",
        "- 125000.00",
      ],
    ]);

    const app = createApp();
    const res = await request(app)
      .post("/api/v1/payments/import-status")
      .set("Authorization", adminAuthHeader())
      .send({ contentBase64: buffer.toString("base64") });

    expect(res.status).toBe(200);
    expect(res.body.dejaTraite).toBe(1);
    expect(prisma.payment.update).not.toHaveBeenCalled();
  });
});

describe("Bordereau per site", () => {
  const SITE_ROLE_ID = "00000000-0000-4000-8000-0000000000d1";
  const OTHER_SITE_ID = "00000000-0000-4000-8000-000000000011";

  const eligiblePointage = {
    id: "00000000-0000-4000-8000-0000000000e1",
    workerId: MOCK_WORKER_ID,
    amount: new Prisma.Decimal("75000"),
    quantity: new Prisma.Decimal("5"),
    unitRateSnapshot: new Prisma.Decimal("15000"),
    subActivityId: MOCK_ACTIVITY_ID,
    subActivity: { shortLabel: "trouaison", category: { code: "ACT02" } },
    worker: mockWorker,
  };

  function useDefaultRoles() {
    setRoleAccessLoader(async (roleId) => {
      const role = SYSTEM_ROLES.find((entry) => entry.id === roleId);
      if (!role) return null;
      return {
        roleId,
        roleName: role.name,
        scope: role.scope,
        mfaRequired: role.mfaRequired,
        permissions: systemRolePermissions(roleId),
      };
    });
  }

  beforeEach(() => {
    vi.clearAllMocks();
    useDefaultRoles();
    vi.mocked(basePrisma.auditLog.create).mockResolvedValue({ id: BigInt(1) } as never);
    vi.mocked(prisma.$transaction).mockImplementation(async (fn) =>
      typeof fn === "function" ? fn(prisma as never) : fn,
    );
    vi.mocked(prisma.paymentAdjustment.findMany).mockResolvedValue([]);
    vi.mocked(prisma.site.findMany).mockResolvedValue([
      { id: MOCK_SITE_ID, shortCode: "MNK" },
    ] as never);
    vi.mocked(prisma.appSetting.findUnique).mockResolvedValue(null);
    vi.mocked(prisma.bordereau.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.bordereau.create).mockResolvedValue({
      id: MOCK_BORDEREAU_ID,
      version: 1,
      number: 3,
    } as never);
    vi.mocked(prisma.payment.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.payment.count).mockResolvedValue(0);
    vi.mocked(prisma.payment.deleteMany).mockResolvedValue({ count: 0 });
    vi.mocked(prisma.payment.createMany).mockResolvedValue({ count: 1 });
    vi.mocked(prisma.payment.findMany).mockResolvedValue([mockPayment] as never);
    vi.mocked(prisma.pointage.updateMany).mockResolvedValue({ count: 1 });
    vi.mocked(prisma.pointage.findMany).mockResolvedValue([eligiblePointage] as never);
    vi.mocked(prisma.biometricCheck.findFirst).mockResolvedValue({ result: "OK" } as never);
  });

  afterAll(() => useDefaultRoles());

  it("generates one bordereau for the requested site only and links its pointages", async () => {
    const res = await request(createApp())
      .post("/api/v1/payments/generate")
      .set("Authorization", adminAuthHeader())
      .send({ periodIso: "2026-W29", siteId: MOCK_SITE_ID });

    expect(res.status).toBe(201);
    expect(res.body.bordereaux).toEqual([
      expect.objectContaining({ siteId: MOCK_SITE_ID, siteCode: "MNK", number: 1, version: 1 }),
    ]);
    expect(prisma.site.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: MOCK_SITE_ID } }),
    );
    expect(prisma.pointage.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          worker: { siteId: MOCK_SITE_ID },
          OR: [{ bordereauId: null }],
        }),
      }),
    );
    expect(prisma.bordereau.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ siteId: MOCK_SITE_ID, periodIso: "S29", version: 1 }),
      }),
    );
    expect(ensureInvoiceQuietly).toHaveBeenCalledWith(MOCK_BORDEREAU_ID);
    expect(prisma.pointage.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: { in: [eligiblePointage.id] } },
        data: { bordereauId: MOCK_BORDEREAU_ID },
      }),
    );
  });

  it("generates a bordereau for each active site when no site is given", async () => {
    vi.mocked(prisma.site.findMany).mockResolvedValue([
      { id: MOCK_SITE_ID, shortCode: "MNK" },
      { id: OTHER_SITE_ID, shortCode: "ANT" },
    ] as never);
    vi.mocked(prisma.pointage.findMany)
      .mockResolvedValueOnce([eligiblePointage] as never)
      .mockResolvedValueOnce([] as never);

    const res = await request(createApp())
      .post("/api/v1/payments/generate")
      .set("Authorization", adminAuthHeader())
      .send({ periodIso: "2026-W29" });

    expect(res.status).toBe(201);
    expect(prisma.site.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { active: true } }),
    );
    expect(res.body.bordereaux).toHaveLength(1);
    expect(res.body.skippedSites).toEqual([]);
  });

  it("keeps the other sites going when one site is locked", async () => {
    vi.mocked(prisma.site.findMany).mockResolvedValue([
      { id: MOCK_SITE_ID, shortCode: "MNK" },
      { id: OTHER_SITE_ID, shortCode: "ANT" },
    ] as never);
    vi.mocked(prisma.payment.findFirst)
      .mockResolvedValueOnce({ id: MOCK_PAYMENT_ID } as never)
      .mockResolvedValue(null);

    const res = await request(createApp())
      .post("/api/v1/payments/generate")
      .set("Authorization", adminAuthHeader())
      .send({ periodIso: "2026-W29" });

    expect(res.status).toBe(201);
    expect(res.body.skippedSites).toEqual([
      expect.objectContaining({ siteCode: "MNK", code: "PAY_CONFLICT" }),
    ]);
    expect(res.body.bordereaux).toHaveLength(1);
  });

  it("refuses to regenerate a bordereau that the DG already validated", async () => {
    vi.mocked(prisma.bordereau.findFirst).mockResolvedValue({
      id: MOCK_BORDEREAU_ID,
      status: "DG_VALIDATED",
      version: 1,
      number: 3,
    } as never);

    const res = await request(createApp())
      .post("/api/v1/payments/generate")
      .set("Authorization", adminAuthHeader())
      .send({ periodIso: "2026-W29", siteId: MOCK_SITE_ID });

    expect(res.status).toBe(409);
    expect(res.body.code).toBe("PAY_CONFLICT");
    expect(prisma.bordereau.create).not.toHaveBeenCalled();
  });

  it("still lets a bordereau validated by the finance be regenerated", async () => {
    vi.mocked(prisma.bordereau.findFirst)
      .mockResolvedValueOnce({
        id: "00000000-0000-4000-8000-0000000000c9",
        status: "FINANCE_VALIDATED",
        version: 1,
        number: 3,
      } as never)
      .mockResolvedValueOnce({ version: 1 } as never);
    vi.mocked(prisma.bordereau.create).mockResolvedValue({
      id: MOCK_BORDEREAU_ID,
      version: 2,
      number: 3,
    } as never);

    const res = await request(createApp())
      .post("/api/v1/payments/generate")
      .set("Authorization", adminAuthHeader())
      .send({ periodIso: "2026-W29", siteId: MOCK_SITE_ID });

    expect(res.status).toBe(201);
    expect(res.body.bordereaux[0]).toEqual(expect.objectContaining({ version: 2 }));
  });

  it("regenerates by superseding the current version and freeing its pointages", async () => {
    vi.mocked(prisma.bordereau.findFirst)
      .mockResolvedValueOnce({
        id: "00000000-0000-4000-8000-0000000000c9",
        status: "GENERATED",
        version: 1,
        number: 3,
      } as never)
      .mockResolvedValueOnce({ version: 1 } as never);
    vi.mocked(prisma.bordereau.create).mockResolvedValue({
      id: MOCK_BORDEREAU_ID,
      version: 2,
      number: 3,
    } as never);

    const res = await request(createApp())
      .post("/api/v1/payments/generate")
      .set("Authorization", adminAuthHeader())
      .send({ periodIso: "2026-W29", siteId: MOCK_SITE_ID });

    expect(res.status).toBe(201);
    expect(prisma.bordereau.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: "SUPERSEDED" }) }),
    );
    expect(prisma.pointage.updateMany).toHaveBeenCalledWith({
      where: { bordereauId: "00000000-0000-4000-8000-0000000000c9" },
      data: { bordereauId: null },
    });
    expect(res.body.bordereaux[0]).toEqual(expect.objectContaining({ version: 2, number: 3 }));
  });

  it("carries the manual adjustments over to the regenerated version", async () => {
    vi.mocked(prisma.bordereau.findFirst)
      .mockResolvedValueOnce({
        id: "00000000-0000-4000-8000-0000000000c9",
        status: "GENERATED",
        version: 1,
        number: 3,
      } as never)
      .mockResolvedValueOnce({ version: 1 } as never);
    vi.mocked(prisma.bordereau.create).mockResolvedValue({
      id: MOCK_BORDEREAU_ID,
      version: 2,
      number: 3,
    } as never);
    vi.mocked(prisma.paymentAdjustment.findMany).mockResolvedValue([
      {
        amount: new Prisma.Decimal("-500"),
        reason: "Retenue pour matériel perdu",
        createdById: MOCK_ADMIN_ID,
        payment: { workerId: MOCK_WORKER_ID },
      },
      {
        amount: new Prisma.Decimal("100"),
        reason: "Prime pour un travailleur absent",
        createdById: MOCK_ADMIN_ID,
        payment: { workerId: "00000000-0000-4000-8000-00000000ffff" },
      },
    ] as never);
    vi.mocked(prisma.payment.findMany).mockResolvedValue([
      {
        ...mockPayment,
        amount: new Prisma.Decimal("125000"),
        isiAmount: new Prisma.Decimal("6250"),
        netAmount: new Prisma.Decimal("118750"),
        originalAmount: null,
      },
    ] as never);

    const res = await request(createApp())
      .post("/api/v1/payments/generate")
      .set("Authorization", adminAuthHeader())
      .send({ periodIso: "2026-W29", siteId: MOCK_SITE_ID });

    expect(res.status).toBe(201);
    expect(prisma.paymentAdjustment.create).toHaveBeenCalledTimes(1);
    expect(prisma.paymentAdjustment.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        bordereauId: MOCK_BORDEREAU_ID,
        amount: new Prisma.Decimal("-500"),
        reason: "Retenue pour matériel perdu",
      }),
    });
    expect(prisma.payment.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          amount: new Prisma.Decimal("124500"),
          isiAmount: new Prisma.Decimal("6225"),
          netAmount: new Prisma.Decimal("118275"),
        }),
      }),
    );
    expect(res.body.bordereaux[0].droppedAdjustments).toBe(1);
  });

  it("keeps a site-scoped role inside its own site", async () => {
    setRoleAccessLoader(async (roleId) =>
      roleId === SITE_ROLE_ID
        ? {
            roleId,
            roleName: "Chef de site test",
            scope: "SITE",
            mfaRequired: false,
            permissions: new Set(["bordereau:generation", "bordereau:lecture"]),
          }
        : null,
    );
    const header = `Bearer ${signAccessToken({
      sub: MOCK_ADMIN_ID,
      roleId: SITE_ROLE_ID,
      siteId: MOCK_SITE_ID,
      teamId: null,
    })}`;

    const forbidden = await request(createApp())
      .post("/api/v1/payments/generate")
      .set("Authorization", header)
      .send({ periodIso: "2026-W29", siteId: OTHER_SITE_ID });
    expect(forbidden.status).toBe(403);

    const own = await request(createApp())
      .post("/api/v1/payments/generate")
      .set("Authorization", header)
      .send({ periodIso: "2026-W29" });
    expect(own.status).toBe(201);
    expect(prisma.site.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: { id: MOCK_SITE_ID } }),
    );
  });

  it("refuses generation to a role without the bordereau permission", async () => {
    const header = `Bearer ${signAccessToken({
      sub: MOCK_ADMIN_ID,
      roleId: SYSTEM_ROLE_IDS.FINANCE,
      siteId: null,
      teamId: null,
    })}`;
    const res = await request(createApp())
      .post("/api/v1/payments/generate")
      .set("Authorization", header)
      .send({ periodIso: "2026-W29" });
    expect(res.status).toBe(403);
  });
});

describe("Export access for the treasury", () => {
  function header(roleId: string) {
    return `Bearer ${signAccessToken({
      sub: MOCK_ADMIN_ID,
      roleId,
      siteId: null,
      teamId: null,
    })}`;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(basePrisma.auditLog.create).mockResolvedValue({ id: BigInt(1) } as never);
    vi.mocked(prisma.mvolaExportBatch.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.mvolaExportBatch.create).mockResolvedValue({
      id: "00000000-0000-4000-8000-0000000000b1",
      version: 1,
    } as never);
    vi.mocked(prisma.payment.findMany).mockResolvedValue([mockPayment] as never);
    vi.mocked(prisma.payment.updateMany).mockResolvedValue({ count: 1 });
    vi.mocked(prisma.bordereau.update).mockResolvedValue({} as never);
  });

  function bordereauRow(status: string) {
    return {
      id: MOCK_BORDEREAU_ID,
      siteId: MOCK_SITE_ID,
      periodIso: "S29",
      referenceYear: 2026,
      status,
    };
  }

  it("lets the treasury export a bordereau validated by the DG", async () => {
    vi.mocked(prisma.bordereau.findUnique).mockResolvedValue(bordereauRow("DG_VALIDATED") as never);

    const res = await request(createApp())
      .post(`/api/v1/bordereaux/${MOCK_BORDEREAU_ID}/export`)
      .set("Authorization", header(SYSTEM_ROLE_IDS.TRESORERIE));

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("spreadsheetml");
    expect(res.headers["x-alterra-exported-total"]).toBe("118750");
    expect(prisma.payment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          periodIso: "S29",
          referenceYear: 2026,
          worker: { siteId: MOCK_SITE_ID },
        }),
      }),
    );
  });

  it("refuses a bordereau that is not validated or already exported", async () => {
    for (const [status, code] of [
      ["GENERATED", "BORDEREAU_NOT_VALIDATED"],
      ["FINANCE_VALIDATED", "BORDEREAU_NOT_VALIDATED"],
      ["EXPORTED", "ALREADY_EXPORTED"],
    ]) {
      vi.mocked(prisma.bordereau.findUnique).mockResolvedValue(bordereauRow(status) as never);
      const res = await request(createApp())
        .post(`/api/v1/bordereaux/${MOCK_BORDEREAU_ID}/export`)
        .set("Authorization", header(SYSTEM_ROLE_IDS.TRESORERIE));
      expect(res.status).toBe(409);
      expect(res.body.code).toBe(code);
    }
    expect(prisma.payment.updateMany).not.toHaveBeenCalled();
  });

  it("keeps the export to the roles that hold the export permission", async () => {
    vi.mocked(prisma.bordereau.findUnique).mockResolvedValue(bordereauRow("DG_VALIDATED") as never);
    for (const roleId of [
      SYSTEM_ROLE_IDS.FINANCE,
      SYSTEM_ROLE_IDS.DG,
      SYSTEM_ROLE_IDS.CONSULTATION,
      SYSTEM_ROLE_IDS.CHEF_SERVICE,
    ]) {
      const res = await request(createApp())
        .post(`/api/v1/bordereaux/${MOCK_BORDEREAU_ID}/export`)
        .set("Authorization", header(roleId));
      expect(res.status).toBe(403);
    }
  });

  it("lists only validated and exported bordereaux in the export queue", async () => {
    vi.mocked(prisma.bordereau.groupBy).mockResolvedValue([
      { status: "DG_VALIDATED", _count: { _all: 1 } },
    ] as never);
    vi.mocked(prisma.bordereau.findMany).mockResolvedValue([
      {
        id: MOCK_BORDEREAU_ID,
        siteId: MOCK_SITE_ID,
        site: { name: "Manankazo", shortCode: "MNK" },
        periodIso: "S29",
        referenceYear: 2026,
        number: 12,
        version: 1,
        status: "DG_VALIDATED",
        exportedAt: null,
        invoice: { net: new Prisma.Decimal("118750") },
        exportBatches: [],
        payments: [
          {
            netAmount: new Prisma.Decimal("118750"),
            bioValid: true,
            worker: { matricule: "MOC-001", mvolaNumber: "0341234567" },
          },
          {
            netAmount: new Prisma.Decimal("1000"),
            bioValid: false,
            worker: { matricule: "MOC-002", mvolaNumber: "0341234568" },
          },
        ],
      },
    ] as never);

    const res = await request(createApp())
      .get("/api/v1/bordereaux/export-queue")
      .set("Authorization", header(SYSTEM_ROLE_IDS.TRESORERIE));

    expect(res.status).toBe(200);
    expect(prisma.bordereau.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ status: { in: ["DG_VALIDATED", "EXPORTED"] } }),
      }),
    );
    expect(res.body.data[0]).toEqual(
      expect.objectContaining({
        number: 12,
        totalNet: "119750",
        invoiceNet: "118750",
        blockedLines: [{ matricule: "MOC-002", reason: "Biométrie non validée" }],
      }),
    );

    const refused = await request(createApp())
      .get("/api/v1/bordereaux/export-queue")
      .set("Authorization", header(SYSTEM_ROLE_IDS.FINANCE));
    expect(refused.status).toBe(403);
  });
});
