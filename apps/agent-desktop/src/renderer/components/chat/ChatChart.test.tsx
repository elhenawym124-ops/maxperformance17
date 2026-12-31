import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ChatChart, extractChartFromTable, parseNumericCell } from './ChatChart';
import AgentChatMessageBody from './AgentChatMessageBody';

describe('ChatChart & table-to-chart extraction', () => {
  it('parses Arabic/English digits, commas, currency symbols, and percentages', () => {
    expect(parseNumericCell('1,250 ج.م')).toBe(1250);
    expect(parseNumericCell('٤٥٠')).toBe(450);
    expect(parseNumericCell('18.5%')).toBe(18.5);
    expect(parseNumericCell('أحذية')).toBeNull();
  });

  it('extracts plottable chart series from numeric markdown tables', () => {
    const spec = extractChartFromTable(
      ['اليوم', 'المبيعات'],
      [
        ['السبت', '1,200 ج.م'],
        ['الأحد', '2,400 ج.م'],
        ['الاثنين', '1,800 ج.م'],
      ],
    );
    expect(spec).not.toBeNull();
    expect(spec?.data).toHaveLength(3);
    expect(spec?.data[1].value).toBe(2400);
  });

  it('switches cleanly between bar, line, and donut modes', () => {
    render(
      <ChatChart
        spec={{
          title: 'مبيعات الأسبوع',
          data: [
            { label: 'السبت', value: 100 },
            { label: 'الأحد', value: 220 },
          ],
        }}
      />,
    );
    expect(screen.getByRole('img', { name: 'مبيعات الأسبوع' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'خطي' }));
    expect(screen.getByRole('button', { name: 'خطي' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'دائري' }));
    expect(screen.getByRole('button', { name: 'دائري' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('exposes a 1-click chart toggle directly on numeric tables in AgentChatMessageBody', () => {
    const md = '| القناة | المبيعات |\n|---|---|\n| ميتا | 4500 |\n| جوجل | 3200 |';
    render(<AgentChatMessageBody text={md} />);
    const toggle = screen.getByRole('button', { name: 'رسم بياني' });
    fireEvent.click(toggle);
    expect(screen.getByRole('img', { name: 'المبيعات' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'عرض الجدول' })).toBeInTheDocument();
  });
});
