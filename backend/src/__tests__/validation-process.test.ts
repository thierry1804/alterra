import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../lib/prisma.js", () => {
  const db = {
    pointage: {
      findUniqueOrThrow: vi.fn(),
      findMany: vi.fn(),
      updateMany: vi.fn(),
    },
    appSetting: { findUnique: vi.fn() },
    validationProcess: { findFirst: vi.fn() },
    pointageStepDecision: { createMany: vi.fn() },
    $transaction: vi.fn((run: (tx: unknown) => unknown) => run(db)),
  };
  return { prisma: db };
});
vi.mock("../lib/prisma-base.js", () => ({ basePrisma: { auditLog: { create: vi.fn() } } }));

import { prisma } from "../lib/prisma.js";
import {
  initialState,
  stateAfterApproval,
  stateAfterRejection,
  type ProcessDefinition,
} from "../services/process/engine.js";
import { rejectPointage, validatePointage } from "../services/pointages/validation.service.js";
import { validateTechnical } from "../services/pointages/technical-validation.service.js";

const process: ProcessDefinition = {
  id: "v1",
  steps: [
    { id: "site", key: "SITE" },
    { id: "tech", key: "TECHNICAL" },
  ],
  transitions: [
    { fromStepId: null, toStepId: "site" },
    { fromStepId: "site", toStepId: "tech" },
    { fromStepId: "tech", toStepId: null },
  ],
};
const at = new Date("2026-12-07T10:00:00.000Z");

describe("validation process engine", () => {
  it("follows the transitions from entry to completion", () => {
    expect(initialState(process)).toEqual({
      processId: "v1",
      currentStepId: "site",
      processCompletedAt: null,
    });
    expect(stateAfterApproval(process, "SITE", at)).toEqual({
      processId: "v1",
      currentStepId: "tech",
      processCompletedAt: null,
    });
    expect(stateAfterApproval(process, "TECHNICAL", at)).toEqual({
      processId: "v1",
      currentStepId: null,
      processCompletedAt: at,
    });
    expect(stateAfterRejection(process)).toEqual({
      processId: "v1",
      currentStepId: null,
      processCompletedAt: null,
    });
  });

  it("changes nothing when no process is published", () => {
    expect(initialState(null)).toEqual({});
    expect(stateAfterApproval(null, "SITE", at)).toEqual({});
    expect(stateAfterRejection(null)).toEqual({});
  });
});

describe("services recording their decisions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.validationProcess.findFirst).mockResolvedValue(process as never);
    vi.mocked(prisma.appSetting.findUnique).mockResolvedValue({
      bioValidationRequired: false,
    } as never);
    vi.mocked(prisma.pointage.findUniqueOrThrow).mockResolvedValue({
      id: "p1",
      status: "PENDING",
      processId: "v1",
    } as never);
    vi.mocked(prisma.pointage.updateMany).mockResolvedValue({ count: 1 });
  });

  const written = () => vi.mocked(prisma.pointage.updateMany).mock.calls[0][0].data;
  const decisions = () => vi.mocked(prisma.pointageStepDecision.createMany).mock.calls[0][0]!.data;

  it("moves to the technical step on site validation", async () => {
    await validatePointage("p1", "head");

    expect(written()).toMatchObject({ status: "VALIDATED", currentStepId: "tech" });
    expect(decisions()).toEqual([
      expect.objectContaining({ stepId: "site", decision: "APPROVED", userId: "head" }),
    ]);
  });

  it("stops the process on rejection and keeps the reason", async () => {
    await rejectPointage("p1", "head", " Quantité douteuse ");

    expect(written()).toMatchObject({ status: "REJECTED", currentStepId: null });
    expect(decisions()).toEqual([
      expect.objectContaining({ decision: "REJECTED", comment: "Quantité douteuse" }),
    ]);
  });

  it("completes the process on technical validation", async () => {
    vi.mocked(prisma.pointage.updateMany).mockResolvedValue({ count: 2 });
    vi.mocked(prisma.pointage.findMany).mockResolvedValue([{ id: "p1" }, { id: "p2" }] as never);

    await validateTechnical({ weekIso: "2026-W49" }, { userId: "tech-lead" });

    expect(written()).toMatchObject({ currentStepId: null, processCompletedAt: expect.any(Date) });
    expect(decisions()).toHaveLength(2);
  });

  it("records no decision when someone else handled the pointage first", async () => {
    vi.mocked(prisma.pointage.updateMany).mockResolvedValue({ count: 0 });

    await expect(validatePointage("p1", "head")).rejects.toMatchObject({ status: 409 });
    expect(prisma.pointageStepDecision.createMany).not.toHaveBeenCalled();
  });
});
