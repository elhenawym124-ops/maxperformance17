/**
 * Sandboxed Local Workspace Folder for merchants (v3.1.0).
 * Strict containment against traversal and links that lead out of the folder, allowlist of merchant
 * data extensions only, and zero shell execution.
 */
import path from 'path';
import { lstat, mkdir, readdir, readFile, realpath, stat, writeFile } from 'fs/promises';
import type { LocalWorkspaceFile } from '../shared/contract';
import { extractXlsxPreview } from './xlsxReader';

export const ALLOWED_WORKSPACE_EXTENSIONS = new Set([
  '.csv',
  '.xlsx',
  '.pdf',
  '.docx',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.txt',
  '.md',
  '.json',
]);
const ALLOWED_EXTENSIONS = ALLOWED_WORKSPACE_EXTENSIONS;
export const ALLOWED_WRITE_EXTENSIONS = new Set(['.csv', '.txt', '.md', '.json', '.html']);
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
const MAX_WRITE_BYTES = 2 * 1024 * 1024;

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

const MAX_LIST_DEPTH = 3;
const MAX_LIST_FILES = 200;

/** Lists allowed merchant files inside the configured workspace directory (including subdirectories up to depth 3, up to 200 files). */
export async function listWorkspaceFiles(rootDir: string): Promise<LocalWorkspaceFile[]> {
  if (!rootDir) return [];
  const realRoot = await realpath(path.resolve(rootDir));
  const files: LocalWorkspaceFile[] = [];

  const walk = async (dir: string, depth: number): Promise<void> => {
    if (files.length >= MAX_LIST_FILES || depth > MAX_LIST_DEPTH) return;
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (files.length >= MAX_LIST_FILES) break;
      if (entry.name.startsWith('.') || entry.name.startsWith('~$') || entry.name === 'node_modules') continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (depth < MAX_LIST_DEPTH) {
          try {
            const realSub = await realpath(full);
            const relSub = path.relative(realRoot, realSub);
            if (!relSub.startsWith('..') && !path.isAbsolute(relSub)) {
              await walk(realSub, depth + 1);
            }
          } catch {
            // skip unreadable subfolder
          }
        }
        continue;
      }
      if (!entry.isFile()) continue;
      const ext = path.extname(entry.name).toLowerCase();
      if (!ALLOWED_EXTENSIONS.has(ext)) continue;
      try {
        const info = await stat(full);
        const relPath = path.relative(realRoot, full).split(path.sep).join('/');
        files.push({
          name: entry.name,
          relativePath: relPath,
          ext,
          size: info.size,
          updatedAt: info.mtime.toISOString(),
        });
      } catch {
        // skip unreadable file
      }
    }
  };

  await walk(realRoot, 0);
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

/** Reads a safe preview of a local CSV/text/XLSX file or an image as DataURL. */
export async function readWorkspaceFileForAgent(
  rootDir: string,
  relativePath: string,
): Promise<{
  kind: 'text' | 'image';
  name: string;
  content: string;
  totalLines?: number;
  truncated?: boolean;
  sheetNames?: string[];
  activeSheet?: string;
}> {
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

  if (ext === '.xlsx') {
    const buf = await readFile(full);
    const parsed = extractXlsxPreview(buf, MAX_PREVIEW_LINES);
    return {
      kind: 'text',
      name,
      content: parsed.csv,
      totalLines: parsed.totalRows,
      truncated: parsed.truncated,
      sheetNames: parsed.sheetNames,
      activeSheet: parsed.activeSheet,
    };
  }

  if (ext === '.csv' || ext === '.txt' || ext === '.md' || ext === '.json') {
    const raw = await readFile(full, 'utf8');
    const lines = raw.split(/\r?\n/);
    const truncated = lines.length > MAX_PREVIEW_LINES;
    const preview = lines.slice(0, MAX_PREVIEW_LINES).join('\n');
    return { kind: 'text', name, content: preview, totalLines: lines.length, truncated };
  }

  throw new Error('استخدم زر إرفاق ملف لملفات PDF وWord الثنائية، أو احفظ الشيت كـ CSV/XLSX للتحليل المباشر');
}

/**
 * Safely writes a merchant report/data file (.csv, .txt, .md, .json, .html) strictly inside `rootDir`.
 * Rejects path traversal, symlinks escaping `rootDir`, executable extensions, oversized payloads,
 * and accidental overwrites unless `overwrite` is explicitly true.
 */
export async function writeWorkspaceFileForAgent(
  rootDir: string,
  relativePath: string,
  content: string,
  options: { overwrite?: boolean } = {},
): Promise<{ name: string; relativePath: string; bytes: number; overwritten: boolean }> {
  if (!rootDir) {
    throw new Error('لم يتم اختيار مجلد عمل محلي في إعدادات MaxP Agent Studio');
  }
  const cleanRel = String(relativePath || '').trim();
  if (!cleanRel) {
    throw new Error('اسم الملف المطلوب حفظه غير محدد');
  }
  const text = typeof content === 'string' ? content : String(content ?? '');
  const bytes = Buffer.byteLength(text, 'utf8');
  if (bytes > MAX_WRITE_BYTES) {
    throw new Error('حجم الملف يتجاوز الحد المسموح به (2 ميجابايت)');
  }

  const realRoot = await realpath(path.resolve(rootDir));
  const target = resolveSafeWorkspacePath(realRoot, cleanRel, ALLOWED_WRITE_EXTENSIONS);
  const parentDir = path.dirname(target);
  if (parentDir !== realRoot) {
    // Reject symlink segments on existing ancestor path before creating subdirectories.
    await mkdir(parentDir, { recursive: true });
    const realParent = await realpath(parentDir);
    const parentRel = path.relative(realRoot, realParent);
    if (parentRel.startsWith('..') || path.isAbsolute(parentRel)) {
      throw new Error('المجلد الفرعي خارج مجلد العمل المصرح به');
    }
  }

  let existed = false;
  try {
    const existing = await lstat(target);
    if (existing.isSymbolicLink()) {
      throw new Error('لا يُسمح بالكتابة فوق رابط رمزي داخل مجلد العمل');
    }
    if (!existing.isFile()) {
      throw new Error('المسار المحدد موجود بالفعل وليس ملفًا');
    }
    existed = true;
    if (!options.overwrite) {
      throw new Error(`الملف «${path.basename(target)}» موجود بالفعل — اختر اسمًا مختلفًا أو اسمح بالاستبدال`);
    }
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') throw err;
  }

  // Add UTF-8 BOM for CSV files so Arabic headers/rows open cleanly in Microsoft Excel.
  const payload = path.extname(target).toLowerCase() === '.csv' && !text.startsWith('\uFEFF') ? `\uFEFF${text}` : text;
  await writeFile(target, payload, 'utf8');

  const normalizedRel = path.relative(realRoot, target).split(path.sep).join('/');
  return {
    name: path.basename(target),
    relativePath: normalizedRel,
    bytes: Buffer.byteLength(payload, 'utf8'),
    overwritten: existed,
  };
}
