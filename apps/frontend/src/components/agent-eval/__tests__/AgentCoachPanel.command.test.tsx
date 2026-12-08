import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { AgentCoachPanel } from '../AgentCoachPanel';
import { apiClient } from '@/services/apiClient';

jest.mock('@/services/apiClient', () => ({
  apiClient: { get: jest.fn(), post: jest.fn() },
}));

jest.mock('sonner', () => ({
  toast: { success: jest.fn(), error: jest.fn() },
}));

const apiPost = apiClient.post as jest.Mock;

describe('AgentCoachPanel command mode', () => {
  beforeEach(() => {
    apiPost.mockReset();
  });

  it('executes a merchant command on the conversation and shows the approval draft', async () => {
    apiPost.mockResolvedValueOnce({
      data: {
        success: true,
        status: 'awaiting_approval',
        reply: 'جهزت مسودة الأوردر ومستنية اعتمادك.',
        draft_id: 'draft-77',
      },
    });

    render(<AgentCoachPanel conversationId="conv-1" withCommand />);

    fireEvent.click(screen.getByText('نفّذ طلب'));
    fireEvent.change(screen.getByPlaceholderText('اطلب من الأيجنت ينفّذ حاجة في المحادثة دي…'), {
      target: { value: 'العميل خلص، سجّل الأوردر' },
    });
    await act(async () => {
      fireEvent.click(screen.getByLabelText('إرسال'));
    });

    await waitFor(() => expect(apiPost).toHaveBeenCalledTimes(1));
    const [path, body] = apiPost.mock.calls[0];
    expect(path).toBe('/proxy/ai-service/agents/conversations/conv-1/command');
    expect(body).toEqual({ message: 'العميل خلص، سجّل الأوردر' });

    await waitFor(() =>
      expect(screen.getByText('جهزت مسودة الأوردر ومستنية اعتمادك.')).toBeInTheDocument(),
    );
    expect(screen.getByText(/draft-77/)).toBeInTheDocument();
  });

  it('hides the command switch when no conversation id is provided', () => {
    render(<AgentCoachPanel threadId="2010@s.whatsapp.net" withCommand />);
    expect(screen.queryByText('نفّذ طلب')).not.toBeInTheDocument();
  });
});
