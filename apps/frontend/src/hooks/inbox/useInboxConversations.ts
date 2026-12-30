import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useAuth } from "../useAuthSimple";
import { useCompany } from "../../contexts/CompanyContext";
import { companyApi } from "../../contexts/RecordCompany";
import { apiClient } from "../../services/apiClient";
import { InboxConversation, InboxTab } from "../../types/inbox.types";
import { parseInboxConversationMetadata } from "../../utils/inboxConversationMetadata";
import { MyCompany } from "../useMyCompanies";
import {
  CompanyPage,
  mergeCompanyRows,
  nextCompany,
  readCompanyPage,
} from "../../utils/companyPages";

export interface Message {
  id: string;
  content: string;
  senderId: string;
  senderName: string;
  senderType?: 'AI' | 'META_EXTERNAL' | 'STAFF' | 'CUSTOMER';
  timestamp: Date;
  type:
    | "text"
    | "image"
    | "file"
    | "video"
    | "audio"
    | "template"
    | "IMAGE"
    | "FILE"
    | "VIDEO"
    | "AUDIO"
    | "TEMPLATE";
  isFromCustomer: boolean;
  status: "sending" | "sent" | "delivered" | "read" | "error";
  conversationId: string;
  fileUrl?: string;
  fileName?: string;
  fileSize?: number;
  metadata?: any;
  attachments?: any[];
  isAIResponse?: boolean;
  deliveryStatus?: "PENDING" | "SENT" | "FAILED";
  failureReason?: string | null;
  facebookMessageId?: string | null;
}

// Helper to safely parse dates
const safeDate = (date: any): Date => {
  if (!date) return new Date();
  try {
    const parsed = new Date(date);
    if (isNaN(parsed.getTime())) {
      return new Date();
    }
    return parsed;
  } catch (e) {
    return new Date();
  }
};

const serializeConversationMetadata = (metadata: unknown): string => {
  try {
    return JSON.stringify(metadata ?? null);
  } catch (_error) {
    return "";
  }
};

// Helper to parse messages (unified logic)
const parseMessage = (msg: any): Message => {
  let md: any = null;

  if (msg.metadata) {
    try {
      md =
        typeof msg.metadata === "string"
          ? JSON.parse(msg.metadata)
          : msg.metadata;
    } catch (e) {
      // Failed to parse metadata, continue with default values
    }
  }

  // Determine sender type, AI flag, and sender name
  let senderType: 'AI' | 'META_EXTERNAL' | 'STAFF' | 'CUSTOMER' = 'CUSTOMER';
  let isAIResponse = false;
  let senderName = "العميل";

  if (!msg.isFromCustomer) {
    const rawSource = md?.source || msg.source;
    const isExplicitAi =
      msg.senderType === 'AI' ||
      md?.senderType === 'AI' ||
      rawSource === 'ai_reply' ||
      msg.senderId === 'ai' ||
      msg.isAIResponse === true ||
      md?.isAIResponse === true;

    const isExplicitMeta =
      !isExplicitAi &&
      (msg.senderType === 'META_EXTERNAL' ||
        md?.senderType === 'META_EXTERNAL' ||
        rawSource === 'page_reply' ||
        (!msg.senderId && !md?.employeeId && (md?.isFacebookReply || md?.platform === 'facebook')));

    if (isExplicitAi) {
      senderType = 'AI';
      isAIResponse = true;
      senderName = md?.employeeName || (msg.senderName && msg.senderName !== 'موظف' ? msg.senderName : 'الذكاء الاصطناعي');
    } else if (isExplicitMeta) {
      senderType = 'META_EXTERNAL';
      isAIResponse = false;
      senderName = md?.employeeName || (msg.senderName && msg.senderName !== 'موظف' ? msg.senderName : 'فيسبوك (Meta)');
    } else {
      senderType = 'STAFF';
      isAIResponse = false;
      if (md?.employeeName) {
        senderName = md.employeeName;
      } else if (msg.senderName && msg.senderName !== "موظف") {
        senderName = msg.senderName;
      } else if (msg.sender?.name && msg.sender.name !== "موظف") {
        senderName = msg.sender.name;
      } else {
        senderName = "موظف";
      }
    }
  }

  // Parse attachments if string
  let attachments = msg.attachments;
  if (typeof attachments === "string") {
    try {
      attachments = JSON.parse(attachments);
    } catch (e) {
      attachments = [];
    }
  }

  const msgType = msg.type || "text";
  const isMedia = [
    "image",
    "file",
    "video",
    "audio",
    "IMAGE",
    "FILE",
    "VIDEO",
    "AUDIO",
  ].includes(msgType);

  // Delivery status resolution
  let deliveryStatus: "PENDING" | "SENT" | "FAILED" | undefined =
    msg.deliveryStatus || md?.deliveryStatus || undefined;
  if (!deliveryStatus) {
    if (msg.isFromCustomer) {
      deliveryStatus = "SENT";
    } else if (md?.sentToFacebook || md?.facebookMessageId) {
      deliveryStatus = "SENT";
    } else if (md?.messengerStatus === "sent" || md?.messengerStatus === "sent_via_tag") {
      deliveryStatus = "SENT";
    } else if (md?.messengerStatus === "failed" || md?.messengerStatus === "window_closed" || md?.facebookSendError) {
      deliveryStatus = "FAILED";
    } else if (md?.instantSave || md?.messengerStatus === "pending") {
      deliveryStatus = "PENDING";
    }
  }

  const failureReason =
    msg.failureReason ||
    md?.failureReason ||
    md?.messengerError ||
    md?.facebookErrorMessage ||
    null;
  const facebookMessageId =
    msg.facebookMessageId ||
    md?.facebookMessageId ||
    md?.messengerMessageId ||
    null;

  let status: "sending" | "sent" | "delivered" | "read" | "error" = "delivered";
  if (deliveryStatus === "FAILED" || msg.status === "error") {
    status = "error";
  } else if (deliveryStatus === "PENDING" || msg.status === "sending") {
    status = "sending";
  } else if (deliveryStatus === "SENT" || msg.status === "sent") {
    status = "sent";
  } else if (msg.status === "read" || msg.isRead) {
    status = "read";
  }

  return {
    id: msg.id,
    content: msg.content,
    senderId: isAIResponse ? 'ai' : (msg.sender?.id || msg.senderId || (senderType === 'META_EXTERNAL' ? 'meta' : "unknown")),
    senderName,
    senderType,
    timestamp: safeDate(msg.timestamp || msg.createdAt),
    type: msgType,
    isFromCustomer: msg.isFromCustomer,
    status,
    deliveryStatus,
    failureReason,
    facebookMessageId,
    conversationId: msg.conversationId,
    fileUrl: msg.fileUrl || (isMedia ? msg.content : undefined),
    fileName: msg.fileName,
    fileSize: msg.fileSize,
    metadata: md,
    attachments: attachments,
    isAIResponse,
  };
};

const timeOfConversation = (c: InboxConversation): number =>
  c.lastMessageTime.getTime();

const conversationKey = (c: Pick<InboxConversation, "id" | "companyId">): string =>
  `${c.companyId ?? ""}:${c.id}`;

const formatConversationRow = (
  conv: any,
  extra?: { companyId?: string; companyName?: string },
): InboxConversation => {
  const metadata = parseInboxConversationMetadata(conv.metadata);
  let currentTab: InboxTab = "all";
  const status = (conv.status || "active").toLowerCase();

  if (status === "resolved" || status === "done") {
    currentTab = "done";
  } else if (
    status === "active" ||
    status === "open" ||
    status === "pending"
  ) {
    const metadataTab = metadata?.tab || metadata?.inboxTab;
    if (
      metadataTab &&
      ["main", "general", "requests", "spam"].includes(metadataTab)
    ) {
      currentTab = metadataTab as InboxTab;
    } else {
      currentTab = "main";
    }
  }

  return {
    id: conv.id,
    ...(extra?.companyId ? { companyId: extra.companyId } : {}),
    ...(extra?.companyName ? { companyName: extra.companyName } : {}),
    customerId: conv.customerId,
    customerName: conv.customer?.name || conv.customerName || "عميل",
    customerAvatar: conv.customer?.avatar || conv.customerAvatar,
    lastMessage: conv.lastMessage || "لا توجد رسائل",
    lastMessageTime: safeDate(conv.lastMessageTime || conv.updatedAt),
    unreadCount: conv.unreadCount || 0,
    platform: "facebook" as const,
    tab: currentTab,
    status:
      status === "resolved" || status === "done"
        ? "done"
        : status === "pending"
          ? "pending"
          : "open",
    assignedTo: conv.assignedTo || null,
    assignedToName: conv.assignedToName || null,
    tags: conv.tags || [],
    priority: conv.priority || false,
    aiEnabled: conv.aiEnabled !== false,
    aiPausedUntil: conv.aiPausedUntil || (metadata as any)?.aiPausedUntil || null,
    snoozedUntil: conv.snoozedUntil
      ? safeDate(conv.snoozedUntil)
      : metadata?.snoozedUntil
        ? safeDate(metadata.snoozedUntil)
        : null,
    archived: conv.archived || false,
    muted: conv.muted || false,
    lastStatusChange: safeDate(conv.lastStatusChange || conv.updatedAt),
    firstResponseTime: conv.firstResponseTime || null,
    avgResponseTime: conv.avgResponseTime || null,
    pageName: conv.pageName,
    pageId: conv.pageId,
    metadata,
    lastMessageIsFromCustomer: conv.lastMessageIsFromCustomer,
    hasUnreadMessages: conv.hasUnreadMessages,
    postId: (() => {
      if (conv.postId) return conv.postId;
      if (metadata?.postId) return metadata.postId;
      return null;
    })(),
    postDetails: null,
    postDetailsUnavailable: false,
    lastInboundAt: conv.lastInboundAt || null,
    windowExpiresAt: conv.windowExpiresAt || null,
    isWindowExpired: (() => {
      if (conv.windowExpiresAt) {
        return Date.now() > new Date(conv.windowExpiresAt).getTime();
      }
      if (conv.lastInboundAt) {
        return (
          Date.now() >
          new Date(conv.lastInboundAt).getTime() + 24 * 60 * 60 * 1000
        );
      }
      if (
        conv.lastMessageIsFromCustomer &&
        (conv.lastMessageTime || conv.updatedAt)
      ) {
        const msgTime = safeDate(conv.lastMessageTime || conv.updatedAt).getTime();
        if (Date.now() - msgTime <= 24 * 60 * 60 * 1000) {
          return false;
        }
      }
      return Boolean(conv.isWindowExpired);
    })(),
    hasFailedDelivery: Boolean(
      conv.hasFailedDelivery || conv.lastMessageDeliveryStatus === "FAILED",
    ),
    lastMessageDeliveryStatus: conv.lastMessageDeliveryStatus || null,
    lastMessageFailureReason: conv.lastMessageFailureReason || null,
  };
};

export const useInboxConversations = (
  companies: MyCompany[] = [],
  openCompanyId?: string,
) => {
  const { user: _user } = useAuth();
  const { companyId: ctxCompanyId } = useCompany();
  const singleCompanyId = openCompanyId ?? ctxCompanyId;

  const companiesRef = useRef<MyCompany[]>(companies);
  companiesRef.current = companies;
  const companiesKey = companies.map((c) => c.id).join(",");

  const [rows, setConversations] = useState<InboxConversation[]>([]);
  const [pages, setPages] = useState<Map<string, CompanyPage>>(new Map());
  // One company keeps the server's own order. With several, a row that waits for another company stays in `rows`.
  const conversations = useMemo(
    () => (companies.length > 1 ? mergeCompanyRows(rows, pages, timeOfConversation) : rows),
    [companies.length, pages, rows],
  );
  const [selectedConversation, setSelectedConversation] =
    useState<InboxConversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [missingCompanies, setMissingCompanies] = useState<string[]>([]);
  const [messagesPage, setMessagesPage] = useState(1);
  const [hasMoreMessages, setHasMoreMessages] = useState(false);

  // Conversations pagination & filtering
  const [conversationsPage, setConversationsPage] = useState(1);
  const [hasMoreConversations, setHasMoreConversations] = useState(false);

  // Track current tab for pagination to work correctly
  const currentTabRef = useRef<string>("all");

  // Track the last channel filter so "load more" pagination respects it.
  const lastChannelRef = useRef<string | undefined>(undefined);

  // Track the last priority filter so "load more" pagination respects it.
  const lastPriorityRef = useRef<boolean | undefined>(undefined);

  // Track the last search & message search filter for pagination
  const lastSearchRef = useRef<string | undefined>(undefined);
  const lastSearchInMessagesRef = useRef<boolean | undefined>(undefined);

  const currentConversationIdRef = useRef<string | null>(null);
  const requestSeqRef = useRef(0);
  const loadingMoreRef = useRef(false);
  const pagesRef = useRef(pages);
  const keepPages = (next: Map<string, CompanyPage>) => {
    pagesRef.current = next;
    setPages(next);
  };
  const rowsRef = useRef<InboxConversation[]>([]);
  rowsRef.current = rows;
  const selectedRef = useRef<InboxConversation | null>(null);
  selectedRef.current = selectedConversation;

  const getConversationCompanyId = useCallback(
    (id: string): string | undefined => {
      if (selectedRef.current?.id === id) return selectedRef.current.companyId;
      return rowsRef.current.find((c) => c.id === id)?.companyId;
    },
    [],
  );

  // Store counts from API
  const [apiCounts, setApiCounts] = useState<{
    total: number;
    unreplied: number;
    priority: number;
  }>({ total: 0, unreplied: 0, priority: 0 });

  useEffect(() => {
    requestSeqRef.current++;
    keepPages(new Map());
  }, [companiesKey]);

  // Load conversations
  const loadConversations = useCallback(
    async (
      pageNum = 1,
      append = false,
      tab: string = "all",
      search?: string,
      channel?: string,
      priority?: boolean,
      searchInMessages?: boolean,
    ) => {
      const listCompanies = companiesRef.current;

      if (pageNum === 1 && !append) {
        currentTabRef.current = tab;
      }
      if (channel) lastChannelRef.current = channel;
      if (priority !== undefined) lastPriorityRef.current = priority;
      lastSearchRef.current = search;
      lastSearchInMessagesRef.current = searchInMessages;

      const isPriority =
        priority !== undefined ? priority : lastPriorityRef.current || false;

      if (listCompanies.length > 0) {
        const seq =
          pageNum === 1 && !append
            ? ++requestSeqRef.current
            : requestSeqRef.current;

        const baseParams: Record<string, any> = {
          limit: isPriority ? 200 : 50,
          tab,
          ...(search && search.trim() ? { search: search.trim() } : {}),
          ...(searchInMessages
            ? { searchInMessages: "true", searchScope: "all" }
            : {}),
          ...(channel ? { channel } : {}),
          ...(isPriority ? { priority: "true" } : {}),
        };

        if (pageNum === 1 && !append) {
          setLoading(true);
          setError(null);
          setMissingCompanies([]);
          setConversationsPage(1);

          try {
            const results = await Promise.allSettled(
              listCompanies.map(async (co) => {
                const response = await companyApi(co.id).get(`conversations`, {
                  params: { ...baseParams, page: 1 },
                  _skipErrorToast: true,
                });
                return { co, response };
              }),
            );

            if (seq !== requestSeqRef.current) return;

            const pages = new Map<string, CompanyPage>();
            const allRows: InboxConversation[] = [];
            const failedNames: string[] = [];
            let total = 0;
            let unreplied = 0;
            let priorityCount = 0;

            for (let i = 0; i < results.length; i++) {
              const settled = results[i];
              const co = listCompanies[i];
              if (settled.status === "fulfilled") {
                const result = settled.value.response.data || {};
                const data = result.data || result || [];
                const pagination = result.pagination || {};
                const counts = result.counts || {};
                total += counts.total ?? 0;
                unreplied += counts.unreplied ?? 0;
                priorityCount += counts.priority ?? 0;

                const rows = Array.isArray(data)
                  ? data.map((conv: any) =>
                      formatConversationRow(conv, {
                        companyId: co.id,
                        companyName: co.name,
                      }),
                    )
                  : [];
                const hasMore = Boolean(
                  pagination.hasNextPage || pagination.hasMore,
                );
                pages.set(
                  co.id,
                  readCompanyPage(rows, 1, hasMore, timeOfConversation),
                );
                allRows.push(...rows);
              } else {
                const status = (settled.reason as any)?.response?.status;
                if (status !== 403) {
                  failedNames.push(co.name);
                }
              }
            }

            keepPages(pages);
            setApiCounts({ total, unreplied, priority: priorityCount });
            setMissingCompanies(failedNames);

            const dedupMap = new Map<string, InboxConversation>();
            allRows.forEach((c) => dedupMap.set(conversationKey(c), c));
            setConversations(Array.from(dedupMap.values()));
            setHasMoreConversations(nextCompany(pages) !== null);
          } catch (err: any) {
            if (seq !== requestSeqRef.current) return;
            console.error("❌ Error loading conversations:", err);
            setError(err.message || "فشل في تحميل المحادثات");
          } finally {
            if (seq === requestSeqRef.current) {
              setLoading(false);
            }
          }
          return;
        }

        // Load more for multi-company
        if (loadingMoreRef.current) return;
        const nextId = nextCompany(pagesRef.current);
        if (!nextId) {
          setHasMoreConversations(false);
          return;
        }
        const from = pagesRef.current.get(nextId);
        const nextPage = (from?.page ?? 1) + 1;
        const coName = listCompanies.find((c) => c.id === nextId)?.name;

        loadingMoreRef.current = true;
        try {
          const response = await companyApi(nextId).get(`conversations`, {
            params: { ...baseParams, page: nextPage },
            _skipErrorToast: true,
          });
          if (seq !== requestSeqRef.current) return;

          const result = response.data || {};
          const data = result.data || result || [];
          const pagination = result.pagination || {};
          const rows = Array.isArray(data)
            ? data.map((conv: any) =>
                formatConversationRow(conv, {
                  companyId: nextId,
                  companyName: coName,
                }),
              )
            : [];
          const hasMore = Boolean(pagination.hasNextPage || pagination.hasMore);

          const nextPages = new Map(pagesRef.current);
          nextPages.set(
            nextId,
            readCompanyPage(rows, nextPage, hasMore, timeOfConversation),
          );
          keepPages(nextPages);

          setConversations((prev) => {
            const existing = new Set(prev.map(conversationKey));
            return [
              ...prev,
              ...rows.filter((r) => !existing.has(conversationKey(r))),
            ];
          });
          setConversationsPage(nextPage);
          setHasMoreConversations(nextCompany(nextPages) !== null);
        } catch (err: any) {
          if (seq !== requestSeqRef.current) return;
          const status = err?.response?.status;
          if (status !== 403 && coName) {
            setMissingCompanies((prev) =>
              prev.includes(coName) ? prev : [...prev, coName],
            );
          }
          const nextPages = new Map(pagesRef.current);
          const cur = nextPages.get(nextId);
          if (cur) {
            nextPages.set(nextId, { ...cur, hasMore: false });
          }
          keepPages(nextPages);
          setHasMoreConversations(nextCompany(nextPages) !== null);
        } finally {
          loadingMoreRef.current = false;
        }
        return;
      }

      // Single-company path: preserve exact current behavior
      if (!singleCompanyId) return;
      const seq =
        pageNum === 1 && !append
          ? ++requestSeqRef.current
          : requestSeqRef.current;

      try {
        setConversationsPage(pageNum);
        if (pageNum === 1) {
          setLoading(true);
          setMissingCompanies([]);
          currentTabRef.current = tab; // Update current tab
        }
        setError(null);

        const response = await apiClient.get(`conversations`, {
          params: {
            companyId: singleCompanyId,
            limit: isPriority ? 200 : 50, // Load all priority chats at once with higher limit
            page: pageNum,
            tab: tab,
            ...(search && search.trim() ? { search: search.trim() } : {}), // 🆕 Add search parameter
            ...(searchInMessages
              ? { searchInMessages: "true", searchScope: "all" }
              : {}), // 🆕 Opt-in message text search
            ...(channel ? { channel } : {}), // 🆕 Filter by channel (e.g. INSTAGRAM)
            ...(isPriority ? { priority: "true" } : {}), // 🆕 Server-side priority filter
          },
        });

        if (seq !== requestSeqRef.current) return;

        const result = response.data || {};
        const data = result.data || result || [];
        const pagination = result.pagination || {};
        const counts = result.counts || {};

        // Update API counts
        if (
          counts.total !== undefined ||
          counts.unreplied !== undefined ||
          counts.priority !== undefined
        ) {
          setApiCounts((prev) => ({
            total: counts.total ?? prev.total,
            unreplied: counts.unreplied ?? prev.unreplied,
            priority: counts.priority ?? prev.priority,
          }));
        }

        // Check for more conversations
        setHasMoreConversations(
          pagination.hasNextPage || pagination.hasMore || false,
        );
        setConversationsPage(pageNum);

        const formattedConversations: InboxConversation[] = data.map(
          (conv: any) => formatConversationRow(conv),
        );

        // Deduplicate
        const conversationsMap = new Map<string, InboxConversation>();
        formattedConversations.forEach((conv) => {
          conversationsMap.set(conv.id, conv);
        });
        const deduplicatedConversations = Array.from(conversationsMap.values());

        if (append && pageNum > 1) {
          setConversations((prev) => {
            const existingIds = new Set(prev.map((c) => c.id));
            const newConversations = deduplicatedConversations.filter(
              (c) => !existingIds.has(c.id),
            );
            return [...prev, ...newConversations];
          });
        } else {
          setConversations(deduplicatedConversations); // Replace entirely for new page or tab switch
        }
      } catch (err: any) {
        if (seq !== requestSeqRef.current) return;
        console.error("❌ Error loading conversations:", err);
        setError(err.message || "فشل في تحميل المحادثات");
      } finally {
        if (pageNum === 1 && seq === requestSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [singleCompanyId, companiesKey],
  );

  // Load more conversations - now uses currentTabRef and lastPriorityRef to ensure correct pagination
  const loadMoreConversations = useCallback(() => {
    if (hasMoreConversations && !loading) {
      loadConversations(
        conversationsPage + 1,
        true,
        currentTabRef.current,
        lastSearchRef.current,
        lastChannelRef.current,
        lastPriorityRef.current,
        lastSearchInMessagesRef.current,
      );
    }
  }, [hasMoreConversations, loading, conversationsPage, loadConversations]);

  // Load messages for a conversation
  const loadMessages = useCallback(
    async (conversationId: string, pageNum = 1, targetCompanyId?: string) => {
      const convCompanyId =
        targetCompanyId ?? getConversationCompanyId(conversationId);
      if (!conversationId || (!convCompanyId && !singleCompanyId)) return;

      if (pageNum === 1) {
        currentConversationIdRef.current = conversationId;
        setMessages([]);
      } else if (currentConversationIdRef.current !== conversationId) {
        return;
      }

      const api = companyApi(convCompanyId);

      try {
        setLoadingMessages(true);

        const response = await api.get(
          `/conversations/${conversationId}/messages`,
          {
            params: {
              ...(convCompanyId ? {} : { companyId: singleCompanyId }),
              page: pageNum,
              limit: 50,
            },
          },
        );

        if (currentConversationIdRef.current !== conversationId) return;

        const result = response.data || {};
        const data = result.data || result || [];
        const pagination = result.pagination || {};

        setHasMoreMessages(
          pagination.hasNextPage || pagination.hasMore || false,
        );
        setMessagesPage(pageNum);

        const formattedMessages: Message[] = data.map(parseMessage);

        // Deduplicate
        const messagesMap = new Map<string, Message>();
        formattedMessages.forEach((msg) => messagesMap.set(msg.id, msg));
        const deduplicatedMessages = Array.from(messagesMap.values());

        if (pageNum === 1) {
          setMessages(deduplicatedMessages);
        } else {
          setMessages((prev) => {
            const existingIds = new Set(prev.map((m) => m.id));
            const newMessages = deduplicatedMessages.filter(
              (m) => !existingIds.has(m.id),
            );
            const result = [...newMessages, ...prev];
            return result;
          });
        }
      } catch (err: any) {
        console.error("❌ Error loading messages:", err);
        setError(err.message || "فشل في تحميل الرسائل");
      } finally {
        setLoadingMessages(false);
      }
    },
    [singleCompanyId, getConversationCompanyId],
  );

  const loadMoreMessages = useCallback(() => {
    if (selectedConversation && hasMoreMessages && !loadingMessages) {
      loadMessages(
        selectedConversation.id,
        messagesPage + 1,
        selectedConversation.companyId,
      );
    }
  }, [
    selectedConversation,
    hasMoreMessages,
    loadingMessages,
    messagesPage,
    loadMessages,
  ]);

  // Select conversation
  const selectConversation = useCallback(
    async (conversation: InboxConversation | null) => {
      const targetCo = conversation?.companyId;
      const api = companyApi(targetCo);
      setSelectedConversation(conversation);
      if (conversation) {
        // 🆕 Save selected conversation ID to localStorage for persistence after refresh
        localStorage.setItem("selectedConversationId", conversation.id);
        if (targetCo) {
          localStorage.setItem("selectedConversationCompanyId", targetCo);
        } else {
          localStorage.removeItem("selectedConversationCompanyId");
        }

        loadMessages(conversation.id, 1, targetCo);
        // 🔧 FIX: Always mark conversation as read when opened (even if unreadCount is 0, to sync with backend)
        // This ensures backend state is updated and unreadCount is recalculated
        try {
          const response = await api.post(
            `/conversations/${conversation.id}/read`,
          );
          // Update local state with response data
          // 🔧 FIX: Use unreadCount from response (backend calculates it correctly)
          const newUnreadCount =
            response.data?.unreadCount ??
            response.data?.conversation?.unreadCount ??
            0;
          if (currentConversationIdRef.current === conversation.id) {
            setSelectedConversation((prev) =>
              prev && prev.id === conversation.id && prev.companyId === targetCo
                ? { ...prev, unreadCount: newUnreadCount }
                : prev,
            );
          }
          setConversations((prev) =>
            prev.map((conv) =>
              conv.id === conversation.id && conv.companyId === targetCo
                ? { ...conv, unreadCount: newUnreadCount }
                : conv,
            ),
          );
        } catch (error: any) {
          console.error("Failed to mark conversation as read:", error);
        }
      } else {
        // 🆕 Clear saved conversation ID when deselecting
        localStorage.removeItem("selectedConversationId");
        localStorage.removeItem("selectedConversationCompanyId");
        setMessages([]);
        currentConversationIdRef.current = null;
      }
    },
    [loadMessages, setConversations],
  );

  // Update selected conversation from list updates
  useEffect(() => {
    if (selectedConversation && conversations.length > 0) {
      const updatedConversation = conversations.find(
        (c) => c.id === selectedConversation.id,
      );
      const updatedMetadataSnapshot = serializeConversationMetadata(
        updatedConversation?.metadata,
      );
      const selectedMetadataSnapshot = serializeConversationMetadata(
        selectedConversation.metadata,
      );
      if (
        updatedConversation &&
        (updatedConversation.status !== selectedConversation.status ||
          updatedConversation.assignedTo !== selectedConversation.assignedTo ||
          updatedConversation.assignedToName !==
            selectedConversation.assignedToName ||
          updatedConversation.priority !== selectedConversation.priority ||
          updatedConversation.postId !== selectedConversation.postId ||
          updatedConversation.lastMessage !== selectedConversation.lastMessage ||
          updatedConversation.unreadCount !== selectedConversation.unreadCount ||
          updatedConversation.lastMessageTime.getTime() !==
            selectedConversation.lastMessageTime.getTime() ||
          updatedConversation.isWindowExpired !== selectedConversation.isWindowExpired ||
          updatedConversation.windowExpiresAt !== selectedConversation.windowExpiresAt ||
          updatedConversation.hasFailedDelivery !== selectedConversation.hasFailedDelivery ||
          updatedConversation.lastMessageDeliveryStatus !== selectedConversation.lastMessageDeliveryStatus ||
          updatedMetadataSnapshot !== selectedMetadataSnapshot)
      ) {
        const postDetails =
          selectedConversation.postDetails ||
          updatedConversation.postDetails ||
          null;
        setSelectedConversation({
          ...updatedConversation,
          postDetails: postDetails,
        });
      }
    }
  }, [conversations, selectedConversation]);

  // Initial load - load default 'all' tab if not called externally
  // But since component calls it, we might want to skip auto-load or default to something
  useEffect(() => {
    // We let the component trigger the first load to control the tab
  }, []);

  // 🆕 Restore selected conversation from localStorage after conversations are loaded
  const restoredRef = useRef(false);
  useEffect(() => {
    if (
      restoredRef.current ||
      conversations.length === 0 ||
      selectedConversation
    )
      return;

    const savedConversationId = localStorage.getItem("selectedConversationId");
    const savedCompanyId = localStorage.getItem(
      "selectedConversationCompanyId",
    );
    if (savedConversationId) {
      const savedConversation = conversations.find(
        (c) =>
          c.id === savedConversationId &&
          (!savedCompanyId || !c.companyId || c.companyId === savedCompanyId),
      );
      if (savedConversation) {
        console.log("🔄 Restoring saved conversation:", savedConversationId);
        selectConversation(savedConversation);
        restoredRef.current = true;
      }
    }
  }, [conversations, selectedConversation, selectConversation]);

  // Selection state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const toggleSelection = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const selectAll = useCallback((ids: string[]) => {
    setSelectedIds(new Set(ids));
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedIds(new Set());
  }, []);

  const addMessage = useCallback((newMessage: any) => {
    setMessages((prev) => {
      // Check if message already exists by ID
      if (prev.some((m) => m.id === newMessage.id)) return prev;

      const formatted = parseMessage(newMessage);

      // 🆕 Check for optimistic message with same content (temp_ ID)
      // If we find a temp message with same content, replace it with real message
      const tempIndex = prev.findIndex(
        (m) =>
          m.id.startsWith("temp_") &&
          m.content === formatted.content &&
          !m.isFromCustomer,
      );

      if (tempIndex !== -1) {
        // Replace temp message with real message
        const updated = [...prev];
        updated[tempIndex] = formatted;
        return updated;
      }

      // 🆕 Also check if same content was sent within last 5 seconds (duplicate prevention)
      const now = new Date().getTime();
      const isDuplicate = prev.some(
        (m) =>
          m.content === formatted.content &&
          !m.isFromCustomer &&
          now - new Date(m.timestamp).getTime() < 5000,
      );

      if (isDuplicate) return prev;

      return [...prev, formatted];
    });
  }, []);

  const updateSelectedConversation = useCallback(
    (updates: Partial<InboxConversation>) => {
      setSelectedConversation((prev) =>
        prev ? { ...prev, ...updates } : null,
      );
      setConversations((prev) =>
        prev.map((conv) =>
          conv.id === selectedConversation?.id ? { ...conv, ...updates } : conv,
        ),
      );
    },
    [selectedConversation?.id],
  );

  const updateConversationInList = useCallback(
    (conversationId: string, updates: Partial<InboxConversation>) => {
      setSelectedConversation((prev) =>
        prev && prev.id === conversationId ? { ...prev, ...updates } : prev,
      );
      setConversations((prev) =>
        prev.map((conv) =>
          conv.id === conversationId ? { ...conv, ...updates } : conv,
        ),
      );
    },
    [],
  );

  // 🆕 Add a single conversation to the list (for URL loading)
  const addConversationToList = useCallback(
    (conversation: InboxConversation) => {
      setConversations((prev) => {
        // Check if conversation already exists
        if (prev.some((c) => c.id === conversation.id)) {
          // Update existing conversation
          return prev.map((c) => (c.id === conversation.id ? conversation : c));
        }
        // Add to beginning of list
        return [conversation, ...prev];
      });
    },
    [],
  );

  // 🆕 Update messages status to 'read' (for read receipts)
  const markMessagesAsRead = useCallback((watermark: number) => {
    setMessages((prev) =>
      prev.map((msg) => {
        // Only update outgoing messages (not from customer) that are sent/delivered
        if (
          !msg.isFromCustomer &&
          (msg.status === "sent" || msg.status === "delivered") &&
          new Date(msg.timestamp).getTime() <= watermark
        ) {
          return { ...msg, status: "read" as const };
        }
        return msg;
      }),
    );
  }, []);

  // 🆕 Update a single message in-place without reloading or resetting scroll position
  const updateMessage = useCallback(
    (messageId: string, updater: (prevMessage: Message) => Message) => {
      setMessages((prev) =>
        prev.map((msg) => (msg.id === messageId ? updater(msg) : msg)),
      );
    },
    [],
  );

  // 🆕 Remove a single message in-place without reloading or resetting scroll position
  const removeMessage = useCallback((messageId: string) => {
    setMessages((prev) => prev.filter((msg) => msg.id !== messageId));
  }, []);

  return {
    conversations,
    selectedConversation,
    messages,
    loading,
    loadingMessages,
    error,
    missingCompanies,
    getConversationCompanyId,
    selectConversation,
    loadConversations,
    loadMessages,
    loadMoreMessages,
    addMessage,
    updateMessage,
    removeMessage,
    hasMore: hasMoreMessages,
    hasMoreConversations,
    loadMoreConversations,
    updateSelectedConversation,
    updateConversationInList,
    selectedIds,
    toggleSelection,
    selectAll,
    clearSelection,
    apiCounts,
    // 🆕 Add conversation to list
    addConversationToList,
    // 🆕 Mark messages as read (for read receipts)
    markMessagesAsRead,
  };
};
