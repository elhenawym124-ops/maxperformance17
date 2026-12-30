import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { extractArtifacts } from './ArtifactsPane';
import { detectMissingConnection, InlineConnectCard } from './InlineConnectCard';
import { findPastPromptCompletion, isSafeToRememberPrompt, savePromptToHistory, suggestNextPromptFromReply } from './promptSuggestions';
import { detectRepeatableTask, RepeatTaskOfferCard } from './RepeatTaskOfferCard';
import { UnifiedApprovalCard } from './UnifiedApprovalCard';
import { formatQuotedMessage, splitQuotedMessage, UnifiedMessageBubble } from './UnifiedMessageBubble';
import type { UnifiedApprovalDraft, UnifiedChatMessage } from './types';

beforeEach(() => {
  localStorage.clear();
});

describe('promptSuggestions', () => {
  it('remembers safe prompts and refuses secrets, passwords, and emails', () => {
    expect(isSafeToRememberPrompt('راجع تقرير مبيعات الأسبوع الماضي')).toBe(true);
    expect(isSafeToRememberPrompt('password=supersecret123')).toBe(false);
    expect(isSafeToRememberPrompt('ارسل التقرير إلى ahmed@example.com')).toBe(false);
    expect(isSafeToRememberPrompt('Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig')).toBe(false);

    savePromptToHistory('راجع تقرير مبيعات الأسبوع الماضي بالتفصيل');
    savePromptToHistory('secret=should_not_save');
    expect(findPastPromptCompletion('راجع تقرير')).toBe('راجع تقرير مبيعات الأسبوع الماضي بالتفصيل');
    expect(findPastPromptCompletion('secret')).toBeNull();
  });

  it('suggests contextual follow-up prompts from agent replies', () => {
    expect(suggestNextPromptFromReply('إجمالي المبيعات اليوم 42000 جنيه', true)).toContain('الجدول');
    expect(suggestNextPromptFromReply('المبيعات زادت بنسبة ملحوظة في آخر 3 أيام', false)).toContain('خطة تنفيذية');
  });
});

describe('RepeatTaskOfferCard', () => {
  it('detects repeatable business requests and ignores already scheduled ones', () => {
    const reply = 'إليك ملخص مبيعات آخر 24 ساعة مع مقارنة بالأمس وتفصيل أهم الأصناف المباعة.';
    expect(detectRepeatableTask('اعمل تقرير مبيعات اليوم ومقارنة بالأمس', reply)).toBeTruthy();
    expect(detectRepeatableTask('اعمل جدول يومي لتقرير مبيعات اليوم', reply)).toBeNull();
    expect(detectRepeatableTask('أهلاً', reply)).toBeNull();
  });

  it('creates a daily schedule on click and dismisses cleanly', async () => {
    const create = vi.fn(async () => ({ success: true, schedule: { id: 's1' } }));
    Object.assign(window, { electronAPI: { schedules: { create } } });
    const onDismiss = vi.fn();
    render(
      <RepeatTaskOfferCard
        agentId="a1"
        instruction="اعمل تقرير مبيعات اليوم"
        onOpenSchedules={() => {}}
        onDismiss={onDismiss}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'يوميًا 9 ص' }));
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith({
        scheduleType: 'DAILY',
        agentId: 'a1',
        targetTime: '09:00',
        instruction: 'اعمل تقرير مبيعات اليوم',
      }),
    );
  });
});

describe('InlineConnectCard', () => {
  it('detects missing integrations and opens the matching settings section', () => {
    const hint = detectMissingConnection('تعذر التصدير لأن Google Sheets غير مربوط بحساب الشركة.');
    expect(hint).toEqual({ target: 'connections', label: 'Google Sheets' });
    const onOpenSettings = vi.fn();
    render(<InlineConnectCard hint={hint!} onOpenSettings={onOpenSettings} />);
    fireEvent.click(screen.getByRole('button', { name: 'ربط الآن' }));
    expect(onOpenSettings).toHaveBeenCalledWith('connections');
  });
});

describe('UnifiedApprovalCard v3.7.0 upgrades', () => {
  it('displays local execution badge and before/after value diffs', () => {
    const draft: UnifiedApprovalDraft = {
      id: 'd-diff',
      tool: 'desktop_browser_update_campaign',
      args: { old_budget: 500, new_budget: 750, old_price: 200, new_price: 250 },
    };
    render(<UnifiedApprovalCard approval={draft} busy={false} />);
    expect(screen.getByText('ينفّذ على جهازك')).toBeInTheDocument();
    expect(screen.getByLabelText('معاينة التغيير')).toBeInTheDocument();
    expect(screen.getByText('500')).toBeInTheDocument();
    expect(screen.getByText('750')).toBeInTheDocument();
  });
});

describe('UnifiedMessageBubble quote replies & HTML/video artifacts', () => {
  it('formats, parses, and renders clickable quoted replies', () => {
    const formatted = formatQuotedMessage({ messageId: 'm1', author: 'كريم', excerpt: 'إجمالي الشحنات 45' }, 'راجع المتأخر منها');
    const parsed = splitQuotedMessage(formatted);
    expect(parsed.quote).toEqual({ author: 'كريم', excerpt: 'إجمالي الشحنات 45' });
    expect(parsed.body).toBe('راجع المتأخر منها');

    const onJump = vi.fn();
    const msg: UnifiedChatMessage = { id: 'u1', role: 'user', text: formatted };
    render(<UnifiedMessageBubble message={msg} onJumpToExcerpt={onJump} />);
    fireEvent.click(screen.getByText(/إجمالي الشحنات 45/));
    expect(onJump).toHaveBeenCalledWith('إجمالي الشحنات 45');
  });

  it('extracts interactive HTML blocks and video URLs into artifacts', () => {
    const messages: UnifiedChatMessage[] = [
      {
        id: 'a1',
        role: 'agent',
        text: [
          'إليك التقرير التفاعلي:',
          '```html',
          '<h1>لوحة الأداء</h1><div><button onclick="alert(1)">فلتر</button></div>',
          '```',
          'والفيديو الجاهز: https://cdn.maxp.online/renders/demo-clip.mp4',
        ].join('\n'),
      },
    ];
    const arts = extractArtifacts(messages);
    expect(arts.some((a) => a.kind === 'html' && a.title === 'لوحة الأداء')).toBe(true);
    expect(arts.some((a) => a.kind === 'video' && a.videoUrl?.endsWith('demo-clip.mp4'))).toBe(true);
  });
});
