import React from "react";
import { Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { AssetsDialogState } from "./types";

interface EmployeeAssetsDialogProps {
  assetsDialog: AssetsDialogState;
  onOpenChange: (open: boolean) => void;
}

export const EmployeeAssetsDialog: React.FC<EmployeeAssetsDialogProps> = ({
  assetsDialog,
  onOpenChange,
}) => {
  return (
    <Dialog open={assetsDialog.open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>عهدة {assetsDialog.employeeName}</DialogTitle>
        </DialogHeader>

        {assetsDialog.loading ? (
          <div className="flex justify-center items-center py-10">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
          </div>
        ) : assetsDialog.error ? (
          <div className="p-4 bg-destructive/10 text-destructive rounded-lg">
            {assetsDialog.error}
          </div>
        ) : assetsDialog.assets.length === 0 ? (
          <div className="p-6 text-center text-muted-foreground">
            لا توجد أصول مسلّمة لهذا الموظف حالياً
          </div>
        ) : (
          <div className="space-y-3">
            {assetsDialog.assets.map((asset: any) => (
              <div
                key={asset.id}
                className="border border-border dark:border-border rounded-lg p-4 flex justify-between items-center bg-muted dark:bg-muted"
              >
                <div>
                  <div className="font-bold text-foreground">
                    {asset.name} {asset.code ? `(${asset.code})` : ""}
                  </div>
                  <div className="text-sm text-muted-foreground">
                    الحالة: {asset.status}
                  </div>
                </div>
                <Badge className="bg-primary/10 text-primary">
                  {asset.status === "IN_USE"
                    ? "مسلّمة"
                    : asset.status || "متاحة"}
                </Badge>
              </div>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};
