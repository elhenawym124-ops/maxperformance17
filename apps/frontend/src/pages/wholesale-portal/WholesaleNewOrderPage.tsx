import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ShoppingCart,
  Plus,
  Minus,
  Trash2,
  CheckCircle,
  AlertTriangle,
  RotateCw,
  MapPin,
  FileText,
  CreditCard,
  ShieldAlert,
  ArrowRight,
  Package,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import {
  wholesalePortalApi,
  WholesalePriceItem,
  WholesaleProfile,
} from './wholesalePortalApi';
import { WholesaleAccessCheck } from './WholesaleAccessCheck';

interface CartItem {
  item: WholesalePriceItem;
  quantity: number;
}

export const WholesaleNewOrderPage: React.FC = () => {
  const [profile, setProfile] = useState<WholesaleProfile | null>(null);
  const [catalog, setCatalog] = useState<WholesalePriceItem[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [shippingAddress, setShippingAddress] = useState<string>('');
  const [city, setCity] = useState<string>('');
  const [notes, setNotes] = useState<string>('');

  const [loading, setLoading] = useState<boolean>(true);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [createdOrderResult, setCreatedOrderResult] = useState<{
    id: string;
    orderNumber: string;
    total: number;
  } | null>(null);

  const navigate = useNavigate();

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const [profData, catalogData] = await Promise.all([
        wholesalePortalApi.getProfile(),
        wholesalePortalApi.getPriceList(),
      ]);
      setProfile(profData);
      setCatalog(catalogData || []);

      // Check if an item was preselected from prices screen
      try {
        const stored = sessionStorage.getItem('ws_preselected_item');
        if (stored) {
          sessionStorage.removeItem('ws_preselected_item');
          const parsed = JSON.parse(stored);
          const found = catalogData.find(
            (c) =>
              c.productId === parsed.productId &&
              (parsed.variantId ? c.variantId === parsed.variantId : true)
          );
          if (found) {
            setCart([
              {
                item: found,
                quantity: Math.max(parsed.quantity || 1, found.minQuantity || 1),
              },
            ]);
          }
        }
      } catch (_) {}
    } catch (err: any) {
      const msg = err?.response?.data?.error || err?.response?.data?.message || err?.message || 'تعذر تحميل بيانات الطلب';
      const code = err?.response?.data?.code;
      setError(msg);
      setErrorCode(code);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const addToCart = (product: WholesalePriceItem) => {
    setCart((prev) => {
      const existing = prev.find((ci) => ci.item.id === product.id);
      if (existing) {
        return prev.map((ci) =>
          ci.item.id === product.id ? { ...ci, quantity: ci.quantity + 1 } : ci
        );
      }
      return [...prev, { item: product, quantity: product.minQuantity || 1 }];
    });
  };

  const updateQuantity = (itemId: string, qty: number) => {
    const target = cart.find((ci) => ci.item.id === itemId);
    if (!target) return;
    const min = target.item.minQuantity || 1;
    if (qty < min) return;

    setCart((prev) =>
      prev.map((ci) => (ci.item.id === itemId ? { ...ci, quantity: qty } : ci))
    );
  };

  const removeFromCart = (itemId: string) => {
    setCart((prev) => prev.filter((ci) => ci.item.id !== itemId));
  };

  const orderTotal = useMemo(() => {
    return cart.reduce((sum, ci) => sum + ci.item.wholesalePrice * ci.quantity, 0);
  }, [cart]);

  const creditLimit = profile ? Number(profile.creditLimit || 0) : 0;
  const currentBalance = profile ? Number(profile.currentBalance || 0) : 0;
  const availableCredit = profile ? Number(profile.availableCredit || 0) : 0;
  const exceedsCredit = creditLimit > 0 && currentBalance + orderTotal > creditLimit;

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cart.length === 0) {
      alert('يجب إضافة صنف واحد على الأقل للطلب');
      return;
    }

    if (exceedsCredit) {
      alert('إجمالي الطلب يتجاوز الحد الائتماني المسموح به لحسابك.');
      return;
    }

    try {
      setSubmitting(true);
      setError(null);

      const payload = {
        items: cart.map((ci) => ({
          productId: ci.item.productId,
          variantId: ci.item.variantId || null,
          quantity: ci.quantity,
        })),
        notes,
        shippingAddress,
        city,
      };

      const result = await wholesalePortalApi.createOrder(payload);
      setCreatedOrderResult(result);
      setCart([]);
    } catch (err: any) {
      const msg = err?.response?.data?.error || err?.message || 'حدث خطأ أثناء إرسال الطلب';
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  if (errorCode === 'NOT_WHOLESALE_CUSTOMER' || errorCode === 'WHOLESALE_INACTIVE') {
    return <WholesaleAccessCheck error={error} errorCode={errorCode} />;
  }

  // Order Success Screen
  if (createdOrderResult) {
    return (
      <div dir="rtl" className="max-w-2xl mx-auto my-8 p-8 bg-white rounded-xl shadow-sm border border-border text-center space-y-6">
        <div className="w-16 h-16 rounded-full bg-success/10 text-success flex items-center justify-center mx-auto">
          <CheckCircle size={36} />
        </div>

        <div>
          <h2 className="text-2xl font-bold text-foreground">تم تسجيل طلب الجملة بنجاح!</h2>
          <p className="text-muted-foreground text-sm mt-1">
            الطلب قيد المراجعة في مركز التأكيد برقم{' '}
            <strong className="font-mono text-primary">#{createdOrderResult.orderNumber}</strong>
          </p>
        </div>

        <div className="p-4 bg-muted rounded-xl text-sm border border-border space-y-2 text-right">
          <div className="flex justify-between">
            <span className="text-muted-foreground">حالة الطلب الأولية:</span>
            <span className="font-semibold text-warning bg-warning/10 px-2.5 py-0.5 rounded-full text-xs">
              قيد المراجعة (PENDING)
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">إجمالي الفاتورة:</span>
            <span className="font-bold font-mono text-foreground">
              {createdOrderResult.total.toLocaleString('ar-EG')} ج.م
            </span>
          </div>
          <div className="text-xs text-primary bg-primary/10 p-2.5 rounded-lg mt-3">
            ℹ️ <strong>ملاحظة مالية:</strong> لم يتم تعديل رصيدك المالي حالياً، وسيتم إضافة الفاتورة لرصيدك عند مراجعة وتأكيد الطلب من قِبل الشركة.
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
          <button
            onClick={() => {
              setCreatedOrderResult(null);
              navigate('/wholesale-portal/orders');
            }}
            className="w-full sm:w-auto px-6 py-2.5 bg-primary hover:bg-primary/90 text-white font-medium text-sm rounded-xl transition-colors"
          >
            عرض في «طلباتي»
          </button>
          <button
            onClick={() => setCreatedOrderResult(null)}
            className="w-full sm:w-auto px-6 py-2.5 bg-muted hover:bg-muted text-foreground font-medium text-sm rounded-xl transition-colors"
          >
            إنشاء طلب آخر
          </button>
        </div>
      </div>
    );
  }

  return (
    <div dir="rtl" className="max-w-6xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-xl border border-border shadow-sm">
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <ShoppingCart className="text-indigo-600" size={26} />
            طلب جملة جديد
          </h1>
          <p className="text-muted-foreground text-sm mt-1">
            اختر المنتجات والكميات المطلوبة مع فحص فوري للحد الائتماني المتاح
          </p>
        </div>

        {/* Credit Limit Badge in Header */}
        <div className="flex items-center gap-4 bg-muted px-4 py-2.5 rounded-xl border border-border text-xs">
          <div>
            <span className="text-muted-foreground block">الحد الائتماني:</span>
            <span className="font-bold text-foreground font-mono">
              {creditLimit.toLocaleString('ar-EG')} ج.م
            </span>
          </div>
          <span className="text-gray-300">|</span>
          <div>
            <span className="text-muted-foreground block">المتاح حالياً:</span>
            <span className={`font-bold font-mono ${availableCredit > 0 ? 'text-success' : 'text-destructive'}`}>
              {availableCredit.toLocaleString('ar-EG')} ج.م
            </span>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-destructive/10 text-destructive rounded-xl border border-destructive flex items-center gap-3 text-sm">
          <AlertTriangle size={20} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Credit Exceeded Warning Banner */}
      {exceedsCredit && (
        <div className="p-4 bg-destructive/10 border border-destructive rounded-xl flex items-start gap-3 text-destructive text-sm">
          <ShieldAlert size={22} className="text-destructive shrink-0 mt-0.5" />
          <div>
            <h4 className="font-bold">تجاوز الحد الائتماني المسموح به</h4>
            <p className="text-xs text-destructive mt-0.5">
              إجمالي هذا الطلب ({orderTotal.toLocaleString('ar-EG')} ج.م) بالإضافة إلى رصيدك الحالي ({currentBalance.toLocaleString('ar-EG')} ج.م) يتجاوز الحد المسموح به ({creditLimit.toLocaleString('ar-EG')} ج.م). يرجى تقليل الكميات لتناسب الحد المتاح ({availableCredit.toLocaleString('ar-EG')} ج.م).
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Cart & Checkout Form */}
        <div className="lg:col-span-2 space-y-6">
          {/* Cart Table */}
          <div className="bg-white rounded-xl border border-border shadow-sm overflow-hidden">
            <div className="p-4 border-b border-border flex items-center justify-between">
              <h3 className="font-bold text-foreground text-sm">سلة منتجات الطلب</h3>
              <span className="text-xs text-muted-foreground">{cart.length} أصناف مضافة</span>
            </div>

            {cart.length === 0 ? (
              <div className="p-12 text-center text-muted-foreground">
                <Package className="mx-auto mb-2 text-muted-foreground" size={40} />
                <p className="text-sm font-medium">السلة فارغة حالياً</p>
                <p className="text-xs text-muted-foreground mt-1">اختر الأصناف من القائمة على اليسار لإضافتها للطلب</p>
              </div>
            ) : (
              <div className="divide-y divide-border">
                {cart.map((ci) => {
                  const item = ci.item;
                  const itemTotal = item.wholesalePrice * ci.quantity;
                  const isMin = ci.quantity <= (item.minQuantity || 1);

                  return (
                    <div
                      key={item.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-muted transition-colors"
                    >
                      <div className="space-y-1">
                        <div className="font-bold text-sm text-foreground">{item.productName}</div>
                        {item.variantName && (
                          <span className="text-xs text-primary bg-primary/10 px-2 py-0.5 rounded-md">
                            {item.variantName}
                          </span>
                        )}
                        <div className="text-xs text-muted-foreground font-mono">
                          سعر القطعة: {item.wholesalePrice.toLocaleString('ar-EG')} ج.م
                          {item.minQuantity > 1 && ` (أقل كمية: ${item.minQuantity})`}
                        </div>
                      </div>

                      {/* Quantity Controls & Total */}
                      <div className="flex items-center justify-between sm:justify-end gap-4">
                        <div className="flex items-center gap-1.5 border border-border rounded-xl p-1 bg-muted">
                          <button
                            type="button"
                            onClick={() => updateQuantity(item.id, ci.quantity - 1)}
                            disabled={isMin}
                            className="p-1 hover:bg-white rounded-lg text-foreground disabled:opacity-30 disabled:hover:bg-transparent"
                            title={isMin ? `الحد الأدنى هو ${item.minQuantity}` : 'تقليل'}
                          >
                            <Minus size={14} />
                          </button>
                          <input
                            type="number"
                            min={item.minQuantity || 1}
                            value={ci.quantity}
                            onChange={(e) =>
                              updateQuantity(item.id, parseInt(e.target.value, 10) || item.minQuantity || 1)
                            }
                            className="w-12 text-center text-xs font-bold font-mono bg-transparent border-0 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => updateQuantity(item.id, ci.quantity + 1)}
                            className="p-1 hover:bg-white rounded-lg text-foreground"
                            title="زيادة"
                          >
                            <Plus size={14} />
                          </button>
                        </div>

                        <div className="w-24 text-left font-bold font-mono text-sm text-foreground">
                          {itemTotal.toLocaleString('ar-EG')} ج.م
                        </div>

                        <button
                          type="button"
                          onClick={() => removeFromCart(item.id)}
                          className="p-1.5 text-muted-foreground hover:text-destructive rounded-lg hover:bg-destructive/10 transition-colors"
                          title="حذف"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Shipping & Notes Form */}
          <form onSubmit={handleSubmitOrder} className="bg-white p-6 rounded-xl border border-border shadow-sm space-y-4">
            <h3 className="font-bold text-foreground text-sm">بيانات التسليم والملاحظات</h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-foreground mb-1">
                  المدينة / المركز
                </label>
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="مثال: القاهرة / مدينة نصر"
                  className="w-full px-3.5 py-2 text-sm border border-border rounded-xl bg-muted focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-foreground mb-1">
                  عنوان المستودع أو الاستلام
                </label>
                <input
                  type="text"
                  value={shippingAddress}
                  onChange={(e) => setShippingAddress(e.target.value)}
                  placeholder="شارع المخازن - مستودع الموزع"
                  className="w-full px-3.5 py-2 text-sm border border-border rounded-xl bg-muted focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-foreground mb-1">
                ملاحظات خاصة بالطلب (اختياري)
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="أي تعليمات خاصة بالتحميل أو أوقات الاستلام..."
                className="w-full px-3.5 py-2 text-sm border border-border rounded-xl bg-muted focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>

            {/* Total and Submit */}
            <div className="pt-4 border-t border-border flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <span className="text-xs text-muted-foreground block">إجمالي قيمة الطلب</span>
                <div className="text-2xl font-bold text-primary font-mono">
                  {orderTotal.toLocaleString('ar-EG')} <span className="text-sm font-normal">ج.م</span>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting || cart.length === 0 || exceedsCredit}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-primary hover:bg-primary/90 text-white rounded-xl text-sm font-bold transition-all shadow-sm disabled:opacity-50 disabled:hover:bg-primary disabled:cursor-not-allowed"
              >
                {submitting ? (
                  <>
                    <RotateCw size={16} className="animate-spin" />
                    جاري إرسال الطلب...
                  </>
                ) : (
                  <>
                    <ShoppingCart size={16} />
                    تأكيد وإرسال طلب الجملة
                  </>
                )}
              </button>
            </div>
          </form>
        </div>

        {/* Right Column: Catalog Quick Selector */}
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-xl border border-border shadow-sm">
            <h3 className="font-bold text-foreground text-sm mb-3 flex items-center justify-between">
              <span>قائمة منتجاتك بالجملة</span>
              <span className="text-xs text-muted-foreground">{catalog.length} صنف</span>
            </h3>

            {loading ? (
              <div className="text-center py-8 text-xs text-muted-foreground">
                <div className="mx-auto h-5 w-5 animate-spin rounded-full border-b-2 border-primary mb-2" />
                جاري التحميل...
              </div>
            ) : catalog.length === 0 ? (
              <p className="text-xs text-muted-foreground text-center py-6">لا توجد منتجات مسجلة في قائمتك.</p>
            ) : (
              <div className="space-y-2.5 max-h-[550px] overflow-y-auto pe-1">
                {catalog.map((item) => {
                  const inCart = cart.some((ci) => ci.item.id === item.id);

                  return (
                    <div
                      key={item.id}
                      className="p-3 rounded-xl border border-border hover:border-primary bg-muted transition-all flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-0.5 overflow-hidden">
                        <div className="font-bold text-foreground truncate">{item.productName}</div>
                        {item.variantName && (
                          <div className="text-muted-foreground">{item.variantName}</div>
                        )}
                        <div className="font-mono text-primary font-semibold">
                          {item.wholesalePrice.toLocaleString('ar-EG')} ج.م
                          <span className="text-muted-foreground font-normal me-1">
                            (أقل كمية: {item.minQuantity})
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => addToCart(item)}
                        className={`px-2.5 py-1.5 rounded-lg font-medium transition-colors shrink-0 ${
                          inCart
                            ? 'bg-emerald-50 text-success hover:bg-success/20'
                            : 'bg-indigo-600 text-white hover:bg-primary'
                        }`}
                      >
                        {inCart ? 'تمت الإضافة +' : 'إضافة'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
