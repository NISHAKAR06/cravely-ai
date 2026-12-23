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
    <div className="flex-1 overflow-y-auto px-6 py-6">
      <div className="max-w-4xl mx-auto space-y-5">
        <div>
          <h2 className="text-2xl font-semibold text-[#1f1f1f]">My Orders</h2>
          <p className="text-sm text-[#5f6368] mt-0.5">
            Track active deliveries and review your past orders.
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
              const isTerminal = isCancelled || order.status === 'DELIVERED';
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
                        <Clock className="h-3 w-3" /> ETA {order.eta_minutes} min
                      </div>
                    </div>
                  </div>

                  {!isCancelled ? (
                    <div className="space-y-2">
                      <div className="flex items-center gap-1.5">
                        {ORDER_STEPS.map((s, idx) => (
                          <div
                            key={s}
                            className={`h-1.5 flex-1 rounded-full ${
                              idx <= stepIdx
                                ? order.status === 'DELIVERED'
                                  ? 'bg-emerald-500'
                                  : 'bg-[#0d55d4]'
                                : 'bg-[#e0e3e7]'
                            }`}
                          />
                        ))}
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-[#5f6368]">
                        <span className="inline-flex items-center gap-1 font-medium text-[#1f1f1f]">
                          <Truck className="h-3.5 w-3.5 text-[#0d55d4]" />
                          {order.status.replace(/_/g, ' ')}
                        </span>
                        {!isTerminal && (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => api.tickSimulator(token)}
                              className="px-2.5 py-1 rounded-full bg-[#f0f4f9] hover:bg-[#e8eef7] text-[#07327c] font-medium cursor-pointer"
                            >
                              Step Sim
                            </button>
                            {['PLACED', 'ACCEPTED'].includes(order.status) && (
                              <button
                                type="button"
                                onClick={async () => {
                                  const updated = await api.cancelOrder(token, order.order_id);
                                  onOrderUpdated(updated);
                                }}
                                className="px-2.5 py-1 rounded-full border border-red-200 text-[#b3261e] hover:bg-red-50 font-medium cursor-pointer"
                              >
                                Cancel
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="text-xs font-semibold text-[#b3261e]">Order cancelled</div>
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

