import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CsvTablePreview, parseDelimitedTable } from './CsvTablePreview';

describe('CsvTablePreview', () => {
  it('parses UTF-8 BOM CSV with quoted commas accurately', () => {
    const raw = '\uFEFFالمنتج,السعر,ملاحظة\n"صندل صيفي, أسود",450,متوفر\n"كوتشي أبيض",620,جديد';
    const parsed = parseDelimitedTable(raw);
    expect(parsed.headers).toEqual(['المنتج', 'السعر', 'ملاحظة']);
    expect(parsed.rows).toEqual([
      ['صندل صيفي, أسود', '450', 'متوفر'],
      ['كوتشي أبيض', '620', 'جديد'],
    ]);
  });

  it('filters rows live and switches between table and raw text views', () => {
    const raw = 'المنتج,السعر\nصندل,450\nكوتشي,620';
    render(<CsvTablePreview path="orders.csv" content={raw} />);
    expect(screen.getByText('صندل')).toBeInTheDocument();
    expect(screen.getByText('كوتشي')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('تصفية صفوف الجدول'), { target: { value: 'كوتشي' } });
    expect(screen.queryByText('صندل')).toBeNull();
    expect(screen.getByText('كوتشي')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'عرض النص الخام' }));
    expect(screen.getByRole('button', { name: 'عرض كجدول' })).toBeInTheDocument();
  });
});
