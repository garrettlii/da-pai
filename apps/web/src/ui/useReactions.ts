import { useEffect, useRef, useState } from "react";
import type { Seat } from "@shengji/game-engine";
import type { GameClient } from "../client/types";
import type { ActiveReaction } from "../components/ReactionMenu";
import { sfx } from "./sfx";

/** Each seat's current emoji reaction; a bubble clears itself after 2.4s. */
export function useReactions(client: GameClient): Partial<Record<Seat, ActiveReaction>> {
  const [reactions, setReactions] = useState<Partial<Record<Seat, ActiveReaction>>>({});
  const nonces = useRef(0);
  const reactionTimers = useRef<Partial<Record<Seat, number>>>({});

  useEffect(() => {
    const timers = reactionTimers.current;
    const unsub = client.subscribeReactions?.((incoming) => {
      sfx.reaction(incoming.emoji);
      const nonce = ++nonces.current;
      setReactions((prev) => ({ ...prev, [incoming.seat]: { emoji: incoming.emoji, nonce } }));
      if (timers[incoming.seat] !== undefined) window.clearTimeout(timers[incoming.seat]);
      timers[incoming.seat] = window.setTimeout(() => {
        setReactions((prev) => {
          if (prev[incoming.seat]?.nonce !== nonce) return prev;
          const next = { ...prev };
          delete next[incoming.seat];
          return next;
        });
      }, 2400);
    });
    return () => {
      unsub?.();
      for (const id of Object.values(timers)) {
        if (id !== undefined) window.clearTimeout(id);
      }
    };
  }, [client]);

  return reactions;
}
