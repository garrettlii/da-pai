import { useId } from "react";
import type { Avatar } from "@shengji/shared";

// Option lists line up with AVATAR_OPTION_COUNTS in @shengji/shared (the server validates the indices).
export const SKIN_TONES = ["#f5d6b4", "#e8b48a", "#c68b5e", "#996240", "#6a4128", "#a7b0b9"] as const;
export const SHIRT_COLORS = ["#b91c1c", "#ea580c", "#ca8a04", "#15803d", "#0e7490", "#1d4ed8", "#7c3aed", "#334155"] as const;
export const FACE_NAMES = [
  { en: "Smile", zh: "微笑" },
  { en: "Grin", zh: "大笑" },
  { en: "Calm", zh: "淡定" },
  { en: "Stern", zh: "严肃" },
  { en: "Surprised", zh: "惊讶" },
  { en: "Wink", zh: "眨眼" },
] as const;
export const HAIR_NAMES = [
  { en: "Bald", zh: "光头" },
  { en: "Crop", zh: "短发" },
  { en: "Swept", zh: "侧分" },
  { en: "Long", zh: "长发" },
  { en: "Bun", zh: "丸子头" },
  { en: "Cap", zh: "帽子" },
] as const;

export const DEFAULT_AVATAR: Avatar = { face: 0, skin: 1, hair: 1, shirt: 5 };
const STERN = 3;
const CAP = 5;
const INK = "#1f2937";
const HAIR = "#2b1d14";

function Hair({ style }: { style: number }) {
  const crop = <path d="M13 22C13 13 18 10.5 24 10.5S35 13 35 22C33 17 29 15.5 24 15.5S15 17 13 22Z" fill={HAIR} />;
  switch (style) {
    case 1:
      return crop;
    case 2:
      return <path d="M12.8 23C12 13 18 10 25 10.5S35.5 14.5 35.2 22C32 16 27 14.5 22 15C20 17 17 19 12.8 23Z" fill={HAIR} />;
    case 3:
      return (
        <g fill={HAIR}>
          {crop}
          <path d="M13.2 19.5C11.6 27 12 33 14.2 37.5L17 36.5C15.2 31 15 25 15.8 19.8Z" />
          <path d="M34.8 19.5C36.4 27 36 33 33.8 37.5L31 36.5C32.8 31 33 25 32.2 19.8Z" />
        </g>
      );
    case 4:
      return (
        <g fill={HAIR}>
          <circle cx="24" cy="9" r="4.2" />
          {crop}
        </g>
      );
    case CAP:
      return (
        <g>
          <path d="M12.5 21.5c0-7 5.2-11.5 11.5-11.5s11.5 4.5 11.5 11.5z" fill="#166534" />
          <path d="M24 10.2v11" stroke="#0f4a26" strokeWidth="1.1" />
          <circle cx="24" cy="10.6" r="1.5" fill="#fcd34d" />
          <path d="M10.5 21.6c4.2-1.5 22.8-1.5 27 0 0 1.6-.9 2.4-2 2.4h-23c-1.1 0-2-.8-2-2.4z" fill="#0f4a26" />
        </g>
      );
    default:
      return null;
  }
}

function Features({ face }: { face: number }) {
  const eyes = (r = 1.25) => (
    <g fill={INK}>
      <circle cx="19.5" cy="25.8" r={r} />
      <circle cx="28.5" cy="25.8" r={r} />
    </g>
  );
  const line = { stroke: INK, strokeWidth: 1.7, strokeLinecap: "round" as const, fill: "none" };
  switch (face) {
    case 1:
      return (
        <g>
          {eyes()}
          <path d="M19.5 29.6Q24 35.2 28.5 29.6Z" fill="#7f1d1d" stroke={INK} strokeWidth="1.2" strokeLinejoin="round" />
        </g>
      );
    case 2:
      return (
        <g>
          {eyes()}
          <path d="M20.8 31.2H27.2" {...line} />
        </g>
      );
    case STERN:
      return (
        <g>
          <path d="M16.6 22.3l5 1.5M31.4 22.3l-5 1.5" {...line} strokeWidth={2.1} />
          {eyes()}
          <path d="M20.6 31.8c2.3-.7 4.5-.7 6.8 0" {...line} />
        </g>
      );
    case 4:
      return (
        <g>
          <path d="M16.8 21.6q2.6-1.6 5 0M26.2 21.6q2.6-1.6 5 0" {...line} strokeWidth={1.4} />
          {eyes(1.6)}
          <circle cx="24" cy="31.4" r="1.9" fill={INK} />
        </g>
      );
    case 5:
      return (
        <g>
          <circle cx="19.5" cy="25.8" r="1.25" fill={INK} />
          <path d="M27 26.1q1.5-1.5 3 0" {...line} strokeWidth={1.5} />
          <path d="M20 30Q24 33.6 28 30" {...line} />
        </g>
      );
    default:
      return (
        <g>
          {eyes()}
          <path d="M20 30Q24 33.6 28 30" {...line} />
        </g>
      );
  }
}

/** The shared face drawing: felt-green medallion, gold ring, shoulders, head, hair and expression. */
export function AvatarFace({ skin, shirt, face, hair }: { skin: string; shirt: string; face: number; hair: number }) {
  const clip = useId();
  return (
    <svg viewBox="0 0 48 48" className="h-full w-full" aria-hidden>
      <defs>
        <clipPath id={clip}>
          <circle cx="24" cy="24" r="22" />
        </clipPath>
      </defs>
      <circle cx="24" cy="24" r="23" fill="#0b3d26" />
      <g clipPath={`url(#${clip})`}>
        <path d="M5 50C7 41 15 37.5 24 37.5S41 41 43 50Z" fill={shirt} />
        <path d="M20.2 38l3.8 4.2 3.8-4.2" stroke="rgba(255,255,255,0.4)" strokeWidth="1.3" fill="none" strokeLinejoin="round" />
        <rect x="21" y="33" width="6" height="5.5" rx="1.5" fill={skin} />
        <ellipse cx="12.8" cy="25.5" rx="2.4" ry="3.2" fill={skin} />
        <ellipse cx="35.2" cy="25.5" rx="2.4" ry="3.2" fill={skin} />
        <ellipse cx="24" cy="24.5" rx="11" ry="11.8" fill={skin} />
        <path d="M24 36.3c-3 0-5.6-1-7.4-2.8" stroke="rgba(0,0,0,0.12)" strokeWidth="1.4" fill="none" />
        <Hair style={hair} />
        <Features face={face} />
      </g>
      <circle cx="24" cy="24" r="23" fill="none" stroke="#fcd34d" strokeWidth="2" />
    </svg>
  );
}

/** The tutorial coach: the same drawing with a fixed stern, gray-faced, capped preset. */
export function CoachFace() {
  return <AvatarFace skin={SKIN_TONES[5]} shirt="#14532d" face={STERN} hair={CAP} />;
}

/** A seat's face: bots get a robot in the same medallion; humans their chosen avatar (or the default). */
export function PlayerAvatar({ avatar, isBot = false, className = "h-10 w-10" }: { avatar?: Avatar | null; isBot?: boolean; className?: string }) {
  if (isBot) {
    return (
      <span
        className={`inline-flex shrink-0 items-center justify-center rounded-full bg-[#0b3d26] leading-none ring-2 ring-inset ring-[#fcd34d] [container-type:size] ${className}`}
        role="img"
        aria-label="Bot"
      >
        <span className="text-[58cqw]">🤖</span>
      </span>
    );
  }
  const a = avatar ?? DEFAULT_AVATAR;
  return (
    <span className={`inline-block shrink-0 rounded-full ${className}`}>
      <AvatarFace skin={SKIN_TONES[a.skin] ?? SKIN_TONES[0]} shirt={SHIRT_COLORS[a.shirt] ?? SHIRT_COLORS[0]} face={a.face} hair={a.hair} />
    </span>
  );
}
