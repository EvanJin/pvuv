/**
 * 进控制台时等身份确认（`/auth/me`）的那一下：顶部 2px 的亮绿进度条（设计稿 Main 的路由进度条 · EDGE Slow network）。
 *
 * 挂在控制台路由的 `pendingComponent`，不是外壳里：等的是外壳的 `beforeLoad`，这时外壳还没渲染。
 * 控制台各页没有路由 loader（数据在 store 里取、页面自己画骨架），所以站内换页几乎是瞬间的，进度条只在这里出现。
 * 不画假的侧栏与顶条：身份确认完可能被送去登录页，先画一个控制台再跳走更晃。
 */
const ConsolePending = () => (
  <div role="progressbar" aria-label="Loading the console" className="fixed inset-x-0 top-0 z-50 h-0.5 overflow-hidden bg-brand-bg">
    <div className="h-0.5 w-2/5 animate-[uv-route_0.8s_ease-in-out_infinite] bg-brand" />
  </div>
);

export default ConsolePending;
