import { describe, expect, it } from "vitest";
import { BRANDING_PATHS, isBrandingAsset } from "./branding-assets";

describe("isBrandingAsset", () => {
  it("recognises the four public customisation images", () => {
    for (const path of Object.values(BRANDING_PATHS)) {
      expect(isBrandingAsset(path)).toBe(true);
    }
  });

  it("leaves every other API route out of the branding cache", () => {
    expect(isBrandingAsset("/api/v1/app-settings")).toBe(false);
    expect(isBrandingAsset("/api/v1/app-settings/icon-upload")).toBe(false);
    expect(isBrandingAsset("/api/v1/me")).toBe(false);
    expect(isBrandingAsset("/api/v1/pointages")).toBe(false);
    expect(isBrandingAsset("/icons/icon-192.svg")).toBe(false);
  });
});
