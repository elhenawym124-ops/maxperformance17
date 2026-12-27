import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { call } from '../lib/bridge';
import { Button } from './ui';

/** On the screens before a shift: the one moment a restart costs nobody anything. */
export function UpdateButton() {
  const [version, setVersion] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    call(window.cashier.update()).then(setVersion, () => {});
    return window.cashier.onUpdate(setVersion);
  }, []);
  if (!version) return null;
  return (
    <Button variant="outline" className="w-full" disabled={busy} onClick={() => {
      setBusy(true);
      void window.cashier.installUpdate();
    }}><Download className="size-4" />{busy ? 'جارٍ التحديث…' : <>تحديث إلى <span className="font-mono">{version}</span></>}</Button>
  );
}
