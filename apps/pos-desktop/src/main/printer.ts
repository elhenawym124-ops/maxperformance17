import { app, BrowserWindow } from 'electron';
import { execFile } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';
import type { KitchenTicket, Label, Station, UnprintedTicket } from '../shared/contract';
import { LABEL_MM, labelsHtml } from '../shared/labels';
import { PRINTABLE_MM, splitTicket, ticketHtml } from '../shared/receipt';
import { ApiError } from './http';
import { device } from './store';

const MICRONS_PER_CSS_PX = 25_400 / 96;
const PRINT_TIMEOUT_MS = 20_000;

export type ScriptError = { code?: number | string | null; killed?: boolean } | null;

/** Only exit 3 means the printer was offline/errored; any other failure or timeout assumes it printed. */
export function printCheckResult(error: ScriptError): 'printed' | 'not_printed' {
  if (!error) return 'printed';
  if (!error.killed && error.code === 3) return 'not_printed';
  return 'printed';
}

function runScript(name: string, env: Record<string, string>): Promise<unknown> {
  const script = path.join(app.getAppPath(), 'assets', name).replace('app.asar', 'app.asar.unpacked');
  return promisify(execFile)(
    path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script],
    { env: { ...process.env, ...env }, timeout: PRINT_TIMEOUT_MS, windowsHide: true },
  );
}

/** For trying the program without paper: receipts become PDF files here. Ignored once installed. */
const pdfFolder = () => (app.isPackaged ? undefined : process.env.MAXP_CASHIER_PDF_DIR);

export async function listPrinters(windowRef: BrowserWindow): Promise<string[]> {
  return (await windowRef.webContents.getPrintersAsync()).map((printer) => printer.name);
}

const newJob = () => `MaxP ${crypto.randomUUID().slice(0, 8)}`;

/** Throws when the job is stuck at a printer that is off or out of paper. It is taken off the queue, so it does not come out later. */
async function checkJob(printerName: string, jobName: string, message: string): Promise<void> {
  try {
    await runScript('print-check.ps1', { MAXP_PRINTER: printerName, MAXP_JOB: jobName });
  } catch (err) {
    if (printCheckResult(err as ScriptError) === 'not_printed') throw new ApiError(message, 0, 'NOT_PRINTED');
    console.warn('[PrintCheck]', (err as Error).message);
  }
}

/** Straight to the chosen printer, with no dialog, on a page as long as the receipt, or of the size given in millimetres. */
export async function print(html: string, target: Pick<Station, 'printerName' | 'paperWidth' | 'narrow'> = device.get(), size?: [number, number]): Promise<null> {
  const { printerName, paperWidth, narrow } = target;
  const folder = pdfFolder();
  if (!printerName && !folder) throw new ApiError('اختار الطابعة من الإعدادات', 400, 'NO_PRINTER');

  const sheet = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true } });
  try {
    await sheet.loadURL(`data:text/html;charset=utf-8;base64,${Buffer.from(html, 'utf8').toString('base64')}`);
    const heightPx: number = await sheet.webContents.executeJavaScript('document.body.offsetHeight');
    const pageSize = size ? { width: size[0] * 1000, height: size[1] * 1000 } : { width: (narrow ? PRINTABLE_MM[paperWidth] : paperWidth) * 1000, height: Math.ceil(heightPx * MICRONS_PER_CSS_PX) + 2000 };

    if (folder) {
      const inches = (microns: number) => microns / 25_400;
      const pdf = await sheet.webContents.printToPDF({
        pageSize: { width: inches(pageSize.width), height: inches(pageSize.height) },
        margins: { top: 0, bottom: 0, left: 0, right: 0 },
      });
      fs.writeFileSync(path.join(folder, `print-${Date.now()}.pdf`), pdf);
      return null;
    }
    // Windows reports a missing printer as success and prints elsewhere, or nowhere.
    const known = await listPrinters(sheet);
    if (!known.includes(printerName as string)) throw new ApiError('الطابعة غير متصلة', 400, 'NO_PRINTER');
    const jobName = newJob();
    await sheet.webContents.executeJavaScript(`document.title = ${JSON.stringify(jobName)}`);
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new ApiError('الطابعة لا ترد', 0)), PRINT_TIMEOUT_MS);
      sheet.webContents.print(
        { silent: true, deviceName: printerName as string, margins: { marginType: 'none' }, pageSize, printBackground: false },
        (success, reason) => {
          clearTimeout(timer);
          if (success) resolve();
          else reject(new ApiError(`تعذرت الطباعة (${reason})`, 0));
        },
      );
    });
    await checkJob(printerName as string, jobName, 'ما اتطبعش، راجع إن الطابعة شغالة وفيها ورق');
    return null;
  } finally {
    sheet.destroy();
  }
}

export function printLabels(labels: Label[]): Promise<null> {
  const { labelPrinterName, labelSize, paperWidth } = device.get();
  return print(labelsHtml(labels, labelSize), { printerName: labelPrinterName, paperWidth }, LABEL_MM[labelSize]);
}

/** One station being out of paper must not keep the others from printing theirs. */
export async function printTicket(ticket: KitchenTicket): Promise<UnprintedTicket | null> {
  const { printerName, paperWidth, narrow, stations } = device.get();
  const parts = splitTicket(ticket, stations.length ? stations : [{ name: '', printerName, paperWidth, narrow, categoryIds: [] }]);
  const failed: typeof parts = [];
  await Promise.all(parts.map(async (target) => {
    const { station, ticket: part } = target;
    try {
      await print(ticketHtml(part, station.paperWidth, station.name), station);
    } catch (err) {
      console.warn('[Kitchen]', station.name, (err as Error).message);
      failed.push(target);
    }
  }));
  if (!failed.length) return null;
  return {
    ticket: { ...ticket, lines: failed.flatMap((part) => part.ticket.lines) },
    stations: failed.map(({ station }) => station.name || 'المطبخ'),
  };
}

/** The drawer hangs off the receipt printer and opens on a pulse the driver does not send. */
export async function openDrawer(): Promise<null> {
  const { printerName } = device.get();
  if (pdfFolder()) {
    fs.appendFileSync(path.join(pdfFolder() as string, 'drawer.log'), `${Date.now()}\n`);
    return null;
  }
  if (!printerName) throw new ApiError('اختار الطابعة من الإعدادات', 400, 'NO_PRINTER');
  const jobName = newJob();
  try {
    await runScript('drawer.ps1', { MAXP_PRINTER: printerName, MAXP_JOB: jobName });
  } catch (err) {
    console.warn('[Drawer]', (err as Error).message);
    throw new ApiError('الدرج ما فتحش، راجع الطابعة', 0);
  }
  // Left waiting, it would open the drawer when the printer is switched on, with nobody there.
  await checkJob(printerName, jobName, 'الدرج ما فتحش، راجع الطابعة');
  return null;
}
