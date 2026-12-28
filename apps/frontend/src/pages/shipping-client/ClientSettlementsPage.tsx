import React, { useState, useEffect, useCallback } from 'react';
import { Receipt, RefreshCw, Eye, Download } from 'lucide-react';
import { toast } from 'sonner';
import { ClientSettlementDetailModal } from './ClientSettlementDetailModal';

interface ClientSettlement {
  id: string;
  settlementNumber: string;
  status: string;
  periodStart: string;
  periodEnd: string;
  totalShipments: number;
  deliveredCount: number;
  returnedCount: number;
  grossCOD: number;
  shippingFeesTotal: number;
  codFeesTotal: number;
  returnFeesTotal: number;
  netPayout: number;
  paymentMethod?: string;
  paymentReference?: string;
  paidAt?: string;
  createdAt: string;
}

const STATUS_MAP: Record<string, { label: string; badge: string }> = {
  DRAFT: { label: 'مسودة', badge: 'bg-muted text-foreground border-border' },
  ISSUED: { label: 'تم الإصدار', badge: 'bg-blue-50 text-primary border-primary' },
  APPROVED: { label: 'معتمد', badge: 'bg-emerald-50 text-success border-success' },
  PAID: { label: 'تم التوريد والصرف', badge: 'bg-teal-50 text-success border-success' },
  REJECTED: { label: 'مرفوض', badge: 'bg-rose-50 text-destructive border-destructive' },
};

const formatEgp = (n: number | string | undefined | null) =>
  `${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ج.م`;

export const ClientSettlementsPage: React.FC = () => {
  const [settlements, setSettlements] = useState<ClientSettlement[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');
  const [selectedSettlementId, setSelectedSettlementId] = useState<string | null>(null);

  const token = typeof window !== 'undefined' && typeof window.localStorage !== 'undefined'
    ? window.localStorage.getItem('token') || window.localStorage.getItem('accessToken') || ''
    : '';

  const authHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: token ? `Bearer ${token}` : '',
  };

  const fetchSettlements = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter) params.append('status', statusFilter);

      const res = await fetch(`/api/v1/shipping-client/settlements?${params.toString()}`, {
        headers: authHeaders,
      });
      const data = await res.json();
      if (data.success) {
        setSettlements(data.settlements || []);
      } else {
        toast.error(data.message || 'فشل في تحميل كشوف التسوية');
      }
    } catch {
      toast.error('خطأ في الاتصال بالخادم');
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    fetchSettlements();
  }, [fetchSettlements]);

  const totalGross = settlements.reduce((s, item) => s + Number(item.grossCOD || 0), 0);
  const totalNet = settlements.reduce((s, item) => s + Number(item.netPayout || 0), 0);

  return (
    <div className="space-y-4 w-full max-w-[1800px] mx-auto" dir="rtl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border pb-3">
        <div>
          <h1 className="text-lg font-bold text-foreground flex items-center gap-2">
            <Receipt className="w-5 h-5 text-primary" />
            كشوف COD والتسويات الدورية
          </h1>
          <p className="text-xs text-muted-foreground">
            كشف حساب الشحنات المسلمة والمرتجعة وصافي المستحقات والتوريدات
          </p>
        </div>
        <button
          onClick={() => fetchSettlements()}
          disabled={loading}
          className="p-2 border border-border rounded-lg text-foreground hover:bg-muted transition-colors self-start sm:self-auto"
          title="تحديث"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="bg-card p-3 rounded-lg border border-border">
          <span className="text-muted-foreground block text-[11px]">عدد الكشوف</span>
          <span className="text-base font-bold text-foreground tabular-nums">
            {settlements.length}
          </span>
        </div>
        <div className="bg-card p-3 rounded-lg border border-border">
          <span className="text-muted-foreground block text-[11px]">إجمالي COD المحصّل</span>
          <span className="text-base font-bold text-foreground tabular-nums">
            {formatEgp(totalGross)}
          </span>
        </div>
        <div className="bg-card p-3 rounded-lg border border-border">
          <span className="text-muted-foreground block text-[11px]">رسوم الشحن والمرتجعات</span>
          <span className="text-base font-bold text-destructive tabular-nums">
            {totalGross > totalNet ? "-" : ""}
            {formatEgp(totalGross - totalNet)}
          </span>
        </div>
        <div className="bg-emerald-50 p-3 rounded-lg border border-success">
          <span className="text-success font-medium block text-[11px]">صافي التوريدات</span>
          <span className="text-base font-bold text-success tabular-nums">
            {formatEgp(totalNet)}
          </span>
        </div>
      </div>

      {/* Filter bar */}
      <div className="bg-white p-2.5 rounded-lg border border-border flex items-center gap-3">
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="text-xs border border-border rounded-lg px-3 py-1.5 bg-card text-foreground"
        >
          <option value="">جميع الحالات</option>
          <option value="ISSUED">تم الإصدار</option>
          <option value="APPROVED">معتمد</option>
          <option value="PAID">تم التوريد والصرف</option>
        </select>
      </div>

      {/* Table */}
      <div className="bg-card border border-border rounded-lg overflow-hidden shadow-sm">
        <table className="w-full text-right text-xs">
          <thead className="bg-muted/30 text-muted-foreground border-b border-border">
            <tr>
              <th className="p-3">رقم الكشف</th>
              <th className="p-3">دورة الكشف</th>
              <th className="p-3 text-center">عدد الشحنات</th>
              <th className="p-3 text-left">إجمالي المحصّل</th>
              <th className="p-3 text-left">إجمالي الرسوم</th>
              <th className="p-3 text-left font-bold text-foreground">صافي المستحق</th>
              <th className="p-3 text-center">الحالة</th>
              <th className="p-3 text-center">الإجراءات</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {loading ? (
              <tr>
                <td colSpan={8} className="p-8 text-center text-muted-foreground">
                  جارٍ تحميل الكشوف...
                </td>
              </tr>
            ) : settlements.length === 0 ? (
              <tr>
                <td colSpan={8} className="p-8 text-center text-muted-foreground">
                  لا توجد كشوف تسوية مسجلة حتى الآن
                </td>
              </tr>
            ) : (
              settlements.map((item) => {
                const conf = STATUS_MAP[item.status] || STATUS_MAP.DRAFT;
                const totalFees =
                  Number(item.shippingFeesTotal || 0) +
                  Number(item.codFeesTotal || 0) +
                  Number(item.returnFeesTotal || 0);

                return (
                  <tr key={item.id} className="hover:bg-muted/30 transition-colors">
                    <td className="p-3 font-mono font-medium text-primary">
                      {item.settlementNumber}
                    </td>
                    <td className="p-3 text-[11px] text-foreground">
                      <div>من: {new Date(item.periodStart).toLocaleDateString('ar-EG')}</div>
                      <div>إلى: {new Date(item.periodEnd).toLocaleDateString('ar-EG')}</div>
                    </td>
                    <td className="p-3 text-center">
                      <span className="font-semibold text-foreground tabular-nums">
                        {item.totalShipments}
                      </span>
                      <div className="text-[10px] text-muted-foreground">
                        {item.deliveredCount} مسلّمة · {item.returnedCount} مرتجع
                      </div>
                    </td>
                    <td className="p-3 text-left tabular-nums font-medium text-foreground">
                      {formatEgp(item.grossCOD)}
                    </td>
                    <td className="p-3 text-left tabular-nums text-destructive">
                      -{formatEgp(totalFees)}
                    </td>
                    <td className="p-3 text-left tabular-nums font-bold text-success text-sm">
                      {formatEgp(item.netPayout)}
                    </td>
                    <td className="p-3 text-center">
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-[11px] font-medium border ${conf.badge}`}
                      >
                        {conf.label}
                      </span>
                    </td>
                    <td className="p-3">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          onClick={() => setSelectedSettlementId(item.id)}
                          className="p-1.5 text-muted-foreground hover:text-primary rounded hover:bg-muted"
                          title="عرض الأسطر والتفاصيل"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <a
                          href={`/api/v1/shipping-client/settlements/${item.id}/export`}
                          download
                          className="p-1.5 text-muted-foreground hover:text-success rounded hover:bg-muted"
                          title="تحميل كشف CSV"
                        >
                          <Download className="w-4 h-4" />
                        </a>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <ClientSettlementDetailModal
        isOpen={Boolean(selectedSettlementId)}
        onClose={() => setSelectedSettlementId(null)}
        settlementId={selectedSettlementId}
        authHeaders={authHeaders}
      />
    </div>
  );
};

export default ClientSettlementsPage;
