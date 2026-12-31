import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { normalizeWhatsAppPhone } from "./format";
import {
  buildQuickEducationTemplates,
  waFetch,
  type LeadMetaTemplate,
  type LeadWhatsAppMessage,
  type LeadWhatsAppSession,
  type LeadWhatsAppTab,
} from "./leadWhatsAppHelpers";
import type { QueueItem } from "./types";

export type {
  LeadMetaTemplate,
  LeadWhatsAppMessage,
  LeadWhatsAppSession,
  LeadWhatsAppTab,
} from "./leadWhatsAppHelpers";

export function useLeadWhatsAppDrawer({
  lead,
  open,
  isEn,
  onMessageSent,
}: {
  lead: QueueItem | null;
  open: boolean;
  isEn: boolean;
  onMessageSent?: (lead: QueueItem) => void;
}) {
  const [sessions, setSessions] = useState<LeadWhatsAppSession[]>([]);
  const [activeSession, setActiveSession] = useState<LeadWhatsAppSession | null>(null);
  const [conversationSessionId, setConversationSessionId] = useState<string | null>(null);
  const [manualSessionId, setManualSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<LeadWhatsAppMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [templates, setTemplates] = useState<LeadMetaTemplate[]>([]);
  const [activeTab, setActiveTab] = useState<LeadWhatsAppTab>("chat");
  const [messageText, setMessageText] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [activeTemplate, setActiveTemplate] = useState<LeadMetaTemplate | null>(null);
  const [templateVars, setTemplateVars] = useState<Record<number, string>>({});
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const rawPhone = lead?.phone || "";
  const cleanPhone = rawPhone.replace(/\D/g, "");
  const standardPhone = normalizeWhatsAppPhone(rawPhone);
  const externalWaUrl = standardPhone ? `https://wa.me/${standardPhone}` : "";
  const quickTemplates = useMemo(() => buildQuickEducationTemplates(lead, isEn), [lead, isEn]);

  useEffect(() => {
    setConversationSessionId(null);
    setManualSessionId(null);
    setActiveTemplate(null);
    setTemplateVars({});
    setMessageText("");
    setActiveTab("chat");
  }, [lead?.id, lead?.kind, open]);

  const handleSelectSession = useCallback(
    (sessionId: string) => {
      const picked = sessions.find((s) => s.id === sessionId) || null;
      setManualSessionId(sessionId);
      setConversationSessionId(sessionId);
      if (picked) setActiveSession(picked);
    },
    [sessions],
  );

  // 1. Load connected WhatsApp sessions when drawer opens
  useEffect(() => {
    if (!open) return;
    let alive = true;
    void (async () => {
      try {
        const { data } = await waFetch<{ sessions?: LeadWhatsAppSession[] }>("whatsapp/sessions");
        const list = Array.isArray(data?.sessions) ? data.sessions : [];
        const connected =
          list.find((s) => s.status === "CONNECTED" && s.outboundEnabled !== false) ||
          list.find((s) => s.status === "CONNECTED") ||
          list[0] ||
          null;
        if (!alive) return;
        setSessions(list);
        setActiveSession((prev) => (prev && list.some((s) => s.id === prev.id) ? prev : connected));
      } catch {
        // Keep drawer usable with external wa.me fallback
      }
    })();
    return () => {
      alive = false;
    };
  }, [open]);

  // 2. Load messages for lead's phone (poll every 12s while open)
  useEffect(() => {
    if (!open || !cleanPhone || !activeSession?.id) {
      setMessages([]);
      return;
    }
    let alive = true;
    const loadConversation = async (silent = false) => {
      if (!silent) setLoadingMessages(true);
      try {
        const scope = manualSessionId || "all";
        const query = new URLSearchParams({ search: cleanPhone, sessionId: scope, limit: "5" });
        const { data } = await waFetch<{ conversations?: Array<{ jid?: string; sessionId?: string }> }>(
          `whatsapp/conversations?${query.toString()}`,
        );
        const conv = data?.conversations?.[0];
        if (conv?.jid) {
          const resolvedSessionId = manualSessionId || conv.sessionId || activeSession.id;
          if (alive && !manualSessionId && conv.sessionId) {
            setConversationSessionId(conv.sessionId);
            const matched = sessions.find((s) => s.id === conv.sessionId);
            if (matched && matched.id !== activeSession.id) setActiveSession(matched);
          }
          const msgQuery = new URLSearchParams({ sessionId: resolvedSessionId, limit: "50" });
          const msgRes = await waFetch<{ messages?: LeadWhatsAppMessage[] }>(
            `whatsapp/conversations/${encodeURIComponent(conv.jid)}/messages?${msgQuery.toString()}`,
          );
          if (alive) setMessages(Array.isArray(msgRes.data?.messages) ? msgRes.data.messages : []);
        } else if (alive) {
          setMessages([]);
        }
      } catch {
        // Leave existing messages intact on transient polling errors
      } finally {
        if (alive && !silent) setLoadingMessages(false);
      }
    };

    void loadConversation(false);
    const poll = setInterval(() => void loadConversation(true), 12_000);
    return () => {
      alive = false;
      clearInterval(poll);
    };
  }, [open, cleanPhone, activeSession?.id, manualSessionId, sessions]);

  // 3. Load approved Meta templates when active session is META_CLOUD
  useEffect(() => {
    if (!open || !activeSession?.id || activeSession.provider !== "META_CLOUD") {
      setTemplates([]);
      return;
    }
    let alive = true;
    void (async () => {
      try {
        const q = new URLSearchParams({ sessionId: activeSession.id });
        const { data } = await waFetch<any>(`whatsapp/templates?${q.toString()}`);
        const list: LeadMetaTemplate[] = Array.isArray(data?.templates)
          ? data.templates
          : Array.isArray(data)
            ? data
            : [];
        if (alive) setTemplates(list.filter((tpl) => tpl.status === "APPROVED"));
      } catch {
        if (alive) setTemplates([]);
      }
    })();
    return () => {
      alive = false;
    };
  }, [open, activeSession?.id, activeSession?.provider]);

  useEffect(() => {
    if (activeTab === "chat" && messages.length > 0) {
      messagesEndRef.current?.scrollIntoView?.({ behavior: "smooth" });
    }
  }, [messages, activeTab]);

  const templateVarIndexes = useMemo(() => {
    if (!activeTemplate) return [];
    const body = activeTemplate.components?.find((c) => c.type === "BODY")?.text || "";
    const found = new Set<number>();
    for (const match of body.matchAll(/\{\{\s*(\d+)\s*\}\}/g)) {
      found.add(Number(match[1]));
    }
    return Array.from(found).sort((a, b) => a - b);
  }, [activeTemplate]);

  const filledTemplateBody = useMemo(() => {
    if (!activeTemplate) return "";
    const body = activeTemplate.components?.find((c) => c.type === "BODY")?.text || activeTemplate.name;
    return body.replace(/\{\{\s*(\d+)\s*\}\}/g, (_, n) => templateVars[Number(n)]?.trim() || `{{${n}}}`);
  }, [activeTemplate, templateVars]);

  const handleSelectQuickTemplate = useCallback((text: string) => {
    setActiveTemplate(null);
    setTemplateVars({});
    setMessageText(text);
    setActiveTab("chat");
  }, []);

  const handleSelectMetaTemplate = useCallback((tpl: LeadMetaTemplate) => {
    setActiveTemplate(tpl);
    setTemplateVars({});
    setActiveTab("chat");
  }, []);

  const handleCancelTemplate = useCallback(() => {
    setActiveTemplate(null);
    setTemplateVars({});
  }, []);

  const handleSendMessage = useCallback(async () => {
    const targetSessionId = conversationSessionId || activeSession?.id;
    if (!messageText.trim() || !targetSessionId || !lead) return;
    if (!standardPhone) {
      toast.error(isEn ? "Phone number is required" : "رقم الهاتف غير متوفر");
      return;
    }

    setIsSending(true);
    const textToSend = messageText.trim();
    try {
      const { ok, data } = await waFetch<{ success?: boolean; code?: string; error?: string }>(
        "whatsapp/messages/send",
        {
          method: "POST",
          body: JSON.stringify({ sessionId: targetSessionId, to: standardPhone, text: textToSend }),
        },
      );
      if (ok && data?.success) {
        toast.success(isEn ? "WhatsApp message sent" : "تم إرسال رسالة الواتساب");
        setMessages((prev) => [
          ...prev,
          { id: `opt_${Date.now()}`, fromMe: true, content: textToSend, createdAt: new Date().toISOString(), status: "SENT" },
        ]);
        setMessageText("");
        onMessageSent?.(lead);
      } else if (data?.code === "WA_24H_WINDOW_CLOSED") {
        toast.error(
          isEn
            ? "24h window closed. Choose an approved template from the Templates tab."
            : "نافذة الـ 24 ساعة مغلقة. اختر قالباً معتمداً من تبويب القوالب.",
        );
        setActiveTab("templates");
      } else {
        toast.error(data?.error || (isEn ? "Failed to send message" : "تعذر إرسال الرسالة"));
      }
    } catch {
      toast.error(isEn ? "Failed to send message" : "فشل إرسال الرسالة");
    } finally {
      setIsSending(false);
    }
  }, [conversationSessionId, activeSession?.id, messageText, lead, standardPhone, isEn, onMessageSent]);

  const handleSendTemplate = useCallback(async () => {
    const targetSessionId = conversationSessionId || activeSession?.id;
    if (!activeTemplate || !targetSessionId || !lead) return;
    if (!standardPhone) {
      toast.error(isEn ? "Phone number is required" : "رقم الهاتف غير متوفر");
      return;
    }
    const missing = templateVarIndexes.filter((n) => !(templateVars[n] || "").trim());
    if (missing.length > 0) {
      toast.error(
        isEn
          ? `Fill variables: {{${missing.join("}}, {{")}}}`
          : `املأ المتغيرات: {{${missing.join("}}, {{")}}}`,
      );
      return;
    }

    setIsSending(true);
    try {
      const { ok, data } = await waFetch<{ success?: boolean; error?: string }>(
        "whatsapp/messages/send-template",
        {
          method: "POST",
          body: JSON.stringify({
            sessionId: targetSessionId,
            to: standardPhone,
            templateId: activeTemplate.name,
            parameters: {
              name: activeTemplate.name,
              language: activeTemplate.language || "ar",
              components: [
                {
                  type: "BODY",
                  parameters: templateVarIndexes.map((n) => ({ type: "text", text: templateVars[n].trim() })),
                },
              ],
            },
            templateBody: filledTemplateBody,
          }),
        },
      );
      if (ok && data?.success) {
        toast.success(isEn ? "Approved template sent" : "تم إرسال القالب المعتمد");
        setMessages((prev) => [
          ...prev,
          {
            id: `opt_${Date.now()}`,
            fromMe: true,
            content: `${activeTemplate.name}\n${filledTemplateBody}`,
            createdAt: new Date().toISOString(),
            status: "SENT",
          },
        ]);
        handleCancelTemplate();
        onMessageSent?.(lead);
      } else {
        toast.error(data?.error || (isEn ? "Failed to send template" : "تعذر إرسال القالب"));
      }
    } catch {
      toast.error(isEn ? "Failed to send template" : "فشل إرسال القالب");
    } finally {
      setIsSending(false);
    }
  }, [
    conversationSessionId,
    activeSession?.id,
    activeTemplate,
    lead,
    standardPhone,
    templateVarIndexes,
    templateVars,
    filledTemplateBody,
    isEn,
    handleCancelTemplate,
    onMessageSent,
  ]);

  const sessionDisplay =
    activeSession?.metaDisplayPhoneNumber ||
    activeSession?.phoneNumber ||
    activeSession?.name ||
    (isEn ? "Platform WhatsApp" : "واتساب المنصة");

  return {
    sessions,
    activeSession,
    sessionDisplay,
    handleSelectSession,
    messages,
    loadingMessages,
    messagesEndRef,
    templates,
    quickTemplates,
    activeTab,
    setActiveTab,
    messageText,
    setMessageText,
    isSending,
    activeTemplate,
    templateVars,
    setTemplateVars,
    templateVarIndexes,
    filledTemplateBody,
    externalWaUrl,
    handleSelectQuickTemplate,
    handleSelectMetaTemplate,
    handleCancelTemplate,
    handleSendMessage,
    handleSendTemplate,
  };
}
