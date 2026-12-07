import { describe, expect, it } from "vitest";
import { formatPointageAmount } from "./pointages";

describe("formatPointageAmount", () => {
  it("formats an amount in ariary", () => {
    expect(formatPointageAmount("30")).toBe("30 Ar");
    expect(formatPointageAmount(0)).toBe("0 Ar");
  });

  it("shows a dash when the API withheld the amount", () => {
    expect(formatPointageAmount(undefined)).toBe("—");
    expect(formatPointageAmount(null)).toBe("—");
    expect(formatPointageAmount(NaN)).toBe("—");
  });
});
