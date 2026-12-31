import React, { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { KeyRound } from 'lucide-react';
import {
  CountryCode,
  MarketplacePlatform,
  marketplaceHubService,
} from '../../../services/marketplaceHubService';

interface ChannelConnectFormProps {
  country: CountryCode;
  platform: MarketplacePlatform;
  onCountryChange: (country: CountryCode) => void;
  onPlatformChange: (platform: MarketplacePlatform) => void;
  onSaved: () => void | Promise<void>;
}

interface NoonCredentials {
  keyId: string;
  privateKey: string;
  projectCode: string;
}

interface SandboxResult {
  region: string;
  marketplaceId: string;
  ordersCount: number;
  sampleOrders: Array<Record<string, unknown>>;
}

const getServerMessage = (err: unknown, fallback: string): string => {
  const message = (err as { response?: { data?: { message?: unknown } } })?.response?.data?.message;
  return typeof message === 'string' && message.trim() ? message : fallback;
};

const readFileText = (file: File): Promise<string> => {
  if (typeof file.text === 'function') return file.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('read failed'));
    reader.readAsText(file);
  });
};

type FieldKey = 'apiKey' | 'apiSecret' | 'refreshToken' | 'storeUrl';
interface FieldConfig {
  key: FieldKey;
  label: string;
  secret?: boolean;
  wide?: boolean;
  placeholder?: string;
}

const KEY_AND_SECRET: FieldConfig[] = [
  { key: 'apiKey', label: 'API Key' },
  { key: 'apiSecret', label: 'API Secret', secret: true },
];

// noon uses its service-account JSON file instead of typed keys
const PLATFORM_FIELDS: Record<MarketplacePlatform, FieldConfig[]> = {
  amazon: [
    { key: 'apiKey', label: 'Client ID' },
    { key: 'apiSecret', label: 'Client Secret', secret: true },
    { key: 'refreshToken', label: 'Refresh Token', secret: true, wide: true, placeholder: 'Atzr|...' },
  ],
  noon: [],
  jumia: [
    { key: 'apiKey', label: 'Client ID' },
    { key: 'refreshToken', label: 'Refresh Token', secret: true },
  ],
  shopify: [
    { key: 'storeUrl', label: 'نطاق المتجر', placeholder: 'my-brand.myshopify.com' },
    { key: 'apiSecret', label: 'Admin Access Token', secret: true },
  ],
  woocommerce: [
    { key: 'storeUrl', label: 'رابط المتجر', wide: true, placeholder: 'https://my-store.com' },
    { key: 'apiKey', label: 'Consumer Key' },
    { key: 'apiSecret', label: 'Consumer Secret', secret: true },
  ],
  trendyol: KEY_AND_SECRET,
  zid: KEY_AND_SECRET,
  shein: KEY_AND_SECRET,
};

const inputClass =
  'w-full rounded border border-border/70 bg-card px-3 py-2 text-xs text-foreground focus:border-primary focus:outline-none';
const ltrInputClass = `${inputClass} font-mono`;

export const ChannelConnectForm: React.FC<ChannelConnectFormProps> = ({
  country,
  platform,
  onCountryChange,
  onPlatformChange,
  onSaved,
}) => {
  const [storeName, setStoreName] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [apiSecret, setApiSecret] = useState('');
  const [refreshToken, setRefreshToken] = useState('');
  const [sellingPartnerId, setSellingPartnerId] = useState('');
  const [storeUrl, setStoreUrl] = useState('');

  const [noonCredentials, setNoonCredentials] = useState<NoonCredentials | null>(null);
  const [noonFileError, setNoonFileError] = useState('');
  const noonFileInputRef = useRef<HTMLInputElement | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);

  const [sandboxRegion, setSandboxRegion] = useState<'na' | 'eu'>('na');
  const [sandboxTesting, setSandboxTesting] = useState(false);
  const [sandboxResult, setSandboxResult] = useState<SandboxResult | null>(null);

  const clearSecrets = () => {
    setApiKey('');
    setApiSecret('');
    setRefreshToken('');
    setSellingPartnerId('');
    setStoreUrl('');
    setNoonCredentials(null);
    setNoonFileError('');
    if (noonFileInputRef.current) noonFileInputRef.current.value = '';
  };

  useEffect(() => {
    clearSecrets();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [country, platform]);

  const handlePlatformChange = (next: MarketplacePlatform) => {
    clearSecrets();
    if (next === 'jumia' && country !== 'EGY') onCountryChange('EGY');
    onPlatformChange(next);
  };

  const handleNoonFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setNoonCredentials(null);
    setNoonFileError('');
    if (!file) return;

    try {
      const text = await readFileText(file);
      const parsed = JSON.parse(text) as Record<string, unknown>;
      const rawKeyId = parsed['key_id'];
      const rawPrivateKey = parsed['private_key'];
      const rawProjectCode = parsed['project_code'];
      const keyId = typeof rawKeyId === 'string' ? rawKeyId.trim() : '';
      const privateKey = typeof rawPrivateKey === 'string' ? rawPrivateKey.trim() : '';
      const projectCode = typeof rawProjectCode === 'string' ? rawProjectCode.trim() : '';
      if (!keyId || !privateKey || !projectCode) {
        throw new Error('missing fields');
      }
      setNoonCredentials({ keyId, privateKey, projectCode });
    } catch {
      setNoonCredentials(null);
      setNoonFileError('ملف JSON غير صالح: يجب أن يحتوي على key_id و private_key و project_code');
    } finally {
      if (noonFileInputRef.current) noonFileInputRef.current.value = '';
    }
  };

  const buildCredentials = (): Record<string, string> | null => {
    switch (platform) {
      case 'amazon': {
        const trimmedSellerId = sellingPartnerId.trim();
        return {
          apiKey,
          apiSecret,
          refreshToken,
          ...(trimmedSellerId ? { sellingPartnerId: trimmedSellerId } : {}),
        };
      }
      case 'noon':
        return noonCredentials ? { ...noonCredentials } : null;
      case 'jumia':
        return { clientId: apiKey, refreshToken };
      case 'shopify':
        return { storeUrl, apiSecret };
      case 'woocommerce':
        return { storeUrl, apiKey, apiSecret };
      case 'trendyol':
      case 'zid':
      case 'shein':
        return { apiKey, apiSecret };
      default:
        return { apiKey, apiSecret };
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    if (platform === 'noon' && !noonCredentials) {
      setNoonFileError('حمّل ملف JSON الصالح أولاً');
      return;
    }
    const credentials = buildCredentials();
    if (!credentials) return;

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const saved = await marketplaceHubService.saveConnection({
        platform,
        country,
        storeName: storeName.trim() || `${platform.toUpperCase()} Store`,
        authMode: platform === 'amazon' ? 'SP_API_OAUTH' : 'API_KEY',
        credentials,
      });
      clearSecrets();
      if (saved.status === 'CONNECTED') {
        toast.success(saved.message || 'تم ربط القناة والتحقق منها بنجاح');
      } else {
        toast.warning(saved.message || 'تم حفظ بيانات القناة بدون تحقق');
      }
      await onSaved();
    } catch (err) {
      toast.error(getServerMessage(err, 'تعذر ربط القناة'));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleTestAmazonSandbox = async () => {
    if (sandboxTesting) return;
    if (!apiKey.trim() || !apiSecret.trim() || !refreshToken.trim()) {
      toast.error('أدخل Client ID و Client Secret و Refresh Token أولاً');
      return;
    }
    setSandboxTesting(true);
    try {
      const res = await marketplaceHubService.testAmazonSandbox({
        clientId: apiKey,
        clientSecret: apiSecret,
        refreshToken,
        region: sandboxRegion,
      });
      setSandboxResult(res);
      toast.success(`نجح الاتصال بـ Amazon SP-API Sandbox (${res.ordersCount} طلبات تجريبية)`);
    } catch (err) {
      toast.error(getServerMessage(err, 'فشل اختبار Sandbox'));
    } finally {
      setSandboxTesting(false);
    }
  };

  const fields = PLATFORM_FIELDS[platform];
  const fieldState: Record<FieldKey, [string, (value: string) => void]> = {
    apiKey: [apiKey, setApiKey],
    apiSecret: [apiSecret, setApiSecret],
    refreshToken: [refreshToken, setRefreshToken],
    storeUrl: [storeUrl, setStoreUrl],
  };

  return (
    <form dir="rtl" onSubmit={handleSubmit} className="space-y-3 border-t border-border/70 pt-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="channel-platform" className="mb-1 block text-xs font-medium text-muted-foreground">
            المنصة
          </label>
          <select
            id="channel-platform"
            value={platform}
            onChange={(e) => handlePlatformChange(e.target.value as MarketplacePlatform)}
            className="w-full rounded border border-border/70 bg-card px-3 py-2 text-xs"
          >
            <option value="amazon">Amazon (SP-API)</option>
            <option value="noon">Noon (Partner API / JSON)</option>
            <option value="jumia">Jumia (Vendor OAuth2)</option>
            <option value="trendyol">Trendyol (Seller API)</option>
            <option value="shopify">Shopify (Admin API)</option>
            <option value="zid">Zid (Partner API)</option>
            <option value="woocommerce">WooCommerce (REST v3)</option>
            <option value="shein">Shein (Open API)</option>
          </select>
        </div>
        <div>
          <label htmlFor="channel-store-name" className="mb-1 block text-xs font-medium text-muted-foreground">
            اسم المتجر
          </label>
          <input
            id="channel-store-name"
            type="text"
            value={storeName}
            onChange={(e) => setStoreName(e.target.value)}
            placeholder="مثال: متجر الشركة الرسمي"
            className="w-full rounded border border-border/70 bg-card px-3 py-2 text-xs"
          />
        </div>
      </div>

      {fields.length > 0 && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {fields.map((field) => (
            <div key={`${platform}-${field.key}`} className={field.wide ? 'sm:col-span-2' : undefined}>
              <label htmlFor={`channel-${field.key}`} className="mb-1 block text-xs font-medium text-muted-foreground">
                {field.label}
              </label>
              <input
                id={`channel-${field.key}`}
                type={field.secret ? 'password' : 'text'}
                value={fieldState[field.key][0]}
                onChange={(e) => fieldState[field.key][1](e.target.value)}
                dir="ltr"
                required
                autoComplete="off"
                placeholder={field.placeholder}
                className={ltrInputClass}
              />
            </div>
          ))}
        </div>
      )}

      {platform === 'amazon' && (
        <div>
          <label htmlFor="channel-selling-partner-id" className="mb-1 block text-xs font-medium text-muted-foreground">
            Seller ID (لازم للنشر)
          </label>
          <input
            id="channel-selling-partner-id"
            type="text"
            value={sellingPartnerId}
            onChange={(e) => setSellingPartnerId(e.target.value)}
            dir="ltr"
            autoComplete="off"
            placeholder="A1B2C3D4E5F6G7"
            className={ltrInputClass}
          />
        </div>
      )}

      {platform === 'noon' && (
        <div className="space-y-2">
          <div>
            <label htmlFor="noon-service-file" className="mb-1 block text-xs font-medium text-muted-foreground">
              ملف الخدمة (JSON)
            </label>
            <input
              ref={noonFileInputRef}
              id="noon-service-file"
              type="file"
              accept=".json,application/json"
              onChange={(e) => void handleNoonFile(e)}
              className="w-full rounded border border-border/70 bg-card px-3 py-2 text-xs text-foreground"
            />
          </div>
          {noonCredentials && (
            <div className="text-xs text-muted-foreground">
              رمز المشروع:{' '}
              <span dir="ltr" className="font-mono tabular-nums text-foreground">
                {noonCredentials.projectCode}
              </span>
            </div>
          )}
          {noonFileError && (
            <p role="alert" className="text-xs text-destructive">
              {noonFileError}
            </p>
          )}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={submitting}
          aria-busy={submitting}
          className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition active:scale-[0.97] disabled:opacity-60"
        >
          <KeyRound className="h-3.5 w-3.5" />
          <span>{submitting ? 'جاري الربط والتحقق...' : 'ربط وتحقق'}</span>
        </button>
      </div>

      {platform === 'amazon' && (
        <details className="border-t border-border/70 pt-3">
          <summary className="cursor-pointer text-xs font-medium text-foreground">اختبار Sandbox</summary>
          <div className="mt-3 space-y-3">
            <div>
              <label htmlFor="sandbox-region" className="mb-1 block text-xs font-medium text-muted-foreground">
                إقليم Sandbox
              </label>
              <select
                id="sandbox-region"
                value={sandboxRegion}
                onChange={(e) => setSandboxRegion(e.target.value as 'na' | 'eu')}
                className="w-full rounded border border-border/70 bg-card px-3 py-2 text-xs sm:max-w-xs"
              >
                <option value="na">NA (ATVPDKIKX0DER)</option>
                <option value="eu">EU / EGY (ARBP9OOSHTCHU)</option>
              </select>
            </div>
            <button
              type="button"
              disabled={sandboxTesting}
              onClick={() => void handleTestAmazonSandbox()}
              className="inline-flex items-center gap-1.5 rounded-md border border-border/70 bg-card px-4 py-2 text-xs font-semibold text-foreground transition hover:border-primary/60 active:scale-[0.97] disabled:opacity-60"
            >
              <span>{sandboxTesting ? 'جاري الاختبار...' : 'اختبار اتصال SP-API Sandbox'}</span>
            </button>
            {sandboxResult && (
              <div className="rounded border border-border/70 bg-background p-3 text-xs">
                <div className="flex items-center justify-between font-semibold text-primary">
                  <span>نتيجة اتصال Amazon SP-API Sandbox</span>
                  <span className="font-mono tabular-nums">{sandboxResult.ordersCount} Orders</span>
                </div>
                <div className="mt-1 font-mono text-[11px] text-muted-foreground" dir="ltr">
                  Region: {sandboxResult.region.toUpperCase()} · Marketplace: {sandboxResult.marketplaceId}
                </div>
              </div>
            )}
          </div>
        </details>
      )}
    </form>
  );
};

export default ChannelConnectForm;
