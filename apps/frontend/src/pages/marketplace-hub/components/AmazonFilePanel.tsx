import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Download, Upload } from 'lucide-react';
import {
  AmazonFileResult,
  AmazonTemplate,
  ChannelListing,
  marketplaceHubService,
} from '../../../services/marketplaceHubService';

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_SELECTED = 100;
const COUNTRY_REQUIRED = 'دولة القالب مطلوبة';

type Skipped = AmazonFileResult['skipped'];

const errorData = (err: unknown) =>
  (err as { response?: { data?: { message?: string; skipped?: Skipped } } })?.response?.data;
const errorMessage = (err: unknown, fallback: string) => errorData(err)?.message || fallback;

const readAsDataUrl = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

const listingName = (listing: ChannelListing) =>
  listing.productName || listing.draft?.titleAr || listing.draft?.titleEn || listing.sku || '—';

const buttonClass =
  'inline-flex items-center justify-center gap-1.5 rounded-md border border-border/70 bg-card px-3.5 py-2 text-xs font-semibold text-foreground hover:border-primary/60 active:scale-[0.97] disabled:opacity-60';

export const AmazonFilePanel: React.FC = () => {
  const [templates, setTemplates] = useState<AmazonTemplate[]>([]);
  const [templateId, setTemplateId] = useState('');
  const [listings, setListings] = useState<ChannelListing[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [file, setFile] = useState<{ url: string; fileName: string } | null>(null);
  const [skipped, setSkipped] = useState<Skipped>([]);
  const fileInput = useRef<HTMLInputElement>(null);
  const requestRef = useRef(0);

  const template = templates.find((item) => item.id === templateId);

  const openTemplate = useCallback(async (next?: AmazonTemplate) => {
    const requestId = ++requestRef.current;
    setTemplateId(next?.id ?? '');
    setListings([]);
    setSelected([]);
    setSkipped([]);
    setFile(null);
    setLoadError('');
    setLoading(true);
    try {
      const rows = next ? await marketplaceHubService.listAmazonListings(next.country) : [];
      if (requestId === requestRef.current) setListings(rows);
    } catch (err) {
      if (requestId === requestRef.current) setLoadError(errorMessage(err, 'تعذر تحميل المنتجات'));
    } finally {
      if (requestId === requestRef.current) setLoading(false);
    }
  }, []);

  const loadTemplates = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const rows = await marketplaceHubService.listAmazonTemplates();
      setTemplates(rows);
      await openTemplate(rows[0]);
    } catch (err) {
      setLoadError(errorMessage(err, 'تعذر تحميل القوالب'));
      setLoading(false);
    }
  }, [openTemplate]);

  useEffect(() => {
    void loadTemplates();
  }, [loadTemplates]);

  const fitsTemplate = (listing: ChannelListing) =>
    !template?.productTypes.length || template.productTypes.includes(listing.draft?.category || '');
  const selectable = listings.filter(fitsTemplate).slice(0, MAX_SELECTED);
  const allSelected = selectable.length > 0 && selectable.every((item) => selected.includes(item.id));

  const toggle = (id: string) => {
    if (selected.includes(id)) setSelected(selected.filter((item) => item !== id));
    else if (selected.length >= MAX_SELECTED) toast.error(`الحد الأقصى ${MAX_SELECTED} منتج في الملف`);
    else setSelected([...selected, id]);
  };

  const handleUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0];
    event.target.value = '';
    if (!chosen) return;
    if (chosen.size > MAX_FILE_BYTES) {
      toast.error('حجم الملف أكبر من 10 ميجابايت');
      return;
    }
    setUploading(true);
    try {
      const payload = { fileName: chosen.name, contentBase64: await readAsDataUrl(chosen) };
      const saved = await marketplaceHubService.uploadAmazonTemplate(payload).catch((err: unknown) => {
        if (!errorMessage(err, '').includes(COUNTRY_REQUIRED)) throw err;
        return marketplaceHubService.uploadAmazonTemplate({ ...payload, country: 'EGY' });
      });
      setTemplates((prev) => [saved, ...prev.filter((item) => item.id !== saved.id)]);
      toast.success('تم حفظ القالب');
      await openTemplate(saved);
    } catch (err) {
      toast.error(errorMessage(err, 'تعذر رفع القالب'));
    } finally {
      setUploading(false);
    }
  };

  const handleExport = async () => {
    if (!template || !selected.length) return;
    setExporting(true);
    setSkipped([]);
    setFile(null);
    try {
      const result = await marketplaceHubService.exportAmazonFile(template.id, selected);
      setFile({ url: result.url, fileName: result.fileName });
      setSkipped(result.skipped);
      toast.success(`الملف جاهز: ${result.exported.length} منتج`);
      const anchor = document.createElement('a');
      anchor.href = result.url;
      anchor.download = result.fileName;
      anchor.click();
    } catch (err) {
      setSkipped(errorData(err)?.skipped ?? []);
      toast.error(errorMessage(err, 'تعذر تجهيز الملف'));
    } finally {
      setExporting(false);
    }
  };

  const busy = uploading || exporting;

  return (
    <section className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        {templates.length > 0 && (
          <select
            aria-label="قالب أمازون"
            value={templateId}
            disabled={busy}
            onChange={(e) => void openTemplate(templates.find((item) => item.id === e.target.value))}
            className="min-w-0 flex-1 rounded-md border border-border/70 bg-card px-3 py-2 text-xs text-foreground disabled:opacity-60"
          >
            {templates.map((item) => (
              <option key={item.id} value={item.id}>
                {[item.fileName, item.productTypes.slice(0, 3).join('، ')].filter(Boolean).join(' — ')}
              </option>
            ))}
          </select>
        )}
        <button type="button" disabled={busy} onClick={() => fileInput.current?.click()} className={buttonClass}>
          <Upload className="h-3.5 w-3.5" />
          {uploading ? 'جاري الرفع...' : 'ارفع قالب'}
        </button>
        <input
          ref={fileInput}
          type="file"
          accept=".xlsx,.xlsm"
          aria-label="ملف قالب أمازون"
          className="hidden"
          onChange={(e) => void handleUpload(e)}
        />
      </div>

      {loading ? (
        <div className="py-6 text-center text-xs text-muted-foreground">جاري التحميل...</div>
      ) : loadError ? (
        <div className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs">
          <span role="alert" className="text-destructive">{loadError}</span>
          <button
            type="button"
            onClick={() => void (template ? openTemplate(template) : loadTemplates())}
            className={buttonClass}
          >
            حاول تاني
          </button>
        </div>
      ) : !template ? (
        <div className="py-8 text-center text-sm text-muted-foreground">ارفع قالب الفئة من Seller Central</div>
      ) : listings.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-8 text-sm text-muted-foreground">
          <span>مفيش منتجات مجهّزة لأمازون</span>
          <Link to="/agents" className="text-xs font-semibold text-primary hover:underline">جهّزها مع نادر</Link>
        </div>
      ) : (
        <>
          <div className="divide-y divide-border/70 border-y border-border/70">
            <label className="flex items-center gap-3 py-2.5 text-xs font-semibold text-foreground">
              <input
                type="checkbox"
                checked={allSelected}
                disabled={!selectable.length || exporting}
                onChange={() => setSelected(allSelected ? [] : selectable.map((item) => item.id))}
              />
              <span>اختار الكل</span>
              <span className="ms-auto font-mono tabular-nums text-muted-foreground">{selected.length}</span>
            </label>
            {listings.map((listing) => {
              const fits = fitsTemplate(listing);
              return (
                <label key={listing.id} className={`flex items-center gap-3 py-2.5 text-xs ${fits ? '' : 'opacity-60'}`}>
                  <input
                    type="checkbox"
                    checked={selected.includes(listing.id)}
                    disabled={!fits || exporting}
                    onChange={() => toggle(listing.id)}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-foreground">{listingName(listing)}</span>
                    <span dir="ltr" className="block truncate text-start font-mono tabular-nums text-muted-foreground">
                      {listing.sku || '—'}
                    </span>
                  </span>
                  {listing.fileExport && <span className="shrink-0 text-primary">اتصدّر</span>}
                  <span dir="ltr" className="max-w-[35%] shrink-0 truncate font-mono text-muted-foreground">
                    {listing.draft?.category || '—'}
                  </span>
                </label>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={!selected.length || busy}
              onClick={() => void handleExport()}
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground active:scale-[0.97] disabled:opacity-60"
            >
              <Download className="h-3.5 w-3.5" />
              {exporting ? 'جاري التجهيز...' : 'نزّل ملف أمازون'}
            </button>
            {file && (
              <a href={file.url} download={file.fileName} className="text-xs font-semibold text-primary hover:underline">
                افتح الملف
              </a>
            )}
          </div>

          {skipped.length > 0 && (
            <div role="alert" className="space-y-2 border-t border-border/70 pt-3 text-xs">
              <h3 className="font-semibold text-destructive">منتجات ما دخلتش الملف</h3>
              {skipped.map((item) => (
                <div key={item.listingId}>
                  <div className="font-medium text-foreground">{item.name}</div>
                  <ul className="list-disc space-y-0.5 ps-5 text-muted-foreground">
                    {item.blockers.map((blocker, i) => (
                      <li key={`${blocker.field}-${i}`}>{blocker.message}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
};
