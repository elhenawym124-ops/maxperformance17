import React from 'react';
import { useTranslation } from 'react-i18next';
import { ShoppingBag } from 'lucide-react';
import type { CustomerProfile } from '../../types/unifiedInboxTypes';
import OrderTicketButton from '../../../orders/tickets/OrderTicketButton';
import {
  formatEgp,
  formatPanelDate,
  orderStatusLabelKey,
  orderStatusTone,
} from './panelHelpers';

interface CustomerOrdersTabProps {
  profile: CustomerProfile | null;
  contactId?: string;
  companyId?: string;
  conversationId?: string;
}

interface PanelOrder {
  id?: string | null;
  orderNumber?: string | number | null;
  status?: string | null;
  total?: number | string | null;
  createdAt?: string | null;
  _count?: { items?: number | null } | null;
}

export const CustomerOrdersTab: React.FC<CustomerOrdersTabProps> = ({
  profile,
  contactId,
  companyId,
  conversationId,
}) => {
  /** Opens in the customer's company, whichever one the new tab starts in. */
  const inItsCompany = companyId ? `switchCompany=${encodeURIComponent(companyId)}` : '';
  const { t, i18n } = useTranslation() as unknown as {
  t: (key: string, options?: Record<string, unknown>) => string;
  i18n: { language: string; dir: (lng?: string) => string };
};
  const orders = (profile?.recentOrders ?? []).slice(0, 50) as PanelOrder[];

  if (!orders.length) {
    return (
      <div className="mp-panel-empty">
        <span className="mp-panel-empty-icon" aria-hidden="true">
          <ShoppingBag size={20} />
        </span>
        <p>{t('unifiedInbox.noOrdersYet')}</p>
      </div>
    );
  }

  const totalOrders = profile?.totalOrders ?? orders.length;

  return (
    <div className="mp-panel-orders">
      {orders.map((order, index) => {
        const orderId = order.id ? String(order.id) : null;
        const statusKey = orderStatusLabelKey(order.status);
        const statusLabel = statusKey
          ? t(statusKey)
          : String(order.status ?? '').replace(/[_]+/g, ' ').toUpperCase();
        const dateLabel = formatPanelDate(order.createdAt, i18n.language);
        const itemsCount = order._count?.items ?? 0;
        const orderNumber = order.orderNumber ?? '';

        return (
          <article
            className="mp-panel-order"
            key={orderId ?? `${String(orderNumber)}-${index}`}
          >
            <div className="mp-panel-order-top">
              <span className="mp-panel-order-no" dir="ltr">
                #{orderNumber}
              </span>
              <span className="mp-panel-order-total">
                {formatEgp(order.total, i18n.language)}
              </span>
            </div>
            <div className="mp-panel-order-meta">
              {order.status ? (
                <span
                  className="mp-panel-order-status"
                  data-tone={orderStatusTone(order.status)}
                >
                  {statusLabel}
                </span>
              ) : null}
              {dateLabel ? (
                <span className="mp-panel-order-date">{dateLabel}</span>
              ) : null}
              {itemsCount > 0 ? (
                <span className="mp-panel-order-items">
                  {itemsCount} {t('unifiedInbox.products')}
                </span>
              ) : null}
            </div>
            {orderId ? (
              <button
                type="button"
                className="mp-panel-order-link"
                onClick={() =>
                  window.open(
                    `/orders/${encodeURIComponent(orderId)}${inItsCompany && `?${inItsCompany}`}`,
                    '_blank',
                    'noopener,noreferrer',
                  )
                }
              >
                {t('unifiedInbox.viewOrder')}
              </button>
            ) : null}
            {orderNumber ? (
              <OrderTicketButton
                orderRef={orderId ?? String(orderNumber)}
                orderLabel={String(orderNumber)}
                source="CHAT"
                conversationId={conversationId}
              />
            ) : null}
          </article>
        );
      })}

      {totalOrders > orders.length && contactId ? (
        <button
          type="button"
          className="mp-panel-order-link mp-panel-order-link-all"
          onClick={() =>
            window.open(
              `/orders?customerId=${encodeURIComponent(contactId)}${inItsCompany && `&${inItsCompany}`}`,
              '_blank',
              'noopener,noreferrer',
            )
          }
        >
          {t('unifiedInbox.viewAllOrders')}
        </button>
      ) : null}
    </div>
  );
};

export default CustomerOrdersTab;
