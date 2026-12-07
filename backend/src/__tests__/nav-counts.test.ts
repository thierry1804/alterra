import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../lib/prisma.js", () => ({
  prisma: {
    pointage: { count: vi.fn() },
    payment: { count: vi.fn() },
    bordereau: { count: vi.fn() },
    processStep: { findMany: vi.fn() },
    customReport: { count: vi.fn() },
  },
}));

import { prisma } from "../lib/prisma.js";
import { getNavCounts } from "../services/nav/counts.service.js";
import type { AuthUser } from "../services/access/auth-user.js";

function user(permissions: string[], extra: Partial<AuthUser> = {}): AuthUser {
  return {
    sub: "u1",
    scope: "TOUS",
    siteId: null,
    teamId: null,
    permissions: new Set(permissions),
    ...extra,
  } as AuthUser;
}

describe("nav counts", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.pointage.count).mockResolvedValue(3);
    vi.mocked(prisma.payment.count).mockResolvedValue(5);
    vi.mocked(prisma.bordereau.count).mockResolvedValue(2);
    vi.mocked(prisma.customReport.count).mockResolvedValue(0);
  });

  it("counts technical validations for a role without dashboard access", async () => {
    const counts = await getNavCounts(user(["pointage:valider_technique"]));

    expect(counts).toEqual({
      pointages: 0,
      technical: 3,
      payments: 0,
      bordereaux: 0,
      export: 0,
      steps: 0,
      hasSteps: false,
      hasReports: false,
    });
    expect(prisma.pointage.count).toHaveBeenCalledTimes(1);
    expect(prisma.pointage.count).toHaveBeenCalledWith({
      where: { status: "VALIDATED", currentStep: { key: "TECHNICAL" } },
    });
  });

  it("counts the pointages waiting at a step assigned to the role", async () => {
    vi.mocked(prisma.processStep.findMany).mockResolvedValue([{ id: "extra" }] as never);

    const counts = await getNavCounts(
      user(["pointage:lecture"], { roleId: "agro", scope: "SITE", siteId: "mine" }),
    );

    expect(counts).toMatchObject({ steps: 3, hasSteps: true });
    expect(prisma.pointage.count).toHaveBeenCalledWith({
      where: {
        status: "VALIDATED",
        currentStepId: { in: ["extra"] },
        worker: { siteId: "mine" },
      },
    });
  });

  it("counts the slips to export for the treasury", async () => {
    const counts = await getNavCounts(user(["paiement:export"]));

    expect(counts.export).toBe(2);
    expect(prisma.pointage.count).not.toHaveBeenCalled();
  });

  it("ignores the site asked for by an account limited to its own site", async () => {
    await getNavCounts(user(["pointage:valider_site"], { scope: "SITE", siteId: "mine" }), "other");

    expect(prisma.pointage.count).toHaveBeenCalledWith({
      where: { status: "PENDING", worker: { siteId: "mine" } },
    });
  });

  it("answers zero, without querying, to a scoped account that has no site", async () => {
    const counts = await getNavCounts(user(["pointage:valider_site"], { scope: "SITE" }), "other");

    expect(counts.pointages).toBe(0);
    expect(prisma.pointage.count).not.toHaveBeenCalled();
  });
});
