import { useSyncExternalStore } from "react";
import type { ClientSnapshot, GameClient } from "./types";

export function useGameSnapshot(client: GameClient): ClientSnapshot | null {
  return useSyncExternalStore(
    (listener) => client.subscribe(listener),
    () => client.getSnapshot(),
  );
}
