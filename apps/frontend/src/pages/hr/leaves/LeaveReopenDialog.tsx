import React from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { AlertTriangle } from "lucide-react";
import { LeaveRequest, leaveTypeConfig } from "./types";

interface LeaveReopenDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedRequest: LeaveRequest | null;
  onConfirmReopen: () => void;
  t: (key: string, options?: any) => string;
}

export const LeaveReopenDialog: React.FC<LeaveReopenDialogProps> = ({
  open,
  onOpenChange,
  selectedRequest,
  onConfirmReopen,
  t,
}) => {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("employee.leaves.reopenTitle")}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <div className="p-4 bg-warning/10 rounded-lg border border-warning">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-warning" />
              <h3 className="font-medium text-warning">
                {t("employee.leaves.reopenRejectedTitle")}
              </h3>
            </div>
            <p className="mt-2 text-warning text-sm">
              {t("employee.leaves.reopenConfirm")}
            </p>
          </div>

          {selectedRequest && (
            <div className="space-y-3">
              <div className="flex justify-between items-center">
                <span className="text-muted-foreground">{t("employee.leaves.employee")}:</span>
                <span className="font-medium">
                  {selectedRequest.employee?.firstName}{" "}
                  {selectedRequest.employee?.lastName}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-muted-foreground">{t("employee.leaves.leaveType")}:</span>
                <span>
                  {leaveTypeConfig[selectedRequest.type]?.labelKey
                    ? t(leaveTypeConfig[selectedRequest.type].labelKey)
                    : selectedRequest.type}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-muted-foreground">{t("employee.leaves.duration")}:</span>
                <span className="font-mono tabular-nums">
                  {selectedRequest.totalDays} {t("employee.leaves.day")}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-muted-foreground">{t("employee.leaves.rejectReasonLabel")}:</span>
                <span className="text-destructive">
                  {selectedRequest.rejectionReason}
                </span>
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            {t("employee.leaves.cancelButton")}
          </Button>
          <Button
            variant="default"
            onClick={onConfirmReopen}
            className="bg-warning hover:bg-warning"
          >
            {t("employee.leaves.reopenButton")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
