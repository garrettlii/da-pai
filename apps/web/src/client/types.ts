import type { GameEvent, PlayerGameView } from "@shengji/game-engine";
import type { EmojiReaction, ReactionEmoji, SubmitResult, TableIntent, TableMeta } from "@shengji/shared";

/** Everything the UI renders: the player's private projection plus table info. */
export interface ClientSnapshot {
  view: PlayerGameView;
  meta: TableMeta;
  /** Public events from the latest update (for transient messages). */
  events: GameEvent[];
  /** Increments with every update, even if the engine revision did not change. */
  sequence: number;
}

/**
 * Transport-independent game connection. The UI only sends intentions and
 * renders snapshots; legality is always decided by the authoritative side.
 */
export interface GameClient {
  readonly kind: "local" | "socket";
  subscribe(listener: () => void): () => void;
  getSnapshot(): ClientSnapshot | null;
  send(intent: TableIntent): Promise<SubmitResult>;
  sendReaction?(emoji: ReactionEmoji): Promise<SubmitResult>;
  subscribeReactions?(listener: (reaction: EmojiReaction) => void): () => void;
  dispose(): void;
}
