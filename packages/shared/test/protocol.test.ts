import { describe, expect, it } from "vitest";
import { parseAvatar, parseReactionEmoji, parseTableIntent } from "../src/index.js";

describe("parseTableIntent (untrusted client input)", () => {
  it("accepts player intents and strips unknown fields such as a spoofed seat", () => {
    expect(parseTableIntent({ type: "PLAY_CARDS", cardIds: ["0-AS"], seat: 3, extra: true })).toEqual({ type: "PLAY_CARDS", cardIds: ["0-AS"] });
    expect(parseTableIntent({ type: "PASS_DECLARATION", seat: 1 })).toEqual({ type: "PASS_DECLARATION" });
    expect(parseTableIntent({ type: "REVOLT", seat: 1 })).toEqual({ type: "REVOLT" });
    expect(parseTableIntent({ type: "READY_FOR_NEXT_ROUND" })).toEqual({ type: "READY_FOR_NEXT_ROUND" });
  });

  it("rejects system commands that only the server may issue", () => {
    for (const type of ["DEAL_CARD", "DEAL_ALL", "FINALIZE_TRUMP", "ADVANCE_KITTY_REVEAL", "START_NEXT_ROUND"]) {
      expect(parseTableIntent({ type })).toBeNull();
    }
  });

  it("rejects malformed card lists", () => {
    expect(parseTableIntent(null)).toBeNull();
    expect(parseTableIntent("PLAY_CARDS")).toBeNull();
    expect(parseTableIntent({ type: "PLAY_CARDS" })).toBeNull();
    expect(parseTableIntent({ type: "PLAY_CARDS", cardIds: [] })).toBeNull();
    expect(parseTableIntent({ type: "BURY_CARDS", cardIds: [1, 2] })).toBeNull();
    expect(parseTableIntent({ type: "DECLARE_TRUMP", cardIds: ["x".repeat(100)] })).toBeNull();
    expect(parseTableIntent({ type: "PLAY_CARDS", cardIds: Array.from({ length: 65 }, (_, i) => `0-${i}`) })).toBeNull();
  });
});

describe("parseReactionEmoji", () => {
  it("accepts only the three supported reaction emojis", () => {
    expect(parseReactionEmoji("laugh")).toBe("laugh");
    expect(parseReactionEmoji("sad")).toBe("sad");
    expect(parseReactionEmoji("angry")).toBe("angry");
    expect(parseReactionEmoji("clap")).toBeNull();
    expect(parseReactionEmoji(123)).toBeNull();
    expect(parseReactionEmoji(null)).toBeNull();
  });
});

describe("parseAvatar (untrusted client input)", () => {
  it("keeps in-range integer features and drops extra fields", () => {
    expect(parseAvatar({ face: 0, skin: 5, hair: 3, shirt: 7, x: 1 })).toEqual({ face: 0, skin: 5, hair: 3, shirt: 7 });
  });
  it("rejects missing, out-of-range, fractional or non-numeric features", () => {
    expect(parseAvatar(null)).toBeNull();
    expect(parseAvatar({ face: 0, skin: 0, hair: 0 })).toBeNull();
    expect(parseAvatar({ face: 6, skin: 0, hair: 0, shirt: 0 })).toBeNull();
    expect(parseAvatar({ face: -1, skin: 0, hair: 0, shirt: 0 })).toBeNull();
    expect(parseAvatar({ face: 1.5, skin: 0, hair: 0, shirt: 0 })).toBeNull();
    expect(parseAvatar({ face: "1", skin: 0, hair: 0, shirt: 0 })).toBeNull();
  });
});
