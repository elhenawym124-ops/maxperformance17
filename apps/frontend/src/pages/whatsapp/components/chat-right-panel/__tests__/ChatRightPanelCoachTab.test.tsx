import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { ChatRightPanelCoachTab } from '../ChatRightPanelCoachTab';
import { apiClient } from '@/services/apiClient';
import type { Contact, Message } from '../../../../../hooks/useWhatsAppQueries';

jest.mock('@/services/apiClient', () => ({
  apiClient: { get: jest.fn(), post: jest.fn() },
}));

jest.mock('sonner', () => ({
  toast: { success: jest.fn(), error: jest.fn() },
}));

const apiPost = apiClient.post as jest.Mock;

const contact = {
  id: 'c-1',
  jid: '201012345678@s.whatsapp.net',
  sessionId: 'sess-1',
  phoneNumber: '201012345678',
  name: 'شاهيندا',
  pushName: null,
  unreadCount: 2,
  customer: { id: 'cust-1', firstName: 'شاهيندا', lastName: 'مختار', status: 'ACTIVE' },
} as unknown as Contact;

const messages = [
  { id: 'm1', fromMe: false, content: 'بكام الحاجة دي؟', timestamp: '2026-12-05T10:00:00Z' },
  { id: 'm2', fromMe: true, content: '٢٥٠ جنيه.', timestamp: '2026-12-05T10:01:00Z' },
] as unknown as Message[];

const reviewData = {
  id: 'rev-1',
  thread_id: '201012345678@s.whatsapp.net',
  score: 58,
  verdict: 'needs_improvement',
  summary: 'رد جاف بدون سؤال عن المقاس.',
  issues: ['لم يسأل عن المقاس'],
  strengths: [],
};

beforeEach(() => {
  apiPost.mockReset();
});

describe('ChatRightPanelCoachTab', () => {
  it('evaluates the current conversation and shows the findings', async () => {
    apiPost.mockResolvedValueOnce({ data: { success: true, data: reviewData } });

    render(<ChatRightPanelCoachTab contact={contact} messages={messages} isArabic />);

    fireEvent.click(screen.getByText('ابدأ التقييم'));

    await waitFor(() => expect(apiPost).toHaveBeenCalledTimes(1));
    const [path, body] = apiPost.mock.calls[0];
    expect(path).toBe('/proxy/ai-service/agents/re-evaluate');
    expect(body.threadId).toBe('201012345678@s.whatsapp.net');
    expect(body.sessionId).toBe('sess-1');
    expect(body.scope).toBe('ai');
    expect(body.messages).toEqual([
      { role: 'customer', text: 'بكام الحاجة دي؟', at: '2026-12-05T10:00:00Z' },
      { role: 'agent', text: '٢٥٠ جنيه.', at: '2026-12-05T10:01:00Z' },
    ]);

    await waitFor(() => expect(screen.getByText('58')).toBeInTheDocument());
    expect(screen.getByText('يحتاج تحسين')).toBeInTheDocument();
    expect(screen.getByText('لم يسأل عن المقاس')).toBeInTheDocument();
  });

  it('sends the correction to the coach and offers the learned rule', async () => {
    apiPost
      .mockResolvedValueOnce({ data: { success: true, data: reviewData } })
      .mockResolvedValueOnce({
        data: {
          success: true,
          data: {
            reply: 'معلش، كان لازم أسأل عن المقاس الأول.',
            proposed_rule: {
              title: 'اسأل عن المقاس قبل السعر',
              instructions: 'قبل ذكر السعر اسأل العميل عن المقاس.',
              category: 'SALES',
            },
          },
        },
      });

    render(<ChatRightPanelCoachTab contact={contact} messages={messages} isArabic />);
    fireEvent.click(screen.getByText('ابدأ التقييم'));
    await waitFor(() => expect(screen.getByText('58')).toBeInTheDocument());

    const box = screen.getByPlaceholderText('صحّح الأيجنت…');
    fireEvent.change(box, { target: { value: 'ردك كان جاف' } });
    await act(async () => {
      fireEvent.click(screen.getByLabelText('إرسال'));
    });

    await waitFor(() => expect(apiPost).toHaveBeenCalledTimes(2));
    const [path, body] = apiPost.mock.calls[1];
    expect(path).toBe('/proxy/ai-service/agents/re-evaluate/coach');
    expect(body.message).toBe('ردك كان جاف');
    expect(body.review).toMatchObject({ id: 'rev-1' });
    expect(body.history[0].role).toBe('agent');
    expect(body.history[0].text).toContain('رد جاف بدون سؤال عن المقاس');

    await waitFor(() => expect(screen.getByText('اسأل عن المقاس قبل السعر')).toBeInTheDocument());
    expect(screen.getByText('احفظها كتدريب')).toBeInTheDocument();
  });

  it('persists the rule as training when the merchant approves it', async () => {
    apiPost
      .mockResolvedValueOnce({ data: { success: true, data: reviewData } })
      .mockResolvedValueOnce({
        data: {
          success: true,
          data: {
            reply: 'تمام.',
            proposed_rule: {
              title: 'اسأل عن المقاس قبل السعر',
              instructions: 'قبل ذكر السعر اسأل العميل عن المقاس.',
              category: 'SALES',
            },
          },
        },
      })
      .mockResolvedValueOnce({
        data: { success: true, data: { skill_id: 'sales_playbook_1', total_rules: 3 } },
      });

    render(<ChatRightPanelCoachTab contact={contact} messages={messages} isArabic />);
    fireEvent.click(screen.getByText('ابدأ التقييم'));
    await waitFor(() => expect(screen.getByText('58')).toBeInTheDocument());

    fireEvent.change(screen.getByPlaceholderText('صحّح الأيجنت…'), {
      target: { value: 'اسأل عن المقاس الأول' },
    });
    await act(async () => {
      fireEvent.click(screen.getByLabelText('إرسال'));
    });
    await waitFor(() => expect(screen.getByText('احفظها كتدريب')).toBeInTheDocument());

    await act(async () => {
      fireEvent.click(screen.getByText('احفظها كتدريب'));
    });

    await waitFor(() => expect(apiPost).toHaveBeenCalledTimes(3));
    const [path, body] = apiPost.mock.calls[2];
    expect(path).toBe('/proxy/ai-service/agents/re-evaluate/learn');
    expect(body).toMatchObject({
      threadId: '201012345678@s.whatsapp.net',
      title: 'اسأل عن المقاس قبل السعر',
      instructions: 'قبل ذكر السعر اسأل العميل عن المقاس.',
      category: 'SALES',
      reviewId: 'rev-1',
    });
    await waitFor(() => expect(screen.getByText('اتحفظت كتدريب')).toBeInTheDocument());
  });
});
