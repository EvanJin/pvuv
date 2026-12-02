import type React from 'react';
import { Button } from '@/components/Button';
import { Dialog } from '@/components/Dialog';

/**
 * 删除站点的确认（设计稿 05d / 05e）：列清之后会怎样，确认按钮用 ink（不可逆操作不用主色）。
 *
 * 「Stored visits」那一行是 2026-12-02 的决定：事件留在按月分区的表里随保留期过期，不当场删（大表删除很慢）。
 */
const DeleteSiteDialog: React.FC<{ siteName: string; deleting: boolean; onCancel: () => void; onConfirm: () => void }> = ({
  siteName,
  deleting,
  onCancel,
  onConfirm,
}) => {
  const rows: Array<[string, string]> = [
    ['Collection', 'Stops within about a minute. Pages with the code keep loading normally.'],
    ['Dashboard', 'Gone right away, for everyone.'],
    ['Stored visits', 'Not shown anywhere; removed when they pass the retention period.'],
  ];
  return (
    <Dialog label="05d Delete — confirm" onClose={onCancel} width={480} locked={deleting}>
      <h2 className="m-0 font-display text-[22px] font-bold">Delete {siteName}?</h2>
      <div className="flex flex-col rounded-btn border border-line2 text-body">
        {rows.map(([title, text], i) => (
          <div key={title} className={`flex gap-3 px-3.5 py-3 text-[13px] ${i < rows.length - 1 ? 'border-b border-line2' : ''}`}>
            <span className="min-w-24 font-semibold text-ink">{title}</span>
            <span>{text}</span>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap justify-end gap-2.5">
        <Button kind="ghost" onClick={onCancel} disabled={deleting}>
          Keep site
        </Button>
        <Button kind="ink" onClick={onConfirm} busy={deleting}>
          {deleting ? 'Deleting…' : 'Delete site'}
        </Button>
      </div>
    </Dialog>
  );
};

export default DeleteSiteDialog;
