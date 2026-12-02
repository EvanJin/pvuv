import { Humanmeter } from './humanmeter';

/**
 * f.js 入口（打包成 IIFE，作用域不泄漏到宿主页面）。
 *
 * `document.currentScript` 只在脚本**同步执行**时有值，所以在模块顶层立刻取，不能放进回调里。
 * 嵌入代码要求 `defer`：脚本在 DOM 解析完后执行，不阻塞首屏，此时 currentScript 仍然有值。
 */
Humanmeter.boot(document.currentScript as HTMLScriptElement | null);
