import React from "react";
import { Users, Clock, TrendingUp, TrendingDown } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { TabsContent } from "@/components/ui/tabs";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import { AttendanceReport } from "./types";

interface AttendanceReportTabProps {
  loading: boolean;
  attendanceReport: AttendanceReport | null;
}

export const AttendanceReportTab: React.FC<AttendanceReportTabProps> = ({
  loading,
  attendanceReport,
}) => {
  return (
    <TabsContent value="attendance" className="space-y-6">
      {loading ? (
        <div className="flex items-center justify-center h-64">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
        </div>
      ) : (
        attendanceReport && (
          <>
            {/* Summary Cards */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <Card className="bg-gradient-to-br from-primary to-primary text-white shadow-md">
                <CardContent className="p-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-white/90 text-sm font-medium">
                        معدل الانضباط
                      </p>
                      <h3 className="text-3xl font-bold mt-1 font-mono tabular-nums">
                        {attendanceReport.attendanceRate}%
                      </h3>
                    </div>
                    <div className="p-3 bg-white/20 rounded-full text-white">
                      <TrendingUp className="h-6 w-6" />
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardContent className="p-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-muted-foreground text-sm font-medium">
                        إجمالي الحضور
                      </p>
                      <h3 className="text-3xl font-bold mt-1 text-success font-mono tabular-nums">
                        {attendanceReport.presentDays}
                      </h3>
                      <p className="text-xs text-muted-foreground mt-1">
                        يوم عمل مسجل
                      </p>
                    </div>
                    <div className="p-3 bg-success/10 dark:bg-success/20 rounded-full">
                      <Users className="h-6 w-6 text-success" />
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardContent className="p-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-muted-foreground text-sm font-medium">
                        حالات الغياب
                      </p>
                      <h3 className="text-3xl font-bold mt-1 text-destructive font-mono tabular-nums">
                        {attendanceReport.absentDays}
                      </h3>
                      <p className="text-xs text-muted-foreground mt-1">بدون عذر</p>
                    </div>
                    <div className="p-3 bg-destructive/10 dark:bg-destructive/20 rounded-full">
                      <TrendingDown className="h-6 w-6 text-destructive" />
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardContent className="p-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-muted-foreground text-sm font-medium">
                        ساعات العمل
                      </p>
                      <h3 className="text-3xl font-bold mt-1 text-primary font-mono tabular-nums">
                        {attendanceReport.averageWorkHours}
                      </h3>
                      <p className="text-xs text-muted-foreground mt-1">
                        متوسط يومي
                      </p>
                    </div>
                    <div className="p-3 bg-primary/10 dark:bg-primary/20 rounded-full">
                      <Clock className="h-6 w-6 text-primary" />
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Visual Insights */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <Card>
                <CardHeader>
                  <CardTitle>الانضباط حسب القسم</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="h-[300px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={attendanceReport.byDepartment}>
                        <CartesianGrid
                          strokeDasharray="3 3"
                          vertical={false}
                        />
                        <XAxis
                          dataKey="department"
                          tick={{ fontSize: 12 }}
                        />
                        <YAxis domain={[0, 100]} />
                        <Tooltip formatter={(value) => `${value}%`} />
                        <Bar
                          dataKey="rate"
                          fill="var(--color-info)"
                          radius={[4, 4, 0, 0]}
                          barSize={30}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>توزيع القوى العاملة</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="h-[300px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={[
                            {
                              name: "حاضر",
                              value: attendanceReport.presentDays,
                            },
                            {
                              name: "غائب",
                              value: attendanceReport.absentDays,
                            },
                            {
                              name: "متأخر",
                              value: attendanceReport.lateDays,
                            },
                          ]}
                          cx="50%"
                          cy="50%"
                          innerRadius={60}
                          outerRadius={80}
                          paddingAngle={5}
                          dataKey="value"
                          label={({ name, value }) => `${name}: ${value}`}
                        >
                          <Cell fill="var(--color-success)" />
                          <Cell fill="var(--color-destructive)" />
                          <Cell fill="var(--color-warning)" />
                        </Pie>
                        <Tooltip />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                </CardContent>
              </Card>
            </div>
          </>
        )
      )}
    </TabsContent>
  );
};
