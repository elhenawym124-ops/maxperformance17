import React, { useState, useEffect, useMemo, useCallback } from "react";
import { toast } from "sonner";
import {
  GripVertical,
  ChevronUp,
  ChevronDown,
  Eye,
  EyeOff,
  Lock,
  RotateCcw,
  Save,
  Sparkles,
  BarChart3,
  MessageSquare,
  Archive,
  ShoppingBag,
  Users,
  FileText,
  Box,
  TrendingUp,
  Megaphone,
  Store,
  Grid3x3,
  Bell,
  Building,
  Cog,
  Shield,
  Loader2,
  GraduationCap,
  Sliders,
  Truck,
  Package,
  Landmark,
  Tag,
  Briefcase,
  CheckCircle2,
  Calculator,
  Share2,
  Search,
  X,
  Pencil,
  Stethoscope,
  Coffee,
  Factory,
  FlaskConical,
  Radiation,
  Calendar,
  Layers,
} from "lucide-react";
import { apiClient } from "../../services/apiClient";
import { useSidebarSettings } from "../../contexts/SidebarSettingsContext";
import { EducationSettingsTab } from "../admin/education-management";
import { SidebarLayoutPicker } from "./sidebar-settings/SidebarLayoutPicker";

export interface SidebarConfigItem {
  key: string;
  defaultLabelAr: string;
  defaultLabelEn: string;
  labelAr: string;
  labelEn: string;
  order: number;
  visible: boolean;
  locked: boolean;
  iconName: string;
}

const DEFAULT_SIDEBAR_ITEMS: SidebarConfigItem[] = [
  { key: "dashboard", defaultLabelAr: "لوحة التحكم", defaultLabelEn: "Dashboard", labelAr: "لوحة التحكم", labelEn: "Dashboard", order: 0, visible: true, locked: true, iconName: "BarChart3" },
  { key: "inbox", defaultLabelAr: "صندوق المحادثات", defaultLabelEn: "Inbox", labelAr: "صندوق المحادثات", labelEn: "Inbox", order: 1, visible: true, locked: false, iconName: "MessageSquare" },
  { key: "ai-operator", defaultLabelAr: "الذكاء الاصطناعي والإيجنت", defaultLabelEn: "AI Operator", labelAr: "الذكاء الاصطناعي والإيجنت", labelEn: "AI Operator", order: 2, visible: true, locked: false, iconName: "Sparkles" },
  { key: "facebook", defaultLabelAr: "فيسبوك", defaultLabelEn: "Facebook", labelAr: "فيسبوك", labelEn: "Facebook", order: 3, visible: true, locked: false, iconName: "Share2" },
  { key: "instagram", defaultLabelAr: "إنستغرام", defaultLabelEn: "Instagram", labelAr: "إنستغرام", labelEn: "Instagram", order: 4, visible: true, locked: false, iconName: "Share2" },
  { key: "whatsapp", defaultLabelAr: "واتساب", defaultLabelEn: "WhatsApp", labelAr: "واتساب", labelEn: "WhatsApp", order: 5, visible: true, locked: false, iconName: "MessageSquare" },
  { key: "telegram", defaultLabelAr: "تليجرام", defaultLabelEn: "Telegram", labelAr: "تليجرام", labelEn: "Telegram", order: 6, visible: true, locked: false, iconName: "MessageSquare" },
  { key: "orders", defaultLabelAr: "الطلبات", defaultLabelEn: "Orders", labelAr: "الطلبات", labelEn: "Orders", order: 7, visible: true, locked: false, iconName: "Archive" },
  { key: "internal-courier-fleet", defaultLabelAr: "أسطول المناديب", defaultLabelEn: "Internal Courier Fleet", labelAr: "أسطول المناديب", labelEn: "Internal Courier Fleet", order: 8, visible: true, locked: false, iconName: "Truck" },
  { key: "shipping-ops", defaultLabelAr: "عمليات الشحن", defaultLabelEn: "Shipping", labelAr: "عمليات الشحن", labelEn: "Shipping", order: 9, visible: true, locked: false, iconName: "Package" },
  { key: "analytics", defaultLabelAr: "التحليلات والتقارير", defaultLabelEn: "Analytics", labelAr: "التحليلات والتقارير", labelEn: "Analytics", order: 10, visible: true, locked: false, iconName: "TrendingUp" },
  { key: "products", defaultLabelAr: "المنتجات", defaultLabelEn: "Products", labelAr: "المنتجات", labelEn: "Products", order: 11, visible: true, locked: false, iconName: "ShoppingBag" },
  { key: "inventory", defaultLabelAr: "المخزون", defaultLabelEn: "Inventory", labelAr: "المخزون", labelEn: "Inventory", order: 12, visible: true, locked: false, iconName: "Box" },
  { key: "blog", defaultLabelAr: "المدونة والـ SEO", defaultLabelEn: "Blog & SEO", labelAr: "المدونة والـ SEO", labelEn: "Blog & SEO", order: 13, visible: true, locked: false, iconName: "FileText" },
  { key: "storefront", defaultLabelAr: "المتجر والتصميم", defaultLabelEn: "Storefront", labelAr: "المتجر والتصميم", labelEn: "Storefront", order: 14, visible: true, locked: false, iconName: "Store" },
  { key: "marketing", defaultLabelAr: "التسويق والإعلانات", defaultLabelEn: "Marketing", labelAr: "التسويق والإعلانات", labelEn: "Marketing", order: 15, visible: true, locked: false, iconName: "Megaphone" },
  { key: "competitors", defaultLabelAr: "تحليل المنافسين", defaultLabelEn: "Competitors", labelAr: "تحليل المنافسين", labelEn: "Competitors", order: 16, visible: true, locked: false, iconName: "TrendingUp" },
  { key: "customers", defaultLabelAr: "العملاء", defaultLabelEn: "Customers", labelAr: "العملاء", labelEn: "Customers", order: 17, visible: true, locked: false, iconName: "Users" },
  { key: "procurement", defaultLabelAr: "المشتريات", defaultLabelEn: "Procurement", labelAr: "المشتريات", labelEn: "Procurement", order: 18, visible: true, locked: false, iconName: "FileText" },
  { key: "treasury-expenses", defaultLabelAr: "الخزينة والنفقات", defaultLabelEn: "Treasury & Expenses", labelAr: "الخزينة والنفقات", labelEn: "Treasury & Expenses", order: 19, visible: true, locked: false, iconName: "Landmark" },
  { key: "wholesale", defaultLabelAr: "البيع بالجملة", defaultLabelEn: "Wholesale", labelAr: "البيع بالجملة", labelEn: "Wholesale", order: 20, visible: true, locked: false, iconName: "Tag" },
  { key: "affiliate", defaultLabelAr: "التسويق بالعمولة", defaultLabelEn: "Affiliate", labelAr: "التسويق بالعمولة", labelEn: "Affiliate", order: 21, visible: true, locked: false, iconName: "Share2" },
  { key: "hr", defaultLabelAr: "الموارد البشرية", defaultLabelEn: "Human Resources", labelAr: "الموارد البشرية", labelEn: "Human Resources", order: 22, visible: true, locked: false, iconName: "Briefcase" },
  { key: "accounting", defaultLabelAr: "المحاسبة", defaultLabelEn: "Accounting", labelAr: "المحاسبة", labelEn: "Accounting", order: 23, visible: true, locked: false, iconName: "Calculator" },
  { key: "tasks", defaultLabelAr: "المهام والمشاريع", defaultLabelEn: "Tasks & Projects", labelAr: "المهام والمشاريع", labelEn: "Tasks & Projects", order: 24, visible: true, locked: false, iconName: "CheckCircle2" },
  { key: "education", defaultLabelAr: "النظام التعليمي", defaultLabelEn: "Education System", labelAr: "النظام التعليمي", labelEn: "Education System", order: 25, visible: true, locked: false, iconName: "GraduationCap" },
  { key: "academy", defaultLabelAr: "الأكاديمية والكورسات", defaultLabelEn: "Academy", labelAr: "الأكاديمية والكورسات", labelEn: "Academy", order: 26, visible: true, locked: false, iconName: "GraduationCap" },
  { key: "dental-lab", defaultLabelAr: "معمل الأسنان", defaultLabelEn: "Dental Lab", labelAr: "معمل الأسنان", labelEn: "Dental Lab", order: 27, visible: true, locked: false, iconName: "Stethoscope" },
  { key: "medical-center", defaultLabelAr: "المركز الطبي والعيادات", defaultLabelEn: "Medical Center", labelAr: "المركز الطبي والعيادات", labelEn: "Medical Center", order: 28, visible: true, locked: false, iconName: "Stethoscope" },
  { key: "lab", defaultLabelAr: "معمل التحاليل", defaultLabelEn: "Medical Lab", labelAr: "معمل التحاليل", labelEn: "Medical Lab", order: 29, visible: true, locked: false, iconName: "FlaskConical" },
  { key: "radiology", defaultLabelAr: "مركز الأشعة", defaultLabelEn: "Radiology Center", labelAr: "مركز الأشعة", labelEn: "Radiology Center", order: 30, visible: true, locked: false, iconName: "Radiation" },
  { key: "cafe", defaultLabelAr: "المطاعم والكافيهات", defaultLabelEn: "Cafe & Restaurant", labelAr: "المطاعم والكافيهات", labelEn: "Cafe & Restaurant", order: 31, visible: true, locked: false, iconName: "Coffee" },
  { key: "manufacturing", defaultLabelAr: "التصنيع والإنتاج", defaultLabelEn: "Manufacturing", labelAr: "التصنيع والإنتاج", labelEn: "Manufacturing", order: 32, visible: true, locked: false, iconName: "Factory" },
  { key: "hotel", defaultLabelAr: "إدارة الفنادق", defaultLabelEn: "Hotel Management", labelAr: "إدارة الفنادق", labelEn: "Hotel Management", order: 33, visible: true, locked: false, iconName: "Building" },
  { key: "appointments", defaultLabelAr: "المواعيد والحجوزات", defaultLabelEn: "Appointments", labelAr: "المواعيد والحجوزات", labelEn: "Appointments", order: 34, visible: true, locked: false, iconName: "Calendar" },
  { key: "forms", defaultLabelAr: "النماذج والاستبيانات", defaultLabelEn: "Forms", labelAr: "النماذج والاستبيانات", labelEn: "Forms", order: 35, visible: true, locked: false, iconName: "Layers" },
  { key: "marketplace", defaultLabelAr: "متجر التطبيقات", defaultLabelEn: "App Marketplace", labelAr: "متجر التطبيقات", labelEn: "App Marketplace", order: 36, visible: true, locked: false, iconName: "Grid3x3" },
  { key: "notifications", defaultLabelAr: "الإشعارات", defaultLabelEn: "Notifications", labelAr: "الإشعارات", labelEn: "Notifications", order: 37, visible: true, locked: false, iconName: "Bell" },
  { key: "company", defaultLabelAr: "إدارة الشركة", defaultLabelEn: "Company Management", labelAr: "إدارة الشركة", labelEn: "Company Management", order: 38, visible: true, locked: false, iconName: "Building" },
  { key: "settings", defaultLabelAr: "الإعدادات", defaultLabelEn: "Settings", labelAr: "الإعدادات", labelEn: "Settings", order: 39, visible: true, locked: true, iconName: "Cog" },
];

const renderItemIcon = (iconName: string) => {
  switch (iconName) {
    case "BarChart3":
      return <BarChart3 className="w-4 h-4" />;
    case "MessageSquare":
      return <MessageSquare className="w-4 h-4" />;
    case "Sparkles":
      return <Sparkles className="w-4 h-4" />;
    case "Share2":
      return <Share2 className="w-4 h-4" />;
    case "Archive":
      return <Archive className="w-4 h-4" />;
    case "Truck":
      return <Truck className="w-4 h-4" />;
    case "Package":
      return <Package className="w-4 h-4" />;
    case "ShoppingBag":
      return <ShoppingBag className="w-4 h-4" />;
    case "Users":
      return <Users className="w-4 h-4" />;
    case "FileText":
      return <FileText className="w-4 h-4" />;
    case "Box":
      return <Box className="w-4 h-4" />;
    case "TrendingUp":
      return <TrendingUp className="w-4 h-4" />;
    case "Megaphone":
      return <Megaphone className="w-4 h-4" />;
    case "Store":
      return <Store className="w-4 h-4" />;
    case "Landmark":
      return <Landmark className="w-4 h-4" />;
    case "Tag":
      return <Tag className="w-4 h-4" />;
    case "Briefcase":
      return <Briefcase className="w-4 h-4" />;
    case "Calculator":
      return <Calculator className="w-4 h-4" />;
    case "CheckCircle2":
      return <CheckCircle2 className="w-4 h-4" />;
    case "GraduationCap":
      return <GraduationCap className="w-4 h-4" />;
    case "Stethoscope":
      return <Stethoscope className="w-4 h-4" />;
    case "FlaskConical":
      return <FlaskConical className="w-4 h-4" />;
    case "Radiation":
      return <Radiation className="w-4 h-4" />;
    case "Coffee":
      return <Coffee className="w-4 h-4" />;
    case "Factory":
      return <Factory className="w-4 h-4" />;
    case "Calendar":
      return <Calendar className="w-4 h-4" />;
    case "Layers":
      return <Layers className="w-4 h-4" />;
    case "Grid3x3":
      return <Grid3x3 className="w-4 h-4" />;
    case "Bell":
      return <Bell className="w-4 h-4" />;
    case "Building":
      return <Building className="w-4 h-4" />;
    case "Cog":
      return <Cog className="w-4 h-4" />;
    default:
      return <Grid3x3 className="w-4 h-4" />;
  }
};

interface SidebarSettingsProps {
  isEmbedded?: boolean;
}

const SidebarSettings: React.FC<SidebarSettingsProps> = ({ isEmbedded = false }) => {
  const { refreshSettings, userLayout, setUserLayout } = useSidebarSettings();
  const [items, setItems] = useState<SidebarConfigItem[]>(DEFAULT_SIDEBAR_ITEMS);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [previewLang, setPreviewLang] = useState<"ar" | "en">("ar");
  const [activeSubTab, setActiveSubTab] = useState<"general" | "education">("general");
  const [searchQuery, setSearchQuery] = useState("");
  const [visibilityFilter, setVisibilityFilter] = useState<"all" | "visible" | "hidden">("all");
  const [expandedEditKey, setExpandedEditKey] = useState<string | null>(null);

  const loadSidebarSettings = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await apiClient.get<any>("/settings/sidebar");
      let savedList: any[] = [];
      if (res.data?.success && res.data?.data) {
        const raw = res.data.data.settings !== undefined ? res.data.data.settings : res.data.data;
        if (Array.isArray(raw)) {
          savedList = raw;
        } else if (raw && typeof raw === "object" && Array.isArray(raw.items)) {
          savedList = raw.items;
        }
      }

      if (savedList && savedList.length > 0) {
        const savedMap = new Map<string, any>();
        savedList.forEach((s) => {
          if (s && s.key) savedMap.set(String(s.key).trim().toLowerCase(), s);
        });

        const merged = DEFAULT_SIDEBAR_ITEMS.map((item, idx) => {
          const saved = savedMap.get(item.key.toLowerCase());
          if (!saved) return { ...item, order: savedList.length + idx };
          return {
            ...item,
            order: typeof saved.order === "number" ? saved.order : idx,
            visible: item.locked ? true : saved.visible !== false,
            labelAr:
              saved.labelAr !== undefined && saved.labelAr !== null
                ? saved.labelAr
                : item.defaultLabelAr,
            labelEn:
              saved.labelEn !== undefined && saved.labelEn !== null
                ? saved.labelEn
                : item.defaultLabelEn,
          };
        })
          .sort((a, b) => a.order - b.order)
          .map((item, idx) => ({ ...item, order: idx }));

        setItems(merged);
      } else {
        setItems(DEFAULT_SIDEBAR_ITEMS);
      }
    } catch (error) {
      console.warn("Could not load sidebar settings:", error);
      setItems(DEFAULT_SIDEBAR_ITEMS);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSidebarSettings();
  }, [loadSidebarSettings]);

  const moveItemByKey = (key: string, direction: "up" | "down") => {
    setItems((prev) => {
      const index = prev.findIndex((i) => i.key === key);
      if (index === -1) return prev;
      const targetIndex = direction === "up" ? index - 1 : index + 1;
      if (targetIndex < 0 || targetIndex >= prev.length) return prev;
      const next = [...prev];
      const temp = next[index]!;
      next[index] = next[targetIndex]!;
      next[targetIndex] = temp;
      return next.map((item, idx) => ({ ...item, order: idx }));
    });
  };

  const handleDragStart = (index: number) => {
    setDraggedIndex(index);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDrop = (targetIndex: number) => {
    if (draggedIndex === null || draggedIndex === targetIndex) {
      setDraggedIndex(null);
      return;
    }

    setItems((prev) => {
      const next = [...prev];
      const [dragged] = next.splice(draggedIndex, 1);
      if (dragged) {
        next.splice(targetIndex, 0, dragged);
      }
      return next.map((item, idx) => ({ ...item, order: idx }));
    });
    setDraggedIndex(null);
  };

  const toggleVisibility = (key: string) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.key === key) {
          if (item.locked) return item;
          return { ...item, visible: !item.visible };
        }
        return item;
      }),
    );
  };

  const handleRename = (key: string, field: "labelAr" | "labelEn", value: string) => {
    if (value.length > 60) return;
    setItems((prev) =>
      prev.map((item) => (item.key === key ? { ...item, [field]: value } : item)),
    );
  };

  const resetItemLabel = (key: string) => {
    setItems((prev) =>
      prev.map((item) =>
        item.key === key
          ? { ...item, labelAr: item.defaultLabelAr, labelEn: item.defaultLabelEn }
          : item,
      ),
    );
  };

  const resetAllToDefault = () => {
    setItems(DEFAULT_SIDEBAR_ITEMS);
    setExpandedEditKey(null);
    toast.success("تمت استعادة الإعدادات الافتراضية للقائمة");
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const payload = items.map((item, idx) => ({
        key: item.key,
        order: idx,
        visible: item.locked ? true : item.visible,
        ...(item.labelAr ? { labelAr: item.labelAr.trim() } : {}),
        ...(item.labelEn ? { labelEn: item.labelEn.trim() } : {}),
      }));

      const res = await apiClient.put<any>("/settings/sidebar", payload);
      if (res.data?.success) {
        toast.success("تم حفظ إعدادات القائمة الجانبية بنجاح");
        if (refreshSettings) {
          refreshSettings();
        }
      } else {
        toast.error(res.data?.message || "فشل حفظ إعدادات القائمة الجانبية");
      }
    } catch (err: any) {
      toast.error(
        err.response?.data?.message || "حدث خطأ أثناء حفظ إعدادات القائمة الجانبية",
      );
    } finally {
      setIsSaving(false);
    }
  };

  const visibleItemsCount = useMemo(() => items.filter((i) => i.visible).length, [items]);
  const hiddenItemsCount = items.length - visibleItemsCount;

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (visibilityFilter === "visible" && !item.visible) return false;
      if (visibilityFilter === "hidden" && item.visible) return false;
      if (!q) return true;
      return (
        item.key.toLowerCase().includes(q) ||
        item.labelAr.toLowerCase().includes(q) ||
        item.labelEn.toLowerCase().includes(q) ||
        item.defaultLabelAr.toLowerCase().includes(q) ||
        item.defaultLabelEn.toLowerCase().includes(q)
      );
    });
  }, [items, searchQuery, visibilityFilter]);

  const isFiltered = searchQuery.trim().length > 0 || visibilityFilter !== "all";

  return (
    <div
      className={isEmbedded ? "p-4 sm:p-6 space-y-5" : "max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-5 space-y-5"}
      dir="rtl"
    >
      {/* Executive Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between pb-4 border-b border-border/70 gap-3">
        <div>
          <h2 className="text-lg sm:text-xl font-bold text-foreground flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-primary shrink-0" />
            <span>إعدادات القائمة الجانبية</span>
          </h2>
          <p className="mt-0.5 text-xs sm:text-sm text-muted-foreground">
            رتّب العناصر، تحكم بالظهور، وعدّل الأسماء في قائمة واحدة مع معاينة فورية
          </p>
        </div>

        {activeSubTab === "general" && (
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={resetAllToDefault}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-foreground bg-card border border-border/70 rounded-lg hover:bg-muted transition-colors active:scale-[0.98] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>استعادة الافتراضي</span>
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-primary-foreground bg-primary hover:bg-primary/90 rounded-lg transition-colors shadow-xs disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.98] cursor-pointer"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>جاري الحفظ...</span>
                </>
              ) : (
                <>
                  <Save className="w-3.5 h-3.5" />
                  <span>حفظ التغييرات</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {/* Unified Sidebar Layout Picker */}
      <SidebarLayoutPicker userLayout={userLayout} onSelectLayout={setUserLayout} />

      {/* Sub-tabs: General vs Education Sections */}
      <div className="flex items-center gap-1 border-b border-border/70 overflow-x-auto scrollbar-none">
        <button
          type="button"
          onClick={() => setActiveSubTab("general")}
          className={`pb-2.5 px-3 text-xs sm:text-sm font-semibold border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
            activeSubTab === "general"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          <Sliders className="w-4 h-4" />
          <span>عناصر القائمة الرئيسية</span>
          <span className="px-1.5 py-0.5 text-[10px] font-mono tabular-nums rounded-full bg-muted text-muted-foreground">
            {visibleItemsCount}/{items.length}
          </span>
        </button>
        <button
          type="button"
          onClick={() => setActiveSubTab("education")}
          className={`pb-2.5 px-3 text-xs sm:text-sm font-semibold border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
            activeSubTab === "education"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          <GraduationCap className="w-4 h-4" />
          <span>سكاشن النظام التعليمي</span>
        </button>
      </div>

      {activeSubTab === "education" ? (
        <div>
          <EducationSettingsTab />
        </div>
      ) : isLoading ? (
        <div className="flex flex-col items-center justify-center py-16 gap-2.5">
          <Loader2 className="w-7 h-7 text-primary animate-spin" />
          <p className="text-xs text-muted-foreground">جاري تحميل إعدادات القائمة الجانبية...</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Unified Control List (Order + Visibility + Inline Rename in ONE row) */}
          <div className="lg:col-span-8 space-y-3">
            {/* Search & Filter Toolbar */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-muted-foreground absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="ابحث باسم القسم أو المفتاح..."
                  aria-label="بحث في عناصر القائمة"
                  className="w-full h-9 ps-9 pe-8 text-xs sm:text-sm rounded-lg border border-border/70 bg-background text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label="مسح البحث"
                    className="absolute end-2 top-1/2 -translate-y-1/2 p-1 rounded text-muted-foreground hover:text-foreground"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1 rounded-lg border border-border/70 bg-muted/40 p-1 shrink-0">
                {(
                  [
                    { id: "all", label: `الكل (${items.length})` },
                    { id: "visible", label: `ظاهر (${visibleItemsCount})` },
                    { id: "hidden", label: `مخفي (${hiddenItemsCount})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setVisibilityFilter(tab.id)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      visibilityFilter === tab.id
                        ? "bg-card text-foreground shadow-2xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Unified Item Rows */}
            <div className="rounded-xl border border-border/70 bg-card divide-y divide-border/60 overflow-hidden shadow-xs">
              {filteredItems.length === 0 ? (
                <div className="py-12 text-center space-y-2">
                  <p className="text-sm text-muted-foreground">لا توجد عناصر مطابقة للتصفية</p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery("");
                      setVisibilityFilter("all");
                    }}
                    className="text-xs font-semibold text-primary hover:underline"
                  >
                    عرض كل العناصر
                  </button>
                </div>
              ) : (
                filteredItems.map((item) => {
                  const actualIndex = items.findIndex((x) => x.key === item.key);
                  const isEditing = expandedEditKey === item.key;
                  const isRenamed =
                    item.labelAr !== item.defaultLabelAr ||
                    item.labelEn !== item.defaultLabelEn;

                  return (
                    <div
                      key={item.key}
                      draggable={!isFiltered}
                      onDragStart={() => !isFiltered && handleDragStart(actualIndex)}
                      onDragOver={handleDragOver}
                      onDrop={() => !isFiltered && handleDrop(actualIndex)}
                      className={`transition-colors ${
                        draggedIndex === actualIndex
                          ? "bg-primary/10 opacity-70"
                          : !item.visible
                            ? "bg-muted/30"
                            : "bg-card hover:bg-muted/30"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 px-3 py-2.5">
                        {/* Start: Drag + Rank + Icon + Title */}
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <div
                            className={`text-muted-foreground shrink-0 ${
                              isFiltered
                                ? "opacity-30 cursor-not-allowed"
                                : "cursor-grab active:cursor-grabbing hover:text-foreground"
                            }`}
                            title={isFiltered ? "امسح التصفية للسحب والترتيب" : "اسحب للترتيب"}
                          >
                            <GripVertical className="w-4 h-4" />
                          </div>

                          <span className="w-6 h-6 rounded-md bg-muted text-[11px] font-mono tabular-nums font-semibold text-muted-foreground flex items-center justify-center shrink-0">
                            {actualIndex + 1}
                          </span>

                          <div
                            className={`flex size-8 items-center justify-center rounded-lg border shrink-0 ${
                              item.visible
                                ? "border-primary/20 bg-primary/10 text-primary"
                                : "border-border/70 bg-muted text-muted-foreground"
                            }`}
                          >
                            {renderItemIcon(item.iconName)}
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span
                                className={`text-sm font-semibold truncate ${
                                  item.visible
                                    ? "text-foreground"
                                    : "text-muted-foreground line-through"
                                }`}
                              >
                                {item.labelAr || item.defaultLabelAr}
                              </span>
                              {item.locked && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20">
                                  <Lock className="w-2.5 h-2.5" />
                                  محمي
                                </span>
                              )}
                              {isRenamed && (
                                <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-md bg-primary/10 text-primary">
                                  معدّل
                                </span>
                              )}
                              {item.key === "education" && (
                                <button
                                  type="button"
                                  onClick={() => setActiveSubTab("education")}
                                  className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-md bg-primary/10 text-primary border border-primary/20 hover:bg-primary/20 transition-colors cursor-pointer"
                                >
                                  <Sliders className="w-2.5 h-2.5" />
                                  تخصيص السكاشن
                                </button>
                              )}
                            </div>
                            <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                              <span className="truncate">{item.labelEn || item.defaultLabelEn}</span>
                              <span>·</span>
                              <span className="font-mono text-[10px]">{item.key}</span>
                            </div>
                          </div>
                        </div>

                        {/* End: Quick Controls (Rename + Visibility + Up/Down) */}
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => setExpandedEditKey(isEditing ? null : item.key)}
                            aria-expanded={isEditing}
                            aria-label={`تعديل اسم ${item.defaultLabelAr}`}
                            title="تعديل الاسم"
                            className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                              isEditing
                                ? "border-primary/30 bg-primary/10 text-primary"
                                : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted"
                            }`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>

                          {!item.locked && (
                            <button
                              type="button"
                              onClick={() => toggleVisibility(item.key)}
                              aria-label={item.visible ? "ظاهر" : "مخفي"}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                                item.visible
                                  ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25 hover:bg-emerald-500/20"
                                  : "bg-muted text-muted-foreground border-border/70 hover:text-foreground"
                              }`}
                            >
                              {item.visible ? (
                                <>
                                  <Eye className="w-3.5 h-3.5" />
                                  <span className="hidden sm:inline">ظاهر</span>
                                </>
                              ) : (
                                <>
                                  <EyeOff className="w-3.5 h-3.5" />
                                  <span className="hidden sm:inline">مخفي</span>
                                </>
                              )}
                            </button>
                          )}

                          <div className="flex items-center">
                            <button
                              type="button"
                              aria-label="تحريك لأعلى"
                              onClick={() => moveItemByKey(item.key, "up")}
                              disabled={actualIndex === 0}
                              className="p-1.5 rounded-md text-muted-foreground hover:text-primary hover:bg-muted disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
                            >
                              <ChevronUp className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              aria-label="تحريك لأسفل"
                              onClick={() => moveItemByKey(item.key, "down")}
                              disabled={actualIndex === items.length - 1}
                              className="p-1.5 rounded-md text-muted-foreground hover:text-primary hover:bg-muted disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
                            >
                              <ChevronDown className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Inline Rename Panel (opens right inside the row) */}
                      {isEditing && (
                        <div className="px-3 pb-3 pt-2 bg-muted/30 border-t border-border/50 space-y-2.5">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div>
                              <label className="block text-[11px] font-medium text-muted-foreground mb-1">
                                الاسم بالعربية (AR)
                              </label>
                              <input
                                type="text"
                                maxLength={60}
                                value={item.labelAr}
                                placeholder={item.defaultLabelAr}
                                onChange={(e) => handleRename(item.key, "labelAr", e.target.value)}
                                className="w-full text-sm px-3 py-1.5 rounded-lg border border-border/70 bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                              />
                            </div>

                            <div dir="ltr">
                              <label className="block text-[11px] font-medium text-muted-foreground mb-1 text-left">
                                Name in English (EN)
                              </label>
                              <input
                                type="text"
                                maxLength={60}
                                value={item.labelEn}
                                placeholder={item.defaultLabelEn}
                                onChange={(e) => handleRename(item.key, "labelEn", e.target.value)}
                                className="w-full text-sm px-3 py-1.5 rounded-lg border border-border/70 bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary text-left"
                              />
                            </div>
                          </div>

                          <div className="flex items-center justify-end gap-3">
                            <button
                              type="button"
                              onClick={() => resetItemLabel(item.key)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-primary transition-colors cursor-pointer"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>استعادة الاسم الافتراضي</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Sticky Live Preview Column (theme-aware & readable in both light & dark modes) */}
          <div className="lg:col-span-4">
            <div className="sticky top-4 rounded-xl border border-border/70 bg-card p-4 shadow-xs space-y-3">
              <div className="flex items-center justify-between pb-3 border-b border-border/60">
                <h3 className="text-sm font-bold text-foreground">المعاينة المباشرة</h3>

                <div className="flex items-center rounded-lg bg-muted p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setPreviewLang("ar")}
                    className={`px-2 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                      previewLang === "ar"
                        ? "bg-card text-primary shadow-2xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    العربية
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewLang("en")}
                    className={`px-2 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                      previewLang === "en"
                        ? "bg-card text-primary shadow-2xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    English
                  </button>
                </div>
              </div>

              <div
                className="rounded-xl border border-border/70 bg-background text-foreground p-2.5 space-y-0.5 max-h-[540px] overflow-y-auto scrollbar-thin"
                dir={previewLang === "ar" ? "rtl" : "ltr"}
              >
                <div className="px-2.5 py-2 mb-1 border-b border-border/60 flex items-center gap-2 text-xs font-semibold text-foreground">
                  <Shield className="w-4 h-4 text-primary shrink-0" />
                  <span className="truncate">MaxP Menu</span>
                </div>

                {items
                  .filter((item) => item.visible)
                  .map((item) => {
                    const label =
                      previewLang === "ar"
                        ? item.labelAr || item.defaultLabelAr
                        : item.labelEn || item.defaultLabelEn;
                    return (
                      <div
                        key={item.key}
                        className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-foreground/85 hover:bg-muted/70 text-xs font-medium transition-colors cursor-default"
                      >
                        <span className="text-muted-foreground shrink-0">
                          {renderItemIcon(item.iconName)}
                        </span>
                        <span className="truncate flex-1">{label}</span>
                        {item.locked && (
                          <Lock className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" />
                        )}
                      </div>
                    );
                  })}
              </div>

              <div className="pt-2 border-t border-border/60 flex items-center justify-between text-xs text-muted-foreground">
                <span>العناصر الظاهرة</span>
                <span className="font-mono tabular-nums font-semibold text-foreground">
                  {visibleItemsCount} / {items.length}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default SidebarSettings;
