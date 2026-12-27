/**
 * The page asks, the user decides: running a program on this computer, or opening a folder to the chat,
 * takes a system window that no script in the page can press.
 */
import { dialog } from 'electron';
import { validateLocalMcpConfig } from './localMcp';
import { settings } from './store';
import { getMainWindow } from './window';
import type { AppSettings, LocalMcpServerConfig } from '../shared/contract';

/** More than this would push part of the command off the screen. */
const MAX_SHOWN_CHARS = 1_000;

/** Line breaks and invisible marks appear as codes, so the text cannot look like something else. */
const visible = (text: string) =>
  text.replace(/[\p{C}\p{Zl}\p{Zp}]/gu, (char) => `\\u{${char.codePointAt(0)!.toString(16)}}`);

/** Everything that decides what will run, as one line. */
export function describeCommand({ command, args, env }: LocalMcpServerConfig): string {
  const parts = [...Object.entries(env ?? {}).map(([key, value]) => `${key}=${value}`), command, ...(args ?? [])];
  return visible(parts.map((part) => (!part || /[\s"]/.test(part) ? JSON.stringify(part) : part)).join(' '));
}

const identity = ({ id, name, command, args, env }: LocalMcpServerConfig) =>
  JSON.stringify([id, name, command, args ?? [], env ?? {}]);

async function askToRun(server: LocalMcpServerConfig): Promise<void> {
  validateLocalMcpConfig(server);
  const command = describeCommand(server);
  if (command.length > MAX_SHOWN_CHARS) throw new Error('أمر التشغيل أطول من أن يظهر كاملًا للموافقة عليه');
  const options = {
    type: 'warning' as const,
    title: 'MaxP Agent Studio',
    message: `السماح بتشغيل «${visible(server.name).slice(0, 60)}» على هذا الجهاز؟`,
    detail: `${command}\n\nيعمل بصلاحيات حسابك على الجهاز، ويمكن لوكلائك استخدامه`,
    buttons: ['عدم السماح', 'سماح'],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
  };
  const windowRef = getMainWindow();
  const { response } = await (windowRef ? dialog.showMessageBox(windowRef, options) : dialog.showMessageBox(options));
  if (response !== 1) throw new Error('لم يُضف الخادم لأنك لم تسمح بتشغيله');
}

/** Throws unless the user agreed to every new or changed local server, and the folder is the one they picked. */
export async function approveSettingsPatch(patch: Partial<AppSettings>): Promise<void> {
  const saved = settings.get();
  if (patch.localWorkspacePath && patch.localWorkspacePath !== saved.localWorkspacePath) {
    throw new Error('اختر مجلد العمل من زر «اختيار مجلد»');
  }
  const agreed = new Set((saved.localMcpServers ?? []).map(identity));
  for (const server of patch.localMcpServers ?? []) {
    if (!agreed.has(identity(server))) await askToRun(server);
  }
}

/** The page names a server; what runs is the one the user agreed to, never what the page sent. */
export function savedLocalMcpServer(asked: Pick<LocalMcpServerConfig, 'id'>): LocalMcpServerConfig {
  const server = (settings.get().localMcpServers ?? []).find(({ id }) => id === asked?.id);
  if (!server) throw new Error('هذا الخادم غير مضاف في الإعدادات');
  return server;
}
