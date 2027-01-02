// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toast } from 'sonner';
import { AmazonFilePanel } from '../components/AmazonFilePanel';
import {
  AmazonTemplate,
  ChannelListing,
  marketplaceHubService,
} from '../../../services/marketplaceHubService';

vi.mock('../../../services/marketplaceHubService', () => ({
  marketplaceHubService: {
    listAmazonTemplates: vi.fn(),
    uploadAmazonTemplate: vi.fn(),
    listAmazonListings: vi.fn(),
    exportAmazonFile: vi.fn(),
  },
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));

const listTemplates = vi.mocked(marketplaceHubService.listAmazonTemplates);
const uploadTemplate = vi.mocked(marketplaceHubService.uploadAmazonTemplate);
const listListings = vi.mocked(marketplaceHubService.listAmazonListings);
const exportFile = vi.mocked(marketplaceHubService.exportAmazonFile);

const TEMPLATE: AmazonTemplate = {
  id: 'tpl-egy',
  fileName: 'egy-template.xlsx',
  country: 'EGY',
  productTypes: ['Home'],
  columnCount: 40,
  requiredCount: 12,
  uploadedAt: '2027-01-01T00:00:00Z',
};

const LISTINGS: ChannelListing[] = [
  {
    id: 'l1',
    platform: 'amazon',
    country: 'EGY',
    status: 'READY',
    productName: 'لمبة ليد',
    sku: 'SKU-1',
    draft: { category: 'Home' },
  },
  {
    id: 'l2',
    platform: 'amazon',
    country: 'EGY',
    status: 'READY',
    productName: 'لعبة أطفال',
    sku: 'SKU-2',
    draft: { category: 'Toys' },
  },
  {
    id: 'l3',
    platform: 'amazon',
    country: 'EGY',
    status: 'READY',
    productName: 'مفرش سرير',
    sku: 'SKU-3',
    draft: { category: 'Home' },
    fileExport: { at: '2027-01-02T00:00:00Z', templateId: 'tpl-egy' },
  },
];

const renderPanel = () =>
  render(
    <MemoryRouter>
      <AmazonFilePanel />
    </MemoryRouter>,
  );

const checkboxFor = (name: string): HTMLInputElement => {
  let node: HTMLElement | null = screen.getByText(name);
  while (node) {
    const boxes = node.querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
    if (boxes.length === 1) return boxes[0]!;
    node = node.parentElement;
  }
  throw new Error(`No checkbox found for ${name}`);
};

describe('AmazonFilePanel', () => {
  afterEach(cleanup);
  beforeEach(() => {
    listTemplates.mockReset();
    uploadTemplate.mockReset();
    listListings.mockReset();
    exportFile.mockReset();
    vi.mocked(toast.success).mockReset();
    vi.mocked(toast.error).mockReset();
    vi.mocked(toast.warning).mockReset();
  });

  it('exports only the chosen listing ids and shows the file link', async () => {
    listTemplates.mockResolvedValue([TEMPLATE]);
    listListings.mockResolvedValue(LISTINGS);
    exportFile.mockResolvedValue({
      url: 'https://files.maxp.online/amazon-export.xlsx',
      fileName: 'amazon-export.xlsx',
      exported: [
        { listingId: 'l1', sku: 'SKU-1', name: 'لمبة ليد' },
        { listingId: 'l3', sku: 'SKU-3', name: 'مفرش سرير' },
      ],
      skipped: [],
      warnings: [],
    });

    renderPanel();
    await screen.findByText('لمبة ليد');
    const exportButton = screen.getByRole('button', { name: 'نزّل ملف أمازون' }) as HTMLButtonElement;
    expect(exportButton.disabled).toBe(true);

    fireEvent.click(checkboxFor('لمبة ليد'));
    fireEvent.click(checkboxFor('مفرش سرير'));
    expect(exportButton.disabled).toBe(false);
    fireEvent.click(exportButton);

    await waitFor(() => expect(exportFile).toHaveBeenCalledTimes(1));
    expect(exportFile.mock.calls[0]![0]).toBe('tpl-egy');
    expect([...exportFile.mock.calls[0]![1]].sort()).toEqual(['l1', 'l3']);

    const link = await screen.findByRole('link', { name: 'افتح الملف' });
    expect(link.getAttribute('href')).toBe('https://files.maxp.online/amazon-export.xlsx');
    expect(link.getAttribute('download')).toBe('amazon-export.xlsx');
    expect(toast.success).toHaveBeenCalled();
  });

  it('shows skipped listing names with their blocker reasons', async () => {
    listTemplates.mockResolvedValue([TEMPLATE]);
    listListings.mockResolvedValue(LISTINGS);
    exportFile.mockResolvedValue({
      url: 'https://files.maxp.online/amazon-export.xlsx',
      fileName: 'amazon-export.xlsx',
      exported: [{ listingId: 'l1', sku: 'SKU-1', name: 'لمبة ليد' }],
      skipped: [
        {
          listingId: 'l9',
          name: 'منتج متخطى',
          blockers: [{ field: 'brand', message: 'البراند مطلوب' }],
        },
      ],
      warnings: [],
    });

    renderPanel();
    await screen.findByText('لمبة ليد');
    fireEvent.click(checkboxFor('لمبة ليد'));
    fireEvent.click(screen.getByRole('button', { name: 'نزّل ملف أمازون' }));

    expect(await screen.findByText('منتج متخطى')).toBeTruthy();
    expect(screen.getByText('البراند مطلوب')).toBeTruthy();
  });

  it('shows blocker reasons returned with a HAS_BLOCKERS export error', async () => {
    listTemplates.mockResolvedValue([TEMPLATE]);
    listListings.mockResolvedValue(LISTINGS);
    exportFile.mockRejectedValue({
      response: {
        data: {
          message: 'فيه حقول ناقصة',
          code: 'HAS_BLOCKERS',
          skipped: [
            {
              listingId: 'l1',
              name: 'لمبة ليد',
              blockers: [{ field: 'price', message: 'السعر مطلوب' }],
            },
          ],
        },
      },
    });

    renderPanel();
    await screen.findByText('لمبة ليد');
    fireEvent.click(checkboxFor('لمبة ليد'));
    fireEvent.click(screen.getByRole('button', { name: 'نزّل ملف أمازون' }));

    await waitFor(() => {
      const text = `${document.body.textContent ?? ''} ${vi
        .mocked(toast.error)
        .mock.calls.flat()
        .join(' ')}`;
      expect(text).toContain('السعر مطلوب');
    });
  });

  it('disables rows whose category is not in the template product types', async () => {
    listTemplates.mockResolvedValue([TEMPLATE]);
    listListings.mockResolvedValue(LISTINGS);

    renderPanel();
    await screen.findByText('لمبة ليد');
    expect(checkboxFor('لمبة ليد').disabled).toBe(false);
    expect(checkboxFor('لعبة أطفال').disabled).toBe(true);
    expect(screen.getByText('Toys')).toBeTruthy();
  });

  it('shows the upload-template empty state when there are no templates', async () => {
    listTemplates.mockResolvedValue([]);

    renderPanel();
    expect(await screen.findByText('ارفع قالب الفئة من Seller Central')).toBeTruthy();
    expect(listListings).not.toHaveBeenCalled();
  });

  it('retries the template upload once with EGY when the country is required', async () => {
    listTemplates.mockResolvedValue([TEMPLATE]);
    uploadTemplate
      .mockRejectedValueOnce({ response: { data: { message: 'دولة القالب مطلوبة' } } })
      .mockResolvedValueOnce({ ...TEMPLATE, id: 'tpl-new' });
    listListings.mockResolvedValue([]);

    renderPanel();
    await screen.findByLabelText('قالب أمازون');
    const input = screen.getByLabelText('ملف قالب أمازون') as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File(['xlsx-bytes'], 'template.xlsx')] },
    });

    await waitFor(() => expect(uploadTemplate).toHaveBeenCalledTimes(2));
    const firstPayload = uploadTemplate.mock.calls[0]![0];
    const secondPayload = uploadTemplate.mock.calls[1]![0];
    expect(firstPayload.fileName).toBe('template.xlsx');
    expect(firstPayload.contentBase64).toContain('data:');
    expect(firstPayload.country).toBeUndefined();
    expect(secondPayload.fileName).toBe('template.xlsx');
    expect(secondPayload.contentBase64).toContain('data:');
    expect(secondPayload.country).toBe('EGY');
  });

  it('shows the no-listings state with the agent link', async () => {
    listTemplates.mockResolvedValue([TEMPLATE]);
    listListings.mockResolvedValue([]);

    renderPanel();
    expect(await screen.findByText('مفيش منتجات مجهّزة لأمازون')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'جهّزها مع نادر' }).getAttribute('href')).toBe('/agents');
  });
});
