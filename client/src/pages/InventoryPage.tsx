import React, { useEffect, useState, useCallback } from 'react';
import { Package, Plus, Truck, AlertTriangle, Trash2 } from 'lucide-react';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { Modal } from '../components/Modal';
import { formatDateTime, formatMoney } from '../utils/format';

interface ProductRow {
  id: number;
  barcode: string;
  sku: string;
  name: string;
  category: string;
  costPrice: number;
  salePrice: number;
  margin: number;
  stock: number;
  minStock: number;
  lowStock: boolean;
}

interface PurchaseRow {
  id: number;
  supplier_name: string;
  payment_method: string;
  total_cost: number;
  created_at: string;
  items: Array<{ name: string; quantity: number; unitCost: number }>;
}

export function InventoryPage() {
  const { user, gym } = useAuth();
  const { toast } = useTheme();
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [purchases, setPurchases] = useState<PurchaseRow[]>([]);
  const [showNewProd, setShowNewProd] = useState(false);
  const [showPurchase, setShowPurchase] = useState(false);

  const [pForm, setPForm] = useState({
    name: '',
    barcode: '',
    sku: '',
    category: 'Suplementos',
    costPrice: 10000,
    salePrice: 20000,
    stock: 10,
    minStock: 5,
  });

  const [buyForm, setBuyForm] = useState({
    supplierName: '',
    paymentMethod: 'Efectivo',
    productId: '',
    quantity: 10,
    unitCost: 0,
  });

  const load = useCallback(async () => {
    try {
      const [pRes, puRes] = await Promise.all([
        apiFetch<{ products: ProductRow[] }>('/api/pos/products'),
        apiFetch<{ purchases: PurchaseRow[] }>('/api/pos/purchases'),
      ]);
      setProducts(pRes.products);
      setPurchases(puRes.purchases);
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/pos/products', { method: 'POST', body: pForm });
      toast('Producto agregado al catálogo');
      setShowNewProd(false);
      setPForm({ name: '', barcode: '', sku: '', category: 'Suplementos', costPrice: 10000, salePrice: 20000, stock: 10, minStock: 5 });
      load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const handlePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!buyForm.productId) return;
    try {
      await apiFetch('/api/pos/purchases', {
        method: 'POST',
        body: {
          supplierName: buyForm.supplierName || 'Proveedor General',
          paymentMethod: buyForm.paymentMethod,
          items: [
            {
              productId: Number(buyForm.productId),
              quantity: Number(buyForm.quantity),
              unitCost: Number(buyForm.unitCost),
            },
          ],
        },
      });
      toast('Compra registrada: stock aumentado y egreso anotado en caja');
      setShowPurchase(false);
      load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm('¿Eliminar producto del catálogo?')) return;
    try {
      await apiFetch(`/api/pos/products/${id}`, { method: 'DELETE' });
      toast('Producto eliminado');
      load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const sym = gym?.currencySymbol || '$';
  const loc = gym?.locale || 'es-CO';
  const totalValue = products.reduce((a, p) => a + p.stock * p.salePrice, 0);
  const lowCount = products.filter((p) => p.lowStock).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold flex items-center gap-2">
            <Package className="w-6 h-6" style={{ color: gym?.primaryColor }} />
            Inventario y Compras a Proveedores
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Control de stock en tiempo real, alertas de reposición, costos, márgenes y entradas por compra.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => {
              const first = products[0];
              setBuyForm({
                supplierName: '',
                paymentMethod: 'Efectivo',
                productId: first ? String(first.id) : '',
                quantity: 12,
                unitCost: first ? first.costPrice : 0,
              });
              setShowPurchase(true);
            }}
            className="btn-secondary px-4 py-2.5 text-sm flex items-center gap-2 cursor-pointer"
          >
            <Truck className="w-4 h-4 text-sky-400" />
            Registrar Compra (Stock +)
          </button>
          <button onClick={() => setShowNewProd(true)} className="btn-primary px-4 py-2.5 text-sm flex items-center gap-2 cursor-pointer">
            <Plus className="w-4 h-4" />
            Nuevo Producto
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-3 gap-4">
        <div className="card p-4">
          <div className="text-xs text-[var(--text-muted)]">Productos Activos</div>
          <div className="font-display text-2xl font-bold mt-1">{products.length}</div>
        </div>
        <div className="card p-4">
          <div className="text-xs text-[var(--text-muted)]">Valor Venta Inventario</div>
          <div className="font-display text-2xl font-bold mt-1 text-emerald-400">
            {formatMoney(totalValue, sym, loc)}
          </div>
        </div>
        <div className="card p-4">
          <div className="text-xs text-[var(--text-muted)]">Alertas Stock Bajo</div>
          <div className="font-display text-2xl font-bold mt-1 text-amber-400">{lowCount}</div>
        </div>
      </div>

      {/* Products Table */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[var(--bg-surface-2)] text-[11px] uppercase text-[var(--text-secondary)]">
              <tr>
                <th className="text-left px-4 py-3">Producto / Código</th>
                <th className="text-left px-4 py-3">Categoría</th>
                <th className="text-right px-4 py-3">Costo</th>
                <th className="text-right px-4 py-3">Venta</th>
                <th className="text-right px-4 py-3">Margen</th>
                <th className="text-center px-4 py-3">Stock</th>
                <th className="text-right px-4 py-3">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)] text-xs">
              {products.map((p) => (
                <tr key={p.id} className="hover:bg-[var(--bg-surface-hover)]/40">
                  <td className="px-4 py-3">
                    <div className="font-bold">{p.name}</div>
                    <div className="text-[10px] font-mono text-[var(--text-muted)]">
                      {p.barcode || p.sku || 'Sin código'}
                    </div>
                  </td>
                  <td className="px-4 py-3">{p.category}</td>
                  <td className="px-4 py-3 text-right text-[var(--text-secondary)]">{formatMoney(p.costPrice, sym, loc)}</td>
                  <td className="px-4 py-3 text-right font-bold">{formatMoney(p.salePrice, sym, loc)}</td>
                  <td className="px-4 py-3 text-right text-emerald-400 font-semibold">+{formatMoney(p.margin, sym, loc)}</td>
                  <td className="px-4 py-3 text-center">
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-bold text-[11px] ${
                        p.lowStock ? 'bg-amber-500/20 text-amber-300' : 'bg-emerald-500/15 text-emerald-300'
                      }`}
                    >
                      {p.lowStock && <AlertTriangle className="w-3 h-3" />}
                      {p.stock} uds
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    {(user?.isSuperadmin || user?.permissions.can_delete) && (
                      <button onClick={() => handleDelete(p.id)} className="p-1.5 text-red-400 hover:bg-red-500/15 rounded-lg cursor-pointer">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Recent Purchases */}
      {purchases.length > 0 && (
        <div className="card p-5 space-y-2.5">
          <h3 className="font-display font-bold text-sm">Historial de Compras a Proveedores</h3>
          {purchases.map((pu) => (
            <div key={pu.id} className="p-3 rounded-xl bg-[var(--bg-surface-2)] flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <div className="font-bold">{pu.supplier_name}</div>
                <div className="text-[var(--text-muted)]">
                  {pu.items.map((i) => `${i.quantity}x ${i.name}`).join(', ')} · {formatDateTime(pu.created_at)}
                </div>
              </div>
              <span className="font-bold text-red-400">-{formatMoney(pu.total_cost, sym, loc)} ({pu.payment_method})</span>
            </div>
          ))}
        </div>
      )}

      {/* Modal New Product */}
      <Modal open={showNewProd} onClose={() => setShowNewProd(false)} title="Nuevo Producto">
        <form onSubmit={handleCreateProduct} className="space-y-3.5">
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold mb-1">Nombre *</label>
              <input required className="input-field" value={pForm.name} onChange={(e) => setPForm({ ...pForm, name: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Código de Barras</label>
              <input className="input-field font-mono" value={pForm.barcode} onChange={(e) => setPForm({ ...pForm, barcode: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Categoría</label>
              <select className="input-field" value={pForm.category} onChange={(e) => setPForm({ ...pForm, category: e.target.value })}>
                <option>Suplementos</option>
                <option>Bebidas</option>
                <option>Snacks</option>
                <option>Accesorios</option>
                <option>Indumentaria</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Precio Costo ({sym})</label>
              <input type="number" className="input-field" value={pForm.costPrice} onChange={(e) => setPForm({ ...pForm, costPrice: Number(e.target.value) })} />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Precio Venta ({sym})</label>
              <input type="number" className="input-field" value={pForm.salePrice} onChange={(e) => setPForm({ ...pForm, salePrice: Number(e.target.value) })} />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Stock Inicial</label>
              <input type="number" className="input-field" value={pForm.stock} onChange={(e) => setPForm({ ...pForm, stock: Number(e.target.value) })} />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Alerta Stock Mínimo</label>
              <input type="number" className="input-field" value={pForm.minStock} onChange={(e) => setPForm({ ...pForm, minStock: Number(e.target.value) })} />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowNewProd(false)} className="btn-secondary px-4 py-2 text-sm cursor-pointer">
              Cancelar
            </button>
            <button type="submit" className="btn-primary px-5 py-2 text-sm cursor-pointer">
              Guardar Producto
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Supplier Purchase */}
      <Modal open={showPurchase} onClose={() => setShowPurchase(false)} title="Registrar Compra a Proveedor" subtitle="Aumenta el inventario y registra el egreso automáticamente en caja.">
        <form onSubmit={handlePurchase} className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold mb-1">Producto</label>
            <select
              className="input-field"
              value={buyForm.productId}
              onChange={(e) => {
                const pr = products.find((x) => String(x.id) === e.target.value);
                setBuyForm({ ...buyForm, productId: e.target.value, unitCost: pr ? pr.costPrice : 0 });
              }}
            >
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} (Stock actual: {p.stock})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Cantidad Comprada</label>
              <input type="number" min={1} className="input-field" value={buyForm.quantity} onChange={(e) => setBuyForm({ ...buyForm, quantity: Number(e.target.value) })} />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Costo Unitario ({sym})</label>
              <input type="number" className="input-field" value={buyForm.unitCost} onChange={(e) => setBuyForm({ ...buyForm, unitCost: Number(e.target.value) })} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Proveedor</label>
              <input className="input-field" placeholder="Ej. Distribuidora Fit" value={buyForm.supplierName} onChange={(e) => setBuyForm({ ...buyForm, supplierName: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Pagado con</label>
              <select className="input-field" value={buyForm.paymentMethod} onChange={(e) => setBuyForm({ ...buyForm, paymentMethod: e.target.value })}>
                {(gym?.paymentMethods || ['Efectivo', 'Transferencia']).map((pm) => (
                  <option key={pm}>{pm}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="p-3 rounded-xl bg-[var(--bg-surface-2)] flex justify-between text-sm font-bold">
            <span>Total Compra (Egreso):</span>
            <span className="text-red-400">{formatMoney(buyForm.quantity * buyForm.unitCost, sym, loc)}</span>
          </div>
          <button type="submit" className="btn-primary w-full py-2.5 text-sm cursor-pointer">
            Confirmar Compra y Sumar Stock
          </button>
        </form>
      </Modal>
    </div>
  );
}
