import { Clock, Truck } from 'lucide-react';
import * as api from '../../api';
import type { OrderRecord } from '../../types';

const ORDER_STEPS = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];

interface OrdersViewProps {
  token: string;
  orders: OrderRecord[];
  onOrderUpdated: (order: OrderRecord) => void;
}

export function OrdersView({ token, orders, onOrderUpdated }: OrdersViewProps) {
  const shortId = (id: string) => `#${id.replace(/^ord_/, '').slice(0, 6).toUpperCase()}`;

  return (
    <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6 bg-white">
      <div className="max-w-4xl mx-auto space-y-5">
        <div>
          <h2 className="text-2xl font-semibold text-[#1f1f1f]">My Orders</h2>
          <p className="text-sm text-[#5f6368] mt-0.5">
            Track active deliveries and review your past orders. Statuses update automatically.
          </p>
        </div>

        {orders.length === 0 ? (
          <div className="rounded-3xl border border-[#e0e3e7] bg-[#f8fafd] py-14 text-center text-sm text-[#5f6368]">
            You haven&apos;t placed any orders yet.
          </div>
        ) : (
          <div className="space-y-4">
            {orders.map((order) => {
              const stepIdx = ORDER_STEPS.indexOf(order.status);
              const isCancelled = order.status === 'CANCELLED';
              const isDelivered = order.status === 'DELIVERED';
              const isTerminal = isCancelled || isDelivered;
              const lastEvent =
                order.timeline && order.timeline.length > 0
                  ? order.timeline[order.timeline.length - 1]
                  : null;
              const lastUpdated = lastEvent?.timestamp
                ? new Date(lastEvent.timestamp).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : null;

              return (
                <div
                  key={order.order_id}
                  className="rounded-3xl border border-[#e0e3e7] bg-white p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-semibold text-[#1f1f1f]">
                          {order.restaurant_name}
                        </h3>
                        <span className="px-2 py-0.5 rounded-full bg-[#f0f4f9] text-[10px] font-mono font-medium text-[#07327c]">
                          {shortId(order.order_id)}
                        </span>
                      </div>
                      <p className="text-xs text-[#5f6368] mt-0.5">
                        {order.items.map((i) => `${i.quantity}× ${i.name}`).join(', ')}
                      </p>
                    </div>
                    <div className="text-right">
                      <div className="text-base font-semibold text-[#1f1f1f]">
                        ₹{order.total_inr}
                      </div>
                      <div className="text-[11px] text-[#5f6368] inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {isDelivered
                          ? 'Delivered'
                          : isCancelled
                            ? 'Cancelled'
                            : `Est. ${order.eta_minutes} min`}
                      </div>
                    </div>
                  </div>

                  {!isCancelled ? (
                    <div className="space-y-2">
                      <div className="flex items-center gap-1.5">
                        {ORDER_STEPS.map((s, idx) => {
                          const completed = isDelivered || idx < stepIdx;
                          const active = !isDelivered && idx === stepIdx;
                          return (
                            <div
                              key={s}
                              title={s.replace(/_/g, ' ')}
                              className={`h-1.5 flex-1 rounded-full ${
                                completed
                                  ? 'bg-emerald-500'
                                  : active
                                    ? 'bg-[#0d55d4]'
                                    : 'bg-[#e0e3e7]'
                              }`}
                            />
                          );
                        })}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5f6368]">
                        <span className="inline-flex items-center gap-1.5 font-medium text-[#1f1f1f]">
                          <Truck
                            className={`h-3.5 w-3.5 ${
                              isDelivered ? 'text-emerald-600' : 'text-[#0d55d4]'
                            }`}
                          />
                          {order.status.replace(/_/g, ' ')}
                          {lastUpdated && (
                            <span className="font-normal text-[#828485]">
                              · Updated {lastUpdated}
                            </span>
                          )}
                        </span>
                        {!isTerminal && ['PLACED', 'ACCEPTED'].includes(order.status) && (
                          <button
                            type="button"
                            onClick={async () => {
                              const updated = await api.cancelOrder(token, order.order_id);
                              onOrderUpdated(updated);
                            }}
                            className="px-3 py-1 rounded-full border border-red-200 text-[#b3261e] hover:bg-red-50 font-medium cursor-pointer transition"
                          >
                            Cancel Order
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="text-xs font-semibold text-[#b3261e]">
                      Order cancelled
                      {lastUpdated && (
                        <span className="font-normal text-[#828485]"> · {lastUpdated}</span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
