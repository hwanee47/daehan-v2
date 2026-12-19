'use client';

import { Dialog } from '@base-ui/react/dialog';
import { useEffect, useRef, useState } from 'react';
import { WorkspaceDialogPortal } from '@/components/ui/workspace-portal';

export function InventoryEditorPanel({ title, description, children, onClose, pending = false, wide = false }: { title: string; description: string; children: React.ReactNode; onClose: () => void; pending?: boolean; wide?: boolean }) {
  const [dirty, setDirty] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const initialValues = useRef<string | null>(null);
  const formValues = () => {
    const form = panelRef.current?.querySelector('form');
    return form ? JSON.stringify(Array.from(new FormData(form).entries())) : null;
  };
  useEffect(() => { initialValues.current = formValues(); }, []);
  function requestClose() {
    if (pending) return;
    if ((dirty || (initialValues.current !== null && initialValues.current !== formValues())) && !window.confirm('입력한 내용이 저장되지 않았어요. 닫을까요?')) return;
    onClose();
  }
  return <Dialog.Root open onOpenChange={(open) => { if (!open) requestClose(); }}>
    <WorkspaceDialogPortal>
      <Dialog.Backdrop className="fixed inset-0 z-50 bg-foreground/30" />
      <Dialog.Viewport className="fixed inset-0 z-50 flex justify-end">
        <Dialog.Popup ref={panelRef} className={wide ? 'flex h-full w-full flex-col border-l border-border bg-card shadow-xl outline-none sm:w-[95vw] sm:max-w-[1600px]' : 'flex h-full w-full max-w-lg flex-col border-l border-border bg-card shadow-xl outline-none sm:w-[min(32rem,90vw)]'} onChangeCapture={() => setDirty(true)}>
          <div className="flex items-start justify-between gap-4 border-b px-5 py-4"><div><Dialog.Title className="text-xl font-semibold">{title}</Dialog.Title><Dialog.Description className="mt-1 text-sm text-muted-foreground">{description}</Dialog.Description></div><Dialog.Close aria-label="패널 닫기" className="flex size-11 shrink-0 items-center justify-center rounded-xl text-xl hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">×</Dialog.Close></div>
          <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
        </Dialog.Popup>
      </Dialog.Viewport>
    </WorkspaceDialogPortal>
  </Dialog.Root>;
}

export function InventoryPanelCancel() {
  return <Dialog.Close type="button" className="inline-flex h-12 items-center justify-center rounded-xl bg-secondary px-5 font-semibold hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">취소</Dialog.Close>;
}
