import { describe, expect, it } from "vitest";
import { parcelLabel } from "./parcels";
import { pushRecent } from "./recent-parcels";
import { searchOptions } from "./search-options";

const options = [
  { id: "1", label: "Parcelle P12830" },
  { id: "2", label: "Parcelle P30283", keywords: ["P30283"] },
  { id: "3", label: "Pépinière Centrale", keywords: ["283-A"] },
];

describe("searchOptions", () => {
  it("returns everything for a blank query", () => {
    expect(searchOptions(options, "  ")).toEqual(options);
  });

  it("ignores case, accents, spaces and punctuation", () => {
    expect(searchOptions(options, "PEPINIERE cen").map((o) => o.id)).toEqual(["3"]);
    expect(searchOptions(options, "p 302").map((o) => o.id)).toEqual(["2"]);
  });

  it("lists texts starting with the query first", () => {
    expect(searchOptions(options, "283").map((o) => o.id)).toEqual(["3", "1", "2"]);
  });
});

describe("parcelLabel", () => {
  it("does not repeat a name identical to the code", () => {
    expect(parcelLabel({ kind: "PARCELLE", code: "P30283", name: "P30283" })).toBe(
      "Parcelle P30283",
    );
  });

  it("keeps a distinct name", () => {
    expect(parcelLabel({ kind: "PEPINIERE", code: "PEP1", name: "Centrale" })).toBe(
      "Pépinière PEP1 — Centrale",
    );
  });
});

describe("pushRecent", () => {
  it("moves the id to the front and keeps five", () => {
    expect(pushRecent(["a", "b", "c", "d", "e"], "c")).toEqual(["c", "a", "b", "d", "e"]);
    expect(pushRecent(["a", "b", "c", "d", "e"], "f")).toEqual(["f", "a", "b", "c", "d"]);
  });
});
