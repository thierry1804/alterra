import { describe, expect, it } from "vitest";
import { GOVERNED_PERMISSIONS, applyActors } from "../services/process/actors.js";

const fromGroups = ["pointage:lecture", "pointage:valider_site", "bordereau:valider_dg"];

describe("droits donnés par les acteurs du processus", () => {
  it("laisse les groupes faire foi tant qu'aucun acteur n'est désigné", () => {
    expect([...applyActors(fromGroups, "chef", [])]).toEqual(fromGroups);
  });

  it("remplace les droits de la chaîne et garde les autres", () => {
    const actors = [
      { permissionKey: "pointage:valider_site", roleId: "autre" },
      { permissionKey: "paiement:export", roleId: "chef" },
    ];

    // « chef » perd la validation site et DG que ses groupes donnaient, et reçoit l'export.
    expect([...applyActors(fromGroups, "chef", actors)].sort()).toEqual([
      "paiement:export",
      "pointage:lecture",
    ]);
    expect(applyActors([], "autre", actors).has("pointage:valider_site")).toBe(true);
  });

  it("couvre toute la chaîne, de la saisie à l'export", () => {
    expect([...GOVERNED_PERMISSIONS].sort()).toEqual([
      "bordereau:generation",
      "bordereau:valider_dg",
      "bordereau:valider_finance",
      "paiement:export",
      "pointage:saisie",
      "pointage:valider_site",
      "pointage:valider_technique",
    ]);
  });
});
