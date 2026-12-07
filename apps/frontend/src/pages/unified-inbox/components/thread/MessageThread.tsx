import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowDownIcon, ArrowPathIcon } from '@heroicons/react/24/outline';
import type {
  UnifiedConversation,
  UnifiedMessage,
} from '../../types/unifiedInboxTypes';
import { DateDivider } from './DateDivider';
import { MessageRow } from './MessageRow';
import { ThreadLightbox } from './ThreadLightbox';

const NEAR_BOTTOM_PX = 120;
const LOAD_OLDER_PX = 48;
const GROUP_WINDOW_MS = 5 * 60 * 1000;

const dayOf = (timestamp: string): string => {
  const date = new Date(timestamp);
  return Number.isNaN(date.getTime())
    ? ''
    : `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
};

const startsGroup = (
  previous: UnifiedMessage | undefined,
  message: UnifiedMessage,
): boolean => {
  if (!previous) return true;
  if (previous.isFromCustomer !== message.isFromCustomer) return true;
  if (dayOf(previous.timestamp) !== dayOf(message.timestamp)) return true;
  const gap =
    new Date(message.timestamp).getTime() -
    new Date(previous.timestamp).getTime();
  return !Number.isFinite(gap) || gap > GROUP_WINDOW_MS;
};

const reducedMotion = (): boolean =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export interface MessageThreadProps {
  messages: UnifiedMessage[];
  loading: boolean;
  conversation: UnifiedConversation;
  hasMoreMessages: boolean;
  loadingOlder: boolean;
  onLoadOlder: () => void;
  onReply: (message: UnifiedMessage) => void;
  onReact: (message: UnifiedMessage, emoji: string) => void;
  onStar: (message: UnifiedMessage) => void;
  onForward: (message: UnifiedMessage) => void;
  onDelete: (message: UnifiedMessage) => void;
}

export const MessageThread: React.FC<MessageThreadProps> = ({
  messages,
  loading,
  conversation,
  hasMoreMessages,
  loadingOlder,
  onLoadOlder,
  onReply,
  onReact,
  onStar,
  onForward,
  onDelete,
}) => {
  const { t } = useTranslation();
  const scrollRef = useRef<HTMLDivElement>(null);
  const prevScrollTopRef = useRef(0);
  const prevScrollHeightRef = useRef(0);
  const prevFirstIdRef = useRef<string | null>(null);
  const prevCountRef = useRef(0);
  const nearBottomRef = useRef(true);
  const initialScrollRef = useRef(true);
  const loadOlderLockRef = useRef(false);
  const conversationIdRef = useRef<string | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [showJump, setShowJump] = useState(false);
  const [newCount, setNewCount] = useState(0);

  useEffect(() => {
    if (!loadingOlder) loadOlderLockRef.current = false;
  }, [loadingOlder]);

  // Async media (images) grows the scroll height after the initial jump;
  // keep the viewport pinned while the reader is already at the bottom.
  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return undefined;
    const pinToBottom = () => {
      if (nearBottomRef.current) element.scrollTop = element.scrollHeight;
    };
    element.addEventListener('load', pinToBottom, true);
    return () => element.removeEventListener('load', pinToBottom, true);
  }, []);

  useLayoutEffect(() => {
    if (conversationIdRef.current !== conversation.id) {
      conversationIdRef.current = conversation.id;
      prevCountRef.current = 0;
      prevFirstIdRef.current = null;
      nearBottomRef.current = true;
      initialScrollRef.current = true;
      loadOlderLockRef.current = false;
      setShowJump(false);
      setNewCount(0);
    }

    const element = scrollRef.current;
    if (!element) return;
    const count = messages.length;
    const previousCount = prevCountRef.current;
    const firstId = messages[0]?.id ?? null;
    const previousFirstId = prevFirstIdRef.current;

    if (initialScrollRef.current) {
      if (loading) return;
      element.scrollTop = element.scrollHeight;
      initialScrollRef.current = false;
      nearBottomRef.current = true;
      prevCountRef.current = count;
      prevFirstIdRef.current = firstId;
      setShowJump(false);
      setNewCount(0);
      return;
    }

    if (count > previousCount && previousCount > 0 && firstId !== previousFirstId) {
      // Older page prepended: keep the previously visible message anchored.
      element.scrollTop =
        prevScrollTopRef.current +
        (element.scrollHeight - prevScrollHeightRef.current);
    } else if (count > previousCount) {
      if (nearBottomRef.current) {
        element.scrollTo({
          top: element.scrollHeight,
          behavior: reducedMotion() ? 'auto' : 'smooth',
        });
        setShowJump(false);
        setNewCount(0);
      } else {
        setShowJump(true);
        setNewCount((current) => current + (count - previousCount));
      }
    }

    prevCountRef.current = count;
    prevFirstIdRef.current = firstId;
  }, [messages, loading, conversation.id]);

  const scrollToBottom = useCallback(() => {
    const element = scrollRef.current;
    if (!element) return;
    element.scrollTo({
      top: element.scrollHeight,
      behavior: reducedMotion() ? 'auto' : 'smooth',
    });
    nearBottomRef.current = true;
    setShowJump(false);
    setNewCount(0);
  }, []);

  const requestOlder = useCallback(() => {
    if (!hasMoreMessages || loadingOlder || loadOlderLockRef.current) return;
    const element = scrollRef.current;
    if (element) {
      prevScrollTopRef.current = element.scrollTop;
      prevScrollHeightRef.current = element.scrollHeight;
    }
    loadOlderLockRef.current = true;
    onLoadOlder();
  }, [hasMoreMessages, loadingOlder, onLoadOlder]);

  const handleScroll = useCallback(() => {
    const element = scrollRef.current;
    if (!element) return;
    const distance =
      element.scrollHeight - element.scrollTop - element.clientHeight;
    const nearBottom = distance <= NEAR_BOTTOM_PX;
    nearBottomRef.current = nearBottom;
    setShowJump(!nearBottom);
    if (nearBottom) setNewCount(0);
    if (element.scrollTop <= LOAD_OLDER_PX) requestOlder();
  }, [requestOlder]);

  const openImage = useCallback((url: string) => setLightboxUrl(url), []);
  const jumpLabel =
    newCount > 0
      ? `${String(t('unifiedInbox.unreadBadge'))} (${newCount})`
      : String(t('unifiedInbox.loadMore'));

  return (
    <div className="mp-thread">
      <div
        ref={scrollRef}
        className="mp-thread__scroll mp-scroll"
        onScroll={handleScroll}
        role="log"
        aria-busy={loading}
        aria-label={String(t('unifiedInbox.title'))}
      >
        {loading ? (
          <div className="mp-thread__skeletons" aria-hidden="true">
            {[0, 1, 2, 3].map((index) => (
              <div
                key={index}
                className="mp-thread__skeleton"
                data-side={index % 2 === 0 ? 'start' : 'end'}
              >
                <div className="mp-skeleton" />
              </div>
            ))}
          </div>
        ) : messages.length === 0 ? (
          <div className="mp-thread__empty">
            <p>{t('unifiedInbox.noMessages')}</p>
          </div>
        ) : (
          <>
            <div className="mp-thread__top">
              {loadingOlder ? (
                <span
                  className="mp-thread__spinner"
                  role="status"
                  aria-label={String(t('unifiedInbox.loading'))}
                >
                  <ArrowPathIcon aria-hidden="true" />
                </span>
              ) : hasMoreMessages ? (
                <button
                  type="button"
                  className="mp-thread__older"
                  onClick={requestOlder}
                >
                  {t('unifiedInbox.loadOlder')}
                </button>
              ) : null}
            </div>
            {messages.map((message, index) => {
              const previous = index > 0 ? messages[index - 1] : undefined;
              const showDate =
                !previous ||
                dayOf(previous.timestamp) !== dayOf(message.timestamp);
              return (
                <React.Fragment key={message.id}>
                  {showDate ? (
                    <DateDivider timestamp={message.timestamp} />
                  ) : null}
                  <MessageRow
                    message={message}
                    conversation={conversation}
                    isFirstInGroup={startsGroup(previous, message)}
                    onReply={onReply}
                    onReact={onReact}
                    onStar={onStar}
                    onForward={onForward}
                    onDelete={onDelete}
                    onOpenImage={openImage}
                  />
                </React.Fragment>
              );
            })}
          </>
        )}
      </div>

      {showJump && !loading ? (
        <button
          type="button"
          className="mp-thread__jump"
          onClick={scrollToBottom}
          title={jumpLabel}
          aria-label={jumpLabel}
        >
          <ArrowDownIcon aria-hidden="true" />
          {newCount > 0 ? (
            <span className="mp-thread__jump-badge">{newCount}</span>
          ) : null}
        </button>
      ) : null}

      {lightboxUrl ? (
        <ThreadLightbox
          url={lightboxUrl}
          onClose={() => setLightboxUrl(null)}
        />
      ) : null}
    </div>
  );
};

export default MessageThread;
