import React from "react";
import { MoreVertical, Edit, Trash2, Eye, Shield, KeyRound, UserX, UserCheck, UserMinus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { TableRow, TableCell } from "@/components/ui/table";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Employee } from "./types";
import { statusColors, contractKeys, statusKeys } from "./helpers";

interface EmployeeTableRowProps {
  employee: Employee;
  onOpenAssets: (employee: Employee) => void;
  onDelete: (employee: Employee) => void;
  onResetPassword?: (employee: Employee) => void;
  onToggleStatus?: (employee: Employee) => void;
  onTerminate?: (employee: Employee) => void;
}

export const EmployeeTableRow: React.FC<EmployeeTableRowProps> = ({
  employee,
  onOpenAssets,
  onDelete,
  onResetPassword,
  onToggleStatus,
  onTerminate,
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();

  return (
    <TableRow className="hover:bg-muted/30 dark:hover:bg-muted">
      <TableCell>
        <div className="flex items-center gap-3">
          <Avatar>
            {employee.avatar ? (
              <AvatarImage
                src={
                  employee.avatar.startsWith("http")
                    ? employee.avatar
                    : `https://mokhtarelhenawy.online${employee.avatar}`
                }
                onError={(e) => {
                  e.currentTarget.src = `https://ui-avatars.com/api/?name=${employee.firstName}+${employee.lastName}&background=random`;
                }}
              />
            ) : (
              <AvatarFallback>
                {employee.firstName?.[0]}
                {employee.lastName?.[0]}
              </AvatarFallback>
            )}
          </Avatar>
          <div>
            <p className="font-medium">
              {employee.firstName || t("employees.notSpecified")}{" "}
              {employee.lastName || ""}
            </p>
            <p className="text-sm text-muted-foreground font-mono tabular-nums">
              {employee.employeeNumber || t("employees.notSpecified")}
            </p>
          </div>
        </div>
      </TableCell>
      <TableCell>
        {employee.department ? (
          <div className="flex items-center gap-2">
            <div
              className="w-2 h-2 rounded-full"
              style={{
                backgroundColor: employee.department.color || "var(--muted-foreground)",
              }}
            />
            {employee.department.name || t("employees.notSpecified")}
          </div>
        ) : (
          <span className="text-muted-foreground">-</span>
        )}
      </TableCell>
      <TableCell>
        {employee.position?.title || <span className="text-muted-foreground">-</span>}
      </TableCell>
      {/* User Account Status */}
      <TableCell>
        {employee.user ? (
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <Badge
                className={
                  employee.user.isActive
                    ? "bg-success/10 text-success"
                    : "bg-muted text-foreground"
                }
              >
                {employee.user.isActive
                  ? t("employees.accountActive")
                  : t("employees.accountInactive")}
              </Badge>
              {employee.user.isEmailVerified && (
                <Badge className="bg-info/10 text-primary text-xs">
                  {t("employees.verified")}
                </Badge>
              )}
            </div>
            {employee.user.lastLoginAt && (
              <span className="text-xs text-muted-foreground font-mono tabular-nums">
                {t("employees.lastLogin")}{" "}
                {new Date(employee.user.lastLoginAt).toLocaleDateString(
                  "ar-EG",
                )}
              </span>
            )}
            {!employee.user.lastLoginAt && (
              <span className="text-xs text-muted-foreground">
                {t("employees.neverLoggedIn")}
              </span>
            )}
          </div>
        ) : (
          <Badge className="bg-muted text-foreground">
            {t("employees.noUserAccount")}
          </Badge>
        )}
      </TableCell>
      <TableCell>
        {employee.user ? (
          <Badge className="bg-primary/10 text-primary">
            {employee.user.role === "COMPANY_ADMIN"
              ? t("employees.roleCompanyAdmin")
              : employee.user.role === "MANAGER"
                ? t("employees.roleManager")
                : employee.user.role === "AGENT"
                  ? t("employees.roleAgent")
                  : employee.user.role === "AFFILIATE"
                    ? t("employees.roleAffiliate")
                    : employee.user.role || t("employees.notSpecified")}
          </Badge>
        ) : (
          <span className="text-muted-foreground">-</span>
        )}
      </TableCell>
      <TableCell>
        {t(`employees.${contractKeys[employee.contractType]}`) ||
          employee.contractType ||
          t("employees.notSpecified")}
      </TableCell>
      <TableCell className="font-mono tabular-nums">
        {employee.hireDate
          ? new Date(employee.hireDate).toLocaleDateString("ar-EG")
          : t("employees.notSpecified")}
      </TableCell>
      <TableCell>
        <Badge className={statusColors[employee.status] || ""}>
          {statusKeys[employee.status]
            ? t(`employees.${statusKeys[employee.status]}`)
            : employee.status || t("employees.notSpecified")}
        </Badge>
      </TableCell>
      <TableCell>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon">
              <MoreVertical className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48" dir="rtl">
            <DropdownMenuItem
              onClick={() => navigate(`/hr/employees/${employee.id}`)}
            >
              <Eye className="h-4 w-4 ms-2 text-muted-foreground" />
              عرض الملف
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => onOpenAssets(employee)}>
              <Shield className="h-4 w-4 ms-2 text-muted-foreground" />
              العهدة والممتلكات
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => navigate(`/hr/employees/${employee.id}/edit`)}
            >
              <Edit className="h-4 w-4 ms-2 text-muted-foreground" />
              تعديل البيانات
            </DropdownMenuItem>

            <DropdownMenuSeparator />

            {onResetPassword && (
              <DropdownMenuItem
                onClick={() => onResetPassword(employee)}
                className="text-info focus:text-primary"
              >
                <KeyRound className="h-4 w-4 ms-2" />
                بيانات الدخول / كلمة السر
              </DropdownMenuItem>
            )}

            {onToggleStatus && (
              <DropdownMenuItem
                onClick={() => onToggleStatus(employee)}
                className={employee.user?.isActive ? "text-warning" : "text-success"}
              >
                {employee.user?.isActive ? (
                  <>
                    <UserX className="h-4 w-4 ms-2" />
                    تجميد حساب الدخول
                  </>
                ) : (
                  <>
                    <UserCheck className="h-4 w-4 ms-2" />
                    تفعيل حساب الدخول
                  </>
                )}
              </DropdownMenuItem>
            )}

            {onTerminate && employee.status !== "TERMINATED" && (
              <DropdownMenuItem
                onClick={() => onTerminate(employee)}
                className="text-warning"
              >
                <UserMinus className="h-4 w-4 ms-2" />
                إنهاء الخدمة
              </DropdownMenuItem>
            )}

            <DropdownMenuSeparator />

            <DropdownMenuItem
              className="text-destructive focus:text-destructive"
              onClick={() => onDelete(employee)}
            >
              <Trash2 className="h-4 w-4 ms-2" />
              حذف الموظف
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </TableCell>
    </TableRow>
  );
};
