import { useEffect, useState, useCallback } from 'react';
import {
  ShoppingBag,
  Search,
  Plus,
  Minus,
  Trash2,
  Printer,
  Ban,
  CreditCard,
  Package,
  Receipt,
} from 'lucide-react';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { ThermalReceiptModal } from '../components/ThermalReceipt';
import { formatDateTime, formatMoney } from '../utils/format';
import type { ReceiptData } from '../types';

interface ProductItem {
  id: number;
  barcode: string;
  name: string;
  category: string;
  salePrice: number;
  stock: number;
}
interface PlanItem {
  id: number;
  name: string;
  price: number;
}
interface MemberLite {
  id: number;
  memberCode: string;
  fullName: string;
}
interface CartLine {
  key: string;
  itemType: 'PRODUCT' | 'PLAN';
  refId: number;
  name: string;
  unitPrice: number;
  quantity: number;
  maxStock?: number;
}

export function PosPage() {
  const { user, gym } = useAuth();
  const { toast } = useTheme();

  const [catalogTab, setCatalogTab] = useState<'products' | 'plans' | 'history'>('products');
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [plans, setPlans] = useState<PlanItem[]>([]);
  const [members, setMembers] = useState<MemberLite[]>([]);
  const [sales, setSales] = useState<Array<ReceiptData & { status: string; seller_name?: string }>>([]);
  const [search, setSearch] = useState('');

  const [cart, setCart] = useState<CartLine[]>([]);
  const [selectedMemberId, setSelectedMemberId] = useState<string>('');
  const [discountType, setDiscountType] = useState<'AMOUNT' | 'PERCENT'>('AMOUNT');
  const [discountValue, setDiscountValue] = useState(0);
  const [payments, setPayments] = useState<Array<{ method: string; amount: string }>>([
    { method: 'Efectivo', amount: '' },
  ]);
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);

  const load = useCallback(async () => {
    try {
      const [pRes, plRes, mRes, sRes] = await Promise.all([
        apiFetch<{ products: ProductItem[] }>('/api/pos/products'),
        apiFetch<{ plans: PlanItem[] }>('/api/plans'),
        apiFetch<{ members: MemberLite[] }>('/api/members'),
        apiFetch<{ sales: Array<ReceiptData & { status: string; seller_name?: string }> }>('/api/pos/sales'),
      ]);
      setProducts(pRes.products);
      setPlans(plRes.plans);
      setMembers(mRes.members);
      setSales(sRes.sales);
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const subtotal = cart.reduce((acc, i) => acc + i.unitPrice * i.quantity, 0);
  const discountAmount =
    discountType === 'PERCENT'
      ? Math.round((subtotal * Math.min(100, Math.max(0, discountValue))) / 100)
      : Math.min(subtotal, Math.max(0, discountValue));
  const total = Math.max(0, subtotal - discountAmount);

  // Keep single payment synced automatically if user hasn't split yet
  useEffect(() => {
    if (payments.length === 1) {
      setPayments([{ method: payments[0].method, amount: total > 0 ? String(total) : '' }]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [total]);

  const addProduct = (p: ProductItem) => {
    if (p.stock <= 0) {
      toast(`Sin stock disponible de ${p.name}`, 'warning');
      return;
    }
    const key = `PRODUCT-${p.id}`;
    setCart((prev) => {
      const existing = prev.find((c) => c.key === key);
      if (existing) {
        if (existing.quantity >= p.stock) return prev;
        return prev.map((c) => (c.key === key ? { ...c, quantity: c.quantity + 1 } : c));
      }
      return [...prev, { key, itemType: 'PRODUCT', refId: p.id, name: p.name, unitPrice: p.salePrice, quantity: 1, maxStock: p.stock }];
    });
  };

  const addPlan = (pl: PlanItem) => {
    const key = `PLAN-${pl.id}`;
    setCart((prev) => {
      if (prev.some((c) => c.key === key)) return prev;
      return [...prev, { key, itemType: 'PLAN', refId: pl.id, name: `Plan: ${pl.name}`, unitPrice: pl.price, quantity: 1 }];
    });
  };

  const updateQty = (key: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) => {
          if (c.key !== key) return c;
          const next = c.quantity + delta;
          if (c.maxStock && next > c.maxStock) return c;
          return { ...c, quantity: next };
        })
        .filter((c) => c.quantity > 0)
    );
  };

  const handleCheckout = async () => {
    if (cart.length === 0) return;
    const hasPlan = cart.some((c) => c.itemType === 'PLAN');
    if (hasPlan && !selectedMemberId) {
      toast('Selecciona un socio para vender una membresía en el POS', 'warning');
      return;
    }
    const normalizedPayments = payments
      .map((p) => ({ method: p.method, amount: Number(p.amount || 0) }))
      .filter((p) => p.amount > 0);

    try {
      const res = await apiFetch<{ receipt: ReceiptData }>('/api/pos/sales', {
        method: 'POST',
        body: {
          memberId: selectedMemberId ? Number(selectedMemberId) : null,
          items: cart.map((c) => ({
            itemType: c.itemType,
            refId: c.refId,
            quantity: c.quantity,
            unitPrice: c.unitPrice,
          })),
          discountType,
          discountValue,
          paymentMethods: normalizedPayments,
        },
      });
      toast('Venta registrada con éxito');
      setReceipt(res.receipt);
      setCart([]);
      setDiscountValue(0);
      setPayments([{ method: gym?.paymentMethods?.[0] || 'Efectivo', amount: '' }]);
      load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const handleVoid = async (saleId: number) => {
    if (!confirm('¿Anular esta venta? El inventario se restaurará y se registrará el reembolso en caja.')) return;
    try {
      await apiFetch(`/api/pos/sales/${saleId}/void`, { method: 'POST' });
      toast('Venta anulada y stock restaurado');
      load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const filteredProducts = products.filter((p) =>
    `${p.name} ${p.barcode} ${p.category}`.toLowerCase().includes(search.toLowerCase())
  );

  const sym = gym?.currencySymbol || '$';
  const loc = gym?.locale || 'es-CO';
  const methods = gym?.paymentMethods || ['Efectivo', 'Nequi', 'Daviplata', 'Transferencia', 'Tarjeta'];
  const sumPaid = payments.reduce((acc, p) => acc + Number(p.amount || 0), 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold flex items-center gap-2">
            <ShoppingBag className="w-6 h-6" style={{ color: gym?.primaryColor }} />
            Punto de Venta (POS) & Venta Cruzada
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Vende productos + planes en el mismo ticket, combina métodos de pago (ej. Efectivo + Nequi) o recibe abonos parciales.
          </p>
        </div>

        <div className="flex gap-1.5">
          {[
            { id: 'products', label: 'Productos', icon: Package },
            { id: 'plans', label: 'Planes (Cross-Sell)', icon: CreditCard },
            { id: 'history', label: `Ventas (${sales.length})`, icon: Receipt },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                onClick={() => setCatalogTab(t.id as typeof catalogTab)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                  catalogTab === t.id
                    ? 'bg-[var(--brand-primary)] text-[var(--brand-primary-fg)]'
                    : 'card text-[var(--text-secondary)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {catalogTab === 'history' ? (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[var(--bg-surface-2)] text-[11px] uppercase text-[var(--text-secondary)]">
                <tr>
                  <th className="text-left px-4 py-3">Ticket</th>
                  <th className="text-left px-4 py-3">Cliente</th>
                  <th className="text-left px-4 py-3">Tipo</th>
                  <th className="text-left px-4 py-3">Total / Pagado</th>
                  <th className="text-left px-4 py-3">Estado</th>
                  <th className="text-right px-4 py-3">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] text-xs">
                {sales.map((s) => (
                  <tr key={s.id} className="hover:bg-[var(--bg-surface-hover)]/40">
                    <td className="px-4 py-3 font-mono font-bold">
                      {s.receipt_number}
                      <div className="text-[10px] font-normal text-[var(--text-muted)]">{formatDateTime(s.created_at)}</div>
                    </td>
                    <td className="px-4 py-3 font-semibold">{s.customer_name}</td>
                    <td className="px-4 py-3">{s.sale_type}</td>
                    <td className="px-4 py-3">
                      <span className="font-bold">{formatMoney(s.total, sym, loc)}</span>
                      {s.balance_due > 0 && (
                        <span className="block text-[10px] text-amber-400">
                          Saldo: {formatMoney(s.balance_due, sym, loc)}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          s.status === 'PAID'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : s.status === 'PARTIAL'
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-red-500/20 text-red-300'
                        }`}
                      >
                        {s.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex gap-1.5">
                        <button
                          onClick={() => setReceipt(s)}
                          className="p-1.5 rounded-lg hover:bg-[var(--bg-surface-2)] cursor-pointer"
                          title="Imprimir ticket"
                        >
                          <Printer className="w-4 h-4" />
                        </button>
                        {s.status !== 'VOIDED' && (user?.isSuperadmin || user?.permissions.can_void_payments) && (
                          <button
                            onClick={() => handleVoid(s.id)}
                            className="p-1.5 rounded-lg text-red-400 hover:bg-red-500/15 cursor-pointer"
                            title="Anular venta"
                          >
                            <Ban className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid lg:grid-cols-12 gap-5 items-start">
          {/* Left Catalog */}
          <div className="lg:col-span-7 space-y-3">
            {catalogTab === 'products' && (
              <>
                <div className="relative">
                  <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && search.trim()) {
                        const exact = products.find((p) => p.barcode === search.trim());
                        if (exact) {
                          addProduct(exact);
                          setSearch('');
                        }
                      }
                    }}
                    placeholder="Buscar producto o escanear código de barras + Enter..."
                    className="input-field pl-9"
                  />
                </div>
                <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
                  {filteredProducts.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => addProduct(p)}
                      disabled={p.stock <= 0}
                      className="card p-4 text-left hover:border-[var(--brand-primary)] transition flex flex-col justify-between gap-2 cursor-pointer disabled:opacity-45"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] uppercase font-bold text-[var(--text-muted)]">{p.category}</span>
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                              p.stock <= 5 ? 'bg-red-500/20 text-red-300' : 'bg-white/10 text-[var(--text-secondary)]'
                            }`}
                          >
                            Stock: {p.stock}
                          </span>
                        </div>
                        <div className="font-bold text-sm mt-1 leading-snug">{p.name}</div>
                      </div>
                      <div className="font-display font-bold text-base" style={{ color: gym?.primaryColor }}>
                        {formatMoney(p.salePrice, sym, loc)}
                      </div>
                    </button>
                  ))}
                </div>
              </>
            )}

            {catalogTab === 'plans' && (
              <div className="grid sm:grid-cols-2 gap-3">
                {plans.map((pl) => (
                  <button
                    key={pl.id}
                    onClick={() => addPlan(pl)}
                    className="card p-4 text-left hover:border-[var(--brand-primary)] transition flex items-center justify-between cursor-pointer"
                  >
                    <div>
                      <div className="font-bold text-sm">{pl.name}</div>
                      <div className="text-[11px] text-[var(--text-muted)]">Membresía (requiere socio)</div>
                    </div>
                    <div className="font-display font-bold text-base" style={{ color: gym?.primaryColor }}>
                      {formatMoney(pl.price, sym, loc)}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Right Cart & Split Payments */}
          <div className="lg:col-span-5 card p-5 space-y-4 sticky top-20">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-base">Ticket Actual ({cart.length})</h2>
              {cart.length > 0 && (
                <button onClick={() => setCart([])} className="text-xs text-red-400 hover:underline cursor-pointer">
                  Vaciar
                </button>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                Socio / Cliente (obligatorio si incluye plan)
              </label>
              <select
                className="input-field text-xs"
                value={selectedMemberId}
                onChange={(e) => setSelectedMemberId(e.target.value)}
              >
                <option value="">— Cliente Ocasional (Sin registro) —</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    #{m.memberCode} · {m.fullName}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
              {cart.length === 0 ? (
                <div className="py-8 text-center text-xs text-[var(--text-muted)] border border-dashed border-[var(--border-subtle)] rounded-xl">
                  Toca productos o planes para agregar al carrito
                </div>
              ) : (
                cart.map((c) => (
                  <div key={c.key} className="p-2.5 rounded-xl bg-[var(--bg-surface-2)] flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold truncate">{c.name}</div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        {formatMoney(c.unitPrice, sym, loc)} c/u
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {c.itemType === 'PRODUCT' && (
                        <>
                          <button onClick={() => updateQty(c.key, -1)} className="p-1 rounded bg-white/10 cursor-pointer">
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="w-5 text-center font-bold">{c.quantity}</span>
                          <button onClick={() => updateQty(c.key, 1)} className="p-1 rounded bg-white/10 cursor-pointer">
                            <Plus className="w-3 h-3" />
                          </button>
                        </>
                      )}
                      <button onClick={() => updateQty(c.key, -999)} className="p-1 text-red-400 cursor-pointer">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Discount */}
            {(user?.isSuperadmin || user?.permissions.can_apply_discounts) && cart.length > 0 && (
              <div className="flex items-center gap-2">
                <select
                  className="input-field w-24 text-xs"
                  value={discountType}
                  onChange={(e) => setDiscountType(e.target.value as 'AMOUNT' | 'PERCENT')}
                >
                  <option value="AMOUNT">Desc {sym}</option>
                  <option value="PERCENT">Desc %</option>
                </select>
                <input
                  type="number"
                  min={0}
                  className="input-field text-xs"
                  placeholder="Descuento"
                  value={discountValue || ''}
                  onChange={(e) => setDiscountValue(Number(e.target.value))}
                />
              </div>
            )}

            {/* Split / Mixed Payment Methods */}
            <div className="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold">Formas de Pago (Combinables)</span>
                <button
                  type="button"
                  onClick={() => setPayments((prev) => [...prev, { method: methods[1] || 'Nequi', amount: '0' }])}
                  className="text-[11px] font-bold hover:underline cursor-pointer"
                  style={{ color: gym?.primaryColor }}
                >
                  + Combinar pago
                </button>
              </div>
              {payments.map((pm, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <select
                    className="input-field text-xs flex-1"
                    value={pm.method}
                    onChange={(e) =>
                      setPayments((prev) => prev.map((x, i) => (i === idx ? { ...x, method: e.target.value } : x)))
                    }
                  >
                    {methods.map((m) => (
                      <option key={m}>{m}</option>
                    ))}
                  </select>
                  <input
                    type="number"
                    className="input-field text-xs w-32 font-mono font-bold"
                    value={pm.amount}
                    onChange={(e) =>
                      setPayments((prev) => prev.map((x, i) => (i === idx ? { ...x, amount: e.target.value } : x)))
                    }
                  />
                  {payments.length > 1 && (
                    <button
                      onClick={() => setPayments((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-red-400 p-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            {/* Totals */}
            <div className="p-3.5 rounded-xl bg-[var(--bg-surface-2)] space-y-1 text-xs">
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">Subtotal</span>
                <span>{formatMoney(subtotal, sym, loc)}</span>
              </div>
              {discountAmount > 0 && (
                <div className="flex justify-between text-amber-400">
                  <span>Descuento</span>
                  <span>-{formatMoney(discountAmount, sym, loc)}</span>
                </div>
              )}
              <div className="flex justify-between font-display font-bold text-lg pt-1 border-t border-[var(--border-subtle)]">
                <span>TOTAL</span>
                <span style={{ color: gym?.primaryColor }}>{formatMoney(total, sym, loc)}</span>
              </div>
              {sumPaid < total && total > 0 && (
                <div className="flex justify-between text-amber-400 font-semibold">
                  <span>Queda a crédito / saldo:</span>
                  <span>{formatMoney(total - sumPaid, sym, loc)}</span>
                </div>
              )}
            </div>

            <button
              onClick={handleCheckout}
              disabled={cart.length === 0}
              className="btn-primary w-full py-3 text-sm cursor-pointer disabled:opacity-40"
            >
              Cobrar e Imprimir Ticket
            </button>
          </div>
        </div>
      )}

      <ThermalReceiptModal receipt={receipt} onClose={() => setReceipt(null)} />
    </div>
  );
}
