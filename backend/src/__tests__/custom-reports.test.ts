import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../lib/prisma.js", () => ({ prisma: { $queryRaw: vi.fn() } }));

import type { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import type { AuthUser } from "../services/access/auth-user.js";
import { definitionSchema, resolveRange } from "../services/reports/custom/definition.js";
import { runReport } from "../services/reports/custom/engine.js";
import { exportRun } from "../services/reports/custom/export.js";
import { REPORT_TEMPLATES } from "../services/reports/custom/templates.js";

const SITE = "00000000-0000-4000-8000-000000000010";

function user(permissions: string[], extra: Partial<AuthUser> = {}): AuthUser {
  return {
    sub: "u1",
    roleId: "r1",
    scope: "TOUS",
    siteId: null,
    teamId: null,
    permissions: new Set(permissions),
    ...extra,
  } as AuthUser;
}

const definition = (block: Record<string, unknown>, filters: Record<string, string> = {}) =>
  definitionSchema.parse({
    period: { kind: "FIXED", from: "2026-01-01", to: "2026-12-31" },
    filters,
    blocks: [
      {
        title: "t",
        visual: "TABLE",
        rows: ["site"],
        column: null,
        measures: ["pointages"],
        calculations: [],
        ...block,
      },
    ],
  });

const queries = () =>
  vi.mocked(prisma.$queryRaw).mock.calls.map((call) => call[0] as unknown as Prisma.Sql);

describe("rapports personnalisés", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.$queryRaw).mockResolvedValue([]);
  });

  it("limite chaque requête au site de l'utilisateur", async () => {
    await runReport(user(["pointage:lecture"], { scope: "SITE", siteId: SITE }), definition({}));

    expect(queries()[0].sql).toContain('w."siteId" = ');
    expect(queries()[0].values).toContain(SITE);
  });

  it("ne renvoie rien à un compte de site sans site", async () => {
    await runReport(user(["pointage:lecture"], { scope: "SITE" }), definition({}));

    expect(queries()[0].sql).toContain("(FALSE)");
  });

  it("retire les montants sans le droit, sans même les calculer", async () => {
    const run = await runReport(
      user(["pointage:lecture"]),
      definition({
        measures: ["pointages", "cost"],
        calculations: [
          { label: "Coût par pointage", left: "cost", operator: "/", right: "pointages" },
        ],
      }),
    );

    expect(run.blocks[0].hidden).toEqual(["Coût saisi", "Coût par pointage"]);
    expect(run.blocks[0].headers.map((header) => header.label)).toEqual(["Site", "Pointages"]);
    expect(queries()[0].sql).not.toContain("p.amount");
  });

  it("ferme les bordereaux à un compte d'équipe", async () => {
    const run = await runReport(
      user(["bordereau:lecture"], { scope: "EQUIPE", teamId: SITE }),
      definition({ measures: ["bordereaux"] }),
    );

    expect(run.blocks[0].hidden).toEqual(["Bordereaux"]);
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it("refuse un regroupement ou un filtre qu'une source n'a pas, au lieu de l'ignorer", async () => {
    const reader = user(["pointage:lecture", "paiement:lecture"]);

    await expect(
      runReport(reader, definition({ rows: ["activity"], measures: ["pointages", "net"] })),
    ).rejects.toMatchObject({ code: "DIMENSION_NOT_APPLICABLE" });
    await expect(
      runReport(reader, definition({ measures: ["net"] }, { categoryId: SITE })),
    ).rejects.toMatchObject({ code: "FILTER_NOT_APPLICABLE" });
  });

  it("rapproche deux sources et calcule entre leurs mesures", async () => {
    vi.mocked(prisma.$queryRaw).mockImplementation(((query: Prisma.Sql) =>
      Promise.resolve([
        query.sql.includes('"Payment" pay')
          ? { k0: "s1", l0: "Ambanja", m0: 80 }
          : { k0: "s1", l0: "Ambanja", m0: 100 },
      ])) as never);

    const run = await runReport(
      user(["pointage:lecture", "pointage:voir_montants", "paiement:lecture"]),
      definition({
        measures: ["cost", "net"],
        calculations: [{ label: "Écart", left: "cost", operator: "-", right: "net" }],
      }),
    );

    expect(run.blocks[0].rows[0].cells).toEqual(["Ambanja", 100, 80, 20]);
  });

  it("n'accepte que des clés du catalogue", () => {
    expect(() => definition({ measures: ["1; DROP TABLE"] })).toThrow();
    expect(() => definition({ rows: ["amount"] })).toThrow();
    for (const template of REPORT_TEMPLATES) {
      expect(definitionSchema.safeParse(template.definition).success).toBe(true);
    }
  });

  it("calcule les périodes relatives à l'heure de Madagascar", () => {
    // Dimanche 6 décembre à 22 h UTC : déjà lundi 7 à Madagascar.
    const now = new Date("2026-12-06T22:00:00Z");

    expect(resolveRange({ kind: "WEEK" }, now)).toEqual({ from: "2026-12-07", to: "2026-12-13" });
    expect(resolveRange({ kind: "LAST_MONTH" }, now)).toEqual({
      from: "2026-11-01",
      to: "2026-11-30",
    });
  });

  it("neutralise les formules dans les exports", async () => {
    const file = await exportRun(
      {
        period: { from: "2026-01-01", to: "2026-01-31" },
        blocks: [
          {
            title: "t",
            visual: "TABLE",
            hidden: [],
            headers: [{ id: "worker", label: "Travailleur", numeric: false, money: false }],
            rows: [{ kind: "row", cells: ["=HYPERLINK(1)"] }],
          },
        ],
      },
      { name: "Coût réel", filters: [], exportedBy: "Test", exportedAt: new Date("2026-02-01") },
      "csv",
    );

    expect(file.buffer.toString()).toContain("'=HYPERLINK(1)");
    expect(file.filename).toBe("ALTERRA_Cout-reel_2026-01-01_2026-01-31.csv");
  });
});
