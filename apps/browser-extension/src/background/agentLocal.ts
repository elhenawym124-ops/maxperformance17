/**
 * Local Agent Mode — background side.
 *
 * The side panel asks the background to run page actions locally (no server bridge,
 * no pairing). The ONLY allowlist applied here is the user-approved `agentSites`
 * list from settings — the paired-node allowlist is never reused for local actions.
 */
import { BrowserCommandAck, abortAllActiveTabs, dispatchTabOrDomCommand } from './tabController';
import { PENDING_PROMPT_KEY } from '../shared/constants';

export interface AgentPageCmdPayload {
  commandId: string;
  actionType: string;
  params?: Record<string, any>;
  tabId?: number;
}

const SETTINGS_KEY = 'maxp_settings';
export const CONTEXT_MENU_SELECTION = 'maxp-ask-selection';
export const CONTEXT_MENU_PAGE = 'maxp-analyze-page';

let contextMenuBound = false;

async function readAgentSites(): Promise<string[]> {
  try {
    const stored = await chrome.storage.local.get(SETTINGS_KEY);
    const sites = stored?.[SETTINGS_KEY]?.agentSites;
    return Array.isArray(sites) ? sites.filter((s: unknown) => typeof s === 'string' && s.length > 0) : [];
  } catch {
    return [];
  }
}

export async function handleAgentPageCmd(payload: AgentPageCmdPayload): Promise<{ ok: boolean; result: BrowserCommandAck }> {
  const sites = await readAgentSites();
  const result = await dispatchTabOrDomCommand(
    {
      commandId: payload.commandId,
      actionType: payload.actionType,
      tier: 0,
      params: payload.params || {},
      allowedDomains: sites,
    },
    sites
  );
  return { ok: true, result };
}

export async function handleAgentAbort(): Promise<{ ok: boolean }> {
  await abortAllActiveTabs();
  return { ok: true };
}

export function setupContextMenu(): void {
  if (!chrome.contextMenus?.create) return;
  if (contextMenuBound) return;
  contextMenuBound = true;
  try {
    chrome.contextMenus.removeAll(() => {
      void chrome.runtime.lastError;
      chrome.contextMenus.create({
        id: CONTEXT_MENU_SELECTION,
        title: 'اسأل MaxP عن النص المحدد',
        contexts: ['selection'],
      });
      chrome.contextMenus.create({
        id: CONTEXT_MENU_PAGE,
        title: 'حلّل هذه الصفحة مع MaxP',
        contexts: ['page'],
      });
    });
  } catch {
    /* contextMenus unavailable */
  }
  if (!chrome.contextMenus?.onClicked) return;

  chrome.contextMenus.onClicked.addListener(async (info, tab) => {
    const prompt =
      info.menuItemId === CONTEXT_MENU_SELECTION && info.selectionText
        ? `[نص محدد من الصفحة]\n${info.selectionText.slice(0, 4000)}\n\nلخّص هذا النص واذكر أهم النقاط منه لمتجري.`
        : 'حلل هذه الصفحة واستخرج أهم النقاط والمحتوى المفيد منها لمتجري.';
    try {
      await chrome.storage.session.set({
        [PENDING_PROMPT_KEY]: {
          prompt,
          tabId: tab?.id ?? null,
          tabUrl: tab?.url || '',
          tabTitle: tab?.title || '',
          createdAt: Date.now(),
        },
      });
      if (tab?.id !== undefined && chrome.sidePanel?.open) {
        await chrome.sidePanel.open({ tabId: tab.id });
      }
    } catch {
      /* side panel needs a user gesture — user can open it manually */
    }
  });
}
