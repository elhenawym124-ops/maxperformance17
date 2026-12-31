import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SchedulesView } from '@/components/schedules/SchedulesView';
import { VaultSettingsSection } from '@/components/settings/VaultSettingsSection';
import { SessionImportDialog } from '@/components/shell/SessionImportDialog';
import { buildContinuationPrompt, parseImportedSessions } from '@/lib/sessionImportParser';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('v4.7.0 Vault UI, Routine Blueprints, and ChatGPT/Claude/MD Session Importer', () => {
  it('parses ChatGPT export JSON, Claude export JSON, and Arabic Markdown transcripts cleanly', () => {
    const chatgptJson = JSON.stringify([
      {
        id: 'cg-1',
        title: 'خطة عروض الصيف',
        current_node: 'n2',
        mapping: {
          n1: {
            parent: null,
            message: { author: { role: 'user' }, content: { parts: ['عايز خطة خصم 20% لشوزات سوان'] } },
          },
          n2: {
            parent: 'n1',
            message: { author: { role: 'assistant' }, content: { parts: ['نبدأ بباقة قطعتين مع شحن مجاني'] } },
          },
        },
      },
    ]);
    const cg = parseImportedSessions(chatgptJson, 'conversations.json');
    expect(cg).toHaveLength(1);
    expect(cg[0].source).toBe('chatgpt');
    expect(cg[0].messages).toHaveLength(2);

    const claudeJson = JSON.stringify([
      {
        uuid: 'cl-1',
        name: 'تحليل بوسطة',
        chat_messages: [
          { sender: 'human', text: 'نسبة المرتجع كام؟' },
          { sender: 'assistant', text: 'المرتجع 8% في الصعيد' },
        ],
      },
    ]);
    const cl = parseImportedSessions(claudeJson, 'claude.json');
    expect(cl).toHaveLength(1);
    expect(cl[0].source).toBe('claude');

    const md = '# حملة العيد\nالمستخدم: نرفع ميزانية ميتا؟\nالمساعد: نعم بزيادة 15%.';
    const parsedMd = parseImportedSessions(md, 'eid.md');
    expect(parsedMd[0].title).toBe('حملة العيد');
    expect(parsedMd[0].messages).toHaveLength(2);

    const handoff = buildContinuationPrompt(parsedMd[0], 'كمّل الخطة');
    expect(handoff).toContain('حملة العيد');
    expect(handoff).toContain('كمّل الخطة');
  });

  it('lists and saves encrypted vault entries in VaultSettingsSection', async () => {
    const save = vi.fn(async (input) => ({
      success: true as const,
      item: {
        id: 'v1',
        label: input.label,
        origin: input.origin,
        identifier: input.identifier,
        hasPassword: true,
        hasTotp: false,
        updatedAt: '2026-12-31T12:00:00Z',
      },
    }));
    const list = vi.fn(async () => ({ success: true as const, items: [] }));
    (window as unknown as { electronAPI: Record<string, unknown> }).electronAPI = {
      ...(window as unknown as { electronAPI?: Record<string, unknown> }).electronAPI,
      vault: { list, save, remove: vi.fn(), autofillEmbedded: vi.fn(), copyTotp: vi.fn() },
    };

    render(<VaultSettingsSection />);
    await waitFor(() => expect(list).toHaveBeenCalled());

    fireEvent.click(screen.getByRole('button', { name: /إضافة حساب/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Meta Ads Manager' }));
    fireEvent.change(screen.getByLabelText('البريد أو اسم المستخدم في الخزنة'), { target: { value: 'ads@swan.eg' } });
    fireEvent.change(screen.getByLabelText('كلمة المرور في الخزنة'), { target: { value: 'secret123' } });
    fireEvent.click(screen.getByRole('button', { name: /حفظ مشفّرًا/ }));

    await waitFor(() => expect(save).toHaveBeenCalledWith(expect.objectContaining({ label: 'Meta Ads Manager', identifier: 'ads@swan.eg' })));
  });

  it('renders Routine Blueprints catalog inside SchedulesView and pre-fills the automation builder on click', async () => {
    (window as unknown as { electronAPI: Record<string, unknown> }).electronAPI = {
      ...(window as unknown as { electronAPI?: Record<string, unknown> }).electronAPI,
      schedules: { list: vi.fn(async () => ({ success: true, schedules: [] })), create: vi.fn() },
      settings: { get: vi.fn(async () => ({ schedulesCatchUpMissed: true })), set: vi.fn() },
    };

    render(
      <SchedulesView
        agents={[{ id: 'a-ads', name: 'وكيل الإعلانات', role: 'MEDIA_BUYER' }]}
        onAsk={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('tab', { name: /قوالب جاهزة/ }));
    expect(screen.getByTestId('routine-blueprints-catalog')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /مراجعة ROAS وحملات Meta Ads/ }));
    expect(screen.getByText('إنشاء أتمتة أو مهمة مجدولة')).toBeInTheDocument();
  });

  it('imports a pasted transcript in SessionImportDialog and hands off to the selected agent', () => {
    const onContinueInChat = vi.fn();
    const onClose = vi.fn();
    render(
      <SessionImportDialog
        open
        onClose={onClose}
        agents={[{ id: 'a1', name: 'عمر', role: 'SUPER_ORCHESTRATOR' }]}
        defaultAgentId="a1"
        onContinueInChat={onContinueInChat}
      />,
    );

    fireEvent.change(screen.getByLabelText('لصق نص المحادثة للاستيراد'), {
      target: { value: 'المستخدم: جهزلي عرض الجمعة البيضاء\nالمساعد: نقترح خصم 25%' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'تحليل النص الملصق' }));
    fireEvent.click(screen.getByRole('button', { name: /استكمال المحادثة مع الوكيل/ }));

    expect(onContinueInChat).toHaveBeenCalledWith('a1', expect.stringContaining('الجمعة البيضاء'));
    expect(onClose).toHaveBeenCalled();
  });
});
