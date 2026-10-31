import { describe, expect, it } from "vitest";
import { resolveConfig } from "./config";

describe("resolveConfig", () => {
  it("merges valid overrides", () => {
    expect(resolveConfig({ jumpSpeed: 12 }).jumpSpeed).toBe(12);
  });

  it("rejects a capsule shorter than its diameter", () => {
    expect(() => resolveConfig({ radius: 0.5, crouchingHeight: 0.9 })).toThrow(/twice/);
  });

  it("rejects invalid slope angles", () => {
    expect(() => resolveConfig({ maxSlopeDegrees: 90 })).toThrow(/between/);
  });
  it("validates crawling dimensions and preserves existing larger capsule overrides",()=>{
    expect(resolveConfig({radius:.5}).crawlingHeight).toBe(1);
    expect(()=>resolveConfig({crawlingHeight:.4})).toThrow(/crawlingHeight/);
    expect(()=>resolveConfig({crawlingHeight:1.3})).toThrow(/crawlingHeight/);
    expect(()=>resolveConfig({crawlSpeed:-1})).toThrow(/invalid/);
  });

  it("rejects negative character strength", () => {
    expect(() => resolveConfig({ characterStrength: -1 })).toThrow(/invalid/);
  });
});
