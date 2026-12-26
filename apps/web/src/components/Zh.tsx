import type { ReactNode } from "react";

/** Tone-marked pinyin for Chinese 升级 terminology used across the UI. */
export const PINYIN: Record<string, string> = {
  升级: "shēng jí",
  主: "zhǔ",
  主牌: "zhǔ pái",
  级: "jí",
  级牌: "jí pái",
  打: "dǎ",
  抢庄: "qiǎng zhuāng",
  造反: "zào fǎn",
  亮主: "liàng zhǔ",
  反主: "fǎn zhǔ",
  加固: "jiā gù",
  翻底牌: "fān dǐ pái",
  底牌: "dǐ pái",
  底: "dǐ",
  扣底: "kòu dǐ",
  抠底: "kōu dǐ",
  庄: "zhuāng",
  庄家: "zhuāng jiā",
  庄家方: "zhuāng jiā fāng",
  抓分方: "zhuā fēn fāng",
  甩牌: "shuǎi pái",
  甩牌成功: "shuǎi pái chéng gōng",
  甩牌失败: "shuǎi pái shī bài",
  拖拉机: "tuō lā jī",
  对子: "duì zi",
  单张: "dān zhāng",
  毙: "bì",
  首家: "shǒu jiā",
  最大: "zuì dà",
  胜出: "shèng chū",
  大王: "dà wáng",
  小王: "xiǎo wáng",
  黑桃: "hēi táo",
  红桃: "hóng táo",
  梅花: "méi huā",
  方块: "fāng kuài",
  无主: "wú zhǔ",
  上一轮: "shàng yī lún",
  看底牌: "kàn dǐ pái",
  出牌: "chū pái",
  过: "guò",
  不反主: "bù fǎn zhǔ",
  清空: "qīng kōng",
  记录: "jì lù",
  牌局记录: "pái jú jì lù",
  历史: "lì shǐ",
  北: "běi",
  西: "xī",
  南: "nán",
  东: "dōng",
  对家: "duì jiā",
  对手: "duì shǒu",
  一副牌: "yī fù pái",
  两副牌: "liǎng fù pái",
  电脑: "diàn nǎo",
  离线: "lí xiàn",
  "离线·托管": "lí xiàn · tuō guǎn",
  坐这里: "zuò zhè lǐ",
  加电脑: "jiā diàn nǎo",
  移除电脑: "yí chú diàn nǎo",
  已锁定: "yǐ suǒ dìng",
  单张亮主: "dān zhāng liàng zhǔ",
  对子已锁: "duì zi yǐ suǒ",
  房主: "fáng zhǔ",
  你: "nǐ",
  分: "fēn",
  已选: "yǐ xuǎn",
  轮到: "lún dào",
  轮次: "lún cì",
  等待: "děng dài",
  继续: "jì xù",
  已准备: "yǐ zhǔn bèi",
  关闭: "guān bì",
  胜利: "shèng lì",
  级数: "jí shù",
  加倍: "jiā bèi",
  光头: "guāng tóu",
  关门: "guān mén",
  静音: "jìng yīn",
  音效: "yīn xiào",
  纯中文: "chún zhōng wén",
  中英: "zhōng yīng",
  发牌中: "fā pái zhōng",
  进行中: "jìn xíng zhōng",
  本局结束: "běn jú jié shù",
  全胜结束: "quán shèng jié shù",
  创建房间: "chuàng jiàn fáng jiān",
  加入房间: "jiā rù fáng jiān",
  房间号: "fáng jiān hào",
  复制: "fù zhì",
  已复制: "yǐ fù zhì",
  开始游戏: "kāi shǐ yóu xì",
  离开: "lí kāi",
  教程: "jiào chéng",
  重发: "chóng fā",
  局: "jú",
  队: "duì",
  甲队: "jiǎ duì",
  乙队: "yǐ duì",
  再玩一局: "zài wán yī jú",
  退出: "tuì chū",
  选牌: "xuǎn pái",
  牌型有误: "pái xíng yǒu wù",
  混合花色: "hùn hé huā sè",
  花色: "huā sè",
  拱猪: "gǒng zhū",
  猪: "zhū",
  羊: "yáng",
  草花: "cǎo huā",
  全红: "quán hóng",
  总分: "zǒng fēn",
  本局: "běn jú",
  记分: "jì fēn",
  结束游戏: "jié shù yóu xì",
  张: "zhāng",
};

export interface ZhProps {
  /** Chinese text to display. */
  children: string;
  /** Optional explicit pinyin override; otherwise looked up from PINYIN. */
  pinyin?: string;
  /** Where the hover popover appears relative to the text. */
  placement?: "top" | "bottom";
  className?: string;
}

/**
 * Renders Chinese text with an interactive mouse-hover (and focus) pinyin
 * popover floating over the characters.
 */
export function Zh({ children, pinyin, placement = "top", className = "" }: ZhProps) {
  const py = pinyin ?? PINYIN[children];
  if (!py) return <span className={className}>{children}</span>;

  const posClass = placement === "bottom" ? "top-full mt-1.5" : "bottom-full mb-1.5";
  const arrowClass =
    placement === "bottom"
      ? "bottom-full border-4 border-transparent border-b-slate-950/95"
      : "top-full border-4 border-transparent border-t-slate-950/95";

  return (
    <span className={`group/zh relative inline-block cursor-help align-baseline ${className}`} data-pinyin={py}>
      <span className="underline decoration-dotted decoration-current/45 underline-offset-2">{children}</span>
      <span
        role="tooltip"
        className={`pointer-events-none absolute left-1/2 z-50 -translate-x-1/2 whitespace-nowrap rounded-md border border-amber-300/35 bg-slate-950/95 px-2 py-0.5 text-[11px] font-medium leading-tight tracking-normal text-amber-200 opacity-0 shadow-lg transition-opacity duration-150 group-hover/zh:opacity-100 ${posClass}`}
      >
        {py}
        <span className={`absolute left-1/2 -translate-x-1/2 ${arrowClass}`} aria-hidden />
      </span>
    </span>
  );
}

export interface BiProps {
  zh: string;
  en: ReactNode;
  pinyin?: string;
  zhOnly: boolean;
  placement?: "top" | "bottom";
  /** Order when both are shown (default: `en` first, e.g. "Trump 主"). */
  order?: "en-first" | "zh-first";
  sep?: string;
}

/** Bilingual text helper: renders `zh` (with hover pinyin) alone when `zhOnly` is true. */
export function Bi({ zh, en, pinyin, zhOnly, placement = "top", order = "en-first", sep = " " }: BiProps) {
  const zhNode = (
    <Zh pinyin={pinyin} placement={placement}>
      {zh}
    </Zh>
  );
  if (zhOnly) return zhNode;
  return order === "zh-first" ? (
    <>
      {zhNode}
      {sep}
      {en}
    </>
  ) : (
    <>
      {en}
      {sep}
      {zhNode}
    </>
  );
}
