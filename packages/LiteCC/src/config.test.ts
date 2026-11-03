import { describe, expect, it } from "vitest";
import { resolveConfig } from "./config";

describe("resolveConfig", () => {
  it("merges valid overrides", () => {
    expect(resolveConfig({ jumpSpeed: 12 }).jumpSpeed).toBe(12);
  });
  it('validates collision masks while preserving signed and unsigned 32-bit forms',()=>{
    expect(resolveConfig({collisionMembershipMask:4,collisionCollideMask:~2}).collisionCollideMask).toBe(~2);
    expect(resolveConfig({collisionCollideMask:0xffffffff}).collisionCollideMask).toBe(0xffffffff);
    for(const value of [NaN,1.5,0x100000000,-2147483649])expect(()=>resolveConfig({collisionCollideMask:value})).toThrow('Collision masks');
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
