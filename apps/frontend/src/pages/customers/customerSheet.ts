import { cleanPhone, guessColumns } from '../../utils/contactSheet';

export interface ParsedCustomer {
  firstName: string;
  lastName: string;
  email?: string;
  phone?: string;
  address?: string;
  city?: string;
  country?: string;
  status?: string;
}

const TITLES = {
  firstName: /first|الاسم ال[أا]ول/i,
  lastName: /last|الاسم ال[أا]خير|اللقب|العائلة/i,
  email: /mail|البريد|[إا]يميل/i,
  address: /address|عنوان/i,
  city: /city|مدينة|محافظة/i,
  country: /country|البلد|دولة/i,
  status: /status|الحالة/i,
};

/** Customers in the sheet. A malformed number goes as written: the server refuses it and counts it. */
export function rowsToCustomers(rows: string[][]): ParsedCustomer[] {
  const { header, phone, name } = guessColumns(rows);
  const titles = header >= 0 ? rows[header] ?? [] : [];
  const column = (pattern: RegExp) => titles.findIndex((title, i) => i !== phone && pattern.test(title));
  const at = {
    firstName: column(TITLES.firstName),
    lastName: column(TITLES.lastName),
    email: column(TITLES.email),
    address: column(TITLES.address),
    city: column(TITLES.city),
    country: column(TITLES.country),
    status: column(TITLES.status),
  };

  return rows
    .slice(header + 1)
    .map((row) => {
      const cell = (index: number) => (index >= 0 ? row[index] ?? '' : '');
      // Egyptian numbers are kept the way staff write them: 010...
      const reachable = cleanPhone(cell(phone))?.replace(/^20(?=1\d{9}$)/, '0');
      const [first = '', ...rest] = cell(name).split(/\s+/);
      return {
        firstName: at.firstName >= 0 ? cell(at.firstName) : first,
        lastName: at.lastName >= 0 ? cell(at.lastName) : rest.join(' '),
        phone: reachable ?? cell(phone),
        email: cell(at.email),
        address: cell(at.address),
        city: cell(at.city),
        country: cell(at.country),
        status: cell(at.status),
      };
    })
    .filter((customer) => customer.firstName || customer.phone || customer.email);
}
