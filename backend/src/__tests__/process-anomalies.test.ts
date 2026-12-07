import { describe, expect, it } from "vitest";
import {
  separationAnomalies,
  stuckAnomalies,
  type ActorRole,
  type ActorStep,
  type WaitingGroup,
} from "../services/process/anomalies.js";

const role = (
  id: string,
  scope: ActorRole["scope"],
  permissions: string[],
  accounts: ActorRole["accounts"] = [],
): ActorRole => ({ id, name: id, scope, permissions: new Set(permissions), accounts });

const site: ActorStep = {
  key: "SITE",
  label: "Validation site",
  requiredPermission: "pointage:valider_site",
  roleIds: [],
};
const control: ActorStep = {
  key: "STEP_A",
  label: "Contrôle",
  requiredPermission: null,
  roleIds: ["agro"],
};
const technical: ActorStep = {
  key: "TECHNICAL",
  label: "Validation technique",
  requiredPermission: "pointage:valider_technique",
  roleIds: [],
};
const transitions = [
  { from: null, to: "SITE" },
  { from: "SITE", to: "STEP_A", siteId: "amb" },
  { from: "SITE", to: "TECHNICAL" },
  { from: "STEP_A", to: "TECHNICAL" },
  { from: "TECHNICAL", to: null },
];

describe("separation of duties", () => {
  it("reports a role allowed on two successive steps, branches included", () => {
    const roles = [role("agro", "SITE", ["pointage:valider_technique"])];

    expect(separationAnomalies([site, control, technical], transitions, roles)).toEqual([
      "Le rôle « agro » peut faire deux étapes successives : « Contrôle » puis « Validation technique ».",
    ]);
  });

  it("reports a site validation held by a role that covers every site", () => {
    const roles = [
      role("chef", "SITE", ["pointage:valider_site"]),
      role("direction", "TOUS", ["pointage:valider_site"]),
    ];

    expect(separationAnomalies([site], [{ from: null, to: "SITE" }], roles)).toEqual([
      "La « Validation site » est confiée au rôle « direction », dont la portée est « tous les sites ».",
    ]);
  });
});

describe("waiting pointages that nobody can handle", () => {
  const group = (extra: Partial<WaitingGroup> = {}): WaitingGroup => ({
    version: 2,
    step: control,
    siteId: "amb",
    siteName: "Ambanja",
    teamId: "t1",
    pointages: 3,
    ...extra,
  });

  it("looks for an account whose scope reaches the pointage", () => {
    const here = { siteId: "amb", teamId: "t1" };
    const reachable = (scope: ActorRole["scope"], account: ActorRole["accounts"][number]) =>
      stuckAnomalies([group()], [role("agro", scope, ["pointage:lecture"], [account])]).length ===
      0;

    expect(reachable("SITE", here)).toBe(true);
    expect(reachable("SITE", { siteId: "other", teamId: null })).toBe(false);
    expect(reachable("EQUIPE", here)).toBe(true);
    expect(reachable("EQUIPE", { siteId: null, teamId: "t2" })).toBe(false);
    expect(reachable("TOUS", { siteId: null, teamId: null })).toBe(true);
  });

  it("requires the right to read pointages on an added step", () => {
    const blind = role("agro", "TOUS", [], [{ siteId: null, teamId: null }]);

    expect(stuckAnomalies([group()], [blind])).toHaveLength(1);
  });

  it("adds up the pointages of a step and version, with the sites concerned", () => {
    const groups = [
      group(),
      group({ siteId: "nos", siteName: "Nosy Be", pointages: 1 }),
      group({ version: 1, step: site, pointages: 1 }),
    ];

    expect(stuckAnomalies(groups, [role("agro", "TOUS", ["pointage:lecture"])])).toEqual([
      "1 pointage attend l'étape « Validation site » (version 1) et aucun compte actif ne peut le traiter : Ambanja.",
      "4 pointages attendent l'étape « Contrôle » (version 2) et aucun compte actif ne peut les traiter : Ambanja, Nosy Be.",
    ]);
  });
});
