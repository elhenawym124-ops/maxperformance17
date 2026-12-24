import React from "react";
import {
  Briefcase,
  Calendar,
  CheckCircle2,
  Edit,
  Trash2,
  TrendingUp,
  XCircle,
} from "lucide-react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "../../../components/ui/card";
import { Button } from "../../../components/ui/button";
import { Badge } from "../../../components/ui/badge";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "../../../components/ui/alert-dialog";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "../../../components/ui/avatar";
import { Promotion } from "./types";
import { getStatusLabel } from "./helpers";

interface EmployeesPromotionListProps {
  promotions: Promotion[];
  onUpdateStatus: (
    promotionId: string,
    status: string,
    rejectionReason?: string,
  ) => void;
  onDeletePromotion: (promotionId: string) => void;
  onEditPromotion: (promotionId: string) => void;
}

export const EmployeesPromotionList: React.FC<EmployeesPromotionListProps> = ({
  promotions,
  onUpdateStatus,
  onDeletePromotion,
  onEditPromotion,
}) => {
  return (
    <div className="space-y-4">
      {promotions.map((promotion) => {
        const statusInfo = getStatusLabel(promotion.status);
        const person = promotion.user || promotion.employee;

        return (
          <Card
            key={promotion.id}
            className="border-l-4 border-l-green-500 hover:shadow-md transition-shadow"
          >
            <CardHeader>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <Avatar className="h-10 w-10 border border-border">
                    <AvatarImage src={person?.avatar} />
                    <AvatarFallback className="bg-success/10 text-success font-bold">
                      {person?.firstName?.[0]}
                    </AvatarFallback>
                  </Avatar>
                  <div>
                    <CardTitle className="text-lg">
                      {person?.firstName || ""} {person?.lastName || ""}
                    </CardTitle>
                    <div className="flex items-center gap-2 mt-1">
                      <Badge className={statusInfo?.color || "bg-muted"}>
                        {statusInfo?.label || promotion.status}
                      </Badge>
                      <Badge variant="outline">
                        {promotion.fromPositionName || "غير محدد"} →{" "}
                        {promotion.toPositionName}
                      </Badge>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {promotion.status === "PENDING" && (
                    <>
                      <Button
                        variant="default"
                        size="sm"
                        className="bg-success hover:bg-success text-white"
                        onClick={(e) => {
                          e.stopPropagation();
                          onUpdateStatus(promotion.id, "APPROVED");
                        }}
                      >
                        <CheckCircle2 className="h-4 w-4 ms-1" />
                        اعتماد
                      </Button>
                      <Button
                        variant="default"
                        size="sm"
                        className="bg-destructive hover:bg-destructive text-white"
                        onClick={(e) => {
                          e.stopPropagation();
                          const reason = prompt(
                            "الرجاء إدخال سبب الرفض (اختياري):",
                          );
                          onUpdateStatus(promotion.id, "REJECTED", reason || "");
                        }}
                      >
                        <XCircle className="h-4 w-4 ms-1" />
                        رفض
                      </Button>
                    </>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      onEditPromotion(promotion.id);
                    }}
                  >
                    <Edit className="h-4 w-4 ms-1" />
                    تعديل
                  </Button>
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button
                        variant="outline"
                        size="sm"
                        className="text-destructive hover:text-destructive hover:bg-destructive/10"
                      >
                        <Trash2 className="h-4 w-4 ms-2" />
                        حذف
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>تأكيد الحذف</AlertDialogTitle>
                        <AlertDialogDescription>
                          هل أنت متأكد من حذف ترقية {person?.firstName}{" "}
                          {person?.lastName}؟ لا يمكن التراجع عن هذا الإجراء.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>إلغاء</AlertDialogCancel>
                        <AlertDialogAction
                          onClick={() => onDeletePromotion(promotion.id)}
                          className="bg-destructive hover:bg-destructive"
                        >
                          حذف
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </div>
              </div>
            </CardHeader>
            <CardContent className="pt-0">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-muted/30 p-4 rounded-lg">
                <div className="space-y-3">
                  <div className="flex items-center gap-3 text-sm">
                    <div className="p-2 bg-primary/10 rounded-full text-primary">
                      <Briefcase className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">المسار الوظيفي</p>
                      <p className="font-medium">
                        {promotion.fromPositionName || "غير محدد"}{" "}
                        <span className="text-muted-foreground">←</span>{" "}
                        {promotion.toPositionName}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 text-sm">
                    <div className="p-2 bg-success/10 rounded-full text-success">
                      <TrendingUp className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">تعديل الراتب</p>
                      <p className="font-medium font-mono tabular-nums">
                        {promotion.fromSalary != null
                          ? Number(promotion.fromSalary).toLocaleString()
                          : "-"}
                        <span className="text-muted-foreground mx-2">→</span>
                        <span className="text-success font-bold">
                          {promotion.toSalary != null
                            ? Number(promotion.toSalary).toLocaleString()
                            : "-"}
                        </span>
                      </p>
                    </div>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center gap-3 text-sm">
                    <div className="p-2 bg-warning/10 rounded-full text-warning">
                      <Calendar className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">التواريخ</p>
                      <p className="font-medium font-mono tabular-nums">
                        الترقية:{" "}
                        {new Date(promotion.promotionDate).toLocaleDateString(
                          "ar-EG",
                        )}
                      </p>
                      <p className="text-xs text-warning font-mono tabular-nums">
                        السريان:{" "}
                        {new Date(promotion.effectiveDate).toLocaleDateString(
                          "ar-EG",
                        )}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-4 p-3 border-r-4 border-border bg-muted rounded-l-md">
                <p className="text-xs text-muted-foreground mb-1 font-bold">
                  سبب الترقية:
                </p>
                <p className="text-sm text-foreground italic">
                  "{promotion.reason}"
                </p>
              </div>

              {promotion.status === "REJECTED" && promotion.rejectionReason && (
                <div className="mt-2 p-2 bg-destructive/10 border border-destructive rounded text-xs text-destructive">
                  <strong>سبب الرفض:</strong> {promotion.rejectionReason}
                </div>
              )}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
};
