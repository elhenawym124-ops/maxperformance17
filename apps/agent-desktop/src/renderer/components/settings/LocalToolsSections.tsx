import React, { useState } from 'react';
import { FolderOpen, Plug, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import type { LocalMcpServerConfig } from '@shared/contract';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import type { AppState } from '@/hooks/useAppState';
import { bridge } from '@/lib/desktopTransport';

export const WorkspaceFolderSection: React.FC<{ app: AppState }> = ({ app }) => {
  const pickWorkspace = async () => {
    const res = await bridge().localWorkspace?.pickFolder?.();
    if (!res) return;
    if (!res.success) {
      toast.error(res.error || 'تعذر اختيار المجلد');
      return;
    }
    if (res.folderPath) {
      if (await app.updateSettings({ localWorkspacePath: res.folderPath })) toast.success('تم ربط مجلد العمل المحلي الآمن');
    }
  };

  return (
    <div>
      <div className="flex items-center justify-between gap-4 border-b border-border/60 py-3 last:border-b-0">
        <span className="text-sm text-foreground">المجلد المصرح به</span>
        {app.settings.localWorkspacePath ? (
          <span
            className="max-w-[20rem] truncate font-mono text-[12px] text-muted-foreground"
            dir="ltr"
            title={app.settings.localWorkspacePath}
          >
            {app.settings.localWorkspacePath}
          </span>
        ) : (
          <span className="text-[13px] text-muted-foreground">غير محدد</span>
        )}
      </div>
      <div className="flex items-center justify-between gap-4 border-b border-border/60 py-3">
        <span className="text-sm text-foreground">مراقبة المجلد تلقائيًا للملفات الجديدة</span>
        <Switch
          ariaLabel="مراقبة المجلد تلقائيًا للملفات الجديدة"
          checked={app.settings.folderWatchEnabled !== false}
          onCheckedChange={(checked) => void app.updateSettings({ folderWatchEnabled: checked })}
        />
      </div>
      <div className="flex items-center justify-between gap-4 border-b border-border/60 py-3">
        <div>
          <span className="block text-sm text-foreground">تحليل الملفات الجديدة تلقائيًا مع عمر</span>
          <span className="block text-[11.5px] text-muted-foreground">عند إضافة شيت Excel أو CSV أو ملف نصي لمجلد العمل يبدأ تحليله فورًا بدون نقر</span>
        </div>
        <Switch
          ariaLabel="تحليل الملفات الجديدة تلقائيًا مع عمر"
          checked={Boolean(app.settings.autoAnalyzeWorkspaceDrops)}
          disabled={app.settings.folderWatchEnabled === false || !app.settings.localWorkspacePath}
          onCheckedChange={(checked) => void app.updateSettings({ autoAnalyzeWorkspaceDrops: checked })}
        />
      </div>
      <div className="flex items-center gap-2 pt-3">
        <Button size="sm" variant="outline" className="h-8 gap-1.5 text-[13px]" onClick={() => void pickWorkspace()}>
          <FolderOpen className="size-3.5" />
          اختيار مجلد
        </Button>
        {app.settings.localWorkspacePath && (
          <Button
            size="sm"
            variant="ghost"
            className="h-8 text-[13px] text-destructive"
            onClick={() => void app.updateSettings({ localWorkspacePath: null })}
          >
            إزالة الربط
          </Button>
        )}
      </div>
    </div>
  );
};

export const LocalServersSection: React.FC<{ app: AppState }> = ({ app }) => {
  const [mcpName, setMcpName] = useState('');
  const [mcpCommand, setMcpCommand] = useState('npx');
  const [mcpArgs, setMcpArgs] = useState('');
  const [pingingId, setPingingId] = useState<string | null>(null);

  const localMcps = app.settings.localMcpServers ?? [];

  const addLocalMcp = async () => {
    if (!mcpName.trim()) {
      toast.error('أدخل اسمًا لخادم MCP المحلي');
      return;
    }
    const next: LocalMcpServerConfig = {
      id: `mcp_${Date.now()}`,
      name: mcpName.trim(),
      command: mcpCommand,
      args: mcpArgs.trim() ? mcpArgs.trim().split(/\s+/) : [],
      enabled: true,
    };
    if (!(await app.updateSettings({ localMcpServers: [...localMcps, next] }))) return;
    setMcpName('');
    setMcpArgs('');
    toast.success(`تمت إضافة خادم MCP المحلي «${next.name}»`);
  };

  const pingLocalMcp = async (server: LocalMcpServerConfig) => {
    setPingingId(server.id);
    try {
      const res = await bridge().localMcp?.ping?.(server);
      if (!res?.success) toast.error(res?.error || 'تعذر اختبار الخادم');
      else if (res.ok) toast.success(res.detail);
      else toast.error(res.detail);
    } finally {
      setPingingId(null);
    }
  };

  return (
    <div className="space-y-3 pt-1">
      <div className="grid grid-cols-3 gap-2">
        <input
          type="text"
          value={mcpName}
          onChange={(e) => setMcpName(e.target.value)}
          placeholder="الاسم (مثلًا: ERP)"
          className="h-8 rounded-md border border-border/70 bg-surface-subtle px-2 text-[12px] text-foreground"
        />
        <select
          value={mcpCommand}
          onChange={(e) => setMcpCommand(e.target.value)}
          dir="ltr"
          className="h-8 rounded-md border border-border/70 bg-surface-subtle px-2 font-mono text-[12px] text-foreground"
        >
          <option value="npx">npx</option>
          <option value="node">node</option>
          <option value="uvx">uvx</option>
          <option value="python">python</option>
        </select>
        <input
          type="text"
          dir="ltr"
          value={mcpArgs}
          onChange={(e) => setMcpArgs(e.target.value)}
          placeholder="-y server-pkg"
          className="h-8 rounded-md border border-border/70 bg-surface-subtle px-2 font-mono text-[12px] text-foreground"
        />
      </div>
      <Button size="sm" variant="outline" className="h-7 gap-1 text-[12px]" onClick={() => void addLocalMcp()}>
        <Plug className="size-3.5" />
        إضافة خادم محلي
      </Button>
      {localMcps.length > 0 && (
        <ul className="divide-y divide-border/60 border-t border-border/60">
          {localMcps.map((srv) => (
            <li key={srv.id} className="flex items-center gap-2 py-2 text-[12px]">
              <span className="min-w-0 flex-1 truncate font-medium text-foreground">{srv.name}</span>
              <span className="font-mono text-[11px] text-muted-foreground" dir="ltr">
                {srv.command}
              </span>
              <Button
                size="sm"
                variant="ghost"
                className="h-6 px-2 text-[11px]"
                disabled={pingingId === srv.id}
                onClick={() => void pingLocalMcp(srv)}
              >
                {pingingId === srv.id ? 'يفحص…' : 'فحص'}
              </Button>
              <button
                type="button"
                aria-label={`حذف ${srv.name}`}
                onClick={() => void app.updateSettings({ localMcpServers: localMcps.filter((item) => item.id !== srv.id) })}
                className="cursor-pointer text-muted-foreground hover:text-destructive"
              >
                <Trash2 className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
