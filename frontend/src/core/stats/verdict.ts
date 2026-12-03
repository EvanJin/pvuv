import type { Verdict } from '@/repositories/stats/schema';

/** 一种判定在界面上的样子。 */
export interface VerdictLook {
  verdict: Verdict;
  name: string;
  /** 色块的 Tailwind 背景类（判定色令牌，Kit 02，只给数据用）。 */
  swatch: string;
  help: string;
}

/**
 * 判定的展示定义，图例、分段条、表格、提示框都从这里取，顺序固定（clean → suspect → bot → crawler），
 * 不随数量排序变色（dataviz：颜色跟着实体走，不跟名次）。
 */
export class VerdictMeta {
  static readonly ORDER: readonly VerdictLook[] = [
    { verdict: 'clean', name: 'Clean', swatch: 'bg-verdict-clean', help: 'Counted in every number above.' },
    { verdict: 'suspect', name: 'Suspect', swatch: 'bg-verdict-suspect', help: 'Some signals fired, not enough to call it a bot.' },
    { verdict: 'bot', name: 'Bot', swatch: 'bg-verdict-bot', help: 'Automation or datacenter traffic. Keep ads away.' },
    { verdict: 'crawler', name: 'Crawler', swatch: 'bg-verdict-crawler', help: 'Search engines and other self-declared crawlers.' },
  ];

  /** 取一种判定的样子（明细栏的图例与条形图配色也从这里取，颜色只定义一次）。 */
  static look(verdict: Verdict): VerdictLook {
    return VerdictMeta.ORDER.find((look) => look.verdict === verdict) ?? VerdictMeta.ORDER[0];
  }
}
