import { CheckCircle2, Truck } from 'lucide-react';
import type { OrderRecord } from '../../types';

const ORDER_STEPS = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];

interface LiveOrderCardProps {
  order: OrderRecord;
  busy: boolean;
  onCancel: (orderId: string) => Promise<void>;
}

function shortIdLabel(rawId: string): string {
  return `#${rawId.replace(/^ord_/, '').slice(0, 6).toUpperCase()}`;
}

export function LiveOrderCard({ order, busy, onCancel }: LiveOrderCardProps) {
  if (order.status === 'DELIVERED' || order.status === 'CANCELLED') {
    return null;
  }

  const currentIdx = ORDER_STEPS.indexOf(order.status);
  const lastEvent =
    order.timeline && order.timeline.length > 0
      ? order.timeline[order.timeline.length - 1]
      : null;
  const lastUpdatedLabel = lastEvent?.timestamp
    ? new Date(lastEvent.timestamp).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;
  const etaMin = Math.max(10, Math.floor((order.eta_minutes - 5) / 5) * 5);
  const etaMax = Math.ceil((order.eta_minutes + 5) / 5) * 5;

  return (
    <section className="rounded-3xl border border-[#e0e3e7] bg-white p-5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-[#1f1f1f] flex items-center gap-2">
          <Truck className="h-4 w-4 text-[#0d55d4]" />
          Live Order
        </h3>
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#0d55d4]/10 text-[#07327c] text-[10px] font-semibold uppercase">
          <span className="h-1.5 w-1.5 rounded-full bg-[#0d55d4] animate-pulse" />
          Live
        </span>
      </div>

      <div className="flex items-start justify-between gap-2 text-xs">
        <div>
          <div className="font-semibold text-[#1f1f1f]">
            {order.restaurant_name}{' '}
            <span className="font-mono text-[10px] font-normal text-[#828485]">
              {shortIdLabel(order.order_id)}
            </span>
          </div>
          <div className="text-[11px] text-[#5f6368] mt-0.5">
            Est. {etaMin}–{etaMax} min
            {lastUpdatedLabel && ` · Updated ${lastUpdatedLabel}`}
          </div>
        </div>
        <span className="font-semibold text-[#1f1f1f] shrink-0">₹{order.total_inr}</span>
      </div>

      <div className="pt-1">
        {ORDER_STEPS.map((step, i) => {
          const completed = i < currentIdx;
          const active = i === currentIdx;
          const isLast = i === ORDER_STEPS.length - 1;
          return (
            <div key={step} className="flex items-start gap-2.5 text-xs">
              <div className="flex flex-col items-center">
                {completed ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                ) : active ? (
                  <span className="h-4 w-4 rounded-full bg-[#0d55d4]/15 flex items-center justify-center shrink-0">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#0d55d4]" />
                  </span>
                ) : (
                  <span className="h-4 w-4 flex items-center justify-center shrink-0">
                    <span className="h-2 w-2 rounded-full bg-[#d0d5dd]" />
                  </span>
                )}
                {!isLast && (
                  <span
                    className={`w-[2px] h-4 my-0.5 rounded-full ${
                      completed ? 'bg-emerald-500/70' : 'bg-[#e0e3e7]'
                    }`}
                  />
                )}
              </div>
              <div className="flex items-center gap-2 leading-4 pb-2">
                <span
                  className={
                    completed
                      ? 'text-emerald-800 font-medium'
                      : active
                        ? 'text-[#07327c] font-semibold'
                        : 'text-[#828485]'
                  }
                >
                  {step.replace(/_/g, ' ')}
                </span>
                {active && (
                  <span className="px-1.5 py-0.5 rounded-full bg-[#0d55d4]/10 text-[#0d55d4] text-[9px] font-semibold uppercase">
                    Now
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {['PLACED', 'ACCEPTED'].includes(order.status) && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void onCancel(order.order_id)}
          className="w-full py-2 rounded-full border border-red-200 text-[#b3261e] hover:bg-red-50 disabled:opacity-40 text-xs font-medium cursor-pointer disabled:cursor-not-allowed transition"
        >
          {busy ? 'Cancelling…' : 'Cancel Order'}
        </button>
      )}
    </section>
  );
}

