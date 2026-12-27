import React from 'react';
import {
  Download,
  ExternalLink,
  Copy,
  FileText,
  Image as ImageIcon,
  Share2,
} from 'lucide-react';
import { AgentReportDetail } from '../../services/agentReportsService';

interface ReportViewerColumnProps {
  report: AgentReportDetail | null;
  loading: boolean;
  onCopyLink: (report: AgentReportDetail) => void;
  onDownload: (report: AgentReportDetail) => void;
  onOpenNewTab: (report: AgentReportDetail) => void;
  onExportVisual?: (report: AgentReportDetail, format: 'png' | 'pdf') => void;
  onShareReport?: (report: AgentReportDetail) => void;
  exportingFormat?: 'png' | 'pdf' | 'share' | null;
}

const formatBytes = (bytes: number): string => {
  if (!bytes || bytes === 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

export const ReportViewerColumn: React.FC<ReportViewerColumnProps> = ({
  report,
  loading,
  onCopyLink,
  onDownload,
  onOpenNewTab,
  onExportVisual,
  onShareReport,
  exportingFormat = null,
}) => {
  if (loading) {
    return (
      <div className="flex flex-col h-full bg-card items-center justify-center p-8 select-none">
        <div className="w-10 h-10 border-2 border-primary border-t-transparent rounded-full animate-spin mb-3" />
        <p className="text-xs text-muted-foreground/80 font-medium">جاري تحميل محتوى التقرير…</p>
      </div>
    );
  }

  if (!report) {
    return (
      <div className="flex flex-col h-full bg-muted/40 items-center justify-center p-8 text-center select-none">
        <div className="w-14 h-14 rounded-2xl bg-card border border-border/80 shadow-xs flex items-center justify-center text-muted-foreground/80 mb-3">
          <FileText className="w-7 h-7" />
        </div>
        <h3 className="text-sm font-semibold text-foreground mb-1">لم يتم اختيار أي تقرير</h3>
        <p className="text-xs text-muted-foreground/80 max-w-sm">
          اختر تقريراً من القائمة الوسطى لاستعراض محتواه بالكامل في عارض HTML المعزول.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full bg-card overflow-hidden">
      {/* Top Toolbar */}
      <div className="flex items-center justify-between px-5 py-3 border-b border-border bg-card shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-bold text-foreground truncate" title={report.title}>
                {report.title}
              </h1>
              {report.periodLabel && (
                <span className="shrink-0 text-[10px] font-semibold text-muted-foreground bg-muted px-2 py-0.5 rounded-full tabular-nums border border-border/60">
                  {report.periodLabel}
                </span>
              )}
            </div>
            <div className="flex items-center gap-3 text-[11px] text-muted-foreground/80 mt-0.5">
              <span className="tabular-nums">{formatBytes(report.sizeBytes)}</span>
              <span>•</span>
              <span className="font-mono text-[10px] text-muted-foreground/80 truncate max-w-[200px]">
                {report.slug}
              </span>
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {onExportVisual && (
            <>
              <button
                onClick={() => onExportVisual(report, 'png')}
                disabled={exportingFormat !== null}
                className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted rounded-lg transition-colors border border-border/80 shadow-2xs disabled:opacity-50"
                title="تصدير كصورة PNG"
              >
                <ImageIcon className="w-3.5 h-3.5 text-primary" />
                <span className="hidden sm:inline">{exportingFormat === 'png' ? 'جاري التجهيز…' : 'صورة PNG'}</span>
              </button>
              <button
                onClick={() => onExportVisual(report, 'pdf')}
                disabled={exportingFormat !== null}
                className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted rounded-lg transition-colors border border-border/80 shadow-2xs disabled:opacity-50"
                title="تصدير كملف PDF"
              >
                <FileText className="w-3.5 h-3.5 text-primary" />
                <span className="hidden sm:inline">{exportingFormat === 'pdf' ? 'جاري التجهيز…' : 'ملف PDF'}</span>
              </button>
            </>
          )}
          {onShareReport && (
            <button
              onClick={() => onShareReport(report)}
              disabled={exportingFormat !== null}
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted rounded-lg transition-colors border border-border/80 shadow-2xs disabled:opacity-50"
              title="إرسال لصندوق التاجر وتجهيز روابط المشاركة"
            >
              <Share2 className="w-3.5 h-3.5 text-primary" />
              <span className="hidden sm:inline">{exportingFormat === 'share' ? 'جاري المشاركة…' : 'مشاركة'}</span>
            </button>
          )}
          <button
            onClick={() => onCopyLink(report)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted rounded-lg transition-colors border border-border/80 shadow-2xs"
            title="نسخ رابط HTML خام"
          >
            <Copy className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">نسخ الرابط</span>
          </button>
          <button
            onClick={() => onDownload(report)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted rounded-lg transition-colors border border-border/80 shadow-2xs"
            title="تحميل كملف HTML"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">تحميل</span>
          </button>
          <button
            onClick={() => onOpenNewTab(report)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-primary hover:bg-primary/10 rounded-lg transition-colors border border-primary/20 shadow-2xs"
            title="فتح في نافذة مستقلة"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">فتح في تاب</span>
          </button>
        </div>
      </div>

      {/* HTML Viewer (Sandboxed Iframe) */}
      <div className="flex-1 w-full h-full min-h-0 bg-muted relative">
        <iframe
          srcDoc={report.html}
          sandbox=""
          className="w-full h-full border-0 bg-card"
          title={report.title}
        />
      </div>
    </div>
  );
};
