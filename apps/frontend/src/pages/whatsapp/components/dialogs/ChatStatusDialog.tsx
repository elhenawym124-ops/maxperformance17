import React, { useEffect, useState } from 'react';
import { Loader2, PlusCircle } from 'lucide-react';
import { Button as UiButton } from '@/components/ui/button';
import {
  Dialog as UiDialog,
  DialogContent as UiDialogContent,
  DialogDescription as UiDialogDescription,
  DialogFooter as UiDialogFooter,
  DialogHeader as UiDialogHeader,
  DialogTitle as UiDialogTitle,
} from '@/components/ui/dialog';
import {
  Select as UiSelect,
  SelectContent as UiSelectContent,
  SelectItem as UiSelectItem,
  SelectTrigger as UiSelectTrigger,
  SelectValue as UiSelectValue,
} from '@/components/ui/select';
import { Textarea as UiTextarea } from '@/components/ui/textarea';
import type { Session } from '@/hooks/useWhatsAppQueries';

interface ChatStatusDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sessionId?: string;
  sessions?: Session[];
  onPostStatus: (content: string, sessionId?: string) => void | Promise<void>;
  isPosting?: boolean;
}

export const ChatStatusDialog: React.FC<ChatStatusDialogProps> = ({
  open,
  onOpenChange,
  sessionId = '',
  sessions = [],
  onPostStatus,
  isPosting = false,
}) => {
  const realSessions = sessions.filter((s) => s.id !== 'all');
  const [statusContent, setStatusContent] = useState('');
  const [pickedSessionId, setPickedSessionId] = useState(
    sessionId && sessionId !== 'all' ? sessionId : realSessions.length === 1 ? realSessions[0]!.id : '',
  );

  useEffect(() => {
    if (open) {
      setPickedSessionId(
        sessionId && sessionId !== 'all'
          ? sessionId
          : realSessions.length === 1
            ? realSessions[0]!.id
            : '',
      );
    }
  }, [open, sessionId, realSessions.length]);

  const effectiveSessionId =
    sessionId && sessionId !== 'all' ? sessionId : pickedSessionId;
  const needsSessionPicker = (!sessionId || sessionId === 'all') && realSessions.length > 1;

  const handlePost = async () => {
    if (!statusContent.trim() || isPosting || (needsSessionPicker && !effectiveSessionId)) return;
    await onPostStatus(statusContent, effectiveSessionId || undefined);
    setStatusContent('');
    onOpenChange(false);
  };

  const handleClose = () => {
    setStatusContent('');
    onOpenChange(false);
  };

  return (
    <UiDialog open={open} onOpenChange={onOpenChange}>
      <UiDialogContent
        showCloseButton={false}
        className="max-w-xl gap-0 rounded-[28px] border border-border/70 bg-[var(--app-panel-bg)] p-0"
      >
        <UiDialogHeader className="border-b border-border/70 px-6 py-5">
          <UiDialogTitle className="flex items-center gap-2 text-lg text-foreground">
            <PlusCircle className="size-5 text-[color:var(--color-primary)]" />
            <span>إضافة حالة جديدة</span>
          </UiDialogTitle>
          <UiDialogDescription>
            ستظهر الحالة لمدة 24 ساعة ثم تختفي تلقائيًا.
          </UiDialogDescription>
        </UiDialogHeader>

        <div className="space-y-3 px-6 py-6">
          {needsSessionPicker && (
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">الجلسة</label>
              <UiSelect value={effectiveSessionId} onValueChange={setPickedSessionId}>
                <UiSelectTrigger className="h-9.5 rounded-lg border-border/70 bg-background/80 text-xs">
                  <UiSelectValue placeholder="اختر الجلسة" />
                </UiSelectTrigger>
                <UiSelectContent>
                  {realSessions.map((s) => (
                    <UiSelectItem key={s.id} value={s.id} className="text-xs">
                      {s.name}
                      {s.companyName ? ` (${s.companyName})` : ''}
                    </UiSelectItem>
                  ))}
                </UiSelectContent>
              </UiSelect>
            </div>
          )}
          <UiTextarea
            autoFocus
            rows={4}
            value={statusContent}
            onChange={(e) => setStatusContent(e.target.value)}
            placeholder="ماذا يحدث؟ اكتب محتوى الحالة..."
            className="rounded-[20px] bg-[var(--whatsapp-surface-strong)]"
          />
          <p className="text-xs text-muted-foreground tabular-nums font-mono">
            الحالة ستنتهي بعد 24 ساعة
          </p>
        </div>

        <UiDialogFooter className="border-t border-border/70 bg-[var(--whatsapp-surface-overlay)]">
          <UiButton variant="outline" onClick={handleClose}>
            إلغاء
          </UiButton>
          <UiButton
            onClick={handlePost}
            disabled={!statusContent.trim() || isPosting || (needsSessionPicker && !effectiveSessionId)}
          >
            {isPosting ? <Loader2 className="size-4 animate-spin me-2" /> : null}
            <span>نشر الحالة</span>
          </UiButton>
        </UiDialogFooter>
      </UiDialogContent>
    </UiDialog>
  );
};

export default ChatStatusDialog;
