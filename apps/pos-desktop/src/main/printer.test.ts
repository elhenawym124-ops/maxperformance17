// @vitest-environment node
const { scripts, pages, widths } = vi.hoisted(() => ({ scripts: [] as { script: string; printer: string; job: string }[], pages: [] as string[], widths: [] as number[] }));
/** What the check script answers, by printer. */
let answer: (script: string, printer: string) => { code: number } | null = () => null;

vi.mock('electron', () => ({
  app: { isPackaged: true, getAppPath: () => '' },
  BrowserWindow: class {
    webContents = {
      executeJavaScript: async () => 100,
      getPrintersAsync: async () => [{ name: 'KITCHEN' }, { name: 'BAR' }],
      print: (options: { pageSize: { width: number } }, done: (success: boolean) => void) => {
        widths.push(options.pageSize.width);
        done(true);
      },
    };
    loadURL = async (url: string) => void pages.push(Buffer.from(url.split(',')[1], 'base64').toString('utf8'));
    destroy = () => {};
  },
}));
vi.mock('./store', () => ({
  device: {
    get: () => ({
      printerName: 'KITCHEN', paperWidth: 80, labelPrinterName: 'BAR', labelSize: '50x25',
      stations: [{ name: 'المطبخ', printerName: 'KITCHEN', paperWidth: 80, categoryIds: [] }, { name: 'البار', printerName: 'BAR', paperWidth: 80, categoryIds: ['drinks'] }],
    }),
  },
}));
vi.mock('child_process', () => ({
  execFile: (_file: string, args: string[], { env }: { env: Record<string, string> }, done: (error: unknown) => void) => {
    const script = args[args.length - 1].split(/[\\/]/).pop() as string;
    scripts.push({ script, printer: env.MAXP_PRINTER, job: env.MAXP_JOB });
    done(answer(script, env.MAXP_PRINTER));
  },
}));

import type { KitchenTicket } from '../shared/contract';
import { openDrawer, print, printCheckResult, printLabels, printTicket } from './printer';

beforeEach(() => {
  scripts.length = 0;
  pages.length = 0;
  widths.length = 0;
  answer = () => null;
});

test('only what did not come out is printed again', async () => {
  const line = (name: string, categoryId: string) => ({ name, qty: 1, modifiers: [], notes: '', categoryId });
  const ticket: KitchenTicket = {
    id: 't', kind: 'NEW', orderNo: '7', tableName: null, serviceType: 'TAKEAWAY', customerName: null, by: 'كريم', at: '2026-12-29T10:00:00Z',
    lines: [line('برجر', 'food'), line('لاتيه', 'drinks')],
  };
  answer = (_script, printer) => (printer === 'BAR' ? { code: 3 } : null);
  const left = await printTicket(ticket);
  expect(left).toEqual({ ticket: { ...ticket, lines: [ticket.lines[1]] }, stations: ['البار'] });

  pages.length = 0;
  answer = () => null;
  expect(await printTicket(left!.ticket)).toBeNull();
  expect(pages).toHaveLength(1);
  expect(pages[0]).toContain('لاتيه');
  expect(pages[0]).not.toContain('برجر');
});

test('the page is as wide as the paper, or as the head when the edge gets cut', async () => {
  for (const paperWidth of [80, 58] as const) for (const narrow of [false, true]) await print('', { printerName: 'BAR', paperWidth, narrow });
  expect(widths).toEqual([80_000, 72_000, 58_000, 48_000]);
});

test('labels go to their own printer, one to a page of their size', async () => {
  const label = { name: 'قميص', detail: 'M', code: '6221033101234', price: 250 };
  await printLabels([label, label]);
  expect(widths).toEqual([50_000]);
  expect(pages[0].match(/<section>/g)).toHaveLength(2);
  expect(scripts).toMatchObject([{ script: 'print-check.ps1', printer: 'BAR' }]);
});

test('a drawer that did not open is taken off the queue, and said', async () => {
  answer = (script) => (script === 'print-check.ps1' ? { code: 3 } : null);
  await expect(openDrawer()).rejects.toThrow('الدرج ما فتحش');
  expect(scripts.map(({ script }) => script)).toEqual(['drawer.ps1', 'print-check.ps1']);
  expect(scripts[0].job).toMatch(/^MaxP \w{8}$/);
  expect(scripts[1].job).toBe(scripts[0].job);
});

test('exit 0 counts as printed', () => {
  expect(printCheckResult(null)).toBe('printed');
});

test('exit 3 means not printed', () => {
  expect(printCheckResult({ code: 3, killed: false })).toBe('not_printed');
});

test('other exit codes count as printed', () => {
  expect(printCheckResult({ code: 1, killed: false })).toBe('printed');
  expect(printCheckResult({ code: 'ENOENT' })).toBe('printed');
});

test('timeout counts as printed', () => {
  expect(printCheckResult({ code: null, killed: true })).toBe('printed');
  expect(printCheckResult({ code: 3, killed: true })).toBe('printed');
});
