import { describe, expect, it } from "vitest";
import { EXPORT_PROFILES, getExportProfile } from "./profiles";

describe("export profiles", () => {
  it("provides all platform profiles", () => {
    expect(EXPORT_PROFILES.map(profile => profile.id)).toEqual([
      "complete", "ios", "android", "macos", "windows", "web",
    ]);
  });

  it("only selects supported ICNS sizes", () => {
    const profile = getExportProfile("macos");
    expect(profile.sizes).toEqual([16, 32, 64, 128, 256, 512, 1024]);
    expect(profile.formats).toContain("icns");
  });

  it("falls back to the complete bundle for an unknown profile", () => {
    expect(getExportProfile("unknown").id).toBe("complete");
  });
});