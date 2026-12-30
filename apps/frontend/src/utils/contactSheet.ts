/** Reading a sheet of people (Excel, CSV or pasted cells) and finding who can be reached in it. */

export interface SheetColumns {
  /** Row index of the titles, -1 when the sheet starts with data. */
  header: number;
  phone: number;
  name: number;
}

const PHONE_TITLE = /phone|mobile|whats|هاتف|موبايل|محمول|واتس|تليفون|تلفون|جوال|رقم/i;
const NAME_TITLE = /name|customer|اسم|عميل/i;

const toAsciiDigits = (value: string) =>
  value
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));

/**
 * The first reachable mobile in a cell as international digits without "+", or null.
 * Numbers outside Egypt need their country code; the server checks every number again.
 */
export function cleanPhone(value: unknown): string | null {
  for (const part of toAsciiDigits(String(value ?? '')).split(/[/|,;،؛\n]/)) {
    // Excel saves long numbers to CSV as 2.01012E+11: the last digits are gone.
    if (/\de\+?\d/i.test(part)) continue;
    const digits = part.replace(/\D/g, '').replace(/^00/, '');
    const egyptian = digits.match(/^(?:20)?0?(1[0125]\d{8})$/);
    if (egyptian) return `20${egyptian[1]}`;
    if (digits.startsWith('20')) continue;
    // Without "+" anything longer is a national ID or a barcode.
    const international = /^\s*(\+|00)/.test(part);
    if (international ? /^[1-9]\d{7,14}$/.test(digits) : /^([2-9]\d{9,11}|1[2-9]\d{9})$/.test(digits)) {
      return digits;
    }
  }
  return null;
}

const decode = (bytes: ArrayBuffer) => {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    // What Excel writes for "CSV" on an Arabic Windows.
    return new TextDecoder('windows-1256').decode(bytes);
  }
};

/** Rows of the first sheet. Text input covers pasted cells. */
export async function readSheetRows(source: File | string): Promise<string[][]> {
  const XLSX = await import('xlsx');
  const bytes = typeof source === 'string' ? null : await source.arrayBuffer();
  const isText = typeof source === 'string' || /\.csv$/i.test(source.name);
  const workbook = isText
    ? XLSX.read(bytes ? decode(bytes) : (source as string), { type: 'string', raw: true })
    : XLSX.read(new Uint8Array(bytes as ArrayBuffer), { type: 'array' });
  const sheet = workbook.Sheets[workbook.SheetNames[0] ?? ''];
  if (!sheet) return [];
  return XLSX.utils
    .sheet_to_json<unknown[]>(sheet, { header: 1, defval: '', blankrows: false })
    .map((row) => row.map((cell) => String(cell ?? '').trim().replace(/^(\d{8,})\.0+$/, '$1')));
}

/** Finds the phone column by its content first, so its title may be anything. */
export function guessColumns(rows: string[][]): SheetColumns {
  const sample = rows.slice(0, 200);
  const columns = Array.from({ length: Math.max(0, ...sample.map((row) => row.length)) }, (_, i) => i);
  const title = (column: number) =>
    sample.slice(0, 5).map((row) => row[column] ?? '').find((cell) => cell && !/\d{5}/.test(toAsciiDigits(cell))) ?? '';
  const hits = columns.map((column) => sample.filter((row) => cleanPhone(row[column])).length);
  const best = Math.max(0, ...hits);

  let phone = columns.find((column) => PHONE_TITLE.test(title(column))) ?? -1;
  if (best > 0) {
    const score = (column: number) =>
      (hits[column] ?? 0) + ((hits[column] ?? 0) > 0 && PHONE_TITLE.test(title(column)) ? best : 0);
    phone = columns.reduce((a, b) => (score(b) > score(a) ? b : a), 0);
  }

  const firstFilled = rows.findIndex((row) => row[phone]);
  const header = firstFilled >= 0 && !/\d{5}/.test(toAsciiDigits(rows[firstFilled]?.[phone] ?? '')) ? firstFilled : -1;

  const others = columns.filter((column) => column !== phone);
  const headerCell = (column: number) => (header >= 0 ? rows[header]?.[column] ?? '' : '');
  const isMostlyText = (column: number) => {
    const cells = sample.slice(header + 1).map((row) => row[column] ?? '').filter(Boolean);
    return cells.length > 0 && cells.filter((cell) => /\p{L}/u.test(cell) && !/[\d@]/.test(cell)).length > cells.length / 2;
  };
  const name =
    others.find((column) => /^(الاسم|name)$|عميل|customer|كامل|full/i.test(headerCell(column)) && isMostlyText(column)) ??
    others.find((column) => NAME_TITLE.test(headerCell(column))) ??
    (header < 0 ? others.find(isMostlyText) : undefined) ??
    -1;

  return { header, phone, name };
}
