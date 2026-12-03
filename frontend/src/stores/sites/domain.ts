import type { HttpResponse } from '@uvmeter/http-client';
import { SiteErrorCode } from '@/repositories/sites/schema';

/**
 * 站点表单里「Domains」多行框的解析。新建弹窗与设置页共用。
 *
 * 只做拆分与去空：一行一个，也容忍逗号分隔；规范化与校验（去协议、转小写、判合法主机名）在后端
 * （`SiteInput::normalized`），前端不重复一份规则，非法时显示后端回的那句话。
 */
export class DomainList {
  static parse(text: string): string[] {
    return text
      .split(/[\n,]/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
  }

  static format(domains: string[]): string {
    return domains.join('\n');
  }
}

/**
 * 站点名称的长度上限，与后端 `SiteInput::MAX_NAME_LEN` 同值（`crates/uvmeter-server/src/modules/site/domain.rs`）。
 *
 * 只用作输入框的 `maxLength`，让人输不进超长的名字，不是前端再做一遍校验：
 * 后端参数错误统一是 400 + 一句话，前端分不出是名称还是域名的错，所以一律挂在 Domains 下面（03d）；
 * 把名称超长挡在输入阶段，挂到 Domains 下的就只剩域名的错。改上限时两边一起改。
 */
export class SiteNameLimit {
  static readonly MAX = 64;
}

/** 表单提交失败时显示在哪里：参数不对（就地，挂在字段下）、边缘同步失败（表单顶部的提示条）、其他。 */
export type SiteFormError = { kind: 'invalid'; message: string } | { kind: 'edge' } | { kind: 'other'; message: string };

/** 把失败的信封归成表单能画的三类（新建弹窗与设置页共用）。 */
export class SiteFormErrors {
  static of(res: HttpResponse<unknown> | undefined): SiteFormError {
    if (!res) return { kind: 'other', message: 'Something went wrong. Please try again.' };
    if (res.code === SiteErrorCode.INVALID) return { kind: 'invalid', message: res.message };
    if (res.code === SiteErrorCode.EDGE_SYNC) return { kind: 'edge' };
    return { kind: 'other', message: res.message };
  }
}
