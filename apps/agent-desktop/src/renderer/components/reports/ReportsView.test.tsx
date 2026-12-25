import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { AgentRecord, ReportItem } from '@shared/contract';
import { ReportsView, sealPage } from './ReportsView';

const page: ReportItem = { id: 'p1', title: 'تقرير الشحن', kind: 'تقارير الشحن', agentId: null, createdAt: '2026-12-24T09:00:00Z', summary: 'ملخص', text: null };
const result: ReportItem = { id: 'r1', title: null, kind: 'COMPETITOR', agentId: 'a1', createdAt: '2026-12-24T07:00:00Z', summary: null, text: '**السعر نزل**\nالتفاصيل' };
const savePage = vi.fn(async () => ({ success: true, saved: true }));
const savePdf = vi.fn(async () => ({ success: true, saved: true }));

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(window, {
    electronAPI: {
      reports: { list: async () => ({ success: true, reports: [page, result] }), page: async () => ({ success: true, html: '<h1>الشحن</h1>' }) },
      os: { savePage, savePdf, openExternal: vi.fn() },
      window: { isMaximized: async () => false },
    },
  });
});

it('shows a page sealed off from the app and the network, and saves it as HTML or PDF', async () => {
  render(<ReportsView agents={[]} serverUrl="https://maxp.online" />);
  const frame = await waitFor(() => screen.getByTitle<HTMLIFrameElement>('تقرير الشحن'));
  expect(frame.getAttribute('sandbox')).toBe('');
  expect(frame.srcdoc).toBe(sealPage('<h1>الشحن</h1>', 'https://maxp.online'));
  expect(frame.srcdoc).toContain("default-src 'none'");
  expect(frame.srcdoc).toContain('img-src data: https://maxp.online"');
  fireEvent.click(screen.getByRole('button', { name: 'حفظ' }));
  expect(savePage).toHaveBeenCalledWith('تقرير الشحن', '<h1>الشحن</h1>');
  fireEvent.click(screen.getByRole('button', { name: 'حفظ PDF' }));
  expect(savePdf).toHaveBeenCalledWith('تقرير الشحن', sealPage('<h1>الشحن</h1>', 'https://maxp.online'));
});

it('shows what scheduled work came back with, under its own name', async () => {
  render(<ReportsView agents={[{ id: 'a1', name: 'عباس', role: 'X' } as AgentRecord]} serverUrl="https://maxp.online" />);
  const row = await screen.findByRole('button', { name: /متابعة المنافسين/ });
  expect(row).toHaveTextContent('السعر نزل');
  expect(row).not.toHaveTextContent('**');
  expect(row).toHaveTextContent('عباس');
  fireEvent.click(row);
  expect(screen.getByRole('article', { name: 'متابعة المنافسين' })).toHaveTextContent('التفاصيل');
  expect(screen.getByRole('button', { name: 'نسخ' })).toBeInTheDocument();
});
