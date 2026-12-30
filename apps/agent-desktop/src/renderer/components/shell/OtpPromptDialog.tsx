import React, { useState } from 'react';
import { KeyRound, ShieldCheck } from 'lucide-react';
import type { BrowserOtpRequest } from '@shared/contract';
import { Dialog } from './Dialog';
import { Button } from '@/components/ui/button';

export interface OtpPromptDialogProps {
  request: BrowserOtpRequest | null;
  onSubmit: (requestId: string, code: string | null) => void;
}

/** Private local 2FA/OTP entry: typed directly into the agent's browser window without ever reaching the AI model. */
export const OtpPromptDialog: React.FC<OtpPromptDialogProps> = ({ request, onSubmit }) => {
  const [code, setCode] = useState('');

  if (!request) return null;

  const send = () => {
    const clean = code.trim();
    if (!clean) return;
    setCode('');
    onSubmit(request.requestId, clean);
  };

  const cancel = () => {
    setCode('');
    onSubmit(request.requestId, null);
  };

  return (
    <Dialog open onClose={cancel} title="إدخال رمز التحقق الآمن (2FA)" className="max-w-md">
      <div className="space-y-4 p-4">
        <div className="flex items-start gap-2.5 rounded-lg border border-petrol/20 bg-petrol-tint px-3 py-2.5 text-[13px] text-foreground">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-petrol" />
          <p>يُكتب الرمز في المتصفح على جهازك مباشرة ولا يُرسل للوكيل أو الخادم.</p>
        </div>

        <div className="space-y-1 text-[13px]">
          <p className="font-medium text-foreground">{request.label || request.title || 'موقع يطلب رمز تحقق'}</p>
          {request.url && (
            <p dir="ltr" className="truncate font-mono text-[12px] text-muted-foreground">
              {request.url}
            </p>
          )}
        </div>

        <label className="block space-y-1.5">
          <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-foreground">
            <KeyRound className="size-3.5 text-petrol" />
            رمز التحقق
          </span>
          <input
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            dir="ltr"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') send();
            }}
            placeholder="000000"
            className="h-10 w-full rounded-lg border border-border bg-card px-3 text-center font-mono text-base tracking-widest tabular-nums text-foreground focus:border-ring focus:outline-none"
          />
        </label>

        <div className="flex items-center justify-end gap-2">
          <Button variant="outline" size="md" onClick={cancel}>
            إلغاء
          </Button>
          <Button size="md" disabled={!code.trim()} onClick={send}>
            إدخال في المتصفح
          </Button>
        </div>
      </div>
    </Dialog>
  );
};
