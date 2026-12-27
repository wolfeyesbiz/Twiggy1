import { useEffect, useState } from 'react';
import { Check, Clock, XCircle } from 'lucide-react';
import type { OrderStatus, OrderView } from '../types';
import { formatRupees, subscribeOrderStream } from '../lib/api';

const STEPS: Array<{ key: OrderStatus; label: string }> = [
  { key: 'PLACED', label: 'Placed' },
  { key: 'ACCEPTED', label: 'Accepted' },
  { key: 'PREPARING', label: 'Preparing' },
  { key: 'OUT_FOR_DELIVERY', label: 'On the way' },
  { key: 'DELIVERED', label: 'Delivered' },
];

interface OrderTrackerCardProps {
  initialOrder: OrderView;
  onCancel?: (orderId: string) => void;
  cancelling?: boolean;
}

export function OrderTrackerCard({
  initialOrder,
  onCancel,
  cancelling = false,
}: OrderTrackerCardProps) {
  const [order, setOrder] = useState<OrderView>(initialOrder);

  useEffect(() => {
    setOrder(initialOrder);
  }, [initialOrder]);

  useEffect(() => {
    if (order.status === 'DELIVERED' || order.status === 'CANCELLED') return;
    return subscribeOrderStream(order.id, (updated) => setOrder(updated));
  }, [order.id, order.status]);

  const activeIdx = STEPS.findIndex((s) => s.key === order.status);
  const canCancel =
    order.status === 'PLACED' || order.status === 'ACCEPTED' || order.status === 'PREPARING';

  return (
    <div className="rounded-xl border border-[#e4e4e4] bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-[#606060]">
            {order.order_number} · {order.restaurant_name}
          </p>
          <h4 className="mt-0.5 text-[16px] font-bold text-[#191919]">
            {order.status === 'CANCELLED'
              ? 'Order cancelled'
              : order.status === 'DELIVERED'
                ? 'Delivered'
                : STEPS[Math.max(0, activeIdx)]?.label || order.status}
          </h4>
        </div>
        <div className="text-right">
          <p className="text-[15px] font-bold text-[#191919] tabular-nums">
            {formatRupees(order.total)}
          </p>
          {order.status !== 'CANCELLED' && order.status !== 'DELIVERED' && (
            <p className="mt-0.5 flex items-center justify-end gap-1 text-xs text-[#606060] tabular-nums">
              <Clock className="h-3.5 w-3.5" />
              ~{order.eta_minutes} min ETA
            </p>
          )}
        </div>
      </div>

      {order.status === 'CANCELLED' ? (
        <div className="mt-4 flex items-center gap-2 rounded-lg bg-[#fff0ed] p-3 text-xs font-medium text-[#b71000]">
          <XCircle className="h-4 w-4 shrink-0" />
          <span>{order.events[order.events.length - 1]?.event_description || 'Order cancelled.'}</span>
        </div>
      ) : (
        <div className="mt-5 grid grid-cols-5 gap-2">
          {STEPS.map((step, idx) => {
            const done = idx < activeIdx || order.status === 'DELIVERED';
            const current = idx === activeIdx && order.status !== 'DELIVERED';
            return (
              <div key={step.key} className="flex flex-col items-start gap-1.5">
                <div
                  className={`h-1.5 w-full rounded-full transition-colors ${
                    done || current ? 'bg-[#eb1700]' : 'bg-[#e4e4e4]'
                  }`}
                />
                <span
                  className={`flex items-center gap-1 text-[11px] font-semibold ${
                    done || current ? 'text-[#191919]' : 'text-[#767676]'
                  }`}
                >
                  {done && <Check className="h-3 w-3 text-[#1d8f1d]" />}
                  <span className="truncate">{step.label}</span>
                </span>
              </div>
            );
          })}
        </div>
      )}

      <div className="mt-4 border-t border-[#efefef] pt-3">
        <p className="text-xs text-[#606060]">
          {order.items.map((i) => `${i.quantity}× ${i.dish_name_snapshot}`).join(', ')}
        </p>
        <p className="mt-1 text-xs text-[#767676]">Deliver to: {order.delivery_address}</p>
      </div>

      {order.events.length > 0 && (
        <ul className="mt-3 space-y-1 border-t border-[#efefef] pt-3 text-xs text-[#606060]">
          {order.events.slice(-3).map((ev) => (
            <li key={ev.id} className="flex items-center justify-between gap-3">
              <span className="truncate">{ev.event_description}</span>
              <span className="shrink-0 text-[11px] text-[#767676] tabular-nums">
                {new Date(ev.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
              </span>
            </li>
          ))}
        </ul>
      )}

      {canCancel && onCancel && (
        <div className="mt-4 flex justify-end">
          <button
            type="button"
            disabled={cancelling}
            onClick={() => onCancel(order.id)}
            className="rounded-full border border-[#d4d4d4] px-3.5 py-1.5 text-xs font-semibold text-[#606060] transition-colors hover:border-[#b71000] hover:text-[#b71000] disabled:opacity-50"
          >
            {cancelling ? 'Cancelling...' : 'Cancel order'}
          </button>
        </div>
      )}
    </div>
  );
}
