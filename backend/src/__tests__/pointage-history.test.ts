import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../lib/prisma.js", () => ({
  prisma: {
    pointage: { findUnique: vi.fn() },
    biometricCheck: { findMany: vi.fn() },
    activitySubActivity: { findMany: vi.fn() },
  },
}));
vi.mock("../lib/prisma-base.js", () => ({
  basePrisma: { auditLog: { findMany: vi.fn() }, user: { findMany: vi.fn() } },
}));

import { prisma } from "../lib/prisma.js";
import { basePrisma } from "../lib/prisma-base.js";
import { getPointageHistory } from "../services/pointages/history.service.js";

const at = (time: string) => new Date(`2026-12-03T${time}:00.000Z`);

const pointage = {
  id: "p1",
  workerId: "w1",
  date: new Date("2026-12-03T00:00:00.000Z"),
  status: "VALIDATED",
  enteredById: "lead",
  createdByClientAt: at("06:00"),
  syncedAt: at("07:00"),
  validatedById: "head",
  validatedAt: at("10:00"),
  rejectionReason: null,
  technicalValidatedById: "tech",
  technicalValidatedAt: at("11:00"),
  clarifications: [],
  bordereau: null,
};

const users = [
  { id: "lead", firstName: "Lala", lastName: "Chef" },
  { id: "head", firstName: "Hery", lastName: "Service" },
  { id: "tech", firstName: "Tiana", lastName: "Forestier" },
];

const row = (action: string, time: string, before: object, after: object, userId?: string) => ({
  action,
  userId: userId ?? null,
  before: { quantity: "10", date: "2026-12-03", subActivityId: "a1", amount: "999", ...before },
  after: { quantity: "10", date: "2026-12-03", subActivityId: "a1", amount: "999", ...after },
  createdAt: at(time),
});

describe("pointage history", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.pointage.findUnique).mockResolvedValue(pointage as never);
    vi.mocked(prisma.biometricCheck.findMany).mockResolvedValue([] as never);
    vi.mocked(prisma.activitySubActivity.findMany).mockResolvedValue([] as never);
    vi.mocked(basePrisma.user.findMany).mockResolvedValue(users as never);
    vi.mocked(basePrisma.auditLog.findMany).mockResolvedValue([] as never);
  });

  it("keeps a rejection and its correction even after the pointage is validated", async () => {
    vi.mocked(basePrisma.auditLog.findMany).mockResolvedValue([
      row(
        "UPDATE",
        "08:00",
        { status: "PENDING" },
        { status: "REJECTED", validatedById: "head", rejectionReason: "Quantité douteuse" },
      ),
      row(
        "RESUBMIT",
        "09:00",
        { status: "REJECTED" },
        { status: "PENDING", quantity: "8", resubmitReason: "Recompté sur place" },
        "lead",
      ),
      row("UPDATE", "10:00", { status: "PENDING" }, { status: "VALIDATED", validatedById: "head" }),
      row(
        "UPDATE",
        "11:00",
        { status: "VALIDATED" },
        {
          status: "VALIDATED",
          technicalValidatedAt: "2026-12-03T11:00:00",
          technicalValidatedById: "tech",
        },
      ),
    ] as never);

    const { events } = await getPointageHistory("p1");

    expect(events.map((event) => [event.type, event.actor?.lastName ?? null])).toEqual([
      ["ENTERED", "Chef"],
      ["RECEIVED", null],
      ["REJECTED", "Service"],
      ["RESUBMITTED", "Chef"],
      ["SITE_VALIDATED", "Service"],
      ["TECHNICAL_VALIDATED", "Forestier"],
    ]);
    expect(events[2].comment).toBe("Quantité douteuse");
    expect(events[3]).toMatchObject({ comment: "Recompté sur place", detail: "quantité 10 → 8" });
    expect(JSON.stringify(events)).not.toContain("999");
  });

  it("falls back to the pointage fields when the audit trail is empty", async () => {
    const { events } = await getPointageHistory("p1");

    expect(events.map((event) => event.type)).toEqual([
      "ENTERED",
      "RECEIVED",
      "SITE_VALIDATED",
      "TECHNICAL_VALIDATED",
    ]);
  });

  it("starts with the entry even when the phone clock is ahead of the server", async () => {
    vi.mocked(prisma.pointage.findUnique).mockResolvedValue({
      ...pointage,
      createdByClientAt: at("07:05"),
    } as never);

    const { events } = await getPointageHistory("p1");

    expect(events.slice(0, 2).map((event) => event.type)).toEqual(["ENTERED", "RECEIVED"]);
  });

  it("answers not found for a pointage outside the user scope", async () => {
    vi.mocked(prisma.pointage.findUnique).mockResolvedValue(null);

    await expect(getPointageHistory("p1")).rejects.toMatchObject({ status: 404 });
    expect(basePrisma.auditLog.findMany).not.toHaveBeenCalled();
  });
});
