import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export interface DentalCaseBackConfirmModalProps {
  message: string;
  onConfirm: () => void;
  onCancel: () => void;
}

/** In-page question: browsers can silence window.confirm, and the change would then be dropped without a word. */
export function DentalCaseBackConfirmModal({ message, onConfirm, onCancel }: DentalCaseBackConfirmModalProps) {
  return (
    <Dialog open={!!message} onOpenChange={(open) => !open && onCancel()}>
      <DialogContent showCloseButton={false} className="rounded-xl border border-border/70 bg-card dark:bg-card">
        <DialogHeader className="text-start">
          <DialogTitle className="text-base font-bold">الرجوع لمرحلة أقدم</DialogTitle>
          <DialogDescription className="leading-relaxed">{message}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onCancel}>
            إلغاء
          </Button>
          <Button onClick={onConfirm} autoFocus>
            رجّع الحالة
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default DentalCaseBackConfirmModal;
