/**
 * 浅色 / 深色（2026-12-04 产品负责人「需要同时给出 light 和 dark 两种模式」→「Follow system + manual toggle」）。
 *
 * - `ThemePref`：用户在 ThemeToggle 里的选择；`system` = 跟随设备（缺省）。记在这台浏览器上，不进账号：访客在公开站也要能改，
 *   而且它本来就是按设备的偏好。
 * - `ThemeMode`：页面上实际用的那一种（`system` 解析之后）。
 */
export type ThemePref = 'system' | 'light' | 'dark';

export type ThemeMode = 'light' | 'dark';
