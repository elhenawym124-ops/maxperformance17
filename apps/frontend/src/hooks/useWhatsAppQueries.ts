import { useEffect, useRef, useState } from "react";
import {
  InfiniteData,
  useQuery,
  useInfiniteQuery,
  UseQueryOptions,
  UseInfiniteQueryOptions,
} from "@tanstack/react-query";
import { apiClient as api } from "../services/apiClient";
import { companyApi, useRecordCompanyId, type CompanyApi } from "../contexts/RecordCompany";
import { indexedDBStorage } from "../services/indexedDBStorage";
import type { MyCompany } from "./useMyCompanies";
import {
  mergeCompanyRows,
  nextCompany,
  readCompanyPage,
  type CompanyPage,
} from "../utils/companyPages";

const sessionCompanyMap = new Map<string, string>();
const sessionCompanyNameMap = new Map<string, string>();

export const registerSessionCompany = (
  sessionId?: string | null,
  companyId?: string | null,
  companyName?: string | null,
) => {
  if (!sessionId || sessionId === "all") return;
  if (companyId) {
    sessionCompanyMap.set(sessionId, companyId);
    if (companyName) sessionCompanyNameMap.set(sessionId, companyName);
  } else {
    sessionCompanyMap.delete(sessionId);
    sessionCompanyNameMap.delete(sessionId);
  }
};

export const getSessionCompanyId = (sessionId?: string | null): string | undefined =>
  sessionId ? sessionCompanyMap.get(sessionId) : undefined;

export const getSessionCompanyName = (sessionId?: string | null): string | undefined =>
  sessionId ? sessionCompanyNameMap.get(sessionId) : undefined;

export const clearSessionCompanyMap = () => {
  sessionCompanyMap.clear();
  sessionCompanyNameMap.clear();
};

/** API client scoped to the company that owns a WhatsApp session. */
export const sessionApi = (sessionId?: string | null): CompanyApi =>
  companyApi(getSessionCompanyId(sessionId));

const isForbiddenError = (err: unknown): boolean => {
  const status = (err as any)?.response?.status ?? (err as any)?.status;
  return status === 403;
};

const getOpenCompanyCacheKey = (): string => {
  if (typeof localStorage === "undefined") return "default";
  try {
    const raw = localStorage.getItem("user");
    if (!raw) return "default";
    const parsed = JSON.parse(raw);
    return parsed?.companyId || parsed?.company?.id || "default";
  } catch {
    return "default";
  }
};

const ZERO_COUNTS: WhatsAppConversationCounts = {
  all: 0,
  unread: 0,
  groups: 0,
  unreplied: 0,
  archived: 0,
};

const rowTime = (c: Contact): number => {
  const raw = c.lastMessageAt || c.lastMessage?.timestamp;
  if (!raw) return 0;
  const ms = new Date(raw).getTime();
  return Number.isFinite(ms) ? ms : 0;
};

const rowIdentity = (c: Contact): string =>
  `${c.companyId || ""}::${c.sessionId || ""}::${c.id || c.jid}`;

/**
 * WhatsApp Queries Hooks
 *
 * Custom hooks for fetching WhatsApp data using TanStack Query
 * with IndexedDB persistence for large-scale data (10K+ conversations)
 */

export type WhatsAppProvider = "BAILEYS" | "META_CLOUD";

export type WhatsAppSidebarFilter = "all" | "unreplied" | "unread" | "groups" | "statuses";

export interface WhatsAppConversationCounts {
  all: number;
  unread: number;
  groups: number;
  unreplied: number;
  archived: number;
}

export interface Session {
  id: string;
  name: string;
  phoneNumber: string | null;
  status: string;
  liveStatus: string;
  companyId?: string;
  companyName?: string;
  provider?: WhatsAppProvider;
  metaPhoneNumberId?: string | null;
  metaWabaId?: string | null;
  metaBusinessId?: string | null;
  metaAccessToken?: string | null;
  metaTokenExpiresAt?: string | null;
  metaWebhookVerifyToken?: string | null;
  metaWebhookSecret?: string | null;
  metaDisplayPhoneNumber?: string | null;
  metaQualityRating?: string | null;
  metaMessagingLimit?: number | null;
  metaApiVersion?: string | null;
  callShieldEnabled?: boolean;
  callShieldMessage?: string | null;
  inboundEnabled?: boolean;
  outboundEnabled?: boolean;
  notificationsEnabled?: boolean;
}

export interface Contact {
  id: string;
  sessionId: string;
  jid: string;
  phoneNumber: string;
  name: string | null;
  pushName: string | null;
  profilePicUrl: string | null;
  companyId?: string;
  companyName?: string;
  isGroup: boolean;
  isNewsletter: boolean;
  category: string | null;
  leadCategoryId?: string | null;
  leadCategory?: { id: string; name: string; color: string | null } | null;
  labels?: string[];
  unreadCount: number;
  needsHumanReview?: boolean;
  lastMessageAt: string | null;
  lastCustomerMessageAt?: string | null;
  window?: {
    isOpen: boolean;
    windowExpiresAt: string | null;
    remainingSeconds: number;
    remainingLabel: string;
  } | null;
  isArchived: boolean;
  isPinned: boolean;
  isMuted: boolean;
  isBlocked?: boolean;
  session: {
    name: string;
    phoneNumber: string | null;
    provider?: string | null;
  };
  customer: {
    id: string;
    firstName: string;
    lastName: string;
    status: string;
    conversations?: Array<{ id: string; aiEnabled: boolean }>;
  } | null;
  lastMessage?: {
    content: string | null;
    messageType: string;
    fromMe: boolean;
    senderId?: string | null;
    senderName?: string | null;
    timestamp: string;
  };
  matchedMessage?: {
    content: string | null;
    messageType: string;
    fromMe: boolean;
    timestamp: string;
  } | null;
  window: {
    isOpen: boolean;
    remainingSeconds: number;
    remainingLabel: string;
    windowExpiresAt: string | null;
  };
}

export interface Message {
  id: string;
  messageId: string;
  remoteJid: string;
  fromMe: boolean;
  messageType: string;
  content: string | null;
  mediaUrl: string | null;
  mediaType: string | null;
  mediaFileName: string | null;
  quotedMessageId: string | null;
  quotedContent: string | null;
  status: string;
  timestamp: string;
  isAIResponse: boolean;
  aiConfidence: number | null;
  senderId?: string;
  senderName?: string;
  participant?: string;
  participantName?: string;
  metadata?: any;
  interactiveData?: string;
  isPinned?: boolean;
  reactions?: Record<string, string>;
}

export interface QuickReply {
  id: string;
  title: string;
  shortcut: string | null;
  content: string;
  category: string;
}

interface ConversationsResponse {
  conversations: Contact[];
  counts?: WhatsAppConversationCounts;
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

interface MessagesResponse {
  messages: Message[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

/**
 * Hook to fetch WhatsApp sessions
 */
export const useWhatsAppSessions = (
  options?: Omit<UseQueryOptions<Session[], Error>, "queryKey" | "queryFn">,
  companies?: MyCompany[],
) => {
  const hasMulti = Boolean(companies && companies.length > 0);
  const companyKey = hasMulti
    ? companies!
        .map((c) => c.id)
        .sort()
        .join(",")
    : getOpenCompanyCacheKey();
  const missingByKeyRef = useRef<Map<string, string[]>>(new Map());
  const [missingCompanies, setMissingCompanies] = useState<string[]>([]);

  useEffect(() => {
    setMissingCompanies(hasMulti ? missingByKeyRef.current.get(companyKey) || [] : []);
  }, [companyKey, hasMulti]);

  const query = useQuery<Session[], Error>({
    queryKey: hasMulti ? ["whatsapp", "sessions", companyKey] : ["whatsapp", "sessions"],
    queryFn: async () => {
      const cacheKey = `whatsapp_sessions_${companyKey}`;

      if (hasMulti) {
        const list = companies!;
        const results = await Promise.allSettled(
          list.map((company) =>
            companyApi(company.id).get<{ sessions?: Session[] }>("/whatsapp/sessions", {
              _skipErrorToast: true,
            }),
          ),
        );

        const mergedSessions: Session[] = [];
        const failedNames: string[] = [];

        results.forEach((result, index) => {
          const company = list[index]!;
          if (result.status === "fulfilled") {
            const fetched = result.value.data?.sessions || [];
            fetched.forEach((s: Session) => {
              if (s.id === "all") return;
              registerSessionCompany(s.id, company.id, company.name);
              mergedSessions.push({
                ...s,
                companyId: company.id,
                companyName: company.name,
              });
            });
          } else if (!isForbiddenError(result.reason)) {
            failedNames.push(company.name);
          }
        });

        missingByKeyRef.current.set(companyKey, failedNames);
        setMissingCompanies(failedNames);

        const sessionsWithAll =
          mergedSessions.length > 0
            ? [
                {
                  id: "all",
                  name: "كل الجلسات",
                  phoneNumber: null,
                  status: "connected",
                  liveStatus: "connected",
                },
                ...mergedSessions,
              ]
            : [];

        if (failedNames.length === 0) {
          try {
            await indexedDBStorage.setItem(
              cacheKey,
              JSON.stringify({
                data: sessionsWithAll,
                timestamp: Date.now(),
              }),
            );
          } catch (error) {
            console.error("Error caching sessions:", error);
          }
        }

        return sessionsWithAll;
      }

      // Single-company path: unchanged request via plain apiClient
      try {
        const cached = await indexedDBStorage.getItem(cacheKey);
        if (cached) {
          const parsed = JSON.parse(cached);
          const { data, timestamp } = parsed;
          const CACHE_TTL = 5 * 60 * 1000; // 5 minutes
          if (Date.now() - timestamp < CACHE_TTL) {
            // Return cached data immediately, then fetch fresh data
            setTimeout(async () => {
              try {
                const response = await api.get<{ sessions?: Session[] }>("/whatsapp/sessions");
                const fetchedSessions = response.data.sessions || [];
                fetchedSessions.forEach((s: Session) => registerSessionCompany(s.id, undefined));
                const sessionsWithAll =
                  fetchedSessions.length > 0 &&
                  !fetchedSessions.some((s: Session) => s.id === "all")
                    ? [
                        {
                          id: "all",
                          name: "كل الجلسات",
                          phoneNumber: null,
                          status: "connected",
                          liveStatus: "connected",
                        },
                        ...fetchedSessions,
                      ]
                    : fetchedSessions;

                await indexedDBStorage.setItem(
                  cacheKey,
                  JSON.stringify({
                    data: sessionsWithAll,
                    timestamp: Date.now(),
                  }),
                );
              } catch (error) {
                console.error("Error fetching fresh sessions:", error);
              }
            }, 100);
            missingByKeyRef.current.set(companyKey, []);
            setMissingCompanies([]);
            return data;
          }
        }
      } catch (error) {
        console.error("Error loading sessions from cache:", error);
      }

      // Fetch from API
      const response = await api.get<{ sessions?: Session[] }>("/whatsapp/sessions");
      const fetchedSessions = response.data.sessions || [];
      fetchedSessions.forEach((s: Session) => registerSessionCompany(s.id, undefined));

      // Add "All Sessions" option if there are sessions
      const sessionsWithAll =
        fetchedSessions.length > 0 &&
        !fetchedSessions.some((s: Session) => s.id === "all")
          ? [
              {
                id: "all",
                name: "كل الجلسات",
                phoneNumber: null,
                status: "connected",
                liveStatus: "connected",
              },
              ...fetchedSessions,
            ]
          : fetchedSessions;

      missingByKeyRef.current.set(companyKey, []);
      setMissingCompanies([]);

      // Cache in IndexedDB
      try {
        await indexedDBStorage.setItem(
          cacheKey,
          JSON.stringify({
            data: sessionsWithAll,
            timestamp: Date.now(),
          }),
        );
      } catch (error) {
        console.error("Error caching sessions:", error);
      }

      return sessionsWithAll;
    },
    staleTime: 5 * 60 * 1000, // 5 minutes
    gcTime: 10 * 60 * 1000, // 10 minutes
    ...options,
  });

  return { ...query, missingCompanies };
};

/**
 * Hook to fetch WhatsApp conversations with infinite scroll pagination
 */
export const useWhatsAppConversations = (
  sessionId: string,
  limit: number = 30,
  filters: { filter?: WhatsAppSidebarFilter; search?: string; archived?: boolean } = {},
  options?: Omit<
    UseInfiniteQueryOptions<
      ConversationsResponse,
      Error,
      InfiniteData<ConversationsResponse, number>,
      readonly unknown[],
      number
    >,
    "queryKey" | "queryFn" | "getNextPageParam" | "initialPageParam"
  >,
  companies?: MyCompany[],
) => {
  const hasMulti = Boolean(companies && companies.length > 0);
  const companyIdsKey = hasMulti
    ? companies!
        .map((c) => c.id)
        .sort()
        .join(",")
    : getOpenCompanyCacheKey();
  const mergeKey = `${sessionId}|${limit}|${filters.filter || "all"}|${filters.search || ""}|${filters.archived || false}|${companyIdsKey}`;

  const mergeStateRef = useRef<{
    key: string;
    allRows: Contact[];
    seenIds: Set<string>;
    pages: Map<string, CompanyPage>;
    emittedKeys: Set<string>;
    counts: WhatsAppConversationCounts;
    missing: string[];
  } | null>(null);
  const [missingCompanies, setMissingCompanies] = useState<string[]>([]);

  useEffect(() => {
    if (!hasMulti) {
      setMissingCompanies([]);
    }
  }, [hasMulti, companyIdsKey]);

  const query = useInfiniteQuery<
    ConversationsResponse,
    Error,
    InfiniteData<ConversationsResponse, number>,
    readonly unknown[],
    number
  >({
    queryKey: [
      "whatsapp",
      "conversations",
      sessionId,
      limit,
      filters.filter || "all",
      filters.search || "",
      filters.archived || false,
      companyIdsKey,
    ],
    queryFn: async ({ pageParam = 1 }) => {
      const requestParams = {
        sessionId,
        page: pageParam,
        limit,
        filter: filters.filter === "all" ? undefined : filters.filter,
        search: filters.search || undefined,
        archived: filters.archived || undefined,
      };

      // Multi-company "all" mode: merge pages across all shown companies by lastMessageAt
      if (hasMulti && sessionId === "all" && companies!.length > 1) {
        const list = companies!;
        const fetchCompanyPage = async (company: MyCompany, page: number) => {
          const response = await companyApi(company.id).get<ConversationsResponse>(
            "/whatsapp/conversations",
            {
              params: {
                ...requestParams,
                sessionId: "all",
                page,
              },
              _skipErrorToast: true,
            },
          );
          const rows = (response.data?.conversations || []).map((c: Contact) => {
            registerSessionCompany(c.sessionId, company.id, company.name);
            return {
              ...c,
              companyId: company.id,
              companyName: company.name,
            };
          });
          const pagination = response.data?.pagination || {
            page,
            limit,
            total: rows.length,
            totalPages: page,
          };
          const hasMore =
            typeof pagination.totalPages === "number" && pagination.totalPages > 0
              ? page < pagination.totalPages
              : rows.length >= limit;
          return { rows, counts: response.data?.counts, hasMore };
        };

        if (pageParam === 1) {
          const results = await Promise.allSettled(
            list.map((company) => fetchCompanyPage(company, 1)),
          );
          const allRows: Contact[] = [];
          const seenIds = new Set<string>();
          const pages = new Map<string, CompanyPage>();
          const counts: WhatsAppConversationCounts = { ...ZERO_COUNTS };
          const missing: string[] = [];

          results.forEach((result, index) => {
            const company = list[index]!;
            if (result.status === "fulfilled") {
              const { rows, counts: companyCounts, hasMore } = result.value;
              rows.forEach((r) => {
                const key = rowIdentity(r);
                if (!seenIds.has(key)) {
                  seenIds.add(key);
                  allRows.push(r);
                }
              });
              pages.set(company.id, readCompanyPage(rows, 1, hasMore, rowTime));
              if (companyCounts) {
                counts.all += Number(companyCounts.all || 0);
                counts.unread += Number(companyCounts.unread || 0);
                counts.groups += Number(companyCounts.groups || 0);
                counts.unreplied += Number(companyCounts.unreplied || 0);
                counts.archived += Number(companyCounts.archived || 0);
              }
            } else if (!isForbiddenError(result.reason)) {
              missing.push(company.name);
            }
          });

          const merged = mergeCompanyRows(allRows, pages, rowTime);
          const emittedKeys = new Set(merged.map(rowIdentity));

          mergeStateRef.current = {
            key: mergeKey,
            allRows,
            seenIds,
            pages,
            emittedKeys,
            counts,
            missing,
          };
          setMissingCompanies(missing);

          const hasMore = Boolean(nextCompany(pages));
          return {
            conversations: merged,
            counts,
            pagination: {
              page: 1,
              limit,
              total: counts.all || merged.length,
              totalPages: hasMore ? 2 : 1,
            },
          };
        }

        const state = mergeStateRef.current;
        if (!state || state.key !== mergeKey) {
          return {
            conversations: [],
            counts: { ...ZERO_COUNTS },
            pagination: { page: pageParam, limit, total: 0, totalPages: pageParam },
          };
        }

        while (true) {
          const nextId = nextCompany(state.pages);
          if (!nextId) break;
          const currentPage = state.pages.get(nextId);
          const company = list.find((c) => c.id === nextId);
          if (!currentPage || !company) break;

          try {
            const { rows, hasMore } = await fetchCompanyPage(company, currentPage.page + 1);
            rows.forEach((r) => {
              const key = rowIdentity(r);
              if (!state.seenIds.has(key)) {
                state.seenIds.add(key);
                state.allRows.push(r);
              }
            });
            state.pages.set(
              company.id,
              readCompanyPage(rows, currentPage.page + 1, hasMore, rowTime),
            );
          } catch (err) {
            state.pages.set(company.id, { ...currentPage, hasMore: false });
            if (!isForbiddenError(err) && !state.missing.includes(company.name)) {
              state.missing = [...state.missing, company.name];
              setMissingCompanies(state.missing);
            }
          }

          const merged = mergeCompanyRows(state.allRows, state.pages, rowTime);
          const newlyVisible = merged.filter((r) => !state.emittedKeys.has(rowIdentity(r)));
          if (newlyVisible.length > 0) {
            newlyVisible.forEach((r) => state.emittedKeys.add(rowIdentity(r)));
            const hasMore = Boolean(nextCompany(state.pages));
            return {
              conversations: newlyVisible,
              counts: state.counts,
              pagination: {
                page: pageParam,
                limit,
                total: state.counts.all || merged.length,
                totalPages: hasMore ? pageParam + 1 : pageParam,
              },
            };
          }
        }

        return {
          conversations: [],
          counts: state.counts,
          pagination: {
            page: pageParam,
            limit,
            total: state.counts.all,
            totalPages: pageParam,
          },
        };
      }

      // Multi-company single-session or single-scoped-company path
      if (hasMulti) {
        const list = companies!;
        const targetCompanyId =
          sessionId !== "all"
            ? getSessionCompanyId(sessionId) || (list.length === 1 ? list[0]!.id : undefined)
            : list[0]?.id;
        const company = list.find((c) => c.id === targetCompanyId);
        const companyName = company?.name ?? getSessionCompanyName(sessionId);

        try {
          const response = await companyApi(targetCompanyId).get<ConversationsResponse>(
            "/whatsapp/conversations",
            {
              params: requestParams,
              _skipErrorToast: true,
            },
          );
          if (pageParam === 1) setMissingCompanies([]);
          const conversations = (response.data?.conversations || []).map((c: Contact) => {
            const cid = targetCompanyId || c.companyId;
            if (cid) registerSessionCompany(c.sessionId, cid, companyName || c.companyName);
            return {
              ...c,
              companyId: cid,
              companyName: companyName || c.companyName,
            };
          });
          return {
            conversations,
            counts: response.data?.counts,
            pagination: response.data?.pagination || {
              page: pageParam,
              limit,
              total: conversations.length,
              totalPages: pageParam,
            },
          };
        } catch (err) {
          if (isForbiddenError(err)) {
            if (pageParam === 1) setMissingCompanies([]);
          } else {
            setMissingCompanies(company ? [company.name] : []);
          }
          return {
            conversations: [],
            counts: { ...ZERO_COUNTS },
            pagination: { page: pageParam, limit, total: 0, totalPages: pageParam },
          };
        }
      }

      // Single-company path: unchanged request via plain apiClient
      const cacheKey = `whatsapp_conversations_${companyIdsKey}_${sessionId}`;
      let response;
      try {
        response = await api.get<ConversationsResponse>("/whatsapp/conversations", {
          params: requestParams,
        });
      } catch (error) {
        if (pageParam === 1) {
          try {
            const cached = await indexedDBStorage.getItem(cacheKey);
            if (cached) {
              const parsed = JSON.parse(cached);
              if (parsed?.data?.conversations) {
                return parsed.data;
              }
            }
          } catch (cacheError) {
            console.error("Error loading cached conversations:", cacheError);
          }
        }
        throw error;
      }

      const result = {
        conversations: response.data.conversations || [],
        counts: response.data.counts,
        pagination: response.data.pagination || {},
      };

      // Cache first page in IndexedDB
      if (pageParam === 1) {
        try {
          await indexedDBStorage.setItem(
            cacheKey,
            JSON.stringify({
              data: result,
              timestamp: Date.now(),
            }),
          );
        } catch (error) {
          console.error("Error caching conversations:", error);
        }
      }

      return result;
    },
    enabled: !!sessionId,
    initialPageParam: 1,
    getNextPageParam: (lastPage) => {
      const { pagination } = lastPage;
      if (pagination && pagination.page < pagination.totalPages) {
        return pagination.page + 1;
      }
      return undefined;
    },
    staleTime: 10 * 1000,
    refetchInterval: 30 * 1000,
    refetchIntervalInBackground: false,
    gcTime: 10 * 60 * 1000, // 10 minutes
    ...options,
  });

  return { ...query, missingCompanies };
};

/**
 * Hook to fetch WhatsApp messages with infinite scroll
 */
export const useWhatsAppMessages = (
  jid: string | null,
  sessionId: string | null,
  options?: Omit<
    UseInfiniteQueryOptions<
      MessagesResponse,
      Error,
      InfiniteData<MessagesResponse, number>,
      readonly unknown[],
      number
    >,
    "queryKey" | "queryFn" | "getNextPageParam" | "initialPageParam"
  >,
  companyId?: string | null,
) => {
  return useInfiniteQuery<
    MessagesResponse,
    Error,
    InfiniteData<MessagesResponse, number>,
    readonly unknown[],
    number
  >({
    queryKey: ["whatsapp", "messages", jid, sessionId],
    queryFn: async ({ pageParam = 1 }) => {
      if (!jid || !sessionId) {
        throw new Error("JID and Session ID are required");
      }

      const client = companyId ? companyApi(companyId) : sessionApi(sessionId);
      const cacheKey = `whatsapp_messages_${jid}_${sessionId}`;
      let response;
      try {
        response = await client.get<MessagesResponse>(
          `/whatsapp/conversations/${encodeURIComponent(jid)}/messages`,
          {
            params: { sessionId, page: pageParam, limit: 50 },
          },
        );
      } catch (error) {
        if (pageParam === 1) {
          try {
            const cached = await indexedDBStorage.getItem(cacheKey);
            if (cached) {
              const parsed = JSON.parse(cached);
              if (Array.isArray(parsed?.data?.messages)) {
                return parsed.data;
              }
            }
          } catch (cacheError) {
            console.error("Error loading cached messages:", cacheError);
          }
        }
        throw error;
      }

      const result = {
        messages: response.data.messages || [],
        pagination: response.data.pagination || {},
      };

      // Cache first page in IndexedDB
      if (pageParam === 1) {
        try {
          await indexedDBStorage.setItem(
            cacheKey,
            JSON.stringify({
              data: result,
              timestamp: Date.now(),
            }),
          );
        } catch (error) {
          console.error("Error caching messages:", error);
        }
      }

      return result;
    },
    enabled: !!jid && !!sessionId,
    initialPageParam: 1,
    getNextPageParam: (lastPage) => {
      const { pagination } = lastPage;
      if (pagination && pagination.page < pagination.totalPages) {
        return pagination.page + 1;
      }
      return undefined;
    },
    staleTime: 10 * 1000,
    refetchInterval: 15 * 1000,
    refetchIntervalInBackground: false,
    gcTime: 10 * 60 * 1000, // 10 minutes
    ...options,
  });
};

/**
 * Hook to fetch WhatsApp quick replies
 */
export const useWhatsAppQuickReplies = (
  options?: Omit<UseQueryOptions<QuickReply[], Error>, "queryKey" | "queryFn">,
  companyId?: string | null,
) => {
  const recordCompanyId = useRecordCompanyId();
  const targetCompanyId = companyId !== undefined ? companyId : recordCompanyId;
  const client = companyApi(targetCompanyId);

  return useQuery<QuickReply[], Error>({
    queryKey: ["whatsapp", "quick-replies", targetCompanyId || getOpenCompanyCacheKey()],
    queryFn: async () => {
      const response = await client.get<{ quickReplies?: QuickReply[] }>("/whatsapp/quick-replies");
      return response.data.quickReplies || [];
    },
    staleTime: 10 * 60 * 1000, // 10 minutes (quick replies don't change often)
    gcTime: 30 * 60 * 1000, // 30 minutes
    ...options,
  });
};
