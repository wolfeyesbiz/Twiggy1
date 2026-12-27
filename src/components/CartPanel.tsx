import { AlertTriangle, Clock, Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
import type { CartView } from '../types';
import { formatRupees } from '../lib/api';

interface CartPanelProps {
  cart: CartView | null;
  loading: boolean;
  error: string | null;
  previewing: boolean;
  onUpdateQty: (itemId: string, nextQty: number) => void;
  onClear: () => void;
  onPreview: () => void;
  onClose?: () => void;
}

export function CartPanel({
  cart,
  loading,
  error,
  previewing,
  onUpdateQty,
  onClear,
  onPreview,
  onClose,
}: CartPanelProps) {
  const isEmpty = !cart || cart.items.length === 0;

  return (
    <aside className="flex h-full flex-col border-l border-[#e4e4e4] bg-white">
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-[#e4e4e4] px-5">
        <div className="flex items-center gap-2">
          <ShoppingBag className="h-4.5 w-4.5 text-[#191919]" />
          <h2 className="text-[16px] font-bold text-[#191919]">Your Cart</h2>
          {!isEmpty && (
            <span className="text-xs font-medium text-[#606060] tabular-nums">
              · {cart.item_count} {cart.item_count === 1 ? 'item' : 'items'}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {!isEmpty && (
            <button
              type="button"
              onClick={onClear}
              className="text-xs font-semibold text-[#606060] transition-colors hover:text-[#b71000] whitespace-nowrap shrink-0"
            >
              Clear
            </button>
          )}
          {onClose && (
            <button
              type="button"
              aria-label="Close cart"
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-full text-[#606060] transition-colors hover:bg-[#f7f7f7] hover:text-[#191919]"
            >
              <X className="h-4.5 w-4.5" />
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-4">
        {error && (
          <div className="mb-4 flex items-start gap-2 rounded-lg border border-[#fec7bd] bg-[#fff0ed] p-3 text-xs text-[#b71000]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {loading && isEmpty ? (
          <div className="space-y-3 py-6">
            <div className="h-14 animate-pulse rounded-lg bg-[#f7f7f7]" />
            <div className="h-14 animate-pulse rounded-lg bg-[#f7f7f7]" />
          </div>
        ) : isEmpty ? (
          <div className="flex h-full min-h-[260px] flex-col items-center justify-center px-4 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#f7f7f7] text-[#767676]">
              <ShoppingBag className="h-5 w-5" />
            </div>
            <p className="mt-4 text-sm font-bold text-[#191919]">Your cart is empty</p>
            <p className="mt-1 text-xs leading-relaxed text-[#606060]">
              Ask Genie for a meal or browse restaurants to add dishes. Every item is checked against your diet and allergens.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="border-b border-[#e4e4e4] pb-3">
              <p className="text-xs font-medium text-[#606060]">{cart.restaurant_cuisine}</p>
              <h3 className="mt-0.5 text-[15px] font-bold text-[#191919]">
                {cart.restaurant_name}
              </h3>
              {cart.eta && (
                <p className="mt-1 flex items-center gap-1 text-xs text-[#606060] tabular-nums">
                  <Clock className="h-3.5 w-3.5" />
                  <span>
                    ~{cart.eta.total_minutes} min ({cart.eta.prep_minutes}m prep + {cart.eta.travel_minutes}m travel)
                  </span>
                </p>
              )}
              {cart.eta && !cart.eta.is_exact && (
                <p className="mt-1 text-[11px] text-[#767676]">
                  Estimated from {cart.restaurant_city} city center. Set exact address in Profile.
                </p>
              )}
            </div>

            <ul className="divide-y divide-[#efefef]">
              {cart.items.map((item) => (
                <li key={item.id} className="flex gap-3 py-3 first:pt-0">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-[#191919]">
                      {item.dish_name}
                    </p>
                    <p className="mt-0.5 text-xs text-[#606060] tabular-nums">
                      {formatRupees(item.unit_price)} each
                      {item.jain_friendly ? ' · Jain' : item.veg_type === 'veg' ? ' · Veg' : item.veg_type === 'egg' ? ' · Egg' : ' · Non-veg'}
                    </p>
                    {item.special_instructions && (
                      <p className="mt-0.5 truncate text-[11px] text-[#767676]">
                        Note: {item.special_instructions}
                      </p>
                    )}
                    <div className="mt-2 flex items-center gap-2">
                      <div className="inline-flex items-center rounded-full border border-[#d4d4d4] bg-[#f7f7f7]">
                        <button
                          type="button"
                          aria-label={`Decrease ${item.dish_name} quantity`}
                          onClick={() => onUpdateQty(item.id, item.quantity - 1)}
                          className="flex h-7 w-7 items-center justify-center rounded-l-full text-[#191919] transition-colors hover:bg-[#e4e4e4]"
                        >
                          {item.quantity === 1 ? <Trash2 className="h-3.5 w-3.5 text-[#b71000]" /> : <Minus className="h-3.5 w-3.5" />}
                        </button>
                        <span className="min-w-[24px] text-center text-xs font-bold text-[#191919] tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          aria-label={`Increase ${item.dish_name} quantity`}
                          onClick={() => onUpdateQty(item.id, item.quantity + 1)}
                          className="flex h-7 w-7 items-center justify-center rounded-r-full text-[#191919] transition-colors hover:bg-[#e4e4e4]"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                  <div className="shrink-0 text-right text-sm font-bold text-[#191919] tabular-nums">
                    {formatRupees(item.line_total)}
                  </div>
                </li>
              ))}
            </ul>

            {cart.validation_warnings.length > 0 && (
              <div className="space-y-1.5 rounded-lg border border-[#f5d59c] bg-[#fff6e5] p-3 text-xs text-[#8f5600]">
                {cart.validation_warnings.map((w, idx) => (
                  <p key={idx} className="flex items-start gap-1.5">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{w}</span>
                  </p>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {!isEmpty && (
        <div className="shrink-0 border-t border-[#e4e4e4] bg-white px-5 py-4">
          <div className="space-y-1.5 text-sm">
            <div className="flex justify-between text-[#606060]">
              <span>Subtotal</span>
              <span className="tabular-nums">{formatRupees(cart.subtotal)}</span>
            </div>
            <div className="flex justify-between text-[#606060]">
              <span>Delivery fee</span>
              <span className="tabular-nums">
                {cart.delivery_fee === 0 ? 'Free' : formatRupees(cart.delivery_fee)}
              </span>
            </div>
            <div className="flex justify-between border-t border-[#efefef] pt-2 text-[15px] font-bold text-[#191919]">
              <span>Total</span>
              <span className="tabular-nums">{formatRupees(cart.total)}</span>
            </div>
          </div>

          <button
            type="button"
            disabled={previewing || cart.restaurant_is_open === false}
            onClick={onPreview}
            className="mt-4 flex h-11 w-full items-center justify-center rounded-full bg-[#eb1700] px-5 text-sm font-bold text-white transition-colors hover:bg-[#d91400] active:bg-[#b71000] disabled:cursor-not-allowed disabled:bg-[#d4d4d4] disabled:text-[#606060]"
          >
            {previewing
              ? 'Validating order...'
              : cart.restaurant_is_open === false
                ? 'Restaurant closed'
                : `Preview Order · ${formatRupees(cart.total)}`}
          </button>
          <p className="mt-2 text-center text-[11px] text-[#767676]">
            Orders always require explicit confirmation before placement.
          </p>
        </div>
      )}
    </aside>
  );
}
