import React from "react";
import { useTranslation } from "react-i18next";
import { AlertCircle } from "lucide-react";
import type { Message } from "../../../../hooks/useWhatsAppQueries";

interface UnsupportedMessageContentProps {
  message: Message;
}

/**
 * Meta Cloud API بيبعت أنواع معينة (زي ألبوم الصور أو رسائل "عرض لمرة واحدة")
 * كرسالة type="unsupported" ومعاها error 131051، ومابيبعتش محتوى نصي ليها.
 *
 * قبل كده كنا بنحفظ الـ payload الخام في `content` فيظهر JSON جوه المحادثة.
 * دلوقتي الباك إند بيحفظ التفاصيل في `metadata` فقط، والكومبوننت ده بيعرض
 * بديل مفهوم للموظف بدل الكود الخام (وكمان بينضّف الرسايل القديمة المخزّنة).
 */
export const UnsupportedMessageContent: React.FC<UnsupportedMessageContentProps> = ({
  message,
}) => {
  const { t } = useTranslation();

  let metadata: any = message.metadata;
  if (typeof metadata === "string") {
    try {
      metadata = JSON.parse(metadata);
    } catch {
      metadata = null;
    }
  }

  const rawType = String(
    metadata?.unsupported?.raw_type || metadata?.unsupported?.type || "",
  ).trim().toLowerCase();

  const typeLabel =
    rawType === "album"
      ? t("whatsapp.unsupported.album", "ألبوم صور")
      : rawType === "view_once" || rawType === "viewonce" || rawType === "view_once_v2"
        ? t("whatsapp.unsupported.viewOnce", "رسالة عرض لمرة واحدة")
        : null;

  return (
    <div className="flex items-start gap-2 rounded-xl border border-[color:color-mix(in_srgb,var(--color-border)_80%,transparent)] bg-[var(--whatsapp-surface-muted)] px-3 py-2">
      <AlertCircle className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0">
        <p className="text-sm font-semibold text-foreground">
          <span>{t("whatsapp.unsupported.title", "رسالة غير مدعومة من واتساب")}</span>
          {typeLabel ? (
            <span className="font-normal text-muted-foreground"> · {typeLabel}</span>
          ) : null}
        </p>
        <p className="mt-0.5 text-xs leading-5 text-muted-foreground">
          {t(
            "whatsapp.unsupported.hint",
            "واتساب لا يوفّر محتوى هذا النوع عبر الـ API. الصور — إن وُجدت — تصل كرسائل منفصلة.",
          )}
        </p>
      </div>
    </div>
  );
};

export default UnsupportedMessageContent;
