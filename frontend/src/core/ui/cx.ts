/** 拼接 className：跳过假值。 */
export class Cx {
  static join(...parts: Array<string | false | null | undefined>): string {
    return parts.filter(Boolean).join(' ');
  }
}
