import { WorkerStatus } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import type { ImportRowError } from "./excel-utils.js";

export function parseStatus(raw: string): WorkerStatus | null {
  const upper = raw.toUpperCase();
  if (upper in WorkerStatus) return upper as WorkerStatus;
  return null;
}

export async function nextFallbackMatriculeNumber(
  siteCode: string,
  counters: Map<string, number>,
): Promise<number> {
  if (!counters.has(siteCode)) {
    const prefix = `MOC-${siteCode}-`;
    const site = await prisma.site.findFirst({
      where: { shortCode: siteCode },
      select: { id: true },
    });
    const siteWorkers = site
      ? await prisma.worker.findMany({
          where: { siteId: site.id, deletedAt: null, matricule: { startsWith: prefix } },
          select: { matricule: true },
        })
      : [];
    const maxSeq = siteWorkers.reduce((max, w) => {
      const seq = Number(w.matricule.slice(prefix.length));
      return Number.isFinite(seq) ? Math.max(max, seq) : max;
    }, 0);
    counters.set(siteCode, maxSeq);
  }
  const next = counters.get(siteCode)! + 1;
  counters.set(siteCode, next);
  return next;
}

export interface FileDuplicateOptions {
  matriculeMessage: (matricule: string) => string;
  mvolaMessage: (mvola: string) => string;
  sheet?: string;
}

export function detectFileDuplicates(
  rows: Array<{ row: number; matricule: string; mvolaNumber: string }>,
  options: FileDuplicateOptions,
): ImportRowError[] {
  const errors: ImportRowError[] = [];
  const matriculeRows = new Map<string, number[]>();
  const mvolaRows = new Map<string, number[]>();
  const sheet = options.sheet ? { sheet: options.sheet } : {};

  for (const row of rows) {
    const matriculeKey = row.matricule.toLowerCase();
    const matriculeList = matriculeRows.get(matriculeKey) ?? [];
    matriculeList.push(row.row);
    matriculeRows.set(matriculeKey, matriculeList);

    const mvolaList = mvolaRows.get(row.mvolaNumber) ?? [];
    mvolaList.push(row.row);
    mvolaRows.set(row.mvolaNumber, mvolaList);
  }

  for (const [matricule, rowNumbers] of matriculeRows) {
    if (rowNumbers.length <= 1) continue;
    for (const row of rowNumbers) {
      errors.push({
        row,
        field: "matricule",
        message: options.matriculeMessage(matricule),
        ...sheet,
      });
    }
  }

  for (const [mvola, rowNumbers] of mvolaRows) {
    if (rowNumbers.length <= 1) continue;
    for (const row of rowNumbers) {
      errors.push({
        row,
        field: "mvolaNumber",
        message: options.mvolaMessage(mvola),
        ...sheet,
      });
    }
  }

  return errors;
}
