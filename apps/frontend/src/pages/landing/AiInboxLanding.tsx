import React, { useState, useEffect } from "react";
import i18n from "../../i18n";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  MessageCircle, Bot, Users, BarChart3, Check, ChevronDown,
  ArrowLeft, Smartphone, LayoutDashboard, X,
  SendHorizontal, Sparkles, Zap, Shield, Globe, Clock, Menu,
} from "lucide-react";
import { usePlatformSiteMetaPixel } from "../../hooks/usePlatformSiteMetaPixel";
import { buildSignupHref } from "./landingSignup";
import "./aiInboxLanding.css";

const containerVariants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { staggerChildren: 0.1, delayChildren: 0.2 } },
};
const itemVariants = {
  hidden: { opacity: 0, y: 20 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.6 } },
};

const WhatsAppIcon = ({ title }: { title?: string }) => (
  <svg viewBox="0 0 24 24" className="w-5 h-5" fill="#25D366" role="img" aria-label={title || "WhatsApp"}>{title && <title>{title}</title>}<path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.007-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>
);

const features = [
  {
    icon: <LayoutDashboard className="w-6 h-6" />, title: "صندوق وارد موحّد",
    desc: "صندوق واحد بيعرض ويدير محادثات القنوات اللي بتربطها: بحث، تصفية، Assign، ملاحظات داخلية، و customer card. القنوات تُربط وتُشترى بشكل منفصل من الماركت بليس.",
    tag: "طبقة تجميع فوق قنواتك",
  },
  {
    icon: <Bot className="w-6 h-6" />, title: "الذكاء الاصطناعي للرد",
    desc: "AI بيفهم العربي، بيرد على الاستفسارات، يبحث عن منتجات، ويعمل حجوزات وطلبات بشكل تلقائي — شغال ٢٤ ساعة. والـ AI بيتحاسب على الاستهلاك فوق سعر الباقة.",
    tag: "AI Agent",
  },
  {
    icon: <Users className="w-6 h-6" />, title: "فريق عمل متكامل",
    desc: "كل الموظفين يشتغلوا على نفس الانبوكس. صلاحيات، Assign للمحادثات، ملاحظات داخلية، وتقارير أداء لكل فرد.",
    tag: "غير محدود موظفين",
  },
  {
    icon: <BarChart3 className="w-6 h-6" />, title: "تقارير وتحليلات",
    desc: "اعرف مين الأسرع في الرد، مين الأكفأ، وكم محادثة حلها الـ AI نيابة عن فريقك. تابع رضا العملاء لحظة بلحظة.",
    tag: "رضا العملاء",
  },
];

const orderFlowSteps = [
  {
    label: "وصول الرسالة",
    title: "الرسالة توصل في صندوق واحد",
    desc: "كل المحادثات بتتجمع في صندوق الوارد الموحد مع سجل المحادثة وبيانات العميل.",
    icon: <MessageCircle className="w-5 h-5" />,
  },
  {
    label: "الرد والتسجيل",
    title: "الـ AI يرد ويسجل الطلب",
    desc: "المساعد الذكي يرد على الاستفسار ويعرض تفاصيل المنتج ويسجل الطلب داخل النظام.",
    icon: <Bot className="w-5 h-5" />,
  },
  {
    label: "المتابعة",
    title: "متابعة مباشرة من فريقك",
    desc: "لو المحادثة محتاجة تدخل بشري، بتتحول للموظف المختص مع كامل سياق المحادثة والملاحظات الداخلية.",
    icon: <Users className="w-5 h-5" />,
  },
];

const faqs = [
  { q: "إيه الفرق بين AI + Inbox Bundle والباقات التانية?", a: "الباقة دي مخصصة للشركات اللي عايزة تركز على خدمة العملاء والمبيعات عبر المحادثات. بتضم صندوق الوارد الموحّد — طبقة تجميع بتعرض وبتدير محادثات القنوات اللي بتربطها — مع AI Agent ذكي بيفهم العربية ويرد وينشئ طلبات بشكل تلقائي. القنوات نفسها تُربط وتُشترى بشكل منفصل من الماركت بليس." },
  { q: "إزاي بيتحسب استخدام الـ AI?", a: "استخدام الـ AI Agent بيتحاسب بالاستهلاك فوق سعر الباقة الشهري — بتدفع على قد استخدامك الفعلي من المحادثات. سعر الباقة نفسه ما بيشملش استهلاك الـ AI." },
  { q: "هل الـ AI بيدعم اللهجة المصرية والعامية?", a: "أيوة، الـ AI مدرب على العربية الفصحى والعامية المصرية والخليجية. وكل ما تستخدمه أكتر — بيتعلم ويبقى أدق في الردود." },
  { q: "هل الـ AI بيستغنى عن فريق الدعم البشري?", a: "الـ AI بيساعد في الرد على الاستفسارات البسيطة والتكرارية. الاستفسارات المعقدة أو الحساسة بيحولها للموظف المختص — ما بينوبش عن البشر، بيساعدهم." },
  { q: "هل تقدر تدعم اللغة الإنجليزية?", a: "الواجهة والـ AI يدعموا العربية والإنجليزية. وكمان في ترجمة آنية لأكتر من ٤٥ لغة." },
  { q: "هل أسترد فلوسي لو مش عجبني?", a: "تُطبَّق شروط الاستخدام." },
];

type BundleInfo = {
  slug: string; name: string; monthlyPrice: number; discount: number; appSlugs: string[];
};

const LP_SLUG = "ai-inbox";

const AiInboxLanding: React.FC = () => {
  const navigate = useNavigate();
  const { search } = useLocation();
  usePlatformSiteMetaPixel();
  const [isScrolled, setIsScrolled] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(null);
  const [showChat, setShowChat] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [bundle, setBundle] = useState<BundleInfo | null>(null);
  const [activationType, setActivationType] = useState<string>("both");

  useEffect(() => {
    document.title = "Max P AI + Inbox | الذكاء الاصطناعي وصندوق الوارد الموحد";

    const setMeta = (name: string, content: string) => {
      let el = document.querySelector(`meta[property="${name}"]`) as HTMLMetaElement | null;
      if (!el) { el = document.createElement("meta"); el.setAttribute("property", name); document.head.appendChild(el); }
      el.content = content;
    };
    setMeta("og:title", "Max P AI + Inbox Bundle — AI Agent + Unified Inbox في باقة واحدة");
    setMeta("og:description", "الذكاء الاصطناعي للمحادثات + صندوق وارد موحد لخدمة عملاءك. القنوات تُربط وتُشترى بشكل منفصل من الماركت بليس — AI Agent يرد وينشئ الطلبات تلقائياً.");
    setMeta("og:type", "website");
    setMeta("og:url", window.location.href);
    setMeta("og:locale", "ar_AR");
    let descEl = document.querySelector("meta[name=\"description\"]") as HTMLMetaElement | null;
    if (!descEl) { descEl = document.createElement("meta"); descEl.name = "description"; document.head.appendChild(descEl); }
    descEl.content = "باقة AI + Inbox من Max P — الذكاء الاصطناعي وصندوق الوارد الموحد لخدمة عملاءك. القنوات تُربط وتُشترى بشكل منفصل من الماركت بليس. بسعر الباقة الشهري.";

    const onScroll = () => setIsScrolled(window.scrollY > 40);
    window.addEventListener("scroll", onScroll);
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    fetch(`/api/v1/public/lp-pages/${LP_SLUG}`)
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        if (data?.bundle) setBundle({ slug: data.bundle.slug, name: data.bundle.name, monthlyPrice: Number(data.bundle.monthlyPrice), discount: Number(data.bundle.discount || 0), appSlugs: data.bundle.appSlugs || [] });
        if (data?.activationType) setActivationType(data.activationType);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setShowChat(true), 500);
    return () => clearTimeout(t);
  }, []);

  const [subscribing, setSubscribing] = useState(false);
  const [actionType, setActionType] = useState<"free" | "paid" | null>(null);

  const handleFreeActivate = async () => {
    const token = localStorage.getItem("accessToken");
    if (!token) {
      navigate(buildSignupHref({ source: LP_SLUG, theme: "ai-inbox", redirect: `/lp/${LP_SLUG}`, action: "free" }, search));
      return;
    }
    if (!bundle) { alert(i18n.t("AiInboxLanding.msg_cfb7")); return; }
    setSubscribing(true);
    setActionType("free");
    try {
      const res = await fetch("/api/v1/platform-subscription/lp-activate", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ bundleSlug: bundle.slug }),
      });
      const data = await res.json();
      if (data.success) {
        navigate("/admin/agent-profiles?tab=chat");
      } else {
        alert(data.message || i18n.t("AiInboxLanding.msg_8228"));
        setSubscribing(false);
      }
    } catch {
      alert(i18n.t("AiInboxLanding.msg_b100"));
      setSubscribing(false);
    }
  };

  const handlePaidSubscribe = async () => {
    const token = localStorage.getItem("accessToken");
    if (!token) {
      navigate(buildSignupHref({ source: LP_SLUG, theme: "ai-inbox", redirect: `/lp/${LP_SLUG}`, action: "paid" }, search));
      return;
    }
    if (!bundle) { alert(i18n.t("AiInboxLanding.msg_cfb7")); return; }
    setSubscribing(true);
    setActionType("paid");
    try {
      const res = await fetch("/api/v1/platform-subscription/lp-checkout", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ bundleSlug: bundle.slug }),
      });
      const data = await res.json();
      if (data.success && data.data?.sessionUrl) {
        window.location.href = data.data.sessionUrl;
      } else if (data.success && data.data?.walletPaid) {
        navigate("/admin/agent-profiles?tab=chat");
      } else {
        alert(data.message || i18n.t("AiInboxLanding.failed_create_0a24"));
        setSubscribing(false);
      }
    } catch {
      alert(i18n.t("AiInboxLanding.msg_b100"));
      setSubscribing(false);
    }
  };

  const handleSubscribe = bundle && activationType === "paid" ? handlePaidSubscribe
    : bundle && activationType === "free" ? handleFreeActivate
    : handlePaidSubscribe;

  return (
    <div className="ai-landing" dir="rtl">
      <nav className={`ai-nav ${isScrolled ? "is-scrolled" : ""}`}>
        <div className="ai-brand"><span className="ai-brand-dot" /><span>Max P <span style={{ color: "var(--ai-accent-light)" }}>AI + Inbox</span></span></div>
        <div className="ai-nav-links">
          <a href="#features">المميزات</a>
          <a href="#ai-agent">AI Agent</a>
          <a href="#pricing">الأسعار</a>
          <a href="#faq">الأسئلة</a>
        </div>
        <div className="ai-nav-actions">
          <Link to="/auth/login" className="ai-btn ai-btn-ghost ai-nav-login">تسجيل الدخول</Link>
          {activationType !== "paid" && (
            <button onClick={handleFreeActivate} disabled={subscribing} className="ai-btn ai-btn-primary ai-nav-subscribe">جرب مجانا</button>
          )}
          {activationType !== "free" && (
            <button onClick={handlePaidSubscribe} disabled={subscribing} className="ai-btn ai-btn-primary ai-nav-subscribe">اشترك {bundle ? bundle.monthlyPrice.toLocaleString("ar-EG") : ""} ج.م</button>
          )}
          <button className="ai-mobile-toggle" onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)} aria-label={isMobileMenuOpen ? "إغلاق القائمة" : "فتح القائمة"}>
            {isMobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </nav>
      {isMobileMenuOpen && (
        <div className="ai-mobile-menu">
          <a href="#features" onClick={() => setIsMobileMenuOpen(false)}>المميزات</a>
          <a href="#ai-agent" onClick={() => setIsMobileMenuOpen(false)}>AI Agent</a>
          <a href="#pricing" onClick={() => setIsMobileMenuOpen(false)}>الأسعار</a>
          <a href="#faq" onClick={() => setIsMobileMenuOpen(false)}>الأسئلة</a>
          <div className="ai-mobile-menu-divider" />
          <Link to="/auth/login" onClick={() => setIsMobileMenuOpen(false)}>تسجيل الدخول</Link>
          {activationType !== "paid" && (
            <button onClick={() => { setIsMobileMenuOpen(false); handleFreeActivate(); }} className="ai-btn ai-btn-primary" style={{ width: "100%", justifyContent: "center", marginTop: "0.25rem" }}>جرب مجانا</button>
          )}
          {activationType !== "free" && (
            <button onClick={() => { setIsMobileMenuOpen(false); handlePaidSubscribe(); }} className="ai-btn ai-btn-primary" style={{ width: "100%", justifyContent: "center", marginTop: "0.25rem" }}>اشترك {bundle ? bundle.monthlyPrice.toLocaleString("ar-EG") : ""} ج.م</button>
          )}
        </div>
      )}

      {/* Hero */}
      <section className="ai-section" style={{ paddingTop: "8rem" }}>
        <div className="ai-container">
          <motion.div className="flex flex-col lg:flex-row items-center gap-12" variants={containerVariants} initial="hidden" animate="visible">
            <div className="flex-1">
              <motion.div variants={itemVariants}>
                <span className="ai-kicker"><Sparkles className="w-4 h-4" /> AI Agent + Unified Inbox</span>
              </motion.div>
              <motion.h1 variants={itemVariants} className="ai-title">
                <span className="ai-title-gradient">الذكاء الاصطناعي</span>{" "}
                + صندوق وارد موحد<br />
                في باقة واحدة بسعر ثابت
              </motion.h1>
              <motion.p variants={itemVariants} className="ai-lead">
                صندوق واحد بيجمع محادثات القنوات اللي بتربطها، والذكاء الاصطناعي يرد على العملاء وينشئ طلبات وحجوزات — ٢٤ ساعة.
                القنوات تُربط وتُشترى بشكل منفصل من الماركت بليس.
              </motion.p>
              <motion.div variants={itemVariants} className="flex flex-wrap gap-3 mb-6">
                {activationType !== "paid" && (
                  <button onClick={handleFreeActivate} disabled={subscribing} className="ai-btn ai-btn-primary">
                    {subscribing && actionType === "free" ? "جاري..." : "جرب مجانا"} <ArrowLeft className="w-4 h-4" />
                  </button>
                )}
                {activationType !== "free" && (
                  <button onClick={handlePaidSubscribe} disabled={subscribing} className="ai-btn ai-btn-secondary">
                    {subscribing && actionType === "paid" ? "جاري..." : bundle ? `اشترك ب ${bundle.monthlyPrice.toLocaleString("ar-EG")} ج.م` : "اشترك الآن"}
                  </button>
                )}
                <a href="#features" className="ai-btn ai-btn-ghost">شوف المميزات</a>
              </motion.div>
              <motion.div variants={itemVariants} className="flex items-center gap-3 text-sm" style={{ color: "var(--ai-text-muted)" }}>
                <Shield className="w-4 h-4 shrink-0" style={{ color: "var(--ai-accent-light)" }} />
                <span>الباقة بتفعّل صندوق الوارد الموحّد والـ AI Agent — والقنوات تُربط وتُشترى بشكل منفصل من الماركت بليس.</span>
              </motion.div>
            </div>
            <motion.div variants={itemVariants} className="flex-1 w-full">
              <div className="ai-card" style={{ padding: "1.5rem" }}>
                <div className="flex gap-1 mb-4">
                  {[
                    { label: "صندوق موحّد", color: "#7c3aed" },
                    { label: "AI Agent", color: "#a855f7" },
                    { label: "Assign", color: "#6366f1" },
                    { label: "ملاحظات", color: "#c084fc" },
                  ].map(p => (
                    <div key={p.label} className="flex-1 flex items-center justify-center gap-1 py-2 rounded-lg text-xs font-bold" style={{ background: `${p.color}12`, color: p.color, border: `1px solid ${p.color}25` }}>
                      {p.label}
                    </div>
                  ))}
                </div>
                <div className="ai-chat">
                  <div className="ai-chat-header">
                    <div className="ai-chat-dots"><span /><span /><span /></div>
                    <div className="flex-1 text-center text-sm font-bold">محادثة واردة — عميل</div>
                    <Bot className="w-4 h-4" style={{ color: "var(--ai-accent)" }} />
                  </div>
                  <div className="ai-chat-body" style={{ minHeight: "200px" }}>
                    <AnimatePresence>
                      {showChat && [
                        { role: "customer", text: "السلام عليكم .. عايز استفسر عن طلب رقم #2431", delay: 0 },
                        { role: "ai", text: "وعليكم السلام 👋 طلبك رقم #2431: تم الشحن وهو في الطريق، هيوصلك بكره بمشيئة الله.", delay: 1200 },
                        { role: "customer", text: "طب ممكن أغير العنوان؟", delay: 2500 },
                        { role: "ai", text: "تمام، حولتك لموظف الدعم المختص. دقيقة من فضلك 🤝", delay: 3500 },
                      ].map((msg, i) => (
                        <motion.div
                          key={i}
                          className={`ai-message ${msg.role}`}
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: msg.delay / 1000, duration: 0.4 }}
                        >
                          {msg.text}
                          {msg.role === "ai" && <span className="block text-[10px] opacity-50 mt-1">AI Agent · رد تلقائي</span>}
                        </motion.div>
                      ))}
                    </AnimatePresence>
                    <motion.div
                      className="flex gap-1 items-center text-xs"
                      style={{ color: "var(--ai-text-muted)" }}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ delay: 4.5 }}
                    >
                      <span className="w-2 h-2 rounded-full bg-purple-500 animate-pulse" />
                      تمت المحادثة · رد آلي بالكامل
                    </motion.div>
                  </div>
                </div>
              </div>
            </motion.div>
          </motion.div>
        </div>
      </section>

      {/* Features */}
      <section className="ai-section" id="features" style={{ background: "var(--ai-bg-deep)" }}>
        <div className="ai-container">
          <motion.div className="text-center mb-12" initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} viewport={{ once: true, margin: "-80px" }}>
            <span className="ai-kicker">مميزات الباقة</span>
            <h2 className="ai-title" style={{ fontSize: "clamp(1.6rem, 3vw, 2.4rem)" }}>كل اللي محتاجه عشان تدير محادثاتك من مكان واحد</h2>
          </motion.div>
          <div className="grid md:grid-cols-2 gap-5">
            {features.map((f, i) => (
              <motion.div key={i} className="ai-card" style={{ padding: "1.8rem" }}
                initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }} transition={{ delay: i * 0.1 }}
              >
                <div className="flex items-center gap-2 mb-3">
                  <span className="ai-badge ai-badge-save">{f.tag}</span>
                </div>
                <div className="flex items-center gap-2 mb-2" style={{ color: "var(--ai-accent-light)" }}>{f.icon}</div>
                <h3 className="text-lg font-bold mb-1">{f.title}</h3>
                <p className="text-sm" style={{ color: "var(--ai-text-muted)" }}>{f.desc}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section className="ai-section">
        <div className="ai-container">
          <motion.div className="text-center mb-12" initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} viewport={{ once: true, margin: "-80px" }}>
            <span className="ai-kicker">طريقة العمل</span>
            <h2 className="ai-title" style={{ fontSize: "clamp(1.6rem, 3vw, 2.4rem)" }}>تبدأ في ٣ خطوات بس</h2>
          </motion.div>
          <div className="grid md:grid-cols-3 gap-6">
            {[
              { num: "٠١", title: "اربط قنواتك", desc: "اختار قنواتك واربطها من الماركت بليس — القنوات تُربط وتُشترى بشكل منفصل. بعدها صندوق الوارد الموحّد بيستقبل محادثاتها.", icon: <Smartphone className="w-6 h-6" /> },
              { num: "٠٢", title: "جهز فريقك", desc: "ضيف موظفينك، حدد صلاحياتهم، وجهز الردود التلقائية والـ Quick Replies.", icon: <Users className="w-6 h-6" /> },
              { num: "٠٣", title: "فعل الـ AI", desc: "الـ AI بيبدأ يرد على الاستفسارات، يعمل طلبات، ويحجز مواعيد — أوتوماتيك بدون تدخل.", icon: <Bot className="w-6 h-6" /> },
            ].map((s, i) => (
              <motion.div key={i} className="text-center"
                initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }} transition={{ delay: i * 0.12 }}
              >
                <div className="w-16 h-16 rounded-full bg-purple-500/10 border border-purple-500/20 flex items-center justify-center mx-auto mb-4" style={{ color: "var(--ai-accent-light)" }}>{s.icon}</div>
                <div className="text-3xl font-black mb-1 opacity-20" style={{ color: "var(--ai-accent)" }}>{s.num}</div>
                <h3 className="font-bold text-lg mb-1">{s.title}</h3>
                <p className="text-sm" style={{ color: "var(--ai-text-muted)" }}>{s.desc}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* AI Agent Deep Dive */}
      <section className="ai-section" id="ai-agent" style={{ background: "var(--ai-bg-deep)" }}>
        <div className="ai-container">
          <motion.div className="flex flex-col lg:flex-row items-center gap-12" initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} viewport={{ once: true, margin: "-80px" }}>
            <div className="flex-1">
              <span className="ai-kicker"><Bot className="w-4 h-4" /> AI Agent</span>
              <h2 className="ai-title" style={{ fontSize: "clamp(1.6rem, 3vw, 2.4rem)" }}>الـ AI بيدعم عملاءك .. واحنا بنتكلم</h2>
              <p className="ai-lead">
                مش بس بيرد — الـ AI بيفهم سياق المحادثة، يبحث عن منتجات، يعمل طلبات، يحجز مواعيد، ويحول للموظف المناسب لو احتاج تدخل بشري. كل دا شغال ٢٤ ساعة.
              </p>
              <div className="space-y-3 mt-6">
                {[
                  { icon: <Sparkles className="w-4 h-4" />, text: "يفهم السياق — مش ردود جاهزة، بيفهم العربية الفصحى والعامية" },
                  { icon: <Zap className="w-4 h-4" />, text: "يعمل حجوزات، يفتح تكيت، ويكشوف منتجات بشكل تلقائي" },
                  { icon: <Shield className="w-4 h-4" />, text: "يحول للموظف المناسب لو محتاج تدخل بشري — وميغادرش العميل يتوه" },
                  { icon: <Globe className="w-4 h-4" />, text: "يدعم العربية والإنجليزية وترجمة آنية لأكثر من ٤٥ لغة" },
                  { icon: <Clock className="w-4 h-4" />, text: "يتعلم من تاريخ محادثاتك — كل ما تستخدمه أكتر — كل ما يبقى أدق" },
                ].map((item, i) => (
                  <div key={i} className="flex items-center gap-2 text-sm">
                    <span style={{ color: "var(--ai-accent-light)" }}>{item.icon}</span>
                    <span>{item.text}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="flex-1 w-full">
              <div className="ai-chat">
                <div className="ai-chat-header">
                  <div className="ai-chat-dots"><span /><span /><span /></div>
                  <div className="flex-1 text-center text-sm font-bold">AI Agent — محادثة مباشرة</div>
                  <Bot className="w-4 h-4" style={{ color: "var(--ai-accent)" }} />
                </div>
                <div className="ai-chat-body" style={{ minHeight: "240px" }}>
                  <div className="ai-message customer">عايز منتج للعناية بالشعر — يكون طبيعي ومناسب للشعر الدهني</div>
                  <div className="ai-message ai">فيه عندنا "كريم الشعر الطبيعي" 🌿 بسعر ١٨٠ ج.م — خالي من السيليكون والبارابين. مناسب لجميع أنواع الشعر. هل تحب تشوف التفاصيل أو تطلبه؟</div>
                  <div className="ai-message customer">تمام .. عايز أطلبه</div>
                  <div className="ai-message ai" style={{ border: "1px dashed rgba(124,58,237,0.35)" }}>
                    ✅ تم تأكيد الطلب<br />
                    المنتج: كريم الشعر الطبيعي · ١٨٠ ج.م<br />
                    الكمية: ١ · الإجمالي: ١٨٠ ج.م<br />
                    التوصيل: ٢-٣ أيام عمل<br />
                    <span className="block text-[10px] opacity-50 mt-2">طلب تم باستخدام AI Agent · بدون تدخل بشري</span>
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* What the bundle actually includes */}
      <section className="ai-section" style={{ padding: "3rem 0" }}>
        <div className="ai-container">
          <div className="grid md:grid-cols-3 gap-6">
            {[
              { title: "صندوق وارد موحّد", desc: "تجميع وعرض محادثات القنوات اللي بتربطها في شاشة واحدة." },
              { title: "AI Agent", desc: "يرد على العملاء ويسجّل الطلبات — واستهلاكه بيتحاسب بالاستهلاك." },
              { title: "قنوات من الماركت بليس", desc: "القنوات تُربط وتُشترى بشكل منفصل من الماركت بليس." },
            ].map((item, i) => (
              <motion.div key={i} className="text-center p-6"
                initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }} transition={{ delay: i * 0.1 }}
              >
                <div className="font-bold mb-1" style={{ color: "var(--ai-accent-light)" }}>{item.title}</div>
                <div className="text-sm" style={{ color: "var(--ai-text-muted)" }}>{item.desc}</div>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* Order Flow */}
      <section className="ai-section" style={{ background: "var(--ai-bg-deep)" }}>
        <div className="ai-container">
          <motion.div className="text-center mb-12" initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} viewport={{ once: true, margin: "-80px" }}>
            <span className="ai-kicker"><MessageCircle className="w-4 h-4" /> مسار الطلب</span>
            <h2 className="ai-title" style={{ fontSize: "clamp(1.6rem, 3vw, 2.4rem)" }}>من وصول الرسالة لحد متابعة فريقك</h2>
          </motion.div>
          <div className="grid md:grid-cols-3 gap-5">
            {orderFlowSteps.map((step, i) => (
              <motion.div key={step.label} className="ai-card" style={{ padding: "1.8rem" }}
                initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }} transition={{ delay: i * 0.1 }}
              >
                <div className="flex items-center justify-between gap-2 mb-4">
                  <span className="ai-badge ai-badge-save">{step.label}</span>
                  <span style={{ color: "var(--ai-accent-light)" }}>{step.icon}</span>
                </div>
                <h3 className="font-bold text-base mb-2">{step.title}</h3>
                <p className="text-sm" style={{ color: "var(--ai-text-muted)", lineHeight: 1.7 }}>{step.desc}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* Pricing */}
      <section className="ai-section" id="pricing">
        <div className="ai-container">
          <motion.div className="text-center mb-10" initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} viewport={{ once: true, margin: "-80px" }}>
            <span className="ai-kicker">باقة واحدة — الصندوق + AI Agent</span>
            <h2 className="ai-title" style={{ fontSize: "clamp(1.6rem, 3vw, 2.4rem)" }}>اشتراك واحد للصندوق والـ AI</h2>
          </motion.div>
          <motion.div className="max-w-md mx-auto" initial={{ opacity: 0, y: 30 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: 0.5 }}>
            <div className="ai-pricing-card featured text-center">
              <div className="flex justify-center gap-2 mb-4">
                <span className="ai-badge ai-badge-save">AI Agent + Inbox</span>
                <span className="ai-badge" style={{ background: "rgba(236,72,153,0.12)", color: "#ec4899" }}>الأفضل للمبيعات</span>
              </div>
              <div className="ai-price mb-2">{bundle ? bundle.monthlyPrice.toLocaleString("ar-EG") : "—"} ج.م<span className="text-base font-normal" style={{ color: "var(--ai-text-muted)" }}>/شهر</span></div>
              <p className="text-xs mb-6" style={{ color: "var(--ai-text-muted)" }}><a href="/terms" className="underline">تُطبَّق شروط الاستخدام</a></p>
              {activationType === "both" ? (
                <div className="flex flex-col gap-2 mb-6">
                  <button onClick={handlePaidSubscribe} disabled={subscribing} className="ai-btn ai-btn-primary w-full justify-center">
                    {subscribing && actionType === "paid" ? "جاري..." : bundle ? `اشترك ب ${bundle.monthlyPrice.toLocaleString("ar-EG")} ج.م/شهر` : "اشترك الآن"} <ArrowLeft className="w-4 h-4" />
                  </button>
                  <button onClick={handleFreeActivate} disabled={subscribing} className="ai-btn ai-btn-secondary w-full justify-center">
                    {subscribing && actionType === "free" ? "جاري..." : "جرب مجانا ٧ أيام"}
                  </button>
                </div>
              ) : (
                <button onClick={handleSubscribe} disabled={subscribing} className="ai-btn ai-btn-primary w-full justify-center mb-6">
                  {subscribing ? "جاري..." : activationType === "free" ? "جرب مجانا" : bundle ? `اشترك ب ${bundle.monthlyPrice.toLocaleString("ar-EG")} ج.م/شهر` : "اشترك الآن"} <ArrowLeft className="w-4 h-4" />
                </button>
              )}
              <div className="space-y-3 text-right">
                {[
                  "صندوق وارد موحّد — طبقة تجميع فوق قنواتك",
                  "بحث، تصفية، Assign، ملاحظات داخلية، و customer card",
                  "AI Agent — ردود تلقائية + حجوزات وطلبات",
                  "الـ AI بيتحاسب على الاستهلاك — فوق سعر الباقة",
                  "فريق غير محدود — صلاحيات، ملاحظات داخلية، تقارير",
                  "ردود سريعة، Quick Replies، Auto-reply rules",
                  "تقارير أداء وتحليلات — لكل موظف ولكل قناة موصولة",
                  "دعم فني عربي — ٢٤ ساعة — ٧ أيام",
                  "القنوات تُربط وتُشترى بشكل منفصل من الماركت بليس",
                ].map((item, i) => (
                  <div key={i} className="flex items-center gap-2 text-sm">
                    <Check className="w-4 h-4 shrink-0" style={{ color: "var(--ai-accent)" }} />
                    {item}
                  </div>
                ))}
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* FAQ */}
      <section className="ai-section" id="faq" style={{ background: "var(--ai-bg-deep)" }}>
        <div className="ai-container" style={{ maxWidth: "720px" }}>
          <motion.div className="text-center mb-10" initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} viewport={{ once: true, margin: "-80px" }}>
            <span className="ai-kicker">الأسئلة الشائعة</span>
            <h2 className="ai-title" style={{ fontSize: "clamp(1.6rem, 3vw, 2.4rem)" }}>إجابات لأسئلتك</h2>
          </motion.div>
          <div>
            {faqs.map((faq, i) => (
              <div key={i} className={`ai-faq-item ${openFaq === i ? "open" : ""}`} onClick={() => setOpenFaq(openFaq === i ? null : i)}>
                <div className="ai-faq-question">
                  <span>{faq.q}</span>
                  <ChevronDown className="ai-faq-icon w-4 h-4" />
                </div>
                <div className="ai-faq-answer">{faq.a}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="ai-section" style={{ padding: "5rem 0" }}>
        <div className="ai-container">
          <motion.div className="text-center" initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} viewport={{ once: true, margin: "-80px" }}>
            <span className="ai-kicker">جهز تبدأ؟</span>
            <h2 className="ai-title" style={{ fontSize: "clamp(1.6rem, 3vw, 2.4rem)", maxWidth: "600px", margin: "0 auto 1rem" }}>
              AI + Inbox Bundle — كل ما تحتاج لإدارة المحادثات والذكاء الاصطناعي
            </h2>
            <p className="ai-lead" style={{ margin: "0 auto 2rem" }}>
              ابدأ دلوقتي وفعّل صندوقك الموحّد — والقنوات تُربط وتُشترى بشكل منفصل من الماركت بليس. <a href="/terms" className="underline">تُطبَّق شروط الاستخدام</a>.
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              {activationType !== "paid" && (
                <button onClick={handleFreeActivate} disabled={subscribing} className="ai-btn ai-btn-primary">
                  {subscribing && actionType === "free" ? "جاري..." : "جرب مجانا"} <ArrowLeft className="w-4 h-4" />
                </button>
              )}
              {activationType !== "free" && (
                <button onClick={handlePaidSubscribe} disabled={subscribing} className="ai-btn ai-btn-secondary">
                  {subscribing && actionType === "paid" ? "جاري..." : bundle ? `اشترك ب ${bundle.monthlyPrice.toLocaleString("ar-EG")} ج.م` : "اشترك الآن"}
                </button>
              )}
            </div>
          </motion.div>
        </div>
      </section>

      {/* Footer */}
      <footer className="ai-footer">
        <div className="ai-container">
          <div className="flex flex-wrap justify-between items-center gap-4">
            <div className="ai-brand"><span className="ai-brand-dot" /> Max P AI + Inbox</div>
            <div className="flex gap-4 text-xs">
              <a href="/privacy" style={{ color: "var(--ai-text-muted)" }}>الخصوصية</a>
              <a href="/terms" style={{ color: "var(--ai-text-muted)" }}>الشروط</a>
              <a href="/" style={{ color: "var(--ai-text-muted)" }}>الرئيسية</a>
            </div>
            <div className="text-xs" style={{ color: "var(--ai-text-muted)" }}>© 2026 Max P. كل الحقوق محفوظة.</div>
          </div>
        </div>
      </footer>

      {/* WhatsApp Float */}
      <a href="https://wa.me/201123087745" target="_blank" rel="noopener noreferrer" aria-label="تواصل عبر واتساب"
        className="fixed bottom-6 left-6 z-40 w-12 h-12 rounded-full flex items-center justify-center shadow-lg hover:scale-110 transition-transform"
        style={{ background: "var(--ai-accent)" }}
      >
        <WhatsAppIcon title="واتساب" />
      </a>
    </div>
  );
};

export default AiInboxLanding;
