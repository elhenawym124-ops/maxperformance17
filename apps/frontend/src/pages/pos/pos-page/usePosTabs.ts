import { useState, useCallback, useRef } from "react";
import { companyAwareApi } from "../../../services/companyAwareApi";
import { OpenTab, CartItem, Customer, safeJsonParse } from "./types";
import { unsentItems, markSent } from "./kitchenItems";
import { fireKitchenTicketWindow, openTicketWindow } from "./posPrintService";

interface UsePosTabsProps {
  cart: CartItem[];
  setCart: React.Dispatch<React.SetStateAction<CartItem[]>>;
  customer: Customer | null;
  setCustomer: (cust: Customer | null) => void;
  subtotal: number;
  tax: number;
  total: number;
  setDiscountType: (type: "NONE" | "PERCENT" | "VIP_COMP") => void;
  setDiscountPercent: (percent: number) => void;
  locale: string;
}

export function usePosTabs({
  cart,
  setCart,
  customer,
  setCustomer,
  subtotal,
  tax,
  total,
  setDiscountType,
  setDiscountPercent,
  locale,
}: UsePosTabsProps) {
  const [openTabs, setOpenTabs] = useState<OpenTab[]>(() => {
    const saved = localStorage.getItem("pos_open_tabs");
    return saved ? safeJsonParse<OpenTab[]>(saved, []) : [];
  });
  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const [activeTabName, setActiveTabName] = useState<string | null>(null);
  const [showParkModal, setShowParkModal] = useState(false);
  const [parkTableName, setParkTableName] = useState("");

  const [kotFiring, setKotFiring] = useState(false);
  const [kotSuccessNotice, setKotSuccessNotice] = useState<string | null>(null);
  const kotNoticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const lastTicket = useRef<{ tabId: string | null; items: CartItem[] } | null>(null);

  const showKotNotice = useCallback((msg: string) => {
    setKotSuccessNotice(msg);
    if (kotNoticeTimer.current) clearTimeout(kotNoticeTimer.current);
    kotNoticeTimer.current = setTimeout(() => setKotSuccessNotice(null), 3500);
  }, []);

  const fetchCloudTabs = useCallback(async () => {
    try {
      const res = await companyAwareApi.get<any>("/cafe/tables");
      if (res.data?.success && Array.isArray(res.data.data)) {
        const mapped: OpenTab[] = res.data.data.map((t: any) => ({
          id: t.id,
          name: t.tableName,
          items: Array.isArray(t.items)
            ? t.items.map((item: CartItem) => ({
                ...item,
                sentQty: item.sentQty ?? (t.kotPrintedAt ? item.qty : 0),
              }))
            : [],
          customer: t.customerName
            ? { id: "guest", name: t.customerName, phone: t.customerPhone || "" }
            : null,
          createdAt: t.createdAt,
          subtotal: t.subtotal,
          total: t.total,
          kotPrintedAt: t.kotPrintedAt,
        }));
        setOpenTabs(mapped);
        localStorage.setItem("pos_open_tabs", JSON.stringify(mapped));
      }
    } catch {
      // offline fallback
    }
  }, []);

  const saveCloudTab = async (tableName: string) => {
    await companyAwareApi.post("/cafe/tables", {
      tabId: activeTabId || undefined,
      tableName,
      items: cart,
      subtotal,
      tax,
      total,
      customerName: customer?.name,
      customerPhone: customer?.phone,
    });
  };

  const handleParkCart = async (e: React.FormEvent): Promise<boolean> => {
    e.preventDefault();
    if (!cart.length) return false;
    const tabName =
      parkTableName.trim() || activeTabName || `طاولة ${openTabs.length + 1}`;

    try {
      await saveCloudTab(tabName);
      await fetchCloudTabs();
    } catch {
      const newTab: OpenTab = {
        id: activeTabId || "tab_" + Date.now(),
        name: tabName,
        items: [...cart],
        customer: customer,
        createdAt: new Date().toISOString(),
        subtotal,
        total,
      };
      const updated = activeTabId
        ? openTabs.map((t) => (t.id === activeTabId ? newTab : t))
        : [...openTabs, newTab];
      setOpenTabs(updated);
      localStorage.setItem("pos_open_tabs", JSON.stringify(updated));
    }

    setCart([]);
    setCustomer(null);
    setActiveTabId(null);
    setActiveTabName(null);
    setShowParkModal(false);
    setParkTableName("");
    setDiscountType("NONE");
    setDiscountPercent(0);
    return true;
  };

  const handleRestoreTab = (tab: OpenTab) => {
    if (
      cart.length > 0 &&
      !window.confirm("هناك طلب حالي في السلة. هل تريد استبداله بهذه الطاولة؟")
    ) {
      return;
    }
    setCart(tab.items);
    setCustomer(tab.customer);
    setActiveTabId(tab.id);
    setActiveTabName(tab.name);
  };

  const handleDeleteTab = async (tabId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!window.confirm("هل تريد إلغاء هذه الطاولة المعلقة وحذفها؟")) return;
    try {
      await companyAwareApi.delete(`/cafe/tables/${tabId}`);
    } catch {
      // offline
    }
    const updated = openTabs.filter((t) => t.id !== tabId);
    setOpenTabs(updated);
    localStorage.setItem("pos_open_tabs", JSON.stringify(updated));
    if (activeTabId === tabId) {
      setActiveTabId(null);
      setActiveTabName(null);
    }
  };

  const handleUnlinkTab = () => {
    setActiveTabId(null);
    setActiveTabName(null);
  };

  const fireKitchenTicket = async () => {
    if (!cart.length) return;
    const fresh = unsentItems(cart);
    const last = lastTicket.current;
    if (!fresh.length) {
      const canRepeat = last && last.tabId === activeTabId;
      if (!canRepeat) return showKotNotice("مفيش أصناف جديدة للمطبخ");
      if (!window.confirm("مفيش أصناف جديدة. تطبع آخر تذكرة تاني؟")) return;
    }
    const ticketWindow = openTicketWindow();
    if (!ticketWindow) return alert("المتصفح منع نافذة الطباعة، اسمح بيها وابعت تاني");
    if (!fresh.length) return fireKitchenTicketWindow(ticketWindow, last!.items, activeTabName, locale, true);

    setKotFiring(true);
    try {
      if (activeTabId) {
        // Stored first: /fire-kot marks whatever is stored as sent.
        await saveCloudTab(activeTabName || `طاولة ${openTabs.length + 1}`);
        await companyAwareApi.post(`/cafe/tables/${activeTabId}/fire-kot`, {});
      }
      fireKitchenTicketWindow(ticketWindow, fresh, activeTabName, locale);
      lastTicket.current = { tabId: activeTabId, items: fresh };
      setCart((prev) => markSent(prev, fresh));
      showKotNotice("تم إرسال تذكرة التحضير للبار بنجاح");
      if (activeTabId) await fetchCloudTabs();
    } catch (err) {
      console.error(err);
      ticketWindow.close();
      alert("حدث خطأ أثناء إرسال تذكرة البار");
    } finally {
      setKotFiring(false);
    }
  };

  return {
    openTabs,
    setOpenTabs,
    activeTabId,
    setActiveTabId,
    activeTabName,
    setActiveTabName,
    showParkModal,
    setShowParkModal,
    parkTableName,
    setParkTableName,
    kotFiring,
    kotSuccessNotice,
    fetchCloudTabs,
    handleParkCart,
    handleRestoreTab,
    handleDeleteTab,
    handleUnlinkTab,
    fireKitchenTicket,
  };
}
