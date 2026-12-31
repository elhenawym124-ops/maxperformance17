/**
 * Live Local Workspace Folder Auto-Watcher (v4.2.0).
 * Watches the user-approved local merchant folder for newly dropped CSV/Excel/PDF/Image files,
 * validates every path through `resolveSafeWorkspacePath`, debounces bursts, and emits
 * `local-workspace:file-added` so an agent can process dropped files with one click.
 */
import fs from 'fs';
import { readdir, stat } from 'fs/promises';
import path from 'path';
import { bus } from './bus';
import { resolveSafeWorkspacePath } from './localWorkspace';
import type { WorkspaceFileDetectedPayload } from '../shared/contract';

const DEBOUNCE_MS = 650;

let activeWatcher: fs.FSWatcher | null = null;
let watchedDir: string | null = null;
const knownFiles = new Map<string, number>();
const pendingTimers = new Map<string, NodeJS.Timeout>();

function clearPendingTimers(): void {
  for (const timer of pendingTimers.values()) clearTimeout(timer);
  pendingTimers.clear();
}

export function stopWorkspaceWatcher(): void {
  clearPendingTimers();
  if (activeWatcher) {
    try {
      activeWatcher.close();
    } catch {
      // already closed
    }
    activeWatcher = null;
  }
  watchedDir = null;
  knownFiles.clear();
}

async function seedKnownFiles(rootDir: string): Promise<void> {
  knownFiles.clear();
  try {
    const entries = await readdir(rootDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      try {
        const info = await stat(path.join(rootDir, entry.name));
        knownFiles.set(entry.name, info.mtimeMs);
      } catch {
        // ignore unreadable entry
      }
    }
  } catch {
    // folder may not exist yet
  }
}

/** Starts (or restarts) watching `rootDir` when enabled; silently stops when disabled or unset. */
export async function syncWorkspaceWatcher(rootDir: string | null | undefined, enabled: boolean): Promise<boolean> {
  const cleanDir = rootDir ? path.resolve(rootDir) : null;
  if (!enabled || !cleanDir) {
    stopWorkspaceWatcher();
    return false;
  }
  if (watchedDir === cleanDir && activeWatcher) return true;

  stopWorkspaceWatcher();
  try {
    const info = await stat(cleanDir);
    if (!info.isDirectory()) return false;
  } catch {
    return false;
  }

  await seedKnownFiles(cleanDir);
  watchedDir = cleanDir;

  try {
    activeWatcher = fs.watch(cleanDir, { persistent: false }, (_eventType, rawName) => {
      const name = typeof rawName === 'string' ? rawName : '';
      if (!name || name.startsWith('.') || name.startsWith('~$') || name.endsWith('.tmp') || name.endsWith('.crdownload')) {
        return;
      }
      const prevTimer = pendingTimers.get(name);
      if (prevTimer) clearTimeout(prevTimer);
      pendingTimers.set(
        name,
        setTimeout(() => {
          pendingTimers.delete(name);
          void inspectAndEmit(cleanDir, name);
        }, DEBOUNCE_MS),
      );
    });
    activeWatcher.on('error', () => {
      stopWorkspaceWatcher();
    });
    return true;
  } catch {
    stopWorkspaceWatcher();
    return false;
  }
}

async function inspectAndEmit(rootDir: string, filename: string): Promise<void> {
  let safePath: string;
  try {
    safePath = resolveSafeWorkspacePath(rootDir, filename);
  } catch {
    return;
  }
  try {
    const info = await stat(safePath);
    if (!info.isFile() || info.size === 0) return;
    const prevMtime = knownFiles.get(filename);
    if (prevMtime !== undefined && Math.abs(info.mtimeMs - prevMtime) < 500) return;
    knownFiles.set(filename, info.mtimeMs);

    const payload: WorkspaceFileDetectedPayload = {
      name: path.basename(safePath),
      relativePath: filename,
      ext: path.extname(safePath).toLowerCase(),
      size: info.size,
      detectedAt: new Date().toISOString(),
    };
    bus.emit('local-workspace:file-added', payload);
  } catch {
    // file removed or still locked by OS copy
  }
}
