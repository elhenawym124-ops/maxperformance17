import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Sparkles, Image as ImageIcon, FileText, Layers, Save, Upload, Download, ShieldCheck, FileSpreadsheet } from 'lucide-react';
import { MarketplaceHubLayout } from './components/MarketplaceHubLayout';
import { ListingHealthPanel } from './components/ListingHealthPanel';
import { AmazonFilePanel } from './components/AmazonFilePanel';
import { getImageUrl } from '../../utils/imageUrl';
import {
  MarketplacePlatform,
  StudioDraft,
  marketplaceHubService,
} from '../../services/marketplaceHubService';

type StudioTab = 'studio' | 'alpha' | 'leo' | 'health' | 'amazon';
type StudioWorkflow = 'AI_COMPLETE' | 'OWN_CONTENT' | 'OPTIMIZE';

const WORKFLOW_LABELS: Record<string, string> = {
  AI_COMPLETE: 'توليد كامل بالـ AI',
  OWN_CONTENT: 'بالمحتوى والصور الخاصة',
  OPTIMIZE: 'تحسين منتج قائم',
};

const STATUS_LABELS: Record<string, string> = {
  DRAFT: 'مسودة',
  READY: 'جاهزة',
  PUBLISHED: 'منشورة',
  ARCHIVED: 'مؤرشفة',
};

const safeText = (value: unknown): string => {
  if (typeof value === 'string') return value;
  if (value === null || value === undefined) return '';
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  try {
    return JSON.stringify(value);
  } catch {
    return '';
  }
};

const safeTextList = (value: unknown): string[] => {
  if (Array.isArray(value)) return value.map(safeText).filter(Boolean);
  const single = safeText(value);
  return single ? [single] : [];
};

const parseStoredJson = (value: unknown): unknown => {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
};

type PrefillAttributeRow = { key: string; value: string; confidence: string };

const normalizeAttributeRows = (value: unknown): PrefillAttributeRow[] => {
  if (Array.isArray(value)) {
    return value.map((item) => {
      if (item && typeof item === 'object' && !Array.isArray(item)) {
        const row = item as Record<string, unknown>;
        return {
          key: safeText(row['key'] ?? row['name']),
          value: safeText(row['value']),
          confidence: safeText(row['confidence']),
        };
      }
      return { key: '', value: safeText(item), confidence: '' };
    });
  }
  if (value && typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>).map(([key, val]) => ({
      key,
      value: safeText(val),
      confidence: '',
    }));
  }
  return [];
};

const storedContentLines = (value: unknown): string[] => {
  if (value === null || value === undefined) return [];
  if (typeof value === 'string') return value.trim() ? [value] : [];
  if (Array.isArray(value)) return value.map(safeText).filter(Boolean);
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const lines: string[] = [];
    if (typeof record['notes'] === 'string' && record['notes'].trim()) lines.push(record['notes']);
    if (record['title']) lines.push(safeText(record['title']));
    if (record['description']) lines.push(safeText(record['description']));
    if (Array.isArray(record['bulletPoints'])) {
      for (const bullet of record['bulletPoints']) {
        const text = safeText(bullet);
        if (text) lines.push(`• ${text}`);
      }
    }
    if (Array.isArray(record['searchKeywords'])) {
      const keywords = record['searchKeywords'].map(safeText).filter(Boolean);
      if (keywords.length) lines.push(keywords.join('، '));
    }
    if (lines.length) return lines;
    return Object.entries(record)
      .map(([key, val]) => `${key}: ${safeText(val)}`)
      .filter((line) => line.trim());
  }
  return [safeText(value)].filter(Boolean);
};

const PrefillReadable: React.FC<{ payloads: Record<string, unknown> }> = ({ payloads }) => {
  const entries = Object.entries(payloads || {});
  if (entries.length === 0) {
    return <div className="rounded-md border border-border/70 bg-card p-3 text-xs text-muted-foreground">لا توجد بيانات إدراج.</div>;
  }
  return (
    <div className="space-y-3">
      {entries.map(([platform, raw]) => {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
          return (
            <div key={platform} className="space-y-1 rounded-md border border-border/70 bg-card p-3 text-xs">
              <div className="font-semibold uppercase text-foreground">{platform}</div>
              <div className="break-words text-muted-foreground">{safeText(raw) || '—'}</div>
            </div>
          );
        }
        const data = raw as Record<string, unknown>;
        const category = safeText(data['suggestedCategory'] ?? data['category']);
        const brand = safeText(data['brandPlaceholder'] ?? data['brand']);
        const bullets = safeTextList(data['bulletPoints'] ?? data['bullets']);
        const attributes = normalizeAttributeRows(data['attributes']);
        return (
          <div key={platform} className="space-y-2 rounded-md border border-border/70 bg-card p-3 text-xs">
            <div className="font-semibold uppercase text-foreground">{platform}</div>
            <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
              <div>
                <span className="text-muted-foreground">الفئة: </span>
                <span className="text-foreground">{category || '—'}</span>
              </div>
              <div>
                <span className="text-muted-foreground">الماركة: </span>
                <span className="text-foreground">{brand || '—'}</span>
              </div>
            </div>
            <div>
              <div className="mb-1 text-muted-foreground">النقاط البيعية</div>
              {bullets.length > 0 ? (
                <ul className="list-disc space-y-1 ps-5 text-foreground">
                  {bullets.map((bullet, i) => (
                    <li key={i}>{bullet}</li>
                  ))}
                </ul>
              ) : (
                <div className="text-muted-foreground">—</div>
              )}
            </div>
            <div>
              <div className="mb-1 text-muted-foreground">الخصائص</div>
              {attributes.length > 0 ? (
                <div className="divide-y divide-border/50">
                  {attributes.map((attr, i) => (
                    <div key={i} className="flex flex-wrap items-center justify-between gap-2 py-1">
                      <span className="font-medium text-foreground">{attr.key || '—'}</span>
                      <span className="flex-1 break-words text-muted-foreground">{attr.value || '—'}</span>
                      {attr.confidence && (
                        <span className="font-mono text-[10px] tabular-nums text-muted-foreground">{attr.confidence}</span>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-muted-foreground">—</div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};

const IMAGE_STYLES = [
  'Main Hero',
  'Premium Studio',
  'Clean Commercial',
  'Lifestyle In Use',
  'Feature Close-up',
  'Size & Scale',
  'Packaging & Contents',
  'Infographic Style',
] as const;
const IMAGE_ACTIONS = [
  { id: 'image_to_image', label: 'صورة لصورة (3 Cr)' },
  { id: 'text_to_image', label: 'نص لصورة (3 Cr)' },
  { id: 'remove_bg', label: 'إزالة الخلفية' },
  { id: 'remove_text', label: 'إزالة النصوص (3 Cr)' },
  { id: 'enhance', label: 'تحسين الجودة (3 Cr)' },
  { id: 'pack5', label: '5 زوايا متكاملة (15 Cr)' },
] as const;

export const MarketplaceStudioPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState<StudioTab>(searchParams.get('tab') === 'amazon' ? 'amazon' : 'studio');
  const [drafts, setDrafts] = useState<StudioDraft[]>([]);

  // Studio 4-step wizard state
  const [workflow, setWorkflow] = useState<StudioWorkflow>('AI_COMPLETE');
  const [studioTitle, setStudioTitle] = useState('');
  const [studioNotes, setStudioNotes] = useState('');
  const [selectedMarkets, setSelectedMarkets] = useState<MarketplacePlatform[]>(['amazon', 'noon']);
  const [prefillResult, setPrefillResult] = useState<Record<string, unknown> | null>(null);
  const [studioBusy, setStudioBusy] = useState(false);
  const [openedDraft, setOpenedDraft] = useState<{
    id: string;
    title: string;
    workflow: string;
    status: string;
    seoContent: unknown;
    marketplacePayloads: unknown;
    generatedImages: string[];
  } | null>(null);

  // Alpha state
  const [alphaAction, setAlphaAction] = useState<'image_to_image' | 'text_to_image' | 'remove_text' | 'remove_bg' | 'enhance' | 'pack5'>('image_to_image');
  const [alphaStyle, setAlphaStyle] = useState<string>('Main Hero');
  const [alphaPrompt, setAlphaPrompt] = useState<string>('');
  const [removalMode, setRemovalMode] = useState<'standard' | 'ai_premium'>('standard');
  const [alphaImages, setAlphaImages] = useState<string[]>([]);
  const [alphaBusy, setAlphaBusy] = useState(false);
  const [uploadedImageDataUrl, setUploadedImageDataUrl] = useState<string>('');
  const [processedImageUrl, setProcessedImageUrl] = useState<string>('');

  // Leo state
  const [leoMode, setLeoMode] = useState<'text' | 'image'>('text');
  const [leoLang, setLeoLang] = useState<'ar' | 'en'>('ar');
  const [leoInfo, setLeoInfo] = useState('');
  const [leoResult, setLeoResult] = useState<{
    title: string;
    bulletPoints: string[];
    description: string;
    searchKeywords: string[];
  } | null>(null);
  const [leoBusy, setLeoBusy] = useState(false);

  useEffect(() => {
    marketplaceHubService
      .listDrafts()
      .then(setDrafts)
      .catch(() => {
        // Non-blocking draft history load
      });
  }, []);

  const extractErr = (err: unknown, fallback: string) =>
    (err as { response?: { data?: { message?: string } } })?.response?.data?.message || fallback;

  const toggleMarket = (m: MarketplacePlatform) => {
    setSelectedMarkets((prev) => (prev.includes(m) ? prev.filter((x) => x !== m) : [...prev, m]));
  };

  const handleRunPrefillAndSave = async () => {
    if (!studioTitle.trim()) {
      toast.error('أدخل اسم المنتج أولاً');
      return;
    }
    if (workflow === 'OWN_CONTENT') {
      await handleSaveManualDraft();
      return;
    }
    setStudioBusy(true);
    try {
      const res = await marketplaceHubService.generatePrefill({
        title: studioTitle,
        description: studioNotes,
        marketplaces: selectedMarkets.length > 0 ? selectedMarkets : ['amazon'],
      });
      setPrefillResult(res.payloads);
      const saved = await marketplaceHubService.saveDraft({
        workflow,
        title: studioTitle,
        seoContent: leoResult,
        marketplacePayloads: res.payloads,
      });
      setDrafts((prev) => [saved, ...prev]);
      toast.success('تم تجهيز خصائص الإدراج وحفظ المسودة');
    } catch (err) {
      toast.error(extractErr(err, 'تعذر تشغيل المعالج'));
    } finally {
      setStudioBusy(false);
    }
  };

  const handleSaveManualDraft = async () => {
    if (!studioTitle.trim()) {
      toast.error('أدخل اسم المنتج أولاً');
      return;
    }
    try {
      const saved = await marketplaceHubService.saveDraft({
        workflow,
        title: studioTitle,
        seoContent: { notes: studioNotes },
      });
      setDrafts((prev) => [saved, ...prev]);
      toast.success('تم حفظ المسودة في سجل الاستوديو');
    } catch (err) {
      toast.error(extractErr(err, 'تعذر حفظ المسودة'));
    }
  };

  const handleOpenDraft = (d: StudioDraft) => {
    const raw = d as unknown as Record<string, unknown>;
    const seoContent = parseStoredJson(raw['seoContentJson']);
    const marketplacePayloads = parseStoredJson(raw['marketplacePayloadsJson']);
    const generatedRaw = parseStoredJson(raw['generatedImagesJson']);
    const generatedImages = Array.isArray(generatedRaw)
      ? generatedRaw.filter((item): item is string => typeof item === 'string')
      : [];

    setOpenedDraft({
      id: d.id,
      title: d.title,
      workflow: d.workflow,
      status: d.status,
      seoContent,
      marketplacePayloads,
      generatedImages,
    });
    setStudioTitle(d.title);
    if (['AI_COMPLETE', 'OWN_CONTENT', 'OPTIMIZE'].includes(d.workflow)) {
      setWorkflow(d.workflow as StudioWorkflow);
    }
    if (marketplacePayloads && typeof marketplacePayloads === 'object' && !Array.isArray(marketplacePayloads)) {
      setPrefillResult(marketplacePayloads as Record<string, unknown>);
    } else {
      setPrefillResult(null);
    }
    if (seoContent && typeof seoContent === 'object' && !Array.isArray(seoContent)) {
      const seo = seoContent as Record<string, unknown>;
      if (typeof seo['notes'] === 'string') setStudioNotes(seo['notes']);
      if (typeof seo['title'] === 'string' || typeof seo['description'] === 'string') {
        setLeoResult({
          title: safeText(seo['title']),
          bulletPoints: safeTextList(seo['bulletPoints']),
          description: safeText(seo['description']),
          searchKeywords: safeTextList(seo['searchKeywords']),
        });
      }
    }
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      toast.error('الحد الأقصى لحجم الصورة 10MB');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      setUploadedImageDataUrl(dataUrl);
      setProcessedImageUrl('');
    };
    reader.readAsDataURL(file);
  };

  const processLocalCanvas = (dataUrl: string, enhance: boolean) => {
    if (!dataUrl) return;
    const img = new window.Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 800;
      canvas.height = 800;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = 'rgb(255, 255, 255)';
      ctx.fillRect(0, 0, 800, 800);
      if (enhance) ctx.filter = 'brightness(1.06) contrast(1.08) saturate(1.06)';
      const scale = Math.min(680 / img.width, 680 / img.height);
      const w = img.width * scale;
      const h = img.height * scale;
      ctx.drawImage(img, (800 - w) / 2, (800 - h) / 2, w, h);
      setProcessedImageUrl(canvas.toDataURL('image/png'));
    };
    img.src = dataUrl;
  };

  const handleAlphaRun = async () => {
    const isFreeBg = alphaAction === 'remove_bg' && removalMode === 'standard';
    if (isFreeBg) {
      if (!uploadedImageDataUrl) {
        toast.error('ارفع صورة المنتج أولاً.');
        return;
      }
      setAlphaImages([]);
      processLocalCanvas(uploadedImageDataUrl, false);
      toast.success('خلفية بيضاء 800×800 (مجاني)');
      return;
    }
    setAlphaBusy(true);
    try {
      const res = await marketplaceHubService.generateImageBrief({
        action: alphaAction,
        style: alphaStyle,
        prompt: alphaPrompt,
        removalMode,
        imageDataUrl: uploadedImageDataUrl || undefined,
      });
      const generated = Array.isArray((res as { images?: string[] }).images)
        ? ((res as { images?: string[] }).images as string[])
        : [];
      setAlphaImages(generated);
      setProcessedImageUrl('');
      toast.success(
        generated.length > 0
          ? `تم توليد ${generated.length} صورة (الخصم: ${res.creditsUsed} Cr)`
          : `تم التوليد (الخصم: ${res.creditsUsed} Cr)`
      );
    } catch (err) {
      toast.error(extractErr(err, 'تعذر تشغيل استوديو الصور'));
    } finally {
      setAlphaBusy(false);
    }
  };

  const handleLeoRun = async () => {
    if (!leoInfo.trim() && !(leoMode === 'image' && uploadedImageDataUrl)) {
      toast.error('أدخل معلومات المنتج أو ارفع صورة أولاً');
      return;
    }
    setLeoBusy(true);
    try {
      const res = await marketplaceHubService.generateCopy({
        mode: leoMode,
        productInfo: leoInfo,
        imageDataUrl: leoMode === 'image' ? uploadedImageDataUrl || undefined : undefined,
        language: leoLang,
      });
      setLeoResult(res.copy);
      toast.success('تم توليد المحتوى التسويقي (2 Cr)');
    } catch (err) {
      toast.error(extractErr(err, 'تعذر توليد المحتوى'));
    } finally {
      setLeoBusy(false);
    }
  };

  return (
    <MarketplaceHubLayout title="استوديو تجهيز المنتجات بالـ AI">
      {/* Sub-tabs */}
      <div className="mb-4 flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
        <button
          type="button"
          onClick={() => setTab('studio')}
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold ${
            tab === 'studio' ? 'bg-primary text-primary-foreground' : 'border border-border/70 bg-background text-muted-foreground'
          }`}
        >
          <Layers className="h-3.5 w-3.5" />
          <span>معالج الإدراج (Studio)</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('alpha')}
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold ${
            tab === 'alpha' ? 'bg-primary text-primary-foreground' : 'border border-border/70 bg-background text-muted-foreground'
          }`}
        >
          <ImageIcon className="h-3.5 w-3.5" />
          <span>استوديو الصور (Alpha)</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('leo')}
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold ${
            tab === 'leo' ? 'bg-primary text-primary-foreground' : 'border border-border/70 bg-background text-muted-foreground'
          }`}
        >
          <FileText className="h-3.5 w-3.5" />
          <span>كاتب المحتوى (Leo)</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('health')}
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold ${
            tab === 'health' ? 'bg-primary text-primary-foreground' : 'border border-border/70 bg-background text-muted-foreground'
          }`}
        >
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>فحص الصحة AI</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('amazon')}
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold ${
            tab === 'amazon' ? 'bg-primary text-primary-foreground' : 'border border-border/70 bg-background text-muted-foreground'
          }`}
        >
          <FileSpreadsheet className="h-3.5 w-3.5" />
          <span>ملف أمازون</span>
        </button>
      </div>

      {tab === 'studio' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="space-y-4 border-t border-border/70 pt-4 lg:col-span-7 lg:rounded-md lg:border lg:bg-background lg:p-5">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {[
                { id: 'AI_COMPLETE', label: 'توليد كامل بالـ AI' },
                { id: 'OWN_CONTENT', label: 'بالمحتوى والصور الخاصة' },
                { id: 'OPTIMIZE', label: 'تحسين منتج قائم' },
              ].map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => setWorkflow(w.id as 'AI_COMPLETE' | 'OWN_CONTENT' | 'OPTIMIZE')}
                  className={`rounded-md border px-3 py-2 text-xs font-medium ${
                    workflow === w.id
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-border/70 bg-card text-muted-foreground'
                  }`}
                >
                  {w.label}
                </button>
              ))}
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">اسم المنتج *</label>
              <input
                type="text"
                value={studioTitle}
                onChange={(e) => setStudioTitle(e.target.value)}
                placeholder="مثال: ماكينة قهوة اسبريسو ستانلس ستيل"
                className="w-full rounded-md border border-border/70 bg-card px-3 py-2 text-sm text-foreground"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">المواصفات والخامات</label>
              <textarea
                rows={3}
                value={studioNotes}
                onChange={(e) => setStudioNotes(e.target.value)}
                placeholder="القوة الكهربائية، السعة، الألوان المتاحة، الضمان..."
                className="w-full rounded-md border border-border/70 bg-card px-3 py-2 text-xs text-foreground"
              />
            </div>

            <div>
              <div className="mb-1.5 text-xs font-medium text-muted-foreground">المنصات المستهدفة (3 Cr / منصة)</div>
              <div className="flex flex-wrap gap-2">
                {(['amazon', 'noon', 'jumia', 'trendyol', 'shopify', 'zid'] as MarketplacePlatform[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => toggleMarket(m)}
                    className={`rounded border px-3 py-1 text-xs font-medium uppercase ${
                      selectedMarkets.includes(m)
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border/70 bg-card text-muted-foreground'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={studioBusy}
                onClick={() => void handleRunPrefillAndSave()}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-60"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>{workflow === 'OWN_CONTENT' ? 'حفظ المسودة' : 'تعبئة حقول المنصات بالـ AI'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleSaveManualDraft()}
                className="inline-flex items-center gap-1.5 rounded-md border border-border/70 bg-card px-3 py-2 text-xs font-medium"
              >
                <Save className="h-3.5 w-3.5" />
                <span>حفظ كمسودة</span>
              </button>
            </div>

            {prefillResult && (
              <PrefillReadable payloads={prefillResult} />
            )}
          </div>

          {/* Studio History */}
          <div className="border-t border-border/70 pt-4 lg:col-span-5 lg:rounded-md lg:border lg:bg-muted/20 lg:p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-foreground">سجل مسودات الاستوديو</h2>
              <span className="font-mono text-xs tabular-nums text-muted-foreground">{drafts.length}</span>
            </div>
            {drafts.length === 0 ? (
              <div className="py-10 text-center text-xs text-muted-foreground">
                لا توجد مسودات محفوظة بعد.
              </div>
            ) : (
              <div className="divide-y divide-border/50">
                {drafts.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => handleOpenDraft(d)}
                    className={`flex w-full items-center justify-between gap-2 py-2.5 text-start text-xs ${
                      openedDraft?.id === d.id ? 'text-primary' : 'text-foreground'
                    }`}
                  >
                    <div>
                      <div className="font-medium">{d.title}</div>
                      <div className="text-[10px] text-muted-foreground">{WORKFLOW_LABELS[d.workflow] || d.workflow}</div>
                    </div>
                    <span className="rounded border border-border/70 bg-card px-2 py-0.5 text-[10px]">
                      {STATUS_LABELS[d.status] || d.status}
                    </span>
                  </button>
                ))}
              </div>
            )}
            {openedDraft && (
              <div className="mt-4 space-y-2 border-t border-border/70 pt-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-foreground">{openedDraft.title}</span>
                  <span className="text-[10px] text-muted-foreground">
                    {WORKFLOW_LABELS[openedDraft.workflow] || openedDraft.workflow} ·{' '}
                    {STATUS_LABELS[openedDraft.status] || openedDraft.status}
                  </span>
                </div>
                {storedContentLines(openedDraft.seoContent).length > 0 && (
                  <div className="space-y-1 rounded-md border border-border/70 bg-card p-3">
                    <div className="font-medium text-foreground">المحتوى المحفوظ</div>
                    <div className="whitespace-pre-wrap leading-relaxed text-muted-foreground">
                      {storedContentLines(openedDraft.seoContent).join('\n')}
                    </div>
                  </div>
                )}
                {openedDraft.generatedImages.length > 0 && (
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {openedDraft.generatedImages.map((img, i) => {
                      const src = getImageUrl(img) || img;
                      return (
                        <img
                          key={`${img}-${i}`}
                          src={src}
                          alt={`Draft image ${i + 1}`}
                          className="aspect-square w-full rounded border border-border/50 object-cover"
                        />
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'alpha' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="space-y-4 border-t border-border/70 pt-4 lg:col-span-6 lg:rounded-md lg:border lg:bg-background lg:p-5">
            <div className="flex flex-wrap gap-1.5">
              {IMAGE_ACTIONS.map((act) => (
                <button
                  key={act.id}
                  type="button"
                  onClick={() => setAlphaAction(act.id)}
                  className={`rounded border px-2.5 py-1 text-xs font-medium ${
                    alphaAction === act.id
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border/70 bg-card text-muted-foreground'
                  }`}
                >
                  {act.label}
                </button>
              ))}
            </div>

            {alphaAction === 'remove_bg' && (
              <div className="flex gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setRemovalMode('standard')}
                  className={`rounded border px-3 py-1.5 ${
                    removalMode === 'standard' ? 'border-primary bg-primary/10 text-primary' : 'border-border/70'
                  }`}
                >
                  خلفية بيضاء 800×800 (مجاني)
                </button>
                <button
                  type="button"
                  onClick={() => setRemovalMode('ai_premium')}
                  className={`rounded border px-3 py-1.5 ${
                    removalMode === 'ai_premium' ? 'border-primary bg-primary/10 text-primary' : 'border-border/70'
                  }`}
                >
                  إزالة الخلفية بالـ AI (3 Cr)
                </button>
              </div>
            )}

            <div>
              <div className="mb-1.5 text-xs font-medium text-muted-foreground">النمط المطلوب</div>
              <div className="grid grid-cols-2 gap-2">
                {IMAGE_STYLES.map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setAlphaStyle(st)}
                    className={`rounded border px-3 py-2 text-xs font-medium ${
                      alphaStyle === st ? 'border-primary bg-primary/10 text-primary' : 'border-border/70 bg-card'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">رفع صورة المنتج (اختياري · حتى 10MB)</label>
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed border-border/70 bg-card px-3 py-3 text-xs text-muted-foreground hover:border-primary/60">
                <Upload className="h-4 w-4" />
                <span>{uploadedImageDataUrl ? 'تغيير الصورة المرفوعة' : 'اختر صورة المنتج للتجهيز أو خلفية بيضاء 800×800'}</span>
                <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
              </label>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">وصف المشهد أو التعديل</label>
              <textarea
                rows={3}
                value={alphaPrompt}
                onChange={(e) => setAlphaPrompt(e.target.value)}
                placeholder="مثال: خلفية بيضاء نقية لإدراج أمازون مع إضاءة ناعمة..."
                className="w-full rounded-md border border-border/70 bg-card px-3 py-2 text-xs"
              />
            </div>

            <button
              type="button"
              disabled={alphaBusy}
              onClick={() => void handleAlphaRun()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-60"
            >
              <ImageIcon className="h-4 w-4" />
              <span>توليد الصور</span>
            </button>
          </div>

          <div className="space-y-4 border-t border-border/70 pt-4 lg:col-span-6 lg:rounded-md lg:border lg:bg-muted/20 lg:p-5">
            {processedImageUrl && (
              <div className="space-y-2 rounded-md border border-border/70 bg-card p-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-foreground">صورة جاهزة لأمازون (800×800)</span>
                  <a
                    href={processedImageUrl}
                    download={`marketplace-product-${Date.now()}.png`}
                    className="inline-flex items-center gap-1 rounded bg-primary px-2.5 py-1 text-[11px] font-semibold text-primary-foreground"
                  >
                    <Download className="h-3 w-3" />
                    <span>تنزيل PNG</span>
                  </a>
                </div>
                <img src={processedImageUrl} alt="Processed product" className="mx-auto max-h-56 rounded border border-border/50 object-contain" />
              </div>
            )}

            {alphaImages.length > 0 ? (
              <div className="space-y-2">
                <div className="text-xs font-semibold text-foreground">الصور المولدة</div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {alphaImages.map((img, i) => {
                    const src = getImageUrl(img) || img;
                    return (
                      <div key={`${img}-${i}`} className="space-y-1">
                        <img
                          src={src}
                          alt={`Generated product ${i + 1}`}
                          className="aspect-square w-full rounded border border-border/50 object-cover"
                        />
                        <a
                          href={src}
                          download={`product-image-${i + 1}.png`}
                          className="inline-flex w-full items-center justify-center gap-1 rounded bg-primary px-2.5 py-1 text-[11px] font-semibold text-primary-foreground"
                        >
                          <Download className="h-3 w-3" />
                          <span>تنزيل</span>
                        </a>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              !processedImageUrl && (
                <div className="py-12 text-center text-xs text-muted-foreground">
                  لا توجد صور مولدة بعد.
                </div>
              )
            )}
          </div>
        </div>
      )}

      {tab === 'leo' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="space-y-4 border-t border-border/70 pt-4 lg:col-span-6 lg:rounded-md lg:border lg:bg-background lg:p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setLeoMode('text')}
                  className={`rounded border px-3 py-1 text-xs ${
                    leoMode === 'text' ? 'border-primary bg-primary text-primary-foreground' : 'border-border/70'
                  }`}
                >
                  من نص
                </button>
                <button
                  type="button"
                  onClick={() => setLeoMode('image')}
                  className={`rounded border px-3 py-1 text-xs ${
                    leoMode === 'image' ? 'border-primary bg-primary text-primary-foreground' : 'border-border/70'
                  }`}
                >
                  من سياق صورة
                </button>
              </div>
              <select
                value={leoLang}
                onChange={(e) => setLeoLang(e.target.value as 'ar' | 'en')}
                className="rounded border border-border/70 bg-card px-2.5 py-1 text-xs"
              >
                <option value="ar">العربية</option>
                <option value="en">English</option>
              </select>
            </div>

            {leoMode === 'image' && (
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">صورة المنتج للتحليل بالذكاء الاصطناعي (Vision)</label>
                <label className="flex cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed border-border/70 bg-card px-3 py-2.5 text-xs text-muted-foreground hover:border-primary/60">
                  <Upload className="h-4 w-4" />
                  <span>{uploadedImageDataUrl ? 'تم إرفاق الصورة - اضغط للتغيير' : 'اختر صورة المنتج'}</span>
                  <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
                </label>
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">معلومات ومميزات المنتج *</label>
              <textarea
                rows={5}
                value={leoInfo}
                onChange={(e) => setLeoInfo(e.target.value)}
                placeholder="اسم المنتج، الخامة، المميزات الأساسية، الفئة المستهدفة..."
                className="w-full rounded-md border border-border/70 bg-card px-3 py-2 text-xs"
              />
            </div>

            <button
              type="button"
              disabled={leoBusy}
              onClick={() => void handleLeoRun()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-60"
            >
              <FileText className="h-4 w-4" />
              <span>توليد عنوان ووصف SEO (2 Cr)</span>
            </button>
          </div>

          <div className="border-t border-border/70 pt-4 lg:col-span-6 lg:rounded-md lg:border lg:bg-muted/20 lg:p-5">
            {leoResult ? (
              <div className="space-y-3 text-xs">
                <div>
                  <div className="font-semibold text-foreground">العنوان المقترح</div>
                  <div className="mt-1 rounded border border-border/70 bg-card p-2.5 font-medium">{leoResult.title}</div>
                </div>
                <div>
                  <div className="font-semibold text-foreground">النقاط البيعية</div>
                  <ul className="mt-1 list-disc space-y-1 ps-5 text-muted-foreground">
                    {(leoResult.bulletPoints || []).map((b, i) => (
                      <li key={i}>{b}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <div className="font-semibold text-foreground">الوصف الكامل</div>
                  <p className="mt-1 rounded border border-border/70 bg-card p-2.5 leading-relaxed text-muted-foreground">
                    {leoResult.description}
                  </p>
                </div>
                {(leoResult.searchKeywords || []).length > 0 && (
                  <div>
                    <div className="font-semibold text-foreground">الكلمات المفتاحية</div>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {(leoResult.searchKeywords || []).map((keyword, i) => (
                        <span key={i} className="rounded border border-border/70 bg-card px-2 py-0.5 text-[11px] text-muted-foreground">
                          {keyword}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="py-12 text-center text-xs text-muted-foreground">
                سيظهر العنوان والنقاط البيعية والوصف والكلمات المفتاحية هنا.
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'health' && <ListingHealthPanel />}
      {tab === 'amazon' && <AmazonFilePanel />}
    </MarketplaceHubLayout>
  );
};

export default MarketplaceStudioPage;
