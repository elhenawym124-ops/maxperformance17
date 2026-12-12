import React from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, MessageCircle } from "lucide-react";

/**
 * Stripe رابط تسويقي لصفحة WhatsApp Business API.
 * مضاف فوق سوق التطبيقات فقط — لا يغيّر أي فلترة أو حالة موجودة.
 */
export function MarketplaceWhatsAppPromo() {
  return (
    <Link
      to="/lp/whatsapp-business-api"
      className="group mb-3 flex items-center justify-between gap-3 rounded-xl border border-border/70 bg-petrol px-4 py-3 text-on-petrol transition hover:bg-petrol-hover active:scale-[0.995]"
    >
      <span className="flex min-w-0 items-center gap-3">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-on-petrol/10">
          <MessageCircle className="h-4 w-4" />
        </span>
        <span className="truncate text-xs font-semibold sm:text-sm">
          WhatsApp Business API — اربط رقم الأعمال بالطلبات والشحن
        </span>
      </span>
      <span className="hidden shrink-0 items-center gap-1.5 text-xs font-semibold text-on-petrol/80 transition group-hover:text-on-petrol sm:flex">
        اعرف أكتر
        <ArrowLeft className="h-3.5 w-3.5" />
      </span>
    </Link>
  );
}
