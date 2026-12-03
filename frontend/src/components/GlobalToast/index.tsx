import { observer } from 'mobx-react';
import { useStores } from '@/stores';

/**
 * 全站通知（设计稿 shell · Toast）：顶部居中的主色胶囊（配色 E：紫底白字）+ ✕，停留规则在 `UIStore`。挂在根路由上，换页不消失。
 */
export const GlobalToast = observer(() => {
  const { ui } = useStores();
  if (!ui.toastText) return null;
  return (
    <div
      role="status"
      onMouseEnter={() => ui.holdToast(true)}
      onMouseLeave={() => ui.holdToast(false)}
      className="fixed top-5 left-1/2 z-95 flex -translate-x-1/2 items-center gap-2.5 rounded-full bg-brand py-2.5 pr-2.5 pl-[18px] text-sm font-semibold text-on-brand shadow-[0_10px_40px_rgba(0,0,0,0.5)]"
    >
      <span aria-hidden="true" className="size-2 rounded-full bg-on-brand" />
      {ui.toastText}
      <button
        type="button"
        aria-label="Close"
        onClick={ui.closeToast}
        className="grid size-6 cursor-pointer place-items-center rounded-full bg-black/20 text-xs text-on-brand"
      >
        ✕
      </button>
    </div>
  );
});
