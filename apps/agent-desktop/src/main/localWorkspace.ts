/**
 * Sandboxed Local Workspace Folder for merchants (v3.1.0).
 * Strict containment against traversal and links that lead out of the folder, allowlist of merchant
 * data extensions only, and zero shell execution.
 */
import path from 'path';
import { readdir, readFile, realpath, stat } from 'fs/promises';
import type { LocalWorkspaceFile } from '../shared/contract';

export const ALLOWED_WORKSPACE_EXTENSIONS = new Set(['.csv', '.xlsx', '.pdf', '.docx', '.png', '.jpg', '.jpeg', '.webp', '.txt']);
const ALLOWED_EXTENSIONS = ALLOWED_WORKSPACE_EXTENSIONS;
export const ALLOWED_UPLOAD_EXTENSIONS = new Set([
  ...ALLOWED_EXTENSIONS,
  '.gif',
  '.svg',
  '.mp4',
  '.mov',
]);
const IMAGE_MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};
const MAX_PREVIEW_LINES = 150;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

/** Resolves `relPath` strictly inside `rootDir` and rejects any escape or disallowed file extension. */
export function resolveSafeWorkspacePath(
  rootDir: string,
  relPath: string,
  allowedExtensions: ReadonlySet<string> = ALLOWED_EXTENSIONS,
): string {
  const root = path.resolve(rootDir);
  const target = path.resolve(root, relPath);
  const rel = path.relative(root, target);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error('المسار خارج مجلد العمل المصرح به');
  }
  const ext = path.extname(target).toLowerCase();
  if (!allowedExtensions.has(ext)) {
    throw new Error('نوع الملف غير مسموح به داخل مجلد العمل');
  }
  return target;
}

/** Lists allowed merchant files inside the configured workspace directory (top level, up to 200 files). */
export async function listWorkspaceFiles(rootDir: string): Promise<LocalWorkspaceFile[]> {
  if (!rootDir) return [];
  const root = path.resolve(rootDir);
  const entries = await readdir(root, { withFileTypes: true });
  const files: LocalWorkspaceFile[] = [];
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const ext = path.extname(entry.name).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) continue;
    const full = path.join(root, entry.name);
    try {
      const info = await stat(full);
      files.push({
        name: entry.name,
        relativePath: entry.name,
        ext,
        size: info.size,
        updatedAt: info.mtime.toISOString(),
      });
    } catch {
      // skip unreadable file
    }
    if (files.length >= 200) break;
  }
  return files.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
}

/**
 * Resolves `relativePath` strictly inside `rootDir` (including symlink realpath verification)
 * and verifies that the target exists as a regular file with an allowed merchant extension.
 */
export async function resolveAuthorizedWorkspaceFile(
  rootDir: string,
  relativePath: string,
  allowedExtensions: ReadonlySet<string> = ALLOWED_EXTENSIONS,
): Promise<string> {
  if (!rootDir) {
    throw new Error('لم يتم اختيار مجلد عمل محلي في إعدادات MaxP Agent Studio');
  }
  const linked = await realpath(resolveSafeWorkspacePath(rootDir, relativePath, allowedExtensions));
  const full = resolveSafeWorkspacePath(await realpath(rootDir), linked, allowedExtensions);
  const info = await stat(full);
  if (!info.isFile()) {
    throw new Error('المسار المحدد ليس ملفاً صالحاً داخل مجلد العمل');
  }
  return full;
}

/** Reads a safe preview of a local CSV/text file (for large sheets >8MB) or an image as DataURL. */
export async function readWorkspaceFileForAgent(
  rootDir: string,
  relativePath: string,
): Promise<{ kind: 'text' | 'image'; name: string; content: string; totalLines?: number; truncated?: boolean }> {
  // Checked again on the real path: a link inside the folder may lead out of it.
  const full = await resolveAuthorizedWorkspaceFile(rootDir, relativePath);
  const ext = path.extname(full).toLowerCase();
  const name = path.basename(full);

  if (ext in IMAGE_MIME) {
    const info = await stat(full);
    if (info.size > MAX_IMAGE_BYTES) throw new Error('حجم الصورة أكبر من 8 ميجابايت');
    const buf = await readFile(full);
    return { kind: 'image', name, content: `data:${IMAGE_MIME[ext]};base64,${buf.toString('base64')}` };
  }

  if (ext === '.csv' || ext === '.txt') {
    const raw = await readFile(full, 'utf8');
    const lines = raw.split(/\r?\n/);
    const truncated = lines.length > MAX_PREVIEW_LINES;
    const preview = lines.slice(0, MAX_PREVIEW_LINES).join('\n');
    return { kind: 'text', name, content: preview, totalLines: lines.length, truncated };
  }

  throw new Error('استخدم زر إرفاق ملف لملفات PDF وExcel وWord الثنائية، أو احفظ الشيت كـ CSV للمعالجة الضخمة');
}
