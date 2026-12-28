import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { apiClient } from "../../services/apiClient";
import { toast } from "sonner";
import { tToast } from "../../utils/i18n-toast";

interface ApiSuccess<T = unknown> {
  success: boolean;
  data?: T;
  message?: string;
}

interface WarehouseOption {
  id: string;
  name: string;
  location?: string | null;
  isActive?: boolean;
}

interface ShippingCompanyOption {
  id: string;
  name: string;
  slug?: string | null;
  isActive?: boolean;
}

const getApiErrorMessage = (error: unknown, fallback: string): string => {
  if (typeof error === "object" && error !== null && "response" in error) {
    const response = (error as { response?: { data?: { message?: unknown } } })
      .response;
    if (typeof response?.data?.message === "string") {
      return response.data.message;
    }
  }

  return fallback;
};

const MerchantRegister: React.FC = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [optionsLoading, setOptionsLoading] = useState(false);
  const [warehouses, setWarehouses] = useState<WarehouseOption[]>([]);
  const [shippingCompanies, setShippingCompanies] = useState<
    ShippingCompanyOption[]
  >([]);
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    password: "",
    phone: "",
    address: "",
    commissionRate: 10.0,
    autoFulfill: false,
    fulfillmentMode: "MERCHANT",
    defaultWarehouseId: "",
    defaultShippingCompanyId: "",
    webhookUrl: "",
    isActive: true,
  });

  useEffect(() => {
    const loadFulfillmentOptions = async () => {
      try {
        setOptionsLoading(true);
        const [warehousesRes, shippingCompaniesRes] = await Promise.all([
          apiClient.get<ApiSuccess<WarehouseOption[]>>("/warehouses"),
          apiClient.get<ApiSuccess<ShippingCompanyOption[]>>(
            "/shipping-companies",
          ),
        ]);

        setWarehouses(
          (warehousesRes.data.data || []).filter(
            (warehouse) => warehouse.isActive !== false,
          ),
        );
        setShippingCompanies(
          (shippingCompaniesRes.data.data || []).filter(
            (company) => company.isActive !== false,
          ),
        );
      } catch (error: unknown) {
        toast.error(
          getApiErrorMessage(
            error,
            "تعذر تحميل المخازن أو شركات الشحن المتاحة",
          ),
        );
      } finally {
        setOptionsLoading(false);
      }
    };

    loadFulfillmentOptions();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setLoading(true);
      const response = await apiClient.post<ApiSuccess>("/merchants", formData);

      if (response.data.success) {
        tToast.success("MerchantRegister.success_login_a40a");
        navigate("/merchants");
      }
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "حدث خطأ أثناء التسجيل"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen sm:bg-muted/40 sm:p-6">
      <div className="max-w-2xl mx-auto sm:bg-card sm:rounded-lg sm:shadow-lg sm:p-8">
        <h1 className="text-3xl font-bold text-foreground mb-2">
          تسجيل تاجر جديد
        </h1>
        <p className="text-muted-foreground mb-6">
          انضم كتاجر للدروب شيبنج وابدأ في بيع منتجاتك
        </p>

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Name */}
          <div>
            <label
              className="block text-sm font-medium text-foreground mb-2"
            >
              اسم التاجر
            </label>
            <input
              type="text"
              value={formData.name}
              onChange={(e) =>
                setFormData({ ...formData, name: e.target.value })
              }
              className="w-full px-4 py-2 border border-input rounded-lg bg-card text-foreground placeholder-muted-foreground focus:ring-2 focus:ring-primary"
              placeholder="اسم التاجر أو الشركة"
              required
            />
          </div>

          {/* Email */}
          <div>
            <label
              className="block text-sm font-medium text-foreground mb-2"
            >
              البريد الإلكتروني
            </label>
            <input
              type="email"
              value={formData.email}
              onChange={(e) =>
                setFormData({ ...formData, email: e.target.value })
              }
              className="w-full px-4 py-2 border border-input rounded-lg bg-card text-foreground placeholder-muted-foreground focus:ring-2 focus:ring-primary"
              placeholder="email@example.com"
              required
            />
          </div>

          {/* Password */}
          <div>
            <label
              className="block text-sm font-medium text-foreground mb-2"
            >
              كلمة مرور بورتال التاجر (اختياري)
            </label>
            <input
              type="password"
              minLength={8}
              value={formData.password}
              onChange={(e) =>
                setFormData({ ...formData, password: e.target.value })
              }
              className="w-full px-4 py-2 border border-input rounded-lg bg-card text-foreground placeholder-muted-foreground focus:ring-2 focus:ring-primary"
              placeholder="اتركها فارغة إذا لم تريد إنشاء حساب دخول"
            />
            <p className="text-xs mt-1 text-muted-foreground">
              عند إدخال كلمة مرور سيتم إنشاء مستخدم بدور MERCHANT لهذا التاجر.
            </p>
          </div>

          {/* Phone */}
          <div>
            <label
              className="block text-sm font-medium text-foreground mb-2"
            >
              الهاتف
            </label>
            <input
              type="tel"
              value={formData.phone}
              onChange={(e) =>
                setFormData({ ...formData, phone: e.target.value })
              }
              className="w-full px-4 py-2 border border-input rounded-lg bg-card text-foreground placeholder-muted-foreground focus:ring-2 focus:ring-primary"
              placeholder="01xxxxxxxxx"
            />
          </div>

          {/* Address */}
          <div>
            <label
              className="block text-sm font-medium text-foreground mb-2"
            >
              العنوان
            </label>
            <textarea
              value={formData.address}
              onChange={(e) =>
                setFormData({ ...formData, address: e.target.value })
              }
              rows={3}
              className="w-full px-4 py-2 border border-input rounded-lg bg-card text-foreground placeholder-muted-foreground focus:ring-2 focus:ring-primary"
              placeholder="عنوان التاجر"
            />
          </div>

          {/* Commission Rate */}
          <div>
            <label
              className="block text-sm font-medium text-foreground mb-2"
            >
              نسبة العمولة (%)
            </label>
            <input
              type="number"
              step="0.1"
              min="0"
              max="100"
              value={formData.commissionRate}
              onChange={(e) =>
                setFormData({
                  ...formData,
                  commissionRate: parseFloat(e.target.value),
                })
              }
              className="w-full px-4 py-2 border border-input rounded-lg bg-card text-foreground placeholder-muted-foreground focus:ring-2 focus:ring-primary"
              required
            />
            <p className="text-xs mt-1 text-muted-foreground">
              نسبة العمولة التي يحصل عليها التاجر من كل طلب
            </p>
          </div>

          <div className="bg-warning/10 border border-warning/40 rounded-lg p-4">
            <h3 className="font-semibold text-warning-foreground dark:text-warning mb-2">
              إعدادات تشغيل يحددها فريق الشركة فقط
            </h3>
            <p className="text-sm text-warning-foreground/80 dark:text-warning">
              لو التاجر سجل من الصفحة العامة سيظل طلبه تحت مراجعة الشركة، وهذه
              القيم لا تظهر له ولا يستطيع تغييرها من التسجيل.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label
                className="block text-sm font-medium text-foreground mb-2"
              >
                طريقة تنفيذ الطلبات
              </label>
              <select
                value={formData.fulfillmentMode}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    fulfillmentMode: e.target.value,
                    defaultWarehouseId:
                      e.target.value === "COMPANY_WAREHOUSE"
                        ? formData.defaultWarehouseId
                        : "",
                  })
                }
                className="w-full px-4 py-2 border border-input rounded-lg bg-card text-foreground focus:ring-2 focus:ring-primary"
              >
                <option value="MERCHANT">التاجر يشحن من مخزونه</option>
                <option value="COMPANY_WAREHOUSE">
                  الشركة تنفذ من مخزنها
                </option>
              </select>
            </div>

            <div>
              <label
                className="block text-sm font-medium text-foreground mb-2"
              >
                المخزن الافتراضي
              </label>
              <select
                value={formData.defaultWarehouseId}
                onChange={(e) =>
                  setFormData({ ...formData, defaultWarehouseId: e.target.value })
                }
                disabled={
                  optionsLoading || formData.fulfillmentMode !== "COMPANY_WAREHOUSE"
                }
                className="w-full px-4 py-2 border border-input rounded-lg bg-card text-foreground focus:ring-2 focus:ring-primary disabled:opacity-60"
              >
                <option value="">
                  {formData.fulfillmentMode === "COMPANY_WAREHOUSE"
                    ? "اختر مخزن الشركة"
                    : "غير مطلوب عند شحن التاجر"}
                </option>
                {warehouses.map((warehouse) => (
                  <option key={warehouse.id} value={warehouse.id}>
                    {warehouse.name}
                    {warehouse.location ? ` - ${warehouse.location}` : ""}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              className="block text-sm font-medium text-foreground mb-2"
            >
              شركة الشحن الافتراضية
            </label>
            <select
              value={formData.defaultShippingCompanyId}
              onChange={(e) =>
                setFormData({
                  ...formData,
                  defaultShippingCompanyId: e.target.value,
                })
              }
              disabled={optionsLoading}
              className="w-full px-4 py-2 border border-input rounded-lg bg-card text-foreground focus:ring-2 focus:ring-primary disabled:opacity-60"
            >
              <option value="">بدون شركة شحن افتراضية</option>
              {shippingCompanies.map((company) => (
                <option key={company.id} value={company.id}>
                  {company.name}
                </option>
              ))}
            </select>
            <p className="text-xs mt-1 text-muted-foreground">
              تستخدم تلقائياً عند توجيه الطلبات لهذا التاجر، ويمكن تغييرها لاحقاً.
            </p>
          </div>

          {/* Webhook URL */}
          <div>
            <label
              className="block text-sm font-medium text-foreground mb-2"
            >
              Webhook URL (اختياري)
            </label>
            <input
              type="url"
              value={formData.webhookUrl}
              onChange={(e) =>
                setFormData({ ...formData, webhookUrl: e.target.value })
              }
              className="w-full px-4 py-2 border border-input rounded-lg bg-card text-foreground placeholder-muted-foreground focus:ring-2 focus:ring-primary"
              placeholder="https://example.com/webhook"
            />
            <p className="text-xs mt-1 text-muted-foreground">
              رابط Webhook لإرسال إشعارات الطلبات تلقائياً
            </p>
          </div>

          {/* Auto Fulfill */}
          <div className="flex items-center">
            <input
              type="checkbox"
              id="autoFulfill"
              checked={formData.autoFulfill}
              onChange={(e) =>
                setFormData({ ...formData, autoFulfill: e.target.checked })
              }
              className="w-4 h-4 text-primary border-border rounded focus:ring-primary"
            />
            <label
              htmlFor="autoFulfill"
              className="me-2 text-sm text-foreground"
            >
              تفعيل الوفاء التلقائي للطلبات
            </label>
          </div>

          <div className="flex items-center">
            <input
              type="checkbox"
              id="isActive"
              checked={formData.isActive}
              onChange={(e) =>
                setFormData({ ...formData, isActive: e.target.checked })
              }
              className="w-4 h-4 text-primary border-border rounded focus:ring-primary"
            />
            <label
              htmlFor="isActive"
              className="me-2 text-sm text-foreground"
            >
              تفعيل حساب التاجر فور الإنشاء
            </label>
          </div>

          {/* Terms */}
          <div className="bg-primary/5 border border-primary/40 rounded-lg p-4">
            <h3 className="font-semibold text-primary mb-2">
              شروط وأحكام البرنامج
            </h3>
            <ul className="text-sm space-y-1 list-disc list-inside text-foreground">
              <li>التاجر مسؤول عن توفير المنتجات وتوصيلها</li>
              <li>العمولات تُحسب تلقائياً عند تأكيد الطلب</li>
              <li>يمكن ربط منتجات التاجر بمنتجات المنصة</li>
              <li>الطلبات تُرسل تلقائياً للتاجر عند التأكيد</li>
            </ul>
          </div>

          {/* Submit Button */}
          <div className="flex gap-4">
            <button
              type="submit"
              disabled={loading}
              className="flex-1 bg-primary text-primary-foreground px-6 py-3 rounded-lg hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition"
            >
              {loading ? "جاري التسجيل..." : "تسجيل كتاجر"}
            </button>
            <button
              type="button"
              onClick={() => navigate(-1)}
              className="px-6 py-3 border border-border rounded-lg transition text-foreground hover:bg-muted/50"
            >
              إلغاء
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default MerchantRegister;
