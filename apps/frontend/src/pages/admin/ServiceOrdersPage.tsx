import React, { useState, useEffect, useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import {
  Plus,
  Search,
  MessageCircle,
  Trash2,
  ChevronLeft,
  Music,
  Video,
  FileText,
  Copy,
  Loader2,
  X,
  Layers,
  Settings,
  CreditCard,
  Receipt,
  UserCheck
} from "lucide-react";
import { MediaUploadZone, ServiceMediaFile } from "../../components/services/MediaUploadZone";

const STATUS_MAP: Record<string, { label: string; color: string; badge: string }> = {
  NEW: {
    label: "جديد",
    color: "bg-primary/10 text-primary border-primary dark:bg-primary/15 dark:text-primary dark:border-primary",
    badge: "bg-primary"
  },
  IN_PROGRESS: {
    label: "قيد التنفيذ",
    color: "bg-warning/10 text-warning border-warning dark:bg-warning/15 dark:text-warning dark:border-warning",
    badge: "bg-warning"
  },
  COMPLETED: {
    label: "مكتمل",
    color: "bg-success/10 text-success border-success dark:bg-success/15 dark:text-success dark:border-success",
    badge: "bg-success"
  },
  CANCELLED: {
    label: "ملغي",
    color: "bg-destructive/10 text-destructive border-destructive dark:bg-destructive/15 dark:text-destructive dark:border-destructive",
    badge: "bg-destructive"
  },
};

const PAYMENT_STATUS_MAP: Record<string, { label: string; color: string; badge: string }> = {
  UNPAID: {
    label: "غير مدفوع",
    color: "bg-destructive/10 text-destructive border-destructive dark:bg-destructive/15 dark:text-destructive",
    badge: "bg-destructive"
  },
  PARTIALLY_PAID: {
    label: "عربون / جزئي",
    color: "bg-warning/10 text-warning border-warning dark:bg-warning/15 dark:text-warning",
    badge: "bg-warning"
  },
  PAID: {
    label: "مدفوع بالكامل",
    color: "bg-success/10 text-success border-success dark:bg-success/15 dark:text-success",
    badge: "bg-success"
  },
  REFUNDED: {
    label: "مسترد",
    color: "bg-muted text-foreground border-border dark:bg-muted dark:text-muted-foreground",
    badge: "bg-muted"
  }
};

const authHeaders = () => ({
  Authorization: `Bearer ${localStorage.getItem("token")}`,
  "Content-Type": "application/json"
});

export default function ServiceOrdersPage() {
  const navigate = useNavigate();
  const [orders, setOrders] = useState<any[]>([]);
  const [services, setServices] = useState<any[]>([]);
  const [teamMembers, setTeamMembers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [paymentFilter, setPaymentFilter] = useState<string>("ALL");

  // Create Order Modal State
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createForm, setCreateForm] = useState({
    serviceId: "",
    customerName: "",
    phone: "",
    description: "",
    notes: "",
    assignedTo: "",
    totalAmount: "",
    paidAmount: "",
    paymentMethod: "VODAFONE_CASH"
  });
  const [createFiles, setCreateFiles] = useState<ServiceMediaFile[]>([]);

  useEffect(() => {
    fetchOrders();
    fetchServices();
    fetchTeamMembers();
  }, []);

  const fetchOrders = async () => {
    try {
      setLoading(true);
      const res = await fetch(`/api/v1/service-orders`, { headers: authHeaders() as any });
      const data = await res.json();
      if (data.success && Array.isArray(data.data)) {
        setOrders(data.data);
      }
    } catch (e) {
      console.error(e);
      toast.error("فشل تحميل قائمة الطلبات");
    } finally {
      setLoading(false);
    }
  };

  const fetchServices = async () => {
    try {
      const res = await fetch(`/api/v1/services`, { headers: authHeaders() as any });
      const data = await res.json();
      if (data.success && Array.isArray(data.data)) {
        setServices(data.data.filter((s: any) => s.isActive));
      }
    } catch (e) {
      console.error(e);
    }
  };

  const fetchTeamMembers = async () => {
    try {
      const res = await fetch("/api/v1/service-orders/team-members", { headers: authHeaders() as any });
      const data = await res.json();
      if (data.success && Array.isArray(data.data)) {
        setTeamMembers(data.data);
      }
    } catch (e) {}
  };

  const updateStatus = async (id: string, status: string, e?: React.ChangeEvent<HTMLSelectElement>) => {
    if (e) e.stopPropagation();
    try {
      const res = await fetch(`/api/v1/service-orders/${id}/status`, {
        method: "PUT",
        headers: authHeaders() as any,
        body: JSON.stringify({ status })
      });
      const data = await res.json();
      if (data.success) {
        toast.success("تم تحديث حالة الطلب");
        setOrders((prev) => prev.map((o) => (o.id === id ? data.data : o)));
      } else {
        toast.error(data.error || "فشل تحديث الحالة");
      }
    } catch (e) {
      toast.error("خطأ أثناء تحديث الحالة");
    }
  };

  const deleteOrder = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!window.confirm("هل أنت متأكد من حذف هذا الطلب نهائياً؟")) return;
    try {
      const res = await fetch(`/api/v1/service-orders/${id}`, {
        method: "DELETE",
        headers: authHeaders() as any
      });
      const data = await res.json();
      if (data.success) {
        toast.success("تم حذف الطلب بنجاح");
        setOrders((prev) => prev.filter((o) => o.id !== id));
      } else {
        toast.error(data.error || "فشل حذف الطلب");
      }
    } catch (e) {
      toast.error("خطأ أثناء حذف الطلب");
    }
  };

  const openWhatsAppChat = (order: any, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!order.phone) return;
    let cleanPhone = order.phone.replace(/\D/g, "");
    if (cleanPhone.startsWith("01")) {
      cleanPhone = "2" + cleanPhone;
    }
    const serviceName = order.service?.name || "الخدمة";
    const orderNum = order.id ? `#${order.id.slice(-6).toUpperCase()}` : "";
    const text = `مرحباً ${order.customerName || "عميلنا العزيز"}، نتواصل معك بخصوص طلبك لخدمة (${serviceName}) ${orderNum}.`;
    window.open(`https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`, "_blank");
  };

  const copyPublicLink = () => {
    const token = localStorage.getItem("token");
    let cid = localStorage.getItem("companyId") || "";
    if (!cid && token) {
      try {
        const p = JSON.parse(atob(token.split(".")[1]));
        cid = p.companyId || "";
      } catch {}
    }
    const url = `${window.location.origin}/request-service${cid ? `?companyId=${cid}` : ""}`;
    navigator.clipboard.writeText(url);
    toast.success("تم نسخ رابط صفحة طلب الخدمات للعملاء بنجاح!");
  };

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createForm.serviceId || !createForm.customerName.trim() || !createForm.phone.trim()) {
      toast.error("يرجى ملء الحقول المطلوبة: الخدمة، اسم العميل، ورقم الهاتف.");
      return;
    }

    setCreating(true);
    try {
      const token = localStorage.getItem("token");
      let cid = localStorage.getItem("companyId") || "";
      if (!cid && token) {
        try {
          const p = JSON.parse(atob(token.split(".")[1]));
          cid = p.companyId || "";
        } catch {}
      }

      const totalVal = createForm.totalAmount ? Number(createForm.totalAmount) : undefined;
      const paidVal = createForm.paidAmount ? Number(createForm.paidAmount) : 0;

      const res = await fetch("/api/v1/service-orders", {
        method: "POST",
        headers: authHeaders() as any,
        body: JSON.stringify({
          companyId: cid,
          serviceId: createForm.serviceId,
          customerName: createForm.customerName.trim(),
          phone: createForm.phone.trim(),
          description: createForm.description.trim() || undefined,
          notes: createForm.notes.trim() || undefined,
          assignedTo: createForm.assignedTo || undefined,
          referenceFiles: createFiles,
          payment: {
            totalAmount: totalVal,
            paidAmount: paidVal,
            paymentMethod: createForm.paymentMethod
          }
        })
      });

      const data = await res.json();
      if (data.success) {
        toast.success("تم تسجيل طلب الخدمة بنجاح!");
        setShowCreateModal(false);
        setCreateForm({
          serviceId: "",
          customerName: "",
          phone: "",
          description: "",
          notes: "",
          assignedTo: "",
          totalAmount: "",
          paidAmount: "",
          paymentMethod: "VODAFONE_CASH"
        });
        setCreateFiles([]);
        fetchOrders();
      } else {
        toast.error(data.error || "فشل إنشاء الطلب");
      }
    } catch (err) {
      toast.error("حدث خطأ في الاتصال بالخادم");
    } finally {
      setCreating(false);
    }
  };

  // Filtered orders
  const filteredOrders = useMemo(() => {
    return orders.filter((order) => {
      const matchesStatus =
        statusFilter === "ALL" ? true : order.status === statusFilter;

      const orderPaymentStatus = order.payment?.paymentStatus || "UNPAID";
      const matchesPayment =
        paymentFilter === "ALL" ? true : orderPaymentStatus === paymentFilter;

      const q = searchQuery.toLowerCase().trim();
      if (!q) return matchesStatus && matchesPayment;

      const shortId = (order.id || "").toLowerCase();
      const customerName = (order.customerName || "").toLowerCase();
      const phone = (order.phone || "").toLowerCase();
      const serviceName = (order.service?.name || "").toLowerCase();
      const assigned = (order.assignedTo || "").toLowerCase();
      const invoiceNo = (order.payment?.invoiceNumber || "").toLowerCase();

      const matchesSearch =
        shortId.includes(q) ||
        customerName.includes(q) ||
        phone.includes(q) ||
        serviceName.includes(q) ||
        assigned.includes(q) ||
        invoiceNo.includes(q);

      return matchesStatus && matchesPayment && matchesSearch;
    });
  }, [orders, statusFilter, paymentFilter, searchQuery]);

  // Metric stats
  const stats = useMemo(() => {
    const total = orders.length;
    const countNew = orders.filter((o) => o.status === "NEW").length;
    const inProgress = orders.filter((o) => o.status === "IN_PROGRESS").length;
    const completed = orders.filter((o) => o.status === "COMPLETED").length;
    const unpaidCount = orders.filter((o) => (o.payment?.paymentStatus || "UNPAID") === "UNPAID").length;
    const totalRevenue = orders.reduce((sum, o) => sum + (Number(o.payment?.paidAmount) || 0), 0);
    return { total, countNew, inProgress, completed, unpaidCount, totalRevenue };
  }, [orders]);

  if (loading && orders.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-3 text-muted-foreground">
        <Loader2 className="w-8 h-8 animate-spin text-primary-600" />
        <p className="text-sm font-medium">جاري تحميل طلبات الخدمات...</p>
      </div>
    );
  }

  return (
    <div className="h-full min-h-0 flex-1 overflow-y-auto overflow-x-hidden p-3 sm:p-6 max-w-7xl mx-auto pb-24 sm:pb-12 space-y-4 sm:space-y-6 rtl" dir="rtl">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-border dark:border-border">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-foreground flex items-center gap-2">
            <span>طلبات الخدمات</span>
            <span className="text-xs px-2.5 py-0.5 rounded-full bg-primary-100 text-primary-700 dark:bg-primary-950 dark:text-primary-300 font-bold">
              {orders.length}
            </span>
          </h1>
          <p className="text-xs text-muted-foreground mt-1">
            إدارة رحلة طلبات الخدمات، المرفقات الصوتية والمرئية، التحصيل المالي والفواتير، وتكليف فريق العمل.
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2 flex-wrap">
          <Link
            to="/admin/services/settings"
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl bg-card text-foreground border border-border dark:border-border hover:bg-muted shadow-xs transition-colors"
            title="إعدادات فريق العمل، الواتساب، والفواتير"
          >
            <Settings className="w-3.5 h-3.5 text-foreground" />
            <span>الإعدادات</span>
          </Link>

          <button
            type="button"
            onClick={copyPublicLink}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl bg-card text-foreground border border-border dark:border-border hover:bg-muted shadow-xs transition-colors"
            title="نسخ رابط صفحة طلب الخدمة للعملاء"
          >
            <Copy className="w-3.5 h-3.5 text-primary-600" />
            <span>رابط الطلب</span>
          </button>

          <Link
            to="/admin/services"
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl bg-card text-foreground border border-border dark:border-border hover:bg-muted shadow-xs transition-colors"
          >
            <Layers className="w-3.5 h-3.5 text-primary" />
            <span>كتالوج الخدمات</span>
          </Link>

          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="flex items-center gap-1.5 px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white text-xs font-bold rounded-xl shadow-sm transition-all"
          >
            <Plus className="w-4 h-4" />
            <span>إنشاء طلب جديد</span>
          </button>
        </div>
      </div>

      {/* KPI Stats Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 sm:gap-3.5">
        <div
          onClick={() => { setStatusFilter("ALL"); setPaymentFilter("ALL"); }}
          className={`p-3 rounded-xl border cursor-pointer transition-all ${
            statusFilter === "ALL" && paymentFilter === "ALL"
              ? "bg-primary-50/70 border-primary-300 dark:bg-primary-950/40 dark:border-primary-800 shadow-xs"
              : "bg-card border-border dark:border-border hover:border-border"
          }`}
        >
          <span className="text-[11px] font-medium text-muted-foreground block">إجمالي الطلبات</span>
          <span className="text-lg sm:text-xl font-bold text-foreground mt-0.5 block">
            {stats.total}
          </span>
        </div>

        <div
          onClick={() => setStatusFilter("NEW")}
          className={`p-3 rounded-xl border cursor-pointer transition-all ${
            statusFilter === "NEW"
              ? "bg-primary/10 border-primary dark:bg-primary/15 dark:border-primary shadow-xs"
              : "bg-card border-border dark:border-border hover:border-border"
          }`}
        >
          <span className="text-[11px] font-medium text-primary dark:text-primary block">طلبات جديدة</span>
          <span className="text-lg sm:text-xl font-bold text-primary dark:text-primary mt-0.5 block">
            {stats.countNew}
          </span>
        </div>

        <div
          onClick={() => setStatusFilter("IN_PROGRESS")}
          className={`p-3 rounded-xl border cursor-pointer transition-all ${
            statusFilter === "IN_PROGRESS"
              ? "bg-warning/10 border-warning dark:bg-warning/15 dark:border-warning shadow-xs"
              : "bg-card border-border dark:border-border hover:border-border"
          }`}
        >
          <span className="text-[11px] font-medium text-warning dark:text-warning block">قيد التنفيذ</span>
          <span className="text-lg sm:text-xl font-bold text-warning dark:text-warning mt-0.5 block">
            {stats.inProgress}
          </span>
        </div>

        <div
          onClick={() => setStatusFilter("COMPLETED")}
          className={`p-3 rounded-xl border cursor-pointer transition-all ${
            statusFilter === "COMPLETED"
              ? "bg-success/10 border-success dark:bg-success/15 dark:border-success shadow-xs"
              : "bg-card border-border dark:border-border hover:border-border"
          }`}
        >
          <span className="text-[11px] font-medium text-success dark:text-success block">مكتملة</span>
          <span className="text-lg sm:text-xl font-bold text-success dark:text-success mt-0.5 block">
            {stats.completed}
          </span>
        </div>

        <div
          onClick={() => setPaymentFilter(paymentFilter === "UNPAID" ? "ALL" : "UNPAID")}
          className={`p-3 rounded-xl border cursor-pointer transition-all ${
            paymentFilter === "UNPAID"
              ? "bg-destructive/10 border-destructive dark:bg-destructive/15 dark:border-destructive shadow-xs"
              : "bg-card border-border dark:border-border hover:border-border"
          }`}
        >
          <span className="text-[11px] font-medium text-destructive dark:text-destructive block">بانتظار التحصيل</span>
          <span className="text-lg sm:text-xl font-bold text-destructive dark:text-destructive mt-0.5 block">
            {stats.unpaidCount} طلب
          </span>
        </div>
      </div>

      {/* Search Bar & Filters */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-card p-3 rounded-xl border border-border dark:border-border shadow-xs">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-muted-foreground absolute right-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="بحث برقم الطلب، الفاتورة، العميل، الهاتف، الخدمة، أو المسؤول..."
            className="w-full pe-9 ps-3 py-2 text-xs sm:text-sm rounded-xl border border-border dark:border-border bg-muted dark:bg-muted text-foreground dark:text-muted-foreground outline-hidden focus:ring-2 focus:ring-primary-500"
          />
          {searchQuery && (
            <button onClick={() => setSearchQuery("")} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Status Tabs Filter */}
        <div className="flex items-center gap-1 overflow-x-auto pb-1 sm:pb-0 scrollbar-none">
          {[
            { id: "ALL", label: "الكل" },
            { id: "NEW", label: "جديد" },
            { id: "IN_PROGRESS", label: "قيد التنفيذ" },
            { id: "COMPLETED", label: "مكتمل" },
            { id: "CANCELLED", label: "ملغي" }
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-xl whitespace-nowrap transition-all ${
                statusFilter === tab.id
                  ? "bg-primary-600 text-white shadow-xs"
                  : "bg-muted text-muted-foreground hover:bg-muted"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Orders List */}
      {filteredOrders.length === 0 ? (
        <div className="bg-card rounded-xl border border-border dark:border-border p-8 sm:p-12 text-center space-y-3">
          <FileText className="w-12 h-12 text-muted-foreground dark:text-foreground mx-auto" />
          <h3 className="text-base font-bold text-foreground dark:text-muted-foreground">
            {orders.length === 0 ? "لا توجد طلبات خدمات بعد" : "لا توجد نتائج مطابقة للبحث"}
          </h3>
          <p className="text-xs text-muted-foreground max-w-md mx-auto">
            {orders.length === 0
              ? "يمكنك البدء بإنشاء أول طلب خدمة يدوي، أو نسخ رابط صفحة الطلبات لمشاركتها مع عملائك عبر منصات التواصل."
              : "جرّب تغيير كلمات البحث أو إعادة ضبط فلتر الحالات للوصول إلى طلبات أخرى."}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredOrders.map((o) => {
            const shortId = o.id ? `#${o.id.slice(-6).toUpperCase()}` : "";
            const statusConfig = STATUS_MAP[o.status] || STATUS_MAP.NEW;
            const payStatusConfig = PAYMENT_STATUS_MAP[o.payment?.paymentStatus] || PAYMENT_STATUS_MAP.UNPAID;
            const files = o.files || o.referenceFiles || [];

            const audioCount = files.filter(
              (f: any) => f.type === "audio" || /\.(mp3|wav|ogg|m4a|aac)$/i.test(f.url)
            ).length;
            const videoCount = files.filter(
              (f: any) => f.type === "video" || /\.(mp4|mov|webm|avi|mkv)$/i.test(f.url)
            ).length;
            const imageCount = files.filter(
              (f: any) => f.type === "image" || /\.(jpg|jpeg|png|gif|webp)$/i.test(f.url)
            ).length;

            return (
              <div
                key={o.id}
                onClick={() => navigate(`/admin/service-orders/${o.id}`)}
                className="bg-card rounded-xl border border-border dark:border-border p-4 hover:border-primary-300 dark:hover:border-primary-700 shadow-xs hover:shadow-md transition-all cursor-pointer space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  {/* Left Info */}
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div className="w-10 h-10 rounded-xl bg-primary-50 dark:bg-primary-950/40 text-primary-600 flex items-center justify-center text-lg font-bold shrink-0">
                      {o.service?.icon || "📋"}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <span className="text-xs font-mono font-bold text-muted-foreground/80">
                          {shortId}
                        </span>
                        <span className="font-bold text-foreground text-sm">
                          {o.customerName}
                        </span>
                        <span className="text-xs text-muted-foreground" dir="ltr">
                          {o.phone}
                        </span>

                        {/* Status Badge */}
                        <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${statusConfig.color}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${statusConfig.badge}`}></span>
                          {statusConfig.label}
                        </span>

                        {/* Payment Status Badge */}
                        <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${payStatusConfig.color}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${payStatusConfig.badge}`}></span>
                          {payStatusConfig.label}
                        </span>
                      </div>

                      <div className="text-xs text-muted-foreground flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-primary-700 dark:text-primary-400">
                          {o.service?.name || "خدمة"}
                        </span>
                        {o.payment?.totalAmount > 0 && (
                          <span className="font-bold text-foreground dark:text-muted-foreground">
                            • {o.payment.totalAmount} ج.م
                            {o.payment.paidAmount > 0 && (
                              <span className="text-success dark:text-success font-normal me-1">
                                (مدفوع: {o.payment.paidAmount} ج.م)
                              </span>
                            )}
                          </span>
                        )}
                        {o.description && (
                          <span className="text-muted-foreground line-clamp-1">
                            - {o.description}
                          </span>
                        )}
                      </div>

                      {/* Meta Badges */}
                      <div className="flex items-center gap-2 mt-2 text-[11px] text-muted-foreground flex-wrap">
                        <span>{new Date(o.createdAt).toLocaleDateString("ar-EG")}</span>
                        {audioCount > 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-primary/10 text-primary dark:bg-primary/15 rounded-md font-medium">
                            <Music className="w-3 h-3" />
                            {audioCount} صوت
                          </span>
                        )}
                        {videoCount > 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-destructive/10 text-destructive dark:bg-destructive/15 rounded-md font-medium">
                            <Video className="w-3 h-3" />
                            {videoCount} فيديو
                          </span>
                        )}
                        {imageCount > 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-primary/10 text-primary dark:bg-primary/15 rounded-md font-medium">
                            {imageCount} صور
                          </span>
                        )}
                        {o.assignedTo && (
                          <span className="inline-flex items-center gap-1 text-muted-foreground font-medium">
                            <UserCheck className="w-3 h-3 text-primary-600" />
                            المسؤول: {o.assignedTo}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right Actions */}
                  <div
                    className="flex items-center gap-2 shrink-0 self-end sm:self-center"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={(e) => openWhatsAppChat(o, e)}
                      title="محادثة واتساب سريعة"
                      className="flex items-center gap-1 px-2.5 py-1.5 bg-success/10 text-success hover:bg-success/20 dark:bg-success/15 rounded-xl text-xs font-semibold"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>واتساب</span>
                    </button>

                    <select
                      className="border rounded-xl px-2.5 py-1 text-xs font-medium dark:bg-muted dark:border-border min-h-[36px]"
                      value={o.status}
                      onChange={(e) => updateStatus(o.id, e.target.value, e)}
                    >
                      {Object.entries(STATUS_MAP).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v.label}
                        </option>
                      ))}
                    </select>

                    <Link
                      to={`/admin/service-orders/${o.id}`}
                      className="flex items-center gap-1 px-3 py-1.5 bg-muted hover:bg-muted dark:bg-muted text-foreground dark:text-muted-foreground rounded-xl text-xs font-semibold"
                      title="عرض تفاصيل الطلب الكاملة"
                    >
                      <span>تفاصيل</span>
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </Link>

                    <button
                      type="button"
                      onClick={(e) => deleteOrder(o.id, e)}
                      className="p-2 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-xl"
                      title="حذف الطلب"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Order Modal */}
      {showCreateModal && (
        <div
          className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-3 sm:p-4 overflow-y-auto"
          onClick={() => setShowCreateModal(false)}
        >
          <div
            className="bg-card rounded-xl p-4 sm:p-6 w-full max-w-2xl shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto my-auto"
            onClick={(e) => e.stopPropagation()}
            dir="rtl"
          >
            <div className="flex items-center justify-between pb-3 border-b border-border dark:border-border">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-primary-100 dark:bg-primary-950 text-primary-600 flex items-center justify-center">
                  <Plus className="w-4 h-4" />
                </div>
                <h2 className="text-base sm:text-lg font-bold text-foreground">
                  تسجيل طلب خدمة جديد يدويًا
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1.5 text-muted-foreground hover:text-foreground rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateOrder} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">
                  اختر الخدمة <span className="text-destructive">*</span>
                </label>
                <select
                  required
                  value={createForm.serviceId}
                  onChange={(e) => {
                    const sel = services.find((s) => s.id === e.target.value);
                    setCreateForm({
                      ...createForm,
                      serviceId: e.target.value,
                      totalAmount: sel?.price ? String(sel.price) : createForm.totalAmount
                    });
                  }}
                  className="w-full p-2.5 text-xs sm:text-sm rounded-xl border border-border dark:border-border bg-muted dark:bg-muted"
                >
                  <option value="">-- اختر الخدمة المطلوبة --</option>
                  {services.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.icon || "📋"} {s.name} {s.price ? `(${s.price} ج.م)` : ""}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">
                    اسم العميل <span className="text-destructive">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="الاسم الكامل للعميل"
                    value={createForm.customerName}
                    onChange={(e) => setCreateForm({ ...createForm, customerName: e.target.value })}
                    className="w-full p-2.5 text-xs sm:text-sm rounded-xl border border-border dark:border-border bg-muted dark:bg-muted"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">
                    رقم الهاتف (واتساب) <span className="text-destructive">*</span>
                  </label>
                  <input
                    type="tel"
                    required
                    placeholder="مثال: 01012345678"
                    value={createForm.phone}
                    onChange={(e) => setCreateForm({ ...createForm, phone: e.target.value })}
                    className="w-full p-2.5 text-xs sm:text-sm rounded-xl border border-border dark:border-border bg-muted dark:bg-muted"
                    dir="ltr"
                  />
                </div>
              </div>

              {/* Financial Inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-xl bg-muted dark:bg-muted border border-border dark:border-border">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-foreground">السعر المتفق عليه (ج.م):</label>
                  <input
                    type="number"
                    placeholder="مثال: 1500"
                    value={createForm.totalAmount}
                    onChange={(e) => setCreateForm({ ...createForm, totalAmount: e.target.value })}
                    className="w-full p-2 text-xs rounded-lg border border-border dark:border-border bg-card"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-foreground">المدفوع الآن (العربون):</label>
                  <input
                    type="number"
                    placeholder="مثال: 500"
                    value={createForm.paidAmount}
                    onChange={(e) => setCreateForm({ ...createForm, paidAmount: e.target.value })}
                    className="w-full p-2 text-xs rounded-lg border border-border dark:border-border bg-card"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-foreground">طريقة التحصيل:</label>
                  <select
                    value={createForm.paymentMethod}
                    onChange={(e) => setCreateForm({ ...createForm, paymentMethod: e.target.value })}
                    className="w-full p-2 text-xs rounded-lg border border-border dark:border-border bg-card"
                  >
                    <option value="VODAFONE_CASH">فودافون كاش / محافظ</option>
                    <option value="INSTAPAY">إنستاباي (InstaPay)</option>
                    <option value="CASH">نقداً (كاش)</option>
                    <option value="BANK_TRANSFER">تحويل بنكي</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">
                  تفاصيل ومتطلبات الطلب
                </label>
                <textarea
                  rows={2}
                  placeholder="وصف تفاصيل الخدمة المتفق عليها، الشروط الخاصة..."
                  value={createForm.description}
                  onChange={(e) => setCreateForm({ ...createForm, description: e.target.value })}
                  className="w-full p-2.5 text-xs sm:text-sm rounded-xl border border-border dark:border-border bg-muted dark:bg-muted"
                />
              </div>

              {/* Media upload */}
              <div className="pt-2 border-t border-border dark:border-border">
                <MediaUploadZone
                  files={createFiles}
                  onChange={setCreateFiles}
                  label="رفع مرفقات الطلب (موسيقى، فيديوهات، صور، ملفات)"
                  helperText="يمكنك رفع المراجع الموسيقية أو الفيديوهات أو ملفات التصميم المرتبطة بالطلب."
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-border dark:border-border">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">
                    ملاحظات داخلية (خاصة بالإدارة)
                  </label>
                  <input
                    type="text"
                    placeholder="ملاحظات لا يراها العميل"
                    value={createForm.notes}
                    onChange={(e) => setCreateForm({ ...createForm, notes: e.target.value })}
                    className="w-full p-2.5 text-xs rounded-xl border border-border dark:border-border bg-muted dark:bg-muted"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">
                    الموظف أو المنفّذ المسؤول
                  </label>
                  <select
                    value={createForm.assignedTo}
                    onChange={(e) => setCreateForm({ ...createForm, assignedTo: e.target.value })}
                    className="w-full p-2.5 text-xs rounded-xl border border-border dark:border-border bg-muted dark:bg-muted"
                  >
                    <option value="">-- اختيار مسؤول (أو اتركه للتكليف التلقائي) --</option>
                    {teamMembers.map((m) => (
                      <option key={m.id} value={m.name}>
                        {m.name} ({m.role})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Modal Actions */}
              <div className="flex justify-end gap-2 pt-3 border-t border-border dark:border-border">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 text-xs font-semibold rounded-xl text-muted-foreground hover:bg-muted"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="flex items-center gap-1.5 px-5 py-2 bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl shadow-xs"
                >
                  {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                  <span>حفظ وإنشاء الطلب</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
