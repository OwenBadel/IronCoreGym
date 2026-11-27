import { Printer, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { formatDateTime, formatMoney } from '../utils/format';
import type { ReceiptData } from '../types';

export function ThermalReceiptModal({
  receipt,
  onClose,
}: {
  receipt: ReceiptData | null;
  onClose: () => void;
}) {
  const { gym } = useAuth();
  if (!receipt || !gym) return null;

  const sym = gym.currencySymbol || '$';
  const loc = gym.locale || 'es-CO';

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-2xl overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border-subtle)]">
          <span className="font-bold text-sm">Comprobante Térmico 58/80mm</span>
          <button onClick={onClose} className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Printable Ticket Area */}
        <div className="p-4 max-h-[68vh] overflow-y-auto bg-neutral-900/40">
          <div
            id="thermal-receipt-print"
            className="mx-auto bg-white text-black p-4 rounded-lg shadow font-mono text-xs leading-relaxed max-w-[290px]"
          >
            <div className="text-center border-b border-dashed border-neutral-400 pb-2 mb-2">
              {gym.logoUrl && (
                <img
                  src={gym.logoUrl}
                  alt={gym.name}
                  className="h-10 mx-auto mb-1 object-contain"
                />
              )}
              <div className="font-bold text-sm uppercase">{gym.name}</div>
              {gym.nitTaxId && <div>NIT/ID: {gym.nitTaxId}</div>}
              {gym.address && <div>{gym.address}</div>}
              {gym.phone && <div>Tel: {gym.phone}</div>}
              {gym.receiptHeader && <div className="mt-1 italic text-[11px]">{gym.receiptHeader}</div>}
            </div>

            <div className="text-[11px] mb-2 space-y-0.5">
              <div className="flex justify-between">
                <span>Ticket:</span>
                <span className="font-bold">{receipt.receipt_number}</span>
              </div>
              <div className="flex justify-between">
                <span>Fecha:</span>
                <span>{formatDateTime(receipt.created_at)}</span>
              </div>
              <div className="flex justify-between">
                <span>Cliente:</span>
                <span className="font-semibold truncate max-w-[165px]">{receipt.customer_name}</span>
              </div>
            </div>

            <div className="border-y border-dashed border-neutral-400 py-2 mb-2 space-y-1">
              <div className="flex justify-between font-bold text-[11px]">
                <span>DESCRIPCIÓN</span>
                <span>TOTAL</span>
              </div>
              {(receipt.items || []).map((it, i) => (
                <div key={i} className="flex justify-between gap-2 text-[11px]">
                  <span className="flex-1">
                    {it.quantity}x {it.description}
                  </span>
                  <span className="font-semibold">{formatMoney(it.total_price, sym, loc)}</span>
                </div>
              ))}
            </div>

            <div className="space-y-0.5 text-[11px] mb-2">
              <div className="flex justify-between">
                <span>Subtotal:</span>
                <span>{formatMoney(receipt.subtotal, sym, loc)}</span>
              </div>
              {Number(receipt.discount_amount || 0) > 0 && (
                <div className="flex justify-between">
                  <span>Descuento:</span>
                  <span>-{formatMoney(receipt.discount_amount, sym, loc)}</span>
                </div>
              )}
              {Number(receipt.tax_amount || 0) > 0 && (
                <div className="flex justify-between">
                  <span>Impuesto:</span>
                  <span>{formatMoney(receipt.tax_amount, sym, loc)}</span>
                </div>
              )}
              <div className="flex justify-between font-bold text-sm pt-1 border-t border-neutral-300">
                <span>TOTAL:</span>
                <span>{formatMoney(receipt.total, sym, loc)}</span>
              </div>
              <div className="flex justify-between">
                <span>Pagado:</span>
                <span>{formatMoney(receipt.amount_paid, sym, loc)}</span>
              </div>
              {Number(receipt.balance_due || 0) > 0 && (
                <div className="flex justify-between font-bold">
                  <span>SALDO PENDIENTE:</span>
                  <span>{formatMoney(receipt.balance_due, sym, loc)}</span>
                </div>
              )}
            </div>

            {receipt.paymentMethods?.length > 0 && (
              <div className="border-t border-dashed border-neutral-400 pt-1.5 mb-2 text-[11px]">
                <div className="font-bold">Método(s) de pago:</div>
                {receipt.paymentMethods.map((pm, idx) => (
                  <div key={idx} className="flex justify-between">
                    <span>• {pm.method}</span>
                    <span>{formatMoney(pm.amount, sym, loc)}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="text-center border-t border-dashed border-neutral-400 pt-2 text-[10px] text-neutral-700">
              {gym.receiptFooter}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 p-4 border-t border-[var(--border-subtle)]">
          <button
            onClick={() => window.print()}
            className="btn-primary flex-1 py-2.5 flex items-center justify-center gap-2 text-sm cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            Imprimir Ticket
          </button>
          <button onClick={onClose} className="btn-secondary px-4 py-2.5 text-sm cursor-pointer">
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}
