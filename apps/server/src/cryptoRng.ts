import { randomBytes, randomInt } from "node:crypto";
import type { Rng } from "@shengji/game-engine";

/** Production randomness: unbiased integers from the OS CSPRNG. */
export const cryptoRng: Rng = {
  nextInt(maxExclusive: number): number {
    return randomInt(maxExclusive);
  },
};

/** Private reconnect credential (192 bits, URL-safe). */
export function generateToken(): string {
  return randomBytes(24).toString("base64url");
}
