import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { cleanPhone, guessColumns, readSheetRows } from '../contactSheet';
import { rowsToCustomers } from '../../pages/customers/customerSheet';

const file = (name: string, bytes: ArrayBuffer | Uint8Array) =>
  ({ name, arrayBuffer: async () => new Uint8Array(bytes).slice().buffer }) as unknown as File;

const xlsx = (rows: unknown[][]) => {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), 'S');
  return file('people.xlsx', XLSX.write(book, { type: 'array', bookType: 'xlsx' }));
};

describe('cleanPhone', () => {
  it.each([
    '01012345678', '1012345678', '201012345678', '+20 101 234 5678', '٠١٠١٢٣٤٥٦٧٨', '00201012345678', '01012345678 / 01112345678',
  ])('reads %s', (value) => expect(cleanPhone(value)).toBe('201012345678'));

  it('keeps numbers of other countries', () => {
    expect(cleanPhone('966501234567')).toBe('966501234567');
    expect(cleanPhone('+4915123456789')).toBe('4915123456789');
  });

  it.each(['0101234567', '01312345678', '2.01012E+11', '29001011234567', '6221234567890', '0501234567', 'لا يوجد', '', undefined])(
    'refuses %s', (value) => expect(cleanPhone(value)).toBeNull()
  );
});

describe('reading a sheet', () => {
  it.each(['الهاتف', 'رقم الهاتف', 'الموبايل', 'واتساب', 'التواصل', 'Phone Number'])('finds the number under "%s"', async (title) => {
    const rows = await readSheetRows(xlsx([['رقم الطلب', 'اسم العميل', title], [4521, 'أحمد علي', 1012345678], [4522, 'سارة', '01112345678']]));
    expect(guessColumns(rows)).toEqual({ header: 0, phone: 2, name: 1 });
  });

  it('works without titles', async () => {
    const rows = await readSheetRows(xlsx([['أحمد علي', '01012345678'], ['سارة', '01112345678']]));
    expect(guessColumns(rows)).toEqual({ header: -1, phone: 1, name: 0 });
  });

  it('skips a line above the titles', async () => {
    const rows = await readSheetRows(xlsx([['عملاء ديسمبر'], ['الاسم', 'الموبايل'], ['أحمد', '01012345678']]));
    expect(guessColumns(rows)).toEqual({ header: 1, phone: 1, name: 0 });
  });

  it('reads CSV with quotes, semicolons and the Arabic Windows encoding', async () => {
    const utf8 = await readSheetRows(file('a.csv', new TextEncoder().encode('\uFEFFالاسم,العنوان,الهاتف\nأحمد,"شارع 9, المعادي",01012345678')));
    expect(rowsToCustomers(utf8)[0]).toMatchObject({ firstName: 'أحمد', address: 'شارع 9, المعادي', phone: '01012345678' });
    const semicolons = await readSheetRows(file('a.csv', new TextEncoder().encode('الاسم;الهاتف\nأحمد;01012345678')));
    expect(semicolons[1]).toEqual(['أحمد', '01012345678']);
    // "اسم,رقم" in windows-1256
    const arabicWindows = await readSheetRows(file('a.csv', new Uint8Array([0xc7, 0xd3, 0xe3, 0x2c, 0xd1, 0xde, 0xe3, 0x0a, 0xc7, 0x2c, 0x30, 0x31])));
    expect(arabicWindows[0]).toEqual(['اسم', 'رقم']);
  });

  it('reads cells pasted from Excel', async () => {
    const rows = await readSheetRows('الاسم\tالموبايل\nأحمد علي\t01012345678');
    expect(rowsToCustomers(rows)[0]).toMatchObject({ firstName: 'أحمد', lastName: 'علي', phone: '01012345678' });
  });
});

describe('rowsToCustomers', () => {
  it('reads every column of the template', async () => {
    const rows = await readSheetRows('الاسم,البريد الإلكتروني,الهاتف,العنوان,المدينة,البلد,الحالة\nمحمد أحمد,m@example.com,01012345678,شارع التحرير,القاهرة,مصر,LEAD');
    expect(rowsToCustomers(rows)).toEqual([{
      firstName: 'محمد', lastName: 'أحمد', email: 'm@example.com', phone: '01012345678',
      address: 'شارع التحرير', city: 'القاهرة', country: 'مصر', status: 'LEAD',
    }]);
  });

  it('saves one Egyptian spelling and the first number of a cell', async () => {
    const rows = await readSheetRows(xlsx([['الاسم', 'الهاتف'], ['أ', 1012345678], ['ب', '+20 111 234 5678'], ['ج', '01212345678 / 01512345678'], ['د', '966501234567']]));
    expect(rowsToCustomers(rows).map((c) => c.phone)).toEqual(['01012345678', '01112345678', '01212345678', '966501234567']);
  });

  it('sends a malformed number as written, for the server to refuse and count', async () => {
    const rows = await readSheetRows(xlsx([['الاسم', 'الهاتف'], ['أحمد', '01012345678'], ['سارة', '0101234567']]));
    expect(rowsToCustomers(rows).map((c) => c.phone)).toEqual(['01012345678', '0101234567']);
  });
});
