import { describe, expect, it } from "vitest";
import { createSeededRng } from "@shengji/game-engine";
import { generateRoomCode, normalizeDisplayName, normalizeRoomCode, ROOM_CODE_ALPHABET } from "../src/index.js";

describe("room codes", () => {
  it("are 6 uppercase characters without ambiguous look-alikes", () => {
    for (const ch of "OI01L") expect(ROOM_CODE_ALPHABET).not.toContain(ch);
    const rng = createSeededRng("codes");
    for (let i = 0; i < 200; i++) {
      const code = generateRoomCode(rng);
      expect(code).toMatch(/^[A-Z2-9]{6}$/);
      expect(normalizeRoomCode(code)).toBe(code);
    }
  });

  it("are case-insensitive and tolerate spaces/dashes", () => {
    expect(normalizeRoomCode("7kf3xp")).toBe("7KF3XP");
    expect(normalizeRoomCode(" 7KF-3XP ")).toBe("7KF3XP");
  });

  it("rejects malformed codes", () => {
    expect(normalizeRoomCode("7KF3X")).toBeNull();
    expect(normalizeRoomCode("7KF3XO")).toBeNull();
    expect(normalizeRoomCode("")).toBeNull();
  });
});

describe("display names", () => {
  it("trims and validates", () => {
    expect(normalizeDisplayName("  Alice  ")).toBe("Alice");
    expect(normalizeDisplayName("")).toBeNull();
    expect(normalizeDisplayName("x".repeat(21))).toBeNull();
    expect(normalizeDisplayName("bad\u0007name")).toBeNull();
    expect(normalizeDisplayName(42)).toBeNull();
  });
});
