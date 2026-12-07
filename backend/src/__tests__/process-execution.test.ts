import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../lib/prisma.js", () => {
  const db = {
    pointage: {
      findUnique: vi.fn(),
      findUniqueOrThrow: vi.fn(),
      findMany: vi.fn(),
      updateMany: vi.fn(),
    },
    processStep: { findMany: vi.fn() },
    validationProcess: { findFirst: vi.fn() },
    pointageStepDecision: { createMany: vi.fn() },
    $transaction: vi.fn((run: (tx: unknown) => unknown) => run(db)),
  };
  return { prisma: db, basePrisma: db };
});
vi.mock("../lib/prisma-base.js", () => ({ basePrisma: { auditLog: { create: vi.fn() } } }));

import { prisma } from "../lib/prisma.js";
import type { AuthUser } from "../services/access/auth-user.js";
import { approveStep, approveStepLot, rejectStep } from "../services/process/execution.service.js";
import { stateAfterApproval } from "../services/process/engine.js";
import {
  checkGraph,
  isOnEveryPath,
  orderSteps,
  stepsReachableFromSite,
} from "../services/process/graph.js";

const agronomist = {
  sub: "agro-user",
  roleId: "agro",
  permissions: new Set(["pointage:lecture"]),
} as unknown as AuthUser;

const extraStep = { key: "STEP_AGRO", requiredPermission: null, roles: [{ roleId: "agro" }] };

const definitions: Record<string, unknown> = {
  // Version 2 : l'étape agronome termine le processus.
  v2: {
    id: "v2",
    steps: [{ id: "agro-v2", key: "STEP_AGRO" }],
    transitions: [{ fromStepId: "agro-v2", toStepId: null }],
  },
  // Version 3 : une validation technique suit l'étape agronome.
  v3: {
    id: "v3",
    steps: [
      { id: "agro-v3", key: "STEP_AGRO" },
      { id: "tech-v3", key: "TECHNICAL" },
    ],
    transitions: [
      { fromStepId: "agro-v3", toStepId: "tech-v3" },
      { fromStepId: "tech-v3", toStepId: null },
    ],
  },
};

function waiting(overrides: Record<string, unknown> = {}) {
  vi.mocked(prisma.pointage.findUnique).mockResolvedValue({
    id: "p1",
    status: "VALIDATED",
    processId: "v2",
    bordereauId: null,
    currentStepId: "agro-v2",
    currentStep: { ...extraStep, mode: "UNIT" },
    ...overrides,
  } as never);
}

const writes = () => vi.mocked(prisma.pointage.updateMany).mock.calls.map((call) => call[0]);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(prisma.validationProcess.findFirst).mockImplementation(((args: {
    where: { id: string };
  }) => Promise.resolve(definitions[args.where.id])) as never);
  vi.mocked(prisma.pointage.updateMany).mockResolvedValue({ count: 1 });
});

describe("approving an added step", () => {
  it("lets a designated role approve and completes the process", async () => {
    waiting();

    await approveStep(agronomist, "p1", "agro-v2");

    expect(writes()[0]).toMatchObject({
      where: { id: "p1", status: "VALIDATED", currentStepId: "agro-v2" },
      data: { currentStepId: null, processCompletedAt: expect.any(Date) },
    });
    expect(writes()[0].data).not.toHaveProperty("technicalValidatedAt");
  });

  it("refuses a role that the step does not name", async () => {
    waiting();

    await expect(
      approveStep({ ...agronomist, roleId: "other" }, "p1", "agro-v2"),
    ).rejects.toMatchObject({ status: 403 });
    expect(prisma.pointage.updateMany).not.toHaveBeenCalled();
  });

  it("does not find a pointage outside the user's scope", async () => {
    // L'extension RLS ajoute la portée à la lecture : rien ne revient.
    vi.mocked(prisma.pointage.findUnique).mockResolvedValue(null);

    await expect(approveStep(agronomist, "p1", "agro-v2")).rejects.toMatchObject({ status: 404 });
  });

  it("refuses an action on a step the pointage has already left", async () => {
    waiting({ currentStepId: "next" });

    await expect(approveStep(agronomist, "p1", "agro-v2")).rejects.toMatchObject({ status: 409 });
  });

  it("refuses one-by-one approval of a step validated by lot", async () => {
    waiting({ currentStep: { ...extraStep, mode: "LOT" } });

    await expect(approveStep(agronomist, "p1", "agro-v2")).rejects.toMatchObject({
      code: "LOT_STEP",
    });
  });
});

describe("rejecting after the site validation", () => {
  it("sends the pointage back to the start, not payable", async () => {
    waiting();

    await rejectStep(agronomist, "p1", "agro-v2", " Surface douteuse ");

    expect(writes()[0]).toMatchObject({
      where: { bordereauId: null, currentStepId: "agro-v2" },
      data: {
        status: "REJECTED",
        rejectionReason: "Surface douteuse",
        currentStepId: null,
        processCompletedAt: null,
        technicalValidatedAt: null,
      },
    });
    expect(prisma.pointageStepDecision.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ stepId: "agro-v2", decision: "REJECTED" })],
    });
  });

  it("is impossible once the pointage is in a slip", async () => {
    waiting({ bordereauId: "slip" });

    await expect(rejectStep(agronomist, "p1", "agro-v2", "Trop tard")).rejects.toMatchObject({
      code: "IN_BORDEREAU",
    });
    expect(prisma.pointage.updateMany).not.toHaveBeenCalled();
  });
});

describe("lot approval across versions", () => {
  beforeEach(() => {
    vi.mocked(prisma.pointage.findMany).mockResolvedValue([
      { id: "a", processId: "v2", currentStepId: "agro-v2" },
      { id: "b", processId: "v3", currentStepId: "agro-v3" },
    ] as never);
    vi.mocked(prisma.processStep.findMany).mockResolvedValue([
      { id: "agro-v2", mode: "LOT", requiredPermission: null, roles: [{ roleId: "agro" }] },
      { id: "agro-v3", mode: "LOT", requiredPermission: null, roles: [{ roleId: "agro" }] },
    ] as never);
  });

  it("applies to each pointage the rest of its own version", async () => {
    const result = await approveStepLot(agronomist, "STEP_AGRO", { weekIso: "2026-W49" });

    expect(result).toEqual({ validated: 2 });
    expect(writes().map((write) => write.data)).toEqual([
      expect.objectContaining({ currentStepId: null, processCompletedAt: expect.any(Date) }),
      expect.objectContaining({ currentStepId: "tech-v3", processCompletedAt: null }),
    ]);
  });

  it("skips the versions whose step is not given to this role or is not by lot", async () => {
    vi.mocked(prisma.processStep.findMany).mockResolvedValue([
      { id: "agro-v2", mode: "LOT", requiredPermission: null, roles: [{ roleId: "other" }] },
      { id: "agro-v3", mode: "UNIT", requiredPermission: null, roles: [{ roleId: "agro" }] },
    ] as never);

    expect(await approveStepLot(agronomist, "STEP_AGRO", { weekIso: "2026-W49" })).toEqual({
      validated: 0,
    });
    expect(prisma.pointage.updateMany).not.toHaveBeenCalled();
  });

  it("gives up entirely when someone else handled a pointage of the lot", async () => {
    vi.mocked(prisma.pointage.updateMany).mockResolvedValue({ count: 0 });

    await expect(
      approveStepLot(agronomist, "STEP_AGRO", { weekIso: "2026-W49" }),
    ).rejects.toMatchObject({ status: 409 });
    expect(prisma.pointageStepDecision.createMany).not.toHaveBeenCalled();
  });
});

describe("process shape checks", () => {
  const steps = [
    { key: "SITE", label: "Validation site" },
    { key: "STEP_A", label: "Agronome" },
  ];
  const chain = [
    { from: null, to: "SITE" },
    { from: "SITE", to: "STEP_A" },
    { from: "STEP_A", to: null },
  ];

  it("accepts a single chain that starts with the site validation", () => {
    expect(checkGraph(steps, chain)).toEqual([]);
  });

  it.each([
    ["two starting points", [...chain, { from: null, to: "STEP_A" }], "un seul point de départ"],
    ["another first step", [{ from: null, to: "STEP_A" }], "la validation site"],
    ["a dead end", chain.slice(0, 2), "ne mène pas à la fin"],
    ["a loop", [...chain.slice(0, 2), { from: "STEP_A", to: "SITE" }], "boucle"],
    ["an unlinked step", [chain[0], { from: "SITE", to: null }], "reliée à aucun chemin"],
    ["a conditional start", [{ ...chain[0], siteId: "s" }, ...chain.slice(1)], "sans condition"],
    [
      "a condition without a default",
      [chain[0], { ...chain[1], siteId: "s" }, chain[2]],
      "dans tous les autres cas",
    ],
    ["two unconditional links", [...chain, { from: "SITE", to: null }], "plusieurs suites"],
    [
      "a default placed before a condition",
      [...chain, { from: "SITE", to: null, siteId: "s" }],
      "après les conditions",
    ],
    [
      "a condition hidden by an earlier one",
      [
        chain[0],
        { from: "SITE", to: null, siteId: "s" },
        { from: "SITE", to: "STEP_A", siteId: "s", categoryId: "c" },
        ...chain.slice(1),
      ],
      "jamais suivie",
    ],
    [
      "a loop on a conditional path only",
      [...chain.slice(0, 2), { from: "STEP_A", to: "SITE", categoryId: "c" }, chain[2]],
      "boucle",
    ],
    [
      "a dead end on a conditional branch only",
      [chain[0], { from: "SITE", to: "STEP_A", siteId: "s" }, { from: "SITE", to: null }],
      "ne mène pas à la fin",
    ],
  ])("refuses %s", (_name, transitions, message) => {
    expect(checkGraph(steps, transitions).join(" ")).toContain(message);
  });
});

describe("branches of a process", () => {
  const transitions = [
    { from: null, to: "SITE" },
    { from: "SITE", to: "STEP_A", siteId: "ambanja" },
    { from: "SITE", to: "TECHNICAL" },
    { from: "STEP_A", to: null, categoryId: "soil" },
    { from: "STEP_A", to: "TECHNICAL" },
    { from: "TECHNICAL", to: null },
  ];

  it("accepts conditions that each keep a default", () => {
    const steps = ["SITE", "STEP_A", "TECHNICAL"].map((key) => ({ key, label: key }));
    expect(checkGraph(steps, transitions)).toEqual([]);
  });

  it("knows which steps a site can reach and which every pointage crosses", () => {
    expect([...stepsReachableFromSite(transitions, "other")]).toEqual(["SITE", "TECHNICAL"]);
    expect(stepsReachableFromSite(transitions, "ambanja")).toContain("STEP_A");
    expect(isOnEveryPath(transitions, "SITE")).toBe(true);
    expect(isOnEveryPath(transitions, "TECHNICAL")).toBe(false);
  });

  it("lists the steps after those that lead to them", () => {
    expect(orderSteps(transitions)).toEqual(["SITE", "STEP_A", "TECHNICAL"]);
  });
});

describe("following the branches", () => {
  const process = {
    id: "v4",
    steps: [
      { id: "site", key: "SITE" },
      { id: "agro", key: "STEP_AGRO" },
      { id: "tech", key: "TECHNICAL" },
    ],
    transitions: [
      { fromStepId: "site", toStepId: "tech", position: 3 },
      { fromStepId: "site", toStepId: "agro", siteId: "ambanja", position: 1 },
      { fromStepId: "site", toStepId: null, categoryId: "soil", position: 2 },
      { fromStepId: "agro", toStepId: null, position: 4 },
    ],
  };
  const at = new Date();
  const next = (siteId?: string, categoryId?: string) =>
    stateAfterApproval(process, "SITE", at, { siteId, categoryId });

  it("takes the first matching link in order, else the default", () => {
    expect(next("ambanja", "soil")).toMatchObject({ currentStepId: "agro" });
    expect(next("other", "soil")).toMatchObject({ currentStepId: null, processCompletedAt: at });
    expect(next("other", "harvest")).toMatchObject({
      currentStepId: "tech",
      processCompletedAt: null,
    });
  });

  it.each([
    ["the pointage cannot be evaluated", () => stateAfterApproval(process, "SITE", at)],
    [
      "there is no default",
      () =>
        stateAfterApproval({ ...process, transitions: process.transitions.slice(1) }, "SITE", at, {
          siteId: "ambanja",
          categoryId: "soil",
        }),
    ],
    [
      "the target step does not exist",
      () =>
        stateAfterApproval(
          { ...process, transitions: [{ fromStepId: "site", toStepId: "ghost" }] },
          "SITE",
          at,
        ),
    ],
  ])("stays on the step, not payable, when %s", (_name, run) => {
    expect(run()).toEqual({ processId: "v4", currentStepId: "site", processCompletedAt: null });
  });
});

describe("lot approval over a branching step", () => {
  const branched = {
    id: "v5",
    steps: [
      { id: "agro-v5", key: "STEP_AGRO" },
      { id: "tech-v5", key: "TECHNICAL" },
    ],
    transitions: [
      { fromStepId: "agro-v5", toStepId: "tech-v5", siteId: "ambanja", position: 0 },
      { fromStepId: "agro-v5", toStepId: null, position: 1 },
      { fromStepId: "tech-v5", toStepId: null, position: 2 },
    ],
  };
  const row = (id: string, siteId: string) => ({
    id,
    processId: "v5",
    currentStepId: "agro-v5",
    worker: { siteId },
    subActivity: { categoryId: "soil" },
  });

  beforeEach(() => {
    definitions.v5 = branched;
    vi.mocked(prisma.processStep.findMany).mockResolvedValue([
      { id: "agro-v5", mode: "LOT", requiredPermission: null, roles: [{ roleId: "agro" }] },
    ] as never);
    vi.mocked(prisma.pointage.findMany).mockResolvedValue([
      row("a", "ambanja"),
      row("b", "other"),
    ] as never);
  });

  it("sends each pointage to its own next step and guards the facts used", async () => {
    const result = await approveStepLot(agronomist, "STEP_AGRO", { weekIso: "2026-W49" });

    expect(result).toEqual({ validated: 2 });
    expect(writes()).toEqual([
      expect.objectContaining({
        where: expect.objectContaining({
          id: { in: ["a"] },
          worker: { siteId: "ambanja" },
          subActivity: { categoryId: "soil" },
        }),
        data: expect.objectContaining({ currentStepId: "tech-v5", processCompletedAt: null }),
      }),
      expect.objectContaining({
        where: expect.objectContaining({ id: { in: ["b"] } }),
        data: expect.objectContaining({
          currentStepId: null,
          processCompletedAt: expect.any(Date),
        }),
      }),
    ]);
  });

  it("leaves untouched a pointage whose next step cannot be determined", async () => {
    definitions.v5 = { ...branched, transitions: branched.transitions.slice(0, 1) };

    expect(await approveStepLot(agronomist, "STEP_AGRO", { weekIso: "2026-W49" })).toEqual({
      validated: 0,
    });
    expect(prisma.pointage.updateMany).not.toHaveBeenCalled();
  });

  it("routes a single approval from the pointage's site and activity", async () => {
    waiting({ processId: "v5", currentStepId: "agro-v5" });
    vi.mocked(prisma.pointage.findUniqueOrThrow).mockResolvedValue(row("p1", "ambanja") as never);

    await approveStep(agronomist, "p1", "agro-v5");

    expect(writes()[0].data).toMatchObject({ currentStepId: "tech-v5", processCompletedAt: null });
  });
});
