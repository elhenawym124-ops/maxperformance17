/**
 * The page asks, the user decides: running a program on this computer, or opening a folder to the chat,
 * takes a system window that no script in the page can press.
 */
import { dialog } from 'electron';
import { validateLocalMcpConfig } from './localMcp';
import { scopeOf, session, settings } from './store';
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

const ownScope = () => scopeOf(session.user?.companyId);

/** The local servers of one scope. Ones saved before servers were kept apart go to whoever is signed in. */
export function localServersOf(scope: string | null): LocalMcpServerConfig[] {
  let all = settings.get().localMcpServers ?? [];
  const own = ownScope();
  if (own && all.some((server) => !server.scope)) {
    all = all.map((server) => (server.scope ? server : { ...server, scope: own }));
    settings.set({ localMcpServers: all });
  }
  return scope ? all.filter((server) => server.scope === scope) : [];
}

/** What the page gets: the settings, with the local servers of the open company only. */
export function shownSettings(): AppSettings {
  const localMcpServers = localServersOf(ownScope());
  return { ...settings.get(), localMcpServers };
}

/**
 * What to save, once the user agreed to every new or changed local server and the folder is the one they picked.
 * The page sends the open company's servers; the others are kept as they are.
 */
export async function approveSettingsPatch(patch: Partial<AppSettings>): Promise<Partial<AppSettings>> {
  if (patch.localWorkspacePath && patch.localWorkspacePath !== settings.get().localWorkspacePath) {
    throw new Error('اختر مجلد العمل من زر «اختيار مجلد»');
  }
  if (!('localMcpServers' in patch)) return patch;
  const scope = ownScope();
  if (!scope) throw new Error('سجّل الدخول أولًا لإضافة خادم محلي');
  const agreed = new Set(localServersOf(scope).map(identity));
  // Anything but a list means "none here": it must never replace the whole list, the other companies' included.
  const sent = Array.isArray(patch.localMcpServers) ? patch.localMcpServers : [];
  const own = sent.map((server) => ({ ...server, scope }));
  for (const server of own) {
    if (!agreed.has(identity(server))) await askToRun(server);
  }
  const others = (settings.get().localMcpServers ?? []).filter((server) => server.scope !== scope);
  return { ...patch, localMcpServers: [...others, ...own] };
}

/** The page names a server; what runs is the one the user agreed to in this company, never what the page sent. */
export function savedLocalMcpServer(asked: Pick<LocalMcpServerConfig, 'id'>): LocalMcpServerConfig {
  const server = localServersOf(ownScope()).find(({ id }) => id === asked?.id);
  if (!server) throw new Error('هذا الخادم غير مضاف في الإعدادات');
  return server;
}
