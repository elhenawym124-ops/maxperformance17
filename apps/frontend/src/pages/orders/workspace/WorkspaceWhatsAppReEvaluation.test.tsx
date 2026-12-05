import React from 'react';
import { render, screen, fireEvent, cleanup, waitFor, act } from '@testing-library/react';
import { WorkspaceWhatsAppReEvaluation } from './WorkspaceWhatsAppReEvaluation';
import {
  buildOrderContext,
  buildReviewTranscript,
  useWorkspaceReEvaluation,
  type ConversationReview,
} from './useWorkspaceReEvaluation';
import { emitAgentActivity, publishOrderSnapshot } from './agentActivityBus';
import type { WorkspaceOrder } from './types';
import type { ChatMessage } from './WorkspaceWhatsAppMessages';
import { apiClient } from '../../../services/apiClient';

jest.mock('../../../services/apiClient', () => ({
  apiClient: {
    get: jest.fn(),
    post: jest.fn(),
  },
}));

const apiGet = apiClient.get as jest.Mock;
const apiPost = apiClient.post as jest.Mock;

const order = {
  id: 'ord-1',
  orderNumber: '1001',
  customerName: 'أحمد',
  customerPhone: '01012345678',
  governorate: 'القاهرة',
  city: 'المعادي',
  total: 550,
  subtotal: 500,
  shipping: 50,
  status: 'PENDING',
  callAttempts: 1,
  lastCallAt: null,
  followUpDate: null,
  createdAt: new Date().toISOString(),
  assignedToName: 'سارة',
  items: [{ productName: 'تيشيرت', quantity: 2, price: 250, total: 500 }],
} as unknown as WorkspaceOrder;

const messages: ChatMessage[] = [
  { id: 'm1', fromMe: false, content: 'الطلب امتى يوصل؟', createdAt: '2026-12-05T10:00:00.000Z' },
  { id: 'm2', fromMe: true, content: 'هيوصلك بكرة', createdAt: '2026-12-05T10:01:00.000Z' },
];

const review: ConversationReview = {
  id: 'rev-1',
  order_id: 'ord-1',
  trigger: 'message_sent',
  activity_label: 'رسالة نصية للعميل',
  score: 82,
  verdict: 'good',
  summary: 'محادثة واضحة.',
  issues: ['لم يذكر سعر الشحن'],
  strengths: ['رد سريع'],
  next_action: {
    kind: 'message',
    label: 'أكد موعد التسليم',
    draft_message: 'بكرة الصبح إن شاء الله.',
  },
  model_used: 'deepseek-flash',
  latency_ms: 900,
  created_at: '2026-12-05T10:02:00.000Z',
};

beforeEach(() => {
  apiGet.mockReset();
  apiPost.mockReset();
  apiGet.mockResolvedValue({ data: { success: true, data: [] } });
  apiPost.mockResolvedValue({ data: { success: true, data: review } });
});

afterEach(() => {
  cleanup();
});

describe('re-evaluation snapshot builders', () => {
  it('maps message direction to customer/agent and keeps the last 12', () => {
    const long: ChatMessage[] = Array.from({ length: 15 }, (_, index) => ({
      id: `m-${index}`,
      fromMe: index % 2 === 1,
      content: `رسالة ${index}`,
    }));

    const transcript = buildReviewTranscript(long);

    expect(transcript).toHaveLength(12);
    expect(transcript[0].text).toBe('رسالة 3');
    expect(transcript[0].role).toBe('agent');
    expect(transcript[1].role).toBe('customer');
  });

  it('drops empty messages and caps text length', () => {
    const transcript = buildReviewTranscript([
      { id: 'a', fromMe: false, content: '   ' },
      { id: 'b', fromMe: true, content: 'x'.repeat(4000) },
    ]);

    expect(transcript).toHaveLength(1);
    expect(transcript[0].text).toHaveLength(2000);
  });

  it('keeps only the order fields the judge needs', () => {
    expect(buildOrderContext(order)).toMatchObject({
      orderNumber: '1001',
      status: 'PENDING',
      total: 550,
      customerName: 'أحمد',
      items: [{ name: 'تيشيرت', quantity: 2, price: 250 }],
    });
  });
});

describe('WorkspaceWhatsAppReEvaluation tab', () => {
  const baseProps = {
    isArabic: true,
    loading: false,
    running: false,
    error: null,
    onRefresh: jest.fn(),
    onRunNow: jest.fn(),
    onUseDraft: jest.fn(),
  };

  it('renders the score, verdict and issues of the latest review', () => {
    render(<WorkspaceWhatsAppReEvaluation {...baseProps} reviews={[review]} />);

    expect(screen.getByText('82')).toBeInTheDocument();
    expect(screen.getByText('جيد')).toBeInTheDocument();
    expect(screen.getByText('محادثة واضحة.')).toBeInTheDocument();
    expect(screen.getByText('لم يذكر سعر الشحن')).toBeInTheDocument();
    expect(screen.getByText('رد سريع')).toBeInTheDocument();
  });

  it('hands the suggested reply back to the composer', () => {
    const onUseDraft = jest.fn();
    render(
      <WorkspaceWhatsAppReEvaluation {...baseProps} onUseDraft={onUseDraft} reviews={[review]} />,
    );

    fireEvent.click(screen.getByText('استخدم الرد'));
    expect(onUseDraft).toHaveBeenCalledWith('بكرة الصبح إن شاء الله.');
  });

  it('shows the empty state before the first action', () => {
    render(<WorkspaceWhatsAppReEvaluation {...baseProps} reviews={[]} />);
    expect(screen.getByText('لم يتم تقييم هذه المحادثة')).toBeInTheDocument();
  });
});

describe('useWorkspaceReEvaluation trigger wiring', () => {
  const Harness: React.FC = () => {
    const { reviews } = useWorkspaceReEvaluation({ order });
    return <div data-testid="count">{reviews.length}</div>;
  };

  it('posts the published snapshot when the agent sends a message', async () => {
    render(<Harness />);
    await waitFor(() => expect(apiGet).toHaveBeenCalled());

    publishOrderSnapshot(order.id, {
      transcript: buildReviewTranscript(messages),
      orderContext: buildOrderContext(order),
      agentName: 'سارة',
    });

    await act(async () => {
      emitAgentActivity({ orderId: order.id, kind: 'message_sent', label: 'رسالة نصية للعميل' });
    });

    await waitFor(() => expect(apiPost).toHaveBeenCalledTimes(1));

    const [path, body] = apiPost.mock.calls[0];
    expect(path).toBe('/proxy/ai-service/agents/re-evaluate');
    expect(body).toMatchObject({
      threadId: 'ord-1',
      trigger: 'message_sent',
      activityLabel: 'رسالة نصية للعميل',
      agentName: 'سارة',
    });
    expect(body.messages).toEqual([
      { role: 'customer', text: 'الطلب امتى يوصل؟', at: '2026-12-05T10:00:00.000Z' },
      { role: 'agent', text: 'هيوصلك بكرة', at: '2026-12-05T10:01:00.000Z' },
    ]);

    await waitFor(() => expect(screen.getByTestId('count')).toHaveTextContent('1'));
  });

  it('records activity for another order without polluting the open one', async () => {
    render(<Harness />);
    await waitFor(() => expect(apiGet).toHaveBeenCalled());

    publishOrderSnapshot('ord-2', {
      transcript: buildReviewTranscript(messages),
      orderContext: buildOrderContext(order),
    });

    await act(async () => {
      emitAgentActivity({ orderId: 'ord-2', kind: 'site_action', label: 'تأكيد الطلب' });
    });

    await waitFor(() => expect(apiPost).toHaveBeenCalledTimes(1));
    expect(apiPost.mock.calls[0][1].threadId).toBe('ord-2');
    expect(apiPost.mock.calls[0][1].trigger).toBe('site_action');
    expect(screen.getByTestId('count')).toHaveTextContent('0');
  });

  it('skips orders with no captured transcript', async () => {
    render(<Harness />);
    await waitFor(() => expect(apiGet).toHaveBeenCalled());

    await act(async () => {
      emitAgentActivity({ orderId: 'ord-unvisited', kind: 'site_action', label: 'تأكيد الطلب' });
    });

    expect(apiPost).not.toHaveBeenCalled();
  });
});
