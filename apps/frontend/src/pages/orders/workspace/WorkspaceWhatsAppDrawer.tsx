import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import type { WorkspaceOrder } from './types';
import { WorkspaceWhatsAppTemplates } from './WorkspaceWhatsAppTemplates';
import { WorkspaceWhatsAppMessages } from './WorkspaceWhatsAppMessages';
import { WorkspaceWhatsAppHeader } from './WorkspaceWhatsAppHeader';
import { WorkspaceWhatsAppModeTabs } from './WorkspaceWhatsAppModeTabs';
import { WorkspaceWhatsAppReEvaluation } from './WorkspaceWhatsAppReEvaluation';
import { WorkspaceWhatsAppTemplateComposer } from './WorkspaceWhatsAppTemplateComposer';
import { WorkspaceWhatsAppFreeComposer } from './WorkspaceWhatsAppFreeComposer';
import { AgentCoachPanel } from '@/components/agent-eval/AgentCoachPanel';
import { normalizeArabicDigits, sanitizeWhatsAppPhone } from './whatsappHelpers';
import { publishOrderSnapshot } from './agentActivityBus';
import {
  buildOrderSnapshot,
  useWorkspaceReEvaluation,
} from './useWorkspaceReEvaluation';
import {
  useWorkspaceWhatsAppController,
  type WhatsAppSession,
} from './useWorkspaceWhatsAppController';

// eslint-disable-next-line react-refresh/only-export-components
export { normalizeArabicDigits, sanitizeWhatsAppPhone };
export type { WhatsAppSession };

export interface WorkspaceWhatsAppDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  order: WorkspaceOrder | null;
}

export const WorkspaceWhatsAppDrawer: React.FC<WorkspaceWhatsAppDrawerProps> = ({
  isOpen,
  onClose,
  order,
}) => {
  const {
    panelRef,
    isArabic,
    sessions,
    activeSession,
    sessionDisplay,
    handleSelectSession,
    messages,
    loadingMessages,
    messagesEndRef,
    templates,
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
    customerPhone,
    externalWaUrl,
    handleSelectTemplate,
    handleCancelTemplate,
    handleSendTemplate,
    handleSendMessage,
    targetSessionId,
  } = useWorkspaceWhatsAppController({ isOpen, onClose, order });

  const {
    reviews,
    loading: reviewsLoading,
    running: reviewsRunning,
    error: reviewsError,
    refresh: refreshReviews,
    runNow: runReviewNow,
  } = useWorkspaceReEvaluation({ order, isOpen, sessionId: targetSessionId });

  // Keep the order snapshot warm so site actions (which may switch the
  // selected order) still get scored against the conversation they acted on.
  useEffect(() => {
    if (!order) return;
    publishOrderSnapshot(order.id, buildOrderSnapshot(order, messages));
  }, [order, messages]);

  if (!isOpen || !order) return null;

  const drawerContent = (
    <div
      className="fixed inset-0 z-50 flex items-center justify-end bg-black/60 backdrop-blur-xs transition-opacity animate-in fade-in"
      onClick={onClose}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={isArabic ? 'محادثة واتساب مع العميل' : 'Customer WhatsApp conversation'}
        className="flex h-full w-full max-w-xl flex-col bg-card shadow-2xl border-s border-border text-foreground transition-transform animate-in slide-in-from-end duration-200"
        onClick={(e) => e.stopPropagation()}
        dir={isArabic ? 'rtl' : 'ltr'}
      >
        {/* Header */}
        <WorkspaceWhatsAppHeader
          order={order}
          isArabic={isArabic}
          customerPhone={customerPhone}
          sessionDisplay={sessionDisplay}
          hasActiveSession={Boolean(activeSession)}
          sessions={sessions}
          activeSessionId={activeSession?.id}
          onSelectSession={handleSelectSession}
          externalWaUrl={externalWaUrl}
          onClose={onClose}
        />

        {/* Mode Selector Tabs */}
        <WorkspaceWhatsAppModeTabs
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          messagesCount={messages.length}
          templatesCount={templates.length}
          reviewsCount={reviews.length}
          isArabic={isArabic}
        />

        {/* Main Content Area */}
        <div className="flex flex-1 flex-col overflow-hidden bg-muted/5">
          {activeTab === 'agent' ? (
            <AgentCoachPanel
              conversationId={order.id}
              threadId={order.id}
              isArabic={isArabic}
              withCommand
            />
          ) : activeTab === 'review' ? (
            <WorkspaceWhatsAppReEvaluation
              isArabic={isArabic}
              reviews={reviews}
              loading={reviewsLoading}
              running={reviewsRunning}
              error={reviewsError}
              onRefresh={() => void refreshReviews()}
              onRunNow={() => void runReviewNow()}
              onUseDraft={(text) => {
                setMessageText(text);
                setActiveTab('chat');
              }}
            />
          ) : activeTab === 'chat' ? (
            <WorkspaceWhatsAppMessages
              messages={messages}
              loadingMessages={loadingMessages}
              onSwitchToTemplates={() => setActiveTab('templates')}
              messagesEndRef={messagesEndRef}
            />
          ) : (
            <WorkspaceWhatsAppTemplates
              order={order}
              templates={templates}
              onSelectTemplate={handleSelectTemplate}
            />
          )}
        </div>

        {/* Composer Footer */}
        {activeTab !== 'review' && activeTab !== 'agent' && (
          <div className="border-t border-border/70 bg-card p-3">
            {activeSession?.outboundEnabled === false ? (
              <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {isArabic
                  ? 'الإرسال موقوف على هذه القناة من إعدادات جلسات واتساب. اختر قناة أخرى أو فعّل الإرسال من الإعدادات.'
                  : 'Sending is paused on this WhatsApp channel. Switch channels or enable outbound in WhatsApp settings.'}
              </div>
            ) : activeTemplate ? (
              <WorkspaceWhatsAppTemplateComposer
                activeTemplate={activeTemplate}
                templateVarIndexes={templateVarIndexes}
                templateVars={templateVars}
                setTemplateVars={setTemplateVars}
                filledTemplateBody={filledTemplateBody}
                isSending={isSending}
                isArabic={isArabic}
                onCancelTemplate={handleCancelTemplate}
                onSendTemplate={handleSendTemplate}
              />
            ) : (
              <WorkspaceWhatsAppFreeComposer
                order={order}
                messageText={messageText}
                setMessageText={setMessageText}
                isSending={isSending}
                isArabic={isArabic}
                onSendMessage={handleSendMessage}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(drawerContent, document.body) : drawerContent;
};

export default WorkspaceWhatsAppDrawer;
