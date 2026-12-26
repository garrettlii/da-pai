import { useEffect, useRef, useState } from "react";
import type { ReactionEmoji } from "@shengji/shared";
import { useChineseOnly } from "../ui/locale";

export interface ActiveReaction {
  emoji: ReactionEmoji;
  nonce: number;
}

export const REACTION_META: Record<ReactionEmoji, { glyph: string; en: string; zh: string }> = {
  laugh: { glyph: "😂", en: "Laugh", zh: "大笑" },
  sad: { glyph: "😢", en: "Sad", zh: "伤心" },
  angry: { glyph: "😡", en: "Angry", zh: "生气" },
};

const ORDER: readonly ReactionEmoji[] = ["laugh", "sad", "angry"];

/**
 * Animated emoji reaction badge displayed beneath a player's name for ~2.4s.
 */
export function ReactionBubble({ reaction }: { reaction: ActiveReaction | null | undefined }) {
  if (!reaction) return null;
  const info = REACTION_META[reaction.emoji];
  return (
    <div
      key={reaction.nonce}
      className="reaction-pop pointer-events-none mt-0.5 inline-flex items-center justify-center rounded-full border border-white/20 bg-black/65 px-2 py-0.5 text-lg leading-none shadow-lg backdrop-blur-sm sm:text-xl"
      role="status"
      aria-label={info.en}
      data-testid={`reaction-bubble-${reaction.emoji}`}
    >
      {info.glyph}
    </div>
  );
}

export interface ReactionMenuProps {
  onReact: (emoji: ReactionEmoji) => void;
  /** Which edge the picker lines up with. */
  align?: "left" | "right";
}

/**
 * Compact emoji reaction picker (laugh, sad, angry) near the player's plaque.
 */
export function ReactionMenu({ onReact, align = "left" }: ReactionMenuProps) {
  const zhOnly = useChineseOnly();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative inline-flex items-center">
      {open && (
        <div
          className={`callout-pop absolute bottom-full ${align === "left" ? "left-0" : "right-0"} z-30 mb-2 flex items-center gap-1 rounded-2xl border border-white/20 bg-slate-950/90 p-1.5 shadow-2xl backdrop-blur-md`}
          role="menu"
          aria-label={zhOnly ? "发送表情" : "Send reaction"}
          data-testid="reaction-menu"
        >
          {ORDER.map((emoji) => {
            const meta = REACTION_META[emoji];
            return (
              <button
                key={emoji}
                type="button"
                role="menuitem"
                onClick={() => {
                  onReact(emoji);
                  setOpen(false);
                }}
                aria-label={zhOnly ? meta.zh : meta.en}
                title={zhOnly ? meta.zh : `${meta.en} (${meta.zh})`}
                data-testid={`react-${emoji}`}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-xl transition-transform hover:scale-115 hover:bg-white/15 active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-300"
              >
                {meta.glyph}
              </button>
            );
          })}
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={zhOnly ? "表情" : "Reactions"}
        title={zhOnly ? "发送表情" : "React with emoji"}
        data-testid="reaction-toggle"
        className={`flex h-9 items-center gap-1 rounded-2xl border px-2.5 text-sm font-semibold shadow-lg backdrop-blur-md transition active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-300 ${
          open
            ? "border-amber-300/70 bg-amber-400/25 text-amber-100"
            : "border-white/15 bg-black/45 text-white hover:bg-black/60"
        }`}
      >
        <span aria-hidden className="text-base leading-none">
          😊
        </span>
        <span className="hidden text-xs sm:inline">{zhOnly ? "表情" : "React"}</span>
      </button>
    </div>
  );
}
