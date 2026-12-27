// @vitest-environment jsdom
/**
 * Shipping Client - Pickup Requests (SHIP-W2C)
 * Request pickup from merchant warehouse + list of scheduled pickups
 */

import React, { useState, useEffect } from 'react';
import { shippingClientApi } from './useShippingClientApi';

const GOVERNORATES = [
  'القاهرة', 'الجيزة', 'الإسكندرية', 'القليوبية', 'الدقهلية', 'الشرقية',
  'المنوفية', 'الغربية', 'كفر الشيخ', 'دمياط', 'بورسعيد', 'الإسماعيلية',
  'السويس', 'بني سويف', 'الفيوم', 'المنيا', 'أسيوط', 'سوهاج', 'قنا',
  'الأقصر', 'أسوان', 'البحر الأحمر', 'الوادي الجديد', 'مطروح', 'شمال سيناء', 'جنوب سيناء'
];

const PICKUP_STATUS_STYLES: Record<string, { label: string; className: string }> = {
  REQUESTED: { label: 'قيد الطلب', className: 'bg-amber-50 text-warning border-warning' },
  SCHEDULED: { label: 'مجدول', className: 'bg-blue-50 text-primary border-primary' },
  ASSIGNED: { label: 'تم إسناد مندوب', className: 'bg-indigo-50 text-primary border-primary' },
  COMPLETED: { label: 'تم الاستلام', className: 'bg-emerald-50 text-success border-success' },
  CANCELLED: { label: 'ملغي', className: 'bg-muted text-foreground border-border' },
};

export default function ClientPickupsPage() {
  const [pickups, setPickups] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Form
  const [showModal, setShowModal] = useState(false);
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [pickupAddress, setPickupAddress] = useState('');
  const [governorate, setGovernorate] = useState('القاهرة');
  const [city, setCity] = useState('');
  const [scheduledDate, setScheduledDate] = useState('');
  const [timeSlot, setTimeSlot] = useState('10:00 - 14:00');
  const [expectedParcels, setExpectedParcels] = useState(5);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadPickups = () => {
    setLoading(true);
    shippingClientApi
      .getPickups()
      .then((res) => {
        setPickups(res.data || []);
        setLoading(false);
      })
      .catch((err) => {
        setError(err.message || 'فشل في تحميل طلبات البيكاب');
        setLoading(false);
      });
  };

  useEffect(() => {
    loadPickups();
  }, []);

  const handleCreatePickup = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!contactName.trim() || !contactPhone.trim() || !pickupAddress.trim() || !scheduledDate) {
      setFormError('يرجى ملء جميع الحقول الإلزامية');
      return;
    }

    setSubmitting(true);
    try {
      await shippingClientApi.createPickup({
        contactName: contactName.trim(),
        contactPhone: contactPhone.trim(),
        pickupAddress: pickupAddress.trim(),
        governorate,
        city: city.trim() || undefined,
        scheduledDate,
        timeSlot,
        expectedParcels: Number(expectedParcels) || 1,
        notes: notes.trim() || undefined,
      });

      setShowModal(false);
      loadPickups();
    } catch (err: any) {
      setFormError(err.message || 'حدث خطأ أثناء إرسال طلب البيكاب');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5 w-full max-w-[1800px] mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-2 border-b border-border">
        <div>
          <h1 className="text-lg font-bold text-foreground">طلبات الاستلام (البيكاب)</h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            طلب حضور مندوب الشحن لاستلام الطرود من مقرك أو مخزنك
          </p>
        </div>
        <button
          onClick={() => setShowModal(true)}
          className="px-3.5 py-2 bg-primary hover:bg-primary text-white text-xs font-semibold rounded shadow-sm transition-colors self-start sm:self-auto"
        >
          + طلب بيكاب جديد
        </button>
      </div>

      {error && (
        <div className="p-3 bg-destructive/10 border border-destructive rounded text-destructive text-xs">
          {error}
        </div>
      )}

      {/* Table */}
      <div className="bg-card rounded-lg border border-border overflow-hidden">
        {loading ? (
          <div className="py-16 text-center text-xs text-muted-foreground">جاري تحميل طلبات البيكاب...</div>
        ) : pickups.length === 0 ? (
          <div className="py-16 text-center text-xs text-muted-foreground">لا توجد طلبات بيكاب سابقة</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-muted/30 text-muted-foreground border-b border-border">
                <tr>
                  <th className="px-4 py-2.5 font-medium">رقم الطلب</th>
                  <th className="px-4 py-2.5 font-medium">تاريخ الاستلام</th>
                  <th className="px-4 py-2.5 font-medium">الفترة</th>
                  <th className="px-4 py-2.5 font-medium">مسؤول التواصل</th>
                  <th className="px-4 py-2.5 font-medium">عنوان الاستلام</th>
                  <th className="px-4 py-2.5 font-medium">الطرود المتوقعة</th>
                  <th className="px-4 py-2.5 font-medium">الحالة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {pickups.map((p) => {
                  const statusInfo = PICKUP_STATUS_STYLES[p.status] || {
                    label: p.status,
                    className: 'bg-muted/30 text-foreground border-border',
                  };
                  return (
                    <tr key={p.id} className="hover:bg-muted/30 transition-colors">
                      <td className="px-4 py-3 font-mono font-medium text-primary">
                        {p.pickupNumber}
                      </td>
                      <td className="px-4 py-3 text-foreground font-medium tabular-nums">
                        {new Date(p.scheduledDate).toLocaleDateString('ar-EG')}
                      </td>
                      <td className="px-4 py-3 text-foreground">{p.timeSlot || 'طوال اليوم'}</td>
                      <td className="px-4 py-3 text-foreground">
                        {p.contactName} ({p.contactPhone})
                      </td>
                      <td className="px-4 py-3 text-foreground truncate max-w-[200px]">
                        {p.governorate} - {p.pickupAddress}
                      </td>
                      <td className="px-4 py-3 tabular-nums font-semibold text-foreground">
                        {p.expectedParcels} طرد
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[11px] font-medium border ${statusInfo.className}`}
                        >
                          {statusInfo.label}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-card rounded-lg border border-border w-full max-w-lg p-5 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 border-b border-border">
              <h2 className="text-sm font-bold text-foreground">طلب بيكاب جديد</h2>
              <button
                onClick={() => setShowModal(false)}
                className="text-muted-foreground hover:text-foreground text-sm"
              >
                ✕
              </button>
            </div>

            {formError && (
              <div className="p-2.5 bg-destructive/10 border border-destructive rounded text-destructive text-xs">
                {formError}
              </div>
            )}

            <form onSubmit={handleCreatePickup} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-foreground font-medium mb-1">اسم المسؤول *</label>
                  <input
                    type="text"
                    required
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    placeholder="أحمد علي"
                    className="w-full px-3 py-2 border border-border rounded"
                  />
                </div>
                <div>
                  <label className="block text-foreground font-medium mb-1">رقم الهاتف *</label>
                  <input
                    type="tel"
                    required
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    placeholder="010XXXXXXXX"
                    className="w-full px-3 py-2 border border-border rounded font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-foreground font-medium mb-1">المحافظة *</label>
                  <select
                    value={governorate}
                    onChange={(e) => setGovernorate(e.target.value)}
                    className="w-full px-3 py-2 border border-border rounded bg-white"
                  >
                    {GOVERNORATES.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-foreground font-medium mb-1">المدينة / المنطقة</label>
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="العبور، العاشر من رمضان..."
                    className="w-full px-3 py-2 border border-border rounded"
                  />
                </div>
              </div>

              <div>
                <label className="block text-foreground font-medium mb-1">عنوان الاستلام بالتفصيل *</label>
                <input
                  type="text"
                  required
                  value={pickupAddress}
                  onChange={(e) => setPickupAddress(e.target.value)}
                  placeholder="الشارع، المخزن، المعلم المميز"
                  className="w-full px-3 py-2 border border-border rounded"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-foreground font-medium mb-1">تاريخ الاستلام *</label>
                  <input
                    type="date"
                    required
                    value={scheduledDate}
                    onChange={(e) => setScheduledDate(e.target.value)}
                    className="w-full px-2.5 py-2 border border-border rounded"
                  />
                </div>
                <div>
                  <label className="block text-foreground font-medium mb-1">الفترة الزمنية</label>
                  <select
                    value={timeSlot}
                    onChange={(e) => setTimeSlot(e.target.value)}
                    className="w-full px-2 py-2 border border-border rounded bg-white"
                  >
                    <option value="10:00 - 14:00">صباحاً (10 - 2)</option>
                    <option value="14:00 - 18:00">مساءً (2 - 6)</option>
                    <option value="طوال اليوم">طوال اليوم</option>
                  </select>
                </div>
                <div>
                  <label className="block text-foreground font-medium mb-1">عدد الطرود</label>
                  <input
                    type="number"
                    min="1"
                    value={expectedParcels}
                    onChange={(e) => setExpectedParcels(Math.max(1, parseInt(e.target.value, 10) || 1))}
                    className="w-full px-3 py-2 border border-border rounded tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-foreground font-medium mb-1">ملاحظات إضافية</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="تعليمات للمندوب أو موقع المخزن"
                  className="w-full px-3 py-2 border border-border rounded"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-border">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-3 py-2 border border-border rounded text-foreground hover:bg-muted"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 bg-primary text-white rounded font-medium hover:bg-primary disabled:opacity-50"
                >
                  {submitting ? 'جاري الإرسال...' : 'تأكيد الطلب'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
