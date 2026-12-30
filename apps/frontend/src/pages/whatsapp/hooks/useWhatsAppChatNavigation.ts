import { useEffect, useRef, useCallback, type TouchEvent as ReactTouchEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { apiClient as api } from '@/services/apiClient';
import { companyApi } from '@/contexts/RecordCompany';
import type { WorkCompanies } from '@/hooks/useWorkCompanies';
import {
  getSessionCompanyId,
  getSessionCompanyName,
  sessionApi,
  type Contact,
  type Session,
} from '@/hooks/useWhatsAppQueries';

interface UseWhatsAppChatNavigationParams {
  work?: WorkCompanies;
  selectedContact: Contact | null;
  setSelectedContact: (contact: Contact | null) => void;
  selectedSession: string;
  activeSessionId?: string;
  setSelectedSession: (sessionId: string) => void;
  loadingSessions: boolean;
  conversations: Contact[];
  sessions?: Session[];
  setNewMessage: React.Dispatch<React.SetStateAction<string>>;
  normalizeContactJid: (jid: string) => string;
}

const NO_SESSIONS: Session[] = [];

export function useWhatsAppChatNavigation({
  work,
  selectedContact,
  setSelectedContact,
  selectedSession,
  activeSessionId,
  setSelectedSession,
  loadingSessions,
  conversations,
  sessions = NO_SESSIONS,
  setNewMessage,
  normalizeContactJid,
}: UseWhatsAppChatNavigationParams) {
  const [searchParams, setSearchParams] = useSearchParams();
  const deepLinkAppliedRef = useRef(false);

  // Swipe gesture handler for mobile back navigation
  const touchStartRef = useRef<{ x: number; y: number; time: number } | null>(null);

  const handleChatTouchStart = useCallback((e: ReactTouchEvent) => {
    touchStartRef.current = {
      x: e.touches[0]!.clientX,
      y: e.touches[0]!.clientY,
      time: Date.now(),
    };
  }, []);

  const handleChatTouchEnd = useCallback(
    (e: ReactTouchEvent) => {
      if (!touchStartRef.current || !selectedContact) return;
      const deltaX = e.changedTouches[0]!.clientX - touchStartRef.current.x;
      const deltaY = Math.abs(e.changedTouches[0]!.clientY - touchStartRef.current.y);
      const elapsed = Date.now() - touchStartRef.current.time;

      const isRtl = document.documentElement.dir === 'rtl';
      const isSwipeBack = isRtl ? deltaX < -80 : deltaX > 80;

      if (deltaY < 50 && elapsed < 400 && isSwipeBack) {
        if (typeof document.startViewTransition === 'function') {
          document.startViewTransition(() => setSelectedContact(null));
        } else {
          setSelectedContact(null);
        }
      }
      touchStartRef.current = null;
    },
    [selectedContact, setSelectedContact],
  );

  // View-transition-wrapped contact selection
  const selectContactWithTransition = useCallback(
    (contact: Contact | null) => {
      if (typeof document.startViewTransition === 'function' && window.innerWidth < 1280) {
        document.startViewTransition(() => setSelectedContact(contact));
      } else {
        setSelectedContact(contact);
      }
    },
    [setSelectedContact],
  );

  // Mobile layout: hide app-shell header + remove padding when chat is open
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia('(max-width: 1023px)');
    const apply = () => {
      if (mq.matches && selectedContact) {
        document.body.classList.add('wa-mobile-chat-active');
      } else {
        document.body.classList.remove('wa-mobile-chat-active');
      }
    };
    apply();
    mq.addEventListener?.('change', apply);
    return () => {
      mq.removeEventListener?.('change', apply);
      document.body.classList.remove('wa-mobile-chat-active');
    };
  }, [selectedContact]);

  // Hash-based navigation: browser back returns to chat list
  useEffect(() => {
    if (!selectedContact) {
      if (window.location.hash === '#chat') {
        try {
          const cleanUrl = window.location.pathname + window.location.search;
          window.history.replaceState(null, '', cleanUrl);
        } catch {
          // ignore
        }
      }
      return;
    }
    if (window.location.hash !== '#chat') {
      try {
        window.history.pushState(
          null,
          '',
          window.location.pathname + window.location.search + '#chat',
        );
      } catch {
        window.location.hash = 'chat';
      }
    }
    const onHashChange = () => {
      if (window.location.hash !== '#chat' && selectedContact) {
        setSelectedContact(null);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [selectedContact, setSelectedContact]);

  useEffect(() => {
    if (typeof document === 'undefined') return undefined;

    if (selectedContact) {
      document.body.classList.add('app-shell-chat-active');
    } else {
      document.body.classList.remove('app-shell-chat-active');
    }

    return () => {
      document.body.classList.remove('app-shell-chat-active');
    };
  }, [selectedContact]);

  // Deep link: open specific chat from URL params
  useEffect(() => {
    if (deepLinkAppliedRef.current) return;
    if (loadingSessions) return;

    const sessionParam = searchParams.get('session');
    const rawJidParam = searchParams.get('jid');
    const phoneParam = searchParams.get('phone');
    const conversationIdParam =
      searchParams.get('conversationId') || searchParams.get('conversation');
    const nameParam = searchParams.get('name');
    // Opened from an order: the same customer may also write to another of the companies.
    const orderCompany = work?.mine.find(({ id }) => id === searchParams.get('co'));
    const orderNumberParam = searchParams.get('orderNumber') || searchParams.get('orderId');

    if (!sessionParam && !rawJidParam && !phoneParam && !conversationIdParam) return;

    let cleanPhone = (phoneParam || '').replace(/\D/g, '');
    if (cleanPhone.startsWith('01') && cleanPhone.length === 11) {
      cleanPhone = '2' + cleanPhone;
    }

    let targetJid = rawJidParam || '';
    if (!targetJid && cleanPhone) {
      targetJid = `${cleanPhone}@s.whatsapp.net`;
    } else if (targetJid && !targetJid.includes('@')) {
      targetJid = `${targetJid}@s.whatsapp.net`;
    }

    if (!cleanPhone && targetJid) {
      cleanPhone = targetJid.replace(/@.*$/, '').replace(/\D/g, '');
    }

    const normalizedTarget = targetJid ? normalizeContactJid(targetJid) : '';

    const applyOrderGreeting = () => {
      if (orderNumberParam) {
        setNewMessage((prev) => {
          if (prev && prev.trim()) return prev;
          const greetingName = nameParam ? `${nameParam}، ` : '';
          return `مرحباً ${greetingName}نتواصل معك بخصوص طلبك رقم #${orderNumberParam}`;
        });
      }
    };

    const found = conversations.find((c) => {
      if (orderCompany && c.companyId !== orderCompany.id) return false;
      if (
        conversationIdParam &&
        (c.id === conversationIdParam || c.jid === conversationIdParam)
      )
        return true;
      if (sessionParam && c.sessionId !== sessionParam) return false;
      if (normalizedTarget && normalizeContactJid(c.jid) === normalizedTarget) return true;
      if (
        cleanPhone &&
        c.phoneNumber &&
        normalizeContactJid(c.phoneNumber).includes(cleanPhone)
      )
        return true;
      return false;
    });

    if (found) {
      deepLinkAppliedRef.current = true;
      setSearchParams({}, { replace: true });
      if (selectedSession !== found.sessionId) {
        setSelectedSession(found.sessionId);
      }
      setSelectedContact(found);
      applyOrderGreeting();
      return;
    }

    let isCancelled = false;
    const lookupAndApply = async () => {
      if (cleanPhone || conversationIdParam || targetJid) {
        try {
          let matched: Contact | undefined;
          const searchValue = cleanPhone || targetJid || conversationIdParam;
          if (sessionParam && sessionParam !== 'all') {
            const res = await sessionApi(sessionParam).get<{ conversations?: Contact[] }>(
              '/whatsapp/conversations',
              {
                params: { search: searchValue, sessionId: sessionParam, limit: 5 },
              },
            );
            const row = res.data?.conversations?.[0];
            if (row) {
              matched = {
                ...row,
                companyId: row.companyId || getSessionCompanyId(row.sessionId || sessionParam),
                companyName:
                  row.companyName || getSessionCompanyName(row.sessionId || sessionParam),
              };
            }
          } else if (work && work.shown.length > 0) {
            for (const company of orderCompany ? [orderCompany] : work.shown) {
              try {
                const res = await companyApi(company.id).get<{ conversations?: Contact[] }>(
                  '/whatsapp/conversations',
                  {
                    params: { search: searchValue, sessionId: 'all', limit: 5 },
                    _skipErrorToast: true,
                  },
                );
                const row = res.data?.conversations?.[0];
                if (row) {
                  matched = { ...row, companyId: company.id, companyName: company.name };
                  break;
                }
              } catch {
                // continue searching other shown companies
              }
            }
          } else {
            const res = await api.get<{ conversations?: Contact[] }>(
              '/whatsapp/conversations',
              {
                params: { search: searchValue, sessionId: sessionParam || 'all', limit: 5 },
              },
            );
            matched = res.data?.conversations?.[0];
          }
          if (matched && !isCancelled) {
            deepLinkAppliedRef.current = true;
            setSearchParams({}, { replace: true });
            if (selectedSession !== matched.sessionId) {
              setSelectedSession(matched.sessionId);
            }
            setSelectedContact(matched);
            applyOrderGreeting();
            return;
          }
        } catch (err) {
          console.warn('WhatsApp deep-link lookup error:', err);
        }
      }

      if (!isCancelled && targetJid) {
        deepLinkAppliedRef.current = true;
        setSearchParams({}, { replace: true });
        const orderSession = orderCompany && sessions.find(({ companyId }) => companyId === orderCompany.id)?.id;
        if (orderCompany && !orderSession) {
          toast.error(`لا يوجد رقم واتساب في ${orderCompany.name}`);
          return;
        }
        const fallbackSession =
          orderSession ||
          (sessionParam && sessionParam !== 'all' ? sessionParam : null) ||
          (selectedSession && selectedSession !== 'all' ? selectedSession : null) ||
          (activeSessionId && activeSessionId !== 'all' ? activeSessionId : null) ||
          '';
        const syntheticContact: Contact = {
          id: targetJid,
          jid: targetJid,
          sessionId: fallbackSession,
          companyId: getSessionCompanyId(fallbackSession),
          companyName: getSessionCompanyName(fallbackSession),
          phoneNumber: cleanPhone,
          name: nameParam || null,
          pushName: nameParam || null,
          profilePicUrl: null,
          isGroup: false,
          category: null,
          unreadCount: 0,
          lastMessageAt: new Date().toISOString(),
          isArchived: false,
          isPinned: false,
          isMuted: false,
          isBlocked: false,
          session: { name: '', phoneNumber: '' },
          customer: null,
          isNewsletter: false,
          window: {
            isOpen: false,
            remainingSeconds: 0,
            remainingLabel: '',
            windowExpiresAt: null,
          },
        };
        setSelectedContact(syntheticContact);
        applyOrderGreeting();
      }
    };

    void lookupAndApply();

    return () => {
      isCancelled = true;
    };
  }, [
    conversations,
    sessions,
    loadingSessions,
    normalizeContactJid,
    searchParams,
    selectedSession,
    activeSessionId,
    setNewMessage,
    setSearchParams,
    setSelectedContact,
    setSelectedSession,
    work,
  ]);

  return {
    handleChatTouchStart,
    handleChatTouchEnd,
    selectContactWithTransition,
  };
}
