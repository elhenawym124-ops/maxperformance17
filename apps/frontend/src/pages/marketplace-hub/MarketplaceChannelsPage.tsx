import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { CheckCircle2, ExternalLink, KeyRound, RefreshCw, Trash2, Coins } from 'lucide-react';
import ConfirmDialog from '@/components/common/ConfirmDialog';
import { MarketplaceHubLayout } from './components/MarketplaceHubLayout';
import { ChannelConnectForm } from './components/ChannelConnectForm';
import { TelegramSourceSettings } from './components/TelegramSourceSettings';
import {
  AmazonOAuthInfo,
  ChannelConnection,
  ConnectionStatus,
  CountryCode,
  MarketplacePlatform,
  WalletSummary,
  marketplaceHubService,
} from '../../services/marketplaceHubService';

const CONNECTION_STATUS_LABELS: Record<ConnectionStatus, string> = {
  CONNECTED: 'متصل',
  CONFIGURED: 'محفوظ - غير متحقق',
  ERROR: 'يحتاج إعادة ربط',
  PENDING_OAUTH: 'في انتظار الموافقة',
};

const getServerMessage = (err: unknown, fallback: string): string => {
  const message = (err as { response?: { data?: { message?: unknown } } })?.response?.data?.message;
  return typeof message === 'string' && message.trim() ? message : fallback;
};

export const MarketplaceChannelsPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [country, setCountry] = useState<CountryCode>('EGY');
  const [platform, setPlatform] = useState<MarketplacePlatform>('amazon');
  const [connections, setConnections] = useState<ChannelConnection[]>([]);
  const [amazonOAuth, setAmazonOAuth] = useState<AmazonOAuthInfo | null>(null);
  const [wallet, setWallet] = useState<WalletSummary | null>(null);

  const [verifying, setVerifying] = useState<Record<string, boolean>>({});
  const [pendingDisconnect, setPendingDisconnect] = useState<ChannelConnection | null>(null);
  const [deleting, setDeleting] = useState(false);
  const processedOAuthCodeRef = useRef<string | null>(null);

  // Custom Plan Builder
  const [usage, setUsage] = useState({ studio: 10, alpha: 30, leo: 50, emma: 100, bekam: 20 });
  const [planQuote, setPlanQuote] = useState<{
    totalCredits: number;
    discountPct: number;
    listPriceUsd: number;
    discountedPriceUsd: number;
  } | null>(null);

  const loadAll = async () => {
    try {
      const [connData, walletData] = await Promise.all([
        marketplaceHubService.getConnections(country),
        marketplaceHubService.getWallet(),
      ]);
      setConnections(connData.connections);
      setAmazonOAuth(connData.amazonOAuth);
      setWallet(walletData);
    } catch (err) {
      toast.error(getServerMessage(err, 'تعذر تحميل بيانات الربط والمحفظة'));
    }
  };

  useEffect(() => {
    void loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [country]);

  useEffect(() => {
    const spapiCode = searchParams.get('spapi_oauth_code');
    if (!spapiCode) return;
    if (processedOAuthCodeRef.current === spapiCode) return;
    processedOAuthCodeRef.current = spapiCode;

    const sellingPartnerId = searchParams.get('selling_partner_id') || undefined;
    const oauthState = searchParams.get('state') || '';
    const nextParams: Record<string, string> = {};
    searchParams.forEach((value, key) => {
      if (key !== 'spapi_oauth_code' && key !== 'selling_partner_id' && key !== 'state') {
        nextParams[key] = value;
      }
    });
    setSearchParams(nextParams, { replace: true });

    marketplaceHubService
      .exchangeAmazonOAuth({ code: spapiCode, sellingPartnerId, country, state: oauthState })
      .then(async () => {
        toast.success('تم ربط حساب أمازون بنجاح عبر OAuth');
        await loadAll();
      })
      .catch((err: unknown) => {
        toast.error(getServerMessage(err, 'فشل إتمام ربط Amazon OAuth'));
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    marketplaceHubService
      .calculateCustomPlan(usage)
      .then(setPlanQuote)
      .catch(() => {});
  }, [usage]);

  const handlePlatformChange = (next: MarketplacePlatform) => {
    setPlatform(next);
    if (next === 'jumia' && country !== 'EGY') setCountry('EGY');
  };

  const handleVerify = async (p: MarketplacePlatform, c: CountryCode) => {
    const key = `${p}:${c}`;
    if (verifying[key]) return;
    setVerifying((prev) => ({ ...prev, [key]: true }));
    try {
      const updated = await marketplaceHubService.verifyConnection(p, c);
      if (updated.status === 'CONNECTED') {
        toast.success(updated.message || 'تم التحقق من الاتصال');
      } else {
        toast.warning(updated.message || 'لم يتم التحقق من الاتصال');
      }
      await loadAll();
    } catch (err) {
      toast.error(getServerMessage(err, 'تعذر إعادة التحقق من الاتصال'));
      await loadAll();
    } finally {
      setVerifying((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  const handleDelete = async () => {
    if (!pendingDisconnect || deleting) return;
    setDeleting(true);
    try {
      await marketplaceHubService.deleteConnection(pendingDisconnect.platform, pendingDisconnect.country);
      toast.success('تم فصل القناة');
      setPendingDisconnect(null);
      await loadAll();
    } catch (err) {
      toast.error(getServerMessage(err, 'تعذر فصل القناة'));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <MarketplaceHubLayout title="ربط المنصات ومحفظة الكريدت">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Channel Connections & Amazon SP-API Readiness */}
        <div className="space-y-4 lg:col-span-7">
          <div className="flex items-center justify-between border-b border-border/70 pb-3">
            <h2 className="text-sm font-semibold text-foreground">ربط القنوات والأسواق</h2>
            <select
              aria-label="الدولة"
              value={country}
              onChange={(e) => setCountry(e.target.value as CountryCode)}
              className="rounded border border-border/70 bg-background px-2.5 py-1 text-xs"
            >
              <option value="EGY">مصر (EGY)</option>
              {platform !== 'jumia' && <option value="KSA">السعودية (KSA)</option>}
              {platform !== 'jumia' && <option value="UAE">الإمارات (UAE)</option>}
            </select>
          </div>

          {amazonOAuth && !amazonOAuth.ready && (
            <div className="rounded-md border border-border/70 bg-muted/30 p-3 text-xs">
              <div className="font-semibold text-foreground">حالة ربط Amazon SP-API</div>
              <p className="mt-1 text-muted-foreground">{amazonOAuth.reason}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {amazonOAuth.sellerSignupUrl && (
                  <a
                    href={amazonOAuth.sellerSignupUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded border border-border/70 bg-card px-2.5 py-1 font-medium hover:border-primary/60"
                  >
                    <span>فتح حساب بائع أمازون</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
                {amazonOAuth.developerRegisterUrl && (
                  <a
                    href={amazonOAuth.developerRegisterUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded border border-border/70 bg-card px-2.5 py-1 font-medium hover:border-primary/60"
                  >
                    <span>تسجيل تطبيق SP-API</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            </div>
          )}

          {amazonOAuth?.ready && amazonOAuth.oauthUrl && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border/70 bg-muted/20 p-3 text-xs">
              <div>
                <div className="font-semibold text-foreground">ربط أمازون بضغطة زر (SP-API OAuth)</div>
                <div className="text-muted-foreground">سيتم توجيه التاجر لصفحة موافقة Seller Central وإعادته هنا تلقائياً.</div>
              </div>
              <a
                href={amazonOAuth.oauthUrl}
                className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3.5 py-2 font-semibold text-primary-foreground"
              >
                <span>ربط Amazon الآن</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          )}

          <ChannelConnectForm
            country={country}
            platform={platform}
            onCountryChange={setCountry}
            onPlatformChange={handlePlatformChange}
            onSaved={loadAll}
          />

          {/* Saved Connections */}
          <div className="divide-y divide-border/70 border-t border-border/70">
            {connections.length === 0 ? (
              <div className="py-4 text-center text-xs text-muted-foreground">لا توجد قنوات مربوطة حالياً</div>
            ) : (
              connections.map((c) => {
                const key = `${c.platform}:${c.country}`;
                const isVerifying = !!verifying[key];
                return (
                  <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs">
                    <div className="flex min-w-0 items-center gap-2">
                      {c.status === 'CONNECTED' ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" />
                      ) : (
                        <KeyRound className="h-4 w-4 shrink-0 text-muted-foreground" />
                      )}
                      <div className="min-w-0">
                        <div className="font-semibold uppercase">
                          {c.platform} ({c.country})
                        </div>
                        <div className="truncate text-[11px] text-muted-foreground">
                          {c.storeName || c.accountName || ''}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="rounded border border-border/70 px-2 py-0.5 text-[10px] text-muted-foreground">
                        {CONNECTION_STATUS_LABELS[c.status] ?? c.status}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleVerify(c.platform, c.country)}
                        disabled={isVerifying}
                        aria-label="إعادة التحقق"
                        title="إعادة التحقق"
                        className="rounded p-1 text-muted-foreground hover:text-primary disabled:opacity-50"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${isVerifying ? 'animate-spin' : ''}`} />
                        <span className="sr-only">إعادة التحقق</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingDisconnect(c)}
                        aria-label="حذف الربط"
                        title="فصل الربط"
                        className="rounded p-1 text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <TelegramSourceSettings />
        </div>

        {/* Credit Wallet & Custom Plan Builder */}
        <div className="space-y-4 border-t border-border/70 pt-4 lg:col-span-5 lg:rounded-md lg:border lg:bg-muted/20 lg:p-5">
          <div className="flex items-center justify-between border-b border-border/70 pb-3">
            <div className="flex items-center gap-2">
              <Coins className="h-4 w-4 text-primary" />
              <h2 className="text-sm font-semibold text-foreground">محفظة الكريدت</h2>
            </div>
            <span className="font-mono text-lg font-bold tabular-nums text-primary">
              {wallet ? `${wallet.wallet.balance} Cr` : '...'}
            </span>
          </div>

          <div className="space-y-2.5 text-xs">
            <div className="font-semibold text-foreground">صمم باقتك (خصم 20%)</div>
            {[
              { key: 'studio', label: 'استوديو كامل (18 Cr)' },
              { key: 'alpha', label: 'صور Alpha (3 Cr)' },
              { key: 'leo', label: 'محتوى Leo (2 Cr)' },
              { key: 'emma', label: 'مساعد التاجر (1 Cr)' },
              { key: 'bekam', label: 'مقارنة أسعار (4 Cr)' },
            ].map((item) => {
              const k = item.key as keyof typeof usage;
              return (
                <div key={item.key} className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">{item.label}</span>
                  <input
                    type="number"
                    min={0}
                    value={usage[k]}
                    onChange={(e) => setUsage((prev) => ({ ...prev, [k]: Math.max(0, Number(e.target.value)) }))}
                    className="w-20 rounded border border-border/70 bg-card px-2 py-1 text-center font-mono tabular-nums"
                  />
                </div>
              );
            })}

            {planQuote && (
              <div className="mt-3 flex items-center justify-between rounded border border-border/70 bg-card p-3">
                <div>
                  <div className="text-muted-foreground">الكريدت الشهري</div>
                  <div className="font-mono text-sm font-bold tabular-nums">{planQuote.totalCredits} Cr</div>
                </div>
                <div className="text-end">
                  <div className="font-mono text-[11px] tabular-nums text-muted-foreground line-through">
                    ${planQuote.listPriceUsd}
                  </div>
                  <div className="font-mono text-base font-bold tabular-nums text-primary">
                    ${planQuote.discountedPriceUsd} / 30 يوم
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={pendingDisconnect !== null}
        title="فصل القناة"
        content="هل أنت متأكد من فصل القناة؟"
        confirmColor="error"
        confirmDisabled={deleting}
        onConfirm={() => void handleDelete()}
        onCancel={() => {
          if (!deleting) setPendingDisconnect(null);
        }}
      />
    </MarketplaceHubLayout>
  );
};

export default MarketplaceChannelsPage;
