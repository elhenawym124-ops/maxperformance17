import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Trash2 } from 'lucide-react';
import ConfirmDialog from '@/components/common/ConfirmDialog';
import {
  TelegramSource,
  TelegramSourceAccount,
  TelegramSourceChannel,
  marketplaceHubService,
} from '../../../services/marketplaceHubService';

const TELEGRAM_LINK_PATH = '/telegram-userbot';

const getServerMessage = (err: unknown, fallback: string): string => {
  const message = (err as { response?: { data?: { message?: unknown } } })?.response?.data?.message;
  return typeof message === 'string' && message.trim() ? message : fallback;
};

export const TelegramSourceSettings: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [source, setSource] = useState<TelegramSource | null>(null);
  const [accounts, setAccounts] = useState<TelegramSourceAccount[]>([]);

  const [choosing, setChoosing] = useState(false);
  const [accountId, setAccountId] = useState('');
  const [channels, setChannels] = useState<TelegramSourceChannel[]>([]);
  const [channelsLoading, setChannelsLoading] = useState(false);
  const [channelsError, setChannelsError] = useState<string | null>(null);
  const [channelsReloadKey, setChannelsReloadKey] = useState(0);
  const [search, setSearch] = useState('');
  const [chatId, setChatId] = useState('');
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);

  const sourceRequestRef = useRef(0);
  const channelsRequestRef = useRef(0);

  const loadSource = useCallback(async () => {
    const requestId = ++sourceRequestRef.current;
    setLoading(true);
    setLoadError(null);
    try {
      const data = await marketplaceHubService.getTelegramSource();
      if (requestId !== sourceRequestRef.current) return;
      const nextAccounts = Array.isArray(data?.accounts) ? data.accounts : [];
      const nextSource = data?.source ?? null;
      setAccounts(nextAccounts);
      setSource(nextSource);
      setChoosing(false);
    } catch (err) {
      if (requestId !== sourceRequestRef.current) return;
      setLoadError(getServerMessage(err, 'تعذر تحميل إعدادات قناة تيليجرام'));
    } finally {
      if (requestId === sourceRequestRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSource();
  }, [loadSource]);

  const selectedAccount =
    accounts.find((account) => account.id === accountId) ??
    (accounts.length === 1 ? accounts[0] : null);

  useEffect(() => {
    if (!choosing) return;
    if (!selectedAccount || !selectedAccount.connected) {
      channelsRequestRef.current += 1;
      setChannels([]);
      setChannelsLoading(false);
      setChannelsError(null);
      return;
    }
    const requestId = ++channelsRequestRef.current;
    setChannelsLoading(true);
    setChannelsError(null);
    setChannels([]);
    marketplaceHubService
      .getTelegramSourceChannels(selectedAccount.id)
      .then((list) => {
        if (requestId !== channelsRequestRef.current) return;
        setChannels(Array.isArray(list) ? list : []);
      })
      .catch((err: unknown) => {
        if (requestId !== channelsRequestRef.current) return;
        setChannelsError(getServerMessage(err, 'تعذر تحميل قنوات الرقم'));
      })
      .finally(() => {
        if (requestId === channelsRequestRef.current) setChannelsLoading(false);
      });
  }, [choosing, selectedAccount, channelsReloadKey]);

  const startChoosing = () => {
    const defaultAccountId =
      accounts.find((account) => account.id === source?.accountId)?.id ??
      accounts[0]?.id ??
      '';
    setAccountId(defaultAccountId);
    setChatId('');
    setSearch('');
    setChannels([]);
    setChannelsError(null);
    setChannelsLoading(false);
    setChoosing(true);
  };

  const cancelChoosing = () => {
    channelsRequestRef.current += 1;
    setChoosing(false);
    setAccountId(source?.accountId ?? accounts[0]?.id ?? '');
    setChatId('');
    setSearch('');
    setChannels([]);
    setChannelsError(null);
    setChannelsLoading(false);
  };

  const handleAccountChange = (nextAccountId: string) => {
    setAccountId(nextAccountId);
    setChatId('');
    setSearch('');
    setChannelsError(null);
  };

  const handleSave = async () => {
    if (saving || !selectedAccount || !chatId) return;
    setSaving(true);
    try {
      await marketplaceHubService.saveTelegramSource({ accountId: selectedAccount.id, chatId });
      toast.success('تم حفظ قناة تيليجرام');
      setChoosing(false);
      await loadSource();
    } catch (err) {
      toast.error(getServerMessage(err, 'تعذر حفظ قناة تيليجرام'));
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async () => {
    if (removing) return;
    setRemoving(true);
    try {
      await marketplaceHubService.deleteTelegramSource();
      toast.success('تمت إزالة قناة تيليجرام');
      setConfirmRemove(false);
      await loadSource();
    } catch (err) {
      toast.error(getServerMessage(err, 'تعذر إزالة قناة تيليجرام'));
    } finally {
      setRemoving(false);
    }
  };

  const normalizedSearch = search.trim().toLowerCase().replace(/^@/, '');
  const filteredChannels = normalizedSearch
    ? channels.filter((channel) => {
        const username = String(channel.username ?? '').toLowerCase().replace(/^@/, '');
        return (
          channel.title.toLowerCase().includes(normalizedSearch) ||
          username.includes(normalizedSearch)
        );
      })
    : channels;

  const retryButtonClass =
    'rounded border border-border/70 bg-card px-2.5 py-1 text-xs font-medium text-foreground hover:border-primary/60 active:scale-[0.97] disabled:opacity-60';

  return (
    <section className="space-y-3 border-t border-border/70 pt-4">
      <h2 className="text-sm font-semibold text-foreground">قناة تيليجرام للمنتجات</h2>

      {loading ? (
        <div className="py-2 text-xs text-muted-foreground">جاري التحميل...</div>
      ) : loadError ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-border/70 bg-muted/20 p-3 text-xs">
          <span role="alert" className="text-destructive">
            {loadError}
          </span>
          <button type="button" onClick={() => void loadSource()} className={retryButtonClass}>
            إعادة المحاولة
          </button>
        </div>
      ) : accounts.length === 0 ? (
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span>لا يوجد رقم تيليجرام مربوط</span>
          <Link to={TELEGRAM_LINK_PATH} className="font-medium text-primary hover:underline">
            ربط رقم
          </Link>
        </div>
      ) : !choosing && !source ? (
        <button type="button" onClick={startChoosing} className={retryButtonClass}>
          اختيار قناة
        </button>
      ) : source && !choosing ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="truncate text-xs font-semibold text-foreground">{source.title}</div>
            {source.username && (
              <div className="truncate text-[11px] text-muted-foreground">
                @{String(source.username).replace(/^@/, '')}
              </div>
            )}
            {!accounts.find((account) => account.id === source.accountId)?.connected && (
              <div className="text-[11px] text-destructive">
                رقم تيليجرام غير متصل{' '}
                <Link to={TELEGRAM_LINK_PATH} className="font-medium text-primary hover:underline">
                  ربط الرقم
                </Link>
              </div>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={startChoosing}
              disabled={saving}
              className={retryButtonClass}
            >
              تغيير
            </button>
            <button
              type="button"
              onClick={() => setConfirmRemove(true)}
              disabled={saving}
              aria-label="إزالة قناة تيليجرام"
              title="إزالة القناة"
              className="rounded p-1 text-muted-foreground hover:text-destructive disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {accounts.length > 1 && (
            <div>
              <label
                htmlFor="telegram-source-account"
                className="mb-1 block text-xs font-medium text-muted-foreground"
              >
                رقم تيليجرام
              </label>
              <select
                id="telegram-source-account"
                value={selectedAccount?.id ?? accountId}
                onChange={(e) => handleAccountChange(e.target.value)}
                disabled={saving}
                className="w-full rounded border border-border/70 bg-card px-3 py-2 text-xs text-foreground disabled:opacity-60"
              >
                {accounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.label} — {account.phone}
                    {account.connected ? '' : ' (يحتاج إعادة ربط)'}
                  </option>
                ))}
              </select>
            </div>
          )}

          {selectedAccount && !selectedAccount.connected ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span>الرقم ده محتاج إعادة ربط.</span>
                <Link to={TELEGRAM_LINK_PATH} className="font-medium text-primary hover:underline">
                  ربط الرقم
                </Link>
              </div>
              <button
                type="button"
                onClick={cancelChoosing}
                disabled={saving}
                className="rounded border border-border/70 bg-card px-4 py-2 text-xs font-semibold text-foreground transition hover:border-primary/60 active:scale-[0.97] disabled:opacity-60"
              >
                إلغاء
              </button>
            </div>
          ) : (
            <>
              <div>
                <label
                  htmlFor="telegram-source-search"
                  className="mb-1 block text-xs font-medium text-muted-foreground"
                >
                  ابحث في القنوات
                </label>
                <input
                  id="telegram-source-search"
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  disabled={saving || channelsLoading}
                  placeholder="اسم القناة أو @username"
                  className="w-full rounded border border-border/70 bg-card px-3 py-2 text-xs text-foreground focus:border-primary focus:outline-none disabled:opacity-60"
                />
              </div>

              {channelsLoading ? (
                <div className="py-3 text-center text-xs text-muted-foreground">
                  جاري تحميل القنوات...
                </div>
              ) : channelsError ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-border/70 bg-muted/20 p-3 text-xs">
                  <span role="alert" className="text-destructive">
                    {channelsError}
                  </span>
                  <button
                    type="button"
                    onClick={() => setChannelsReloadKey((key) => key + 1)}
                    className={retryButtonClass}
                  >
                    إعادة المحاولة
                  </button>
                </div>
              ) : filteredChannels.length === 0 ? (
                <div className="py-3 text-center text-xs text-muted-foreground">
                  {channels.length === 0 ? 'مفيش قنوات أو جروبات في الرقم ده' : 'مفيش قنوات مطابقة للبحث'}
                </div>
              ) : (
                <div
                  role="radiogroup"
                  aria-label="القنوات"
                  className="max-h-56 space-y-1 overflow-y-auto border-t border-border/70 pt-1"
                >
                  {filteredChannels.map((channel) => {
                    const selected = chatId === channel.id;
                    return (
                      <button
                        key={channel.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        disabled={saving}
                        onClick={() => setChatId(channel.id)}
                        className={`flex w-full items-center justify-between gap-2 rounded border px-3 py-2 text-start text-xs transition active:scale-[0.97] disabled:opacity-60 ${
                          selected
                            ? 'border-primary bg-primary/10 text-foreground'
                            : 'border-border/70 bg-card text-foreground hover:border-primary/60'
                        }`}
                      >
                        <span className="min-w-0">
                          <span className="block truncate font-medium">{channel.title}</span>
                          {channel.username && (
                            <span className="block truncate text-[11px] text-muted-foreground">
                              @{String(channel.username).replace(/^@/, '')}
                            </span>
                          )}
                        </span>
                        {channel.kind === 'group' && (
                          <span className="shrink-0 rounded border border-border/70 px-1.5 py-0.5 text-[10px] text-muted-foreground">
                            جروب
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleSave()}
                  disabled={saving || !chatId}
                  aria-busy={saving}
                  className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition active:scale-[0.97] disabled:opacity-60"
                >
                  {saving ? 'جاري الحفظ...' : 'حفظ'}
                </button>
                <button
                  type="button"
                  onClick={cancelChoosing}
                  disabled={saving}
                  className="rounded border border-border/70 bg-card px-4 py-2 text-xs font-semibold text-foreground transition hover:border-primary/60 active:scale-[0.97] disabled:opacity-60"
                >
                  إلغاء
                </button>
              </div>
            </>
          )}
        </div>
      )}

      <ConfirmDialog
        open={confirmRemove}
        title="إزالة قناة تيليجرام"
        content="هل تريد إزالة القناة المختارة؟ المنتجات اللي اتضافت قبل كده مش هتتغير."
        confirmColor="error"
        confirmDisabled={removing}
        onConfirm={() => void handleRemove()}
        onCancel={() => {
          if (!removing) setConfirmRemove(false);
        }}
      />
    </section>
  );
};

export default TelegramSourceSettings;
