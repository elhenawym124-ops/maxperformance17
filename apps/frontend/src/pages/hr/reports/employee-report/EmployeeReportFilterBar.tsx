import React from "react";
import { Download, RefreshCw, FileText } from "lucide-react";
import { Card, CardContent } from "../../../../components/ui/card";
import { Button } from "../../../../components/ui/button";
import { Label } from "../../../../components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../../../components/ui/select";
import { EmployeeOption } from "./types";
import { DateInput } from '../../../../components/ui/DateInput';

interface EmployeeReportFilterBarProps {
  employees: EmployeeOption[];
  selectedEmployee: string;
  onSelectedEmployeeChange: (val: string) => void;
  startDate: string;
  onStartDateChange: (val: string) => void;
  endDate: string;
  onEndDateChange: (val: string) => void;
  hasReport: boolean;
  onFetchReport: () => void;
  onExport: () => void;
  onPrint: () => void;
}

export const EmployeeReportFilterBar: React.FC<
  EmployeeReportFilterBarProps
> = ({
  employees,
  selectedEmployee,
  onSelectedEmployeeChange,
  startDate,
  onStartDateChange,
  endDate,
  onEndDateChange,
  hasReport,
  onFetchReport,
  onExport,
  onPrint,
}) => {
  return (
    <Card className="dark:dark:bg-muted dark:border-border border-none shadow-sm">
      <CardContent className="p-4">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="space-y-2">
            <Label className="dark:dark:text-muted-foreground">الموظف</Label>
            <Select
              value={selectedEmployee}
              onValueChange={onSelectedEmployeeChange}
            >
              <SelectTrigger className="dark:dark:bg-muted dark:border-border">
                <SelectValue
                  placeholder="اختر موظف"
                  className="dark:dark:text-muted-foreground"
                />
              </SelectTrigger>
              <SelectContent className="dark:dark:bg-muted dark:border-border">
                {employees.map((emp) => (
                  <SelectItem
                    key={emp.id}
                    value={emp.id}
                    className="dark:dark:text-muted-foreground dark:focus:bg-muted"
                  >
                    {emp.firstName} {emp.lastName} -{" "}
                    <span className="font-mono tabular-nums">
                      {emp.employeeNumber}
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label className="dark:dark:text-muted-foreground">من تاريخ</Label>
            <DateInput
              value={startDate}
              onChange={(e) => onStartDateChange(e.target.value)}
              className="w-full px-3 py-2 border rounded-md dark:bg-muted dark:border-border dark:text-muted-foreground outline-none focus:ring-2 focus:ring-primary font-mono tabular-nums"
            />
          </div>

          <div className="space-y-2">
            <Label className="dark:dark:text-muted-foreground">إلى تاريخ</Label>
            <DateInput
              value={endDate}
              onChange={(e) => onEndDateChange(e.target.value)}
              className="w-full px-3 py-2 border rounded-md dark:bg-muted dark:border-border dark:text-muted-foreground outline-none focus:ring-2 focus:ring-primary font-mono tabular-nums"
            />
          </div>

          <div className="space-y-2">
            <Label className="invisible">Actions</Label>
            <div className="flex gap-2">
              <Button
                onClick={onFetchReport}
                className="flex-1 bg-primary hover:bg-primary text-white"
              >
                <RefreshCw className="h-4 w-4 ms-2" />
                عرض
              </Button>
              {hasReport && (
                <>
                  <Button
                    variant="outline"
                    onClick={onExport}
                    className="dark:dark:bg-muted dark:border-border dark:text-muted-foreground"
                    aria-label="تصدير CSV"
                  >
                    <Download className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="outline"
                    onClick={onPrint}
                    className="dark:dark:bg-muted dark:border-border dark:text-muted-foreground print:hidden"
                    aria-label="طباعة التقرير"
                  >
                    <FileText className="h-4 w-4" />
                  </Button>
                </>
              )}
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};
