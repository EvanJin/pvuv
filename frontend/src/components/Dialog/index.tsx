import type React from 'react';
import { useEffect } from 'react';

export interface DialogProps {
  /** 无障碍名称；也用作 `data-screen-label`，对应设计稿屏号。 */
  label: string;
  onClose: () => void;
  children: React.ReactNode;
  width?: number;
  /** 进行中时点遮罩 / 按 Esc 不关（比如正在删除）。 */
  locked?: boolean;
}

/**
 * 弹窗外框（设计稿 shell · ModalBox）：遮罩 + 居中卡片，22 圆角，点遮罩或按 Esc 关闭。
 *
 * 遮罩是一个铺满的 `<button>`（在卡片后面），而不是给 div 挂点击：键盘用户用 Esc 关，读屏不会把遮罩当成可读内容
 * （`tabIndex=-1` + `aria-hidden`），卡片也就不需要 stopPropagation。
 */
export const Dialog: React.FC<DialogProps> = ({ label, onClose, children, width = 520, locked }) => {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !locked) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, locked]);

  return (
    <div className="fixed inset-0 z-60 flex items-start justify-center px-6 py-20">
      <button
        type="button"
        aria-hidden="true"
        tabIndex={-1}
        disabled={locked}
        onClick={onClose}
        className="absolute inset-0 cursor-default bg-black/65 backdrop-blur-[3px]"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={label}
        data-screen-label={label}
        style={{ maxWidth: width }}
        className="relative flex max-h-[calc(100vh-48px)] w-full flex-col gap-4 overflow-auto rounded-modal border border-line bg-surface p-7 text-ink shadow-[0_30px_90px_rgba(0,0,0,0.6)]"
      >
        {children}
      </div>
    </div>
  );
};
