import { beforeEach, describe, expect, it, vi } from "vitest";
import ExcelJS from "exceljs";
import { parseWorkersWorkbook } from "../services/import/workers-import.service.js";
import { parseInitialWorkersWorkbook } from "../services/import/workers-initial-import.service.js";

vi.mock("../lib/prisma.js", () => ({
  prisma: {
    site: { findMany: vi.fn(), findFirst: vi.fn() },
    team: { findMany: vi.fn() },
    worker: { findMany: vi.fn(), count: vi.fn() },
  },
}));

import { prisma } from "../lib/prisma.js";

const SITE_ID = "00000000-0000-4000-8000-000000000010";

async function buildWorkbook(headers: string[], rows: string[][]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("workers");
  sheet.addRow(headers);
  for (const row of rows) sheet.addRow(row);
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

const INITIAL_HEADERS = [
  "matricule",
  "firstName",
  "lastName",
  "mvolaNumber",
  "siteShortCode",
  "hiredAt",
  "status",
];

const REGULAR_HEADERS = [
  "matricule",
  "firstName",
  "lastName",
  "mvolaNumber",
  "siteId",
  "hiredAt",
  "status",
];

const MAPPING = {
  firstName: "A",
  lastName: "B",
  mvolaNumber: "C",
  siteShortCode: "D",
  status: "E",
};

describe("initial workers import: duplicates, status, fallback matricule", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.site.findMany).mockResolvedValue([{ id: SITE_ID, shortCode: "MNK" }] as never);
    vi.mocked(prisma.site.findFirst).mockResolvedValue({ id: SITE_ID } as never);
    vi.mocked(prisma.team.findMany).mockResolvedValue([]);
    vi.mocked(prisma.worker.findMany).mockResolvedValue([]);
  });

  it("flags duplicate matricule and MVola number in the file with the sheet name", async () => {
    const buffer = await buildWorkbook(INITIAL_HEADERS, [
      ["MOC-1", "Jean", "Rakoto", "0340000001", "MNK", "2025-01-01", ""],
      ["moc-1", "Paul", "Rabe", "0340000002", "MNK", "2025-01-01", ""],
      ["MOC-3", "Luc", "Rasoa", "0340000003", "MNK", "2025-01-01", ""],
      ["MOC-4", "Eve", "Rabary", "0340000003", "MNK", "2025-01-01", ""],
    ]);

    const result = await parseInitialWorkersWorkbook(buffer);

    expect(result.errors).toEqual([
      { row: 2, field: "matricule", message: "Matricule dupliqué (moc-1)", sheet: "workers" },
      { row: 3, field: "matricule", message: "Matricule dupliqué (moc-1)", sheet: "workers" },
      {
        row: 4,
        field: "mvolaNumber",
        message: "Numéro MVola dupliqué (0340000003)",
        sheet: "workers",
      },
      {
        row: 5,
        field: "mvolaNumber",
        message: "Numéro MVola dupliqué (0340000003)",
        sheet: "workers",
      },
    ]);
  });

  it("accepts a status in any case and rejects an unknown one", async () => {
    const buffer = await buildWorkbook(INITIAL_HEADERS, [
      ["MOC-1", "Jean", "Rakoto", "0340000001", "MNK", "2025-01-01", "inactive"],
      ["MOC-2", "Paul", "Rabe", "0340000002", "MNK", "2025-01-01", "suspended"],
      ["MOC-3", "Luc", "Rasoa", "0340000003", "MNK", "2025-01-01", ""],
      ["MOC-4", "Eve", "Rabary", "0340000004", "MNK", "2025-01-01", "nope"],
    ]);

    const result = await parseInitialWorkersWorkbook(buffer);

    expect(result.valid.map((row) => [row.matricule, row.status])).toEqual([
      ["MOC-1", "INACTIVE"],
      ["MOC-2", "SUSPENDED"],
      ["MOC-3", "ACTIVE"],
    ]);
    expect(result.errors).toEqual([
      { row: 5, field: "status", message: "Statut invalide", sheet: "workers" },
    ]);
  });

  it("looks the existing matricules up once per site code when generating fallbacks", async () => {
    vi.mocked(prisma.worker.findMany).mockResolvedValue([
      { matricule: "MOC-MNK-07" },
      { matricule: "MOC-MNK-xx" },
    ] as never);
    const buffer = await buildWorkbook(
      ["firstName", "lastName", "mvolaNumber", "siteShortCode", "hiredAt"],
      [
        ["Jean", "Rakoto", "0340000001", "MNK", "2025-01-01"],
        ["Paul", "Rabe", "0340000002", "MNK", "2025-01-01"],
        ["Luc", "Rasoa", "0340000003", "MNK", "2025-01-01"],
      ],
    );

    const result = await parseInitialWorkersWorkbook(buffer);

    expect(result.valid.map((row) => row.matricule)).toEqual([
      "MOC-MNK-08",
      "MOC-MNK-09",
      "MOC-MNK-10",
    ]);
    expect(prisma.site.findFirst).toHaveBeenCalledTimes(1);
    expect(prisma.site.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { shortCode: "MNK" } }),
    );
  });
});

describe("regular workers import: duplicates, status, fallback matricule", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.site.findMany).mockResolvedValue([{ id: SITE_ID, shortCode: "MNK" }] as never);
    vi.mocked(prisma.site.findFirst).mockResolvedValue({ id: SITE_ID } as never);
    vi.mocked(prisma.team.findMany).mockResolvedValue([]);
    vi.mocked(prisma.worker.findMany).mockResolvedValue([]);
  });

  it("flags duplicate matricule and MVola number in the file without a sheet name", async () => {
    const buffer = await buildWorkbook(REGULAR_HEADERS, [
      ["MOC-1", "Jean", "Rakoto", "0340000001", SITE_ID, "2026-01-15", "ACTIVE"],
      ["moc-1", "Paul", "Rabe", "0340000002", SITE_ID, "2026-01-15", "ACTIVE"],
      ["MOC-3", "Luc", "Rasoa", "0340000003", SITE_ID, "2026-01-15", "ACTIVE"],
      ["MOC-4", "Eve", "Rabary", "0340000003", SITE_ID, "2026-01-15", "ACTIVE"],
    ]);

    const result = await parseWorkersWorkbook(buffer);

    expect(result.errors).toEqual([
      { row: 2, field: "matricule", message: "Matricule dupliqué dans le fichier (moc-1)" },
      { row: 3, field: "matricule", message: "Matricule dupliqué dans le fichier (moc-1)" },
      {
        row: 4,
        field: "mvolaNumber",
        message: "Numéro MVola dupliqué dans le fichier (0340000003)",
      },
      {
        row: 5,
        field: "mvolaNumber",
        message: "Numéro MVola dupliqué dans le fichier (0340000003)",
      },
    ]);
  });

  it("accepts a status in any case and rejects an unknown one", async () => {
    const buffer = await buildWorkbook(REGULAR_HEADERS, [
      ["MOC-1", "Jean", "Rakoto", "0340000001", SITE_ID, "2026-01-15", "inactive"],
      ["MOC-2", "Paul", "Rabe", "0340000002", SITE_ID, "2026-01-15", ""],
      ["MOC-3", "Luc", "Rasoa", "0340000003", SITE_ID, "2026-01-15", "nope"],
    ]);

    const result = await parseWorkersWorkbook(buffer);

    expect(result.valid.map((row) => [row.matricule, row.status])).toEqual([
      ["MOC-1", "INACTIVE"],
      ["MOC-2", "ACTIVE"],
    ]);
    expect(result.errors).toEqual([{ row: 4, field: "status", message: "Statut invalide" }]);
  });

  it("generates sequential fallback matricules from the highest existing one", async () => {
    vi.mocked(prisma.worker.findMany).mockResolvedValue([
      { matricule: "MOC-MNK-07" },
      { matricule: "MOC-MNK-xx" },
    ] as never);
    const buffer = await buildWorkbook(
      ["firstName", "lastName", "mvolaNumber", "siteShortCode", "status"],
      [
        ["Jean", "Rakoto", "0340000001", "MNK", ""],
        ["Paul", "Rabe", "0340000002", "MNK", ""],
        ["Luc", "Rasoa", "0340000003", "MNK", ""],
      ],
    );

    const result = await parseWorkersWorkbook(buffer, { mapping: MAPPING });

    expect(result.errors).toEqual([]);
    expect(result.valid.map((row) => row.matricule)).toEqual([
      "MOC-MNK-08",
      "MOC-MNK-09",
      "MOC-MNK-10",
    ]);
    expect(prisma.site.findFirst).toHaveBeenCalledTimes(1);
  });
});
