/** Pure helpers for showing the rows of several companies as one list, newest first. */

/** How far one company's rows are loaded. `tail` is the time of the last one. */
export interface CompanyPage {
  page: number;
  hasMore: boolean;
  tail: number;
}

export type TimeOf<Row> = (row: Row) => number;

export const readCompanyPage = <Row,>(rows: Row[], page: number, hasMore: boolean, timeOf: TimeOf<Row>): CompanyPage => {
  const last = rows[rows.length - 1];
  return { page, hasMore: hasMore && Boolean(last), tail: last ? timeOf(last) : 0 };
};

/**
 * Newest first across companies. A row older than another company's loaded part waits until that
 * part goes on: rows still to come would land above it.
 */
export const mergeCompanyRows = <Row,>(rows: Row[], pages: Map<string, CompanyPage>, timeOf: TimeOf<Row>): Row[] => {
  const limit = Math.max(0, ...[...pages.values()].filter((page) => page.hasMore).map((page) => page.tail));
  return rows.filter((row) => timeOf(row) >= limit).sort((first, second) => timeOf(second) - timeOf(first));
};

/** The company to read on when the list is scrolled to its end: the one holding the others back. */
export const nextCompany = (pages: Map<string, CompanyPage>): string | null => {
  const waiting = [...pages].filter(([, page]) => page.hasMore);
  waiting.sort(([, first], [, second]) => second.tail - first.tail);
  return waiting[0]?.[0] ?? null;
};
