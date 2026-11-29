import React from 'react';
import { createPortal } from 'react-dom';
import { Download, Printer } from 'lucide-react';
import { downloadInvoicePdf, formatCurrency, formatDateTime } from '../../lib/format';
import type { Sale, SaleItem, ShopSettings } from '../../types';
import { ImageWithFallback } from '../ui/ImageWithFallback';
import { Modal } from '../ui/Modal';

interface InvoicePreviewModalProps {
  sale: Sale | null;
  items: SaleItem[];
  settings: ShopSettings;
  onClose: () => void;
}

function InvoiceSheet({
  sale,
  items,
  settings,
  forPrint = false,
}: {
  sale: Sale;
  items: SaleItem[];
  settings: ShopSettings;
  forPrint?: boolean;
}) {
  const sym = settings.currencySymbol || '৳';
  const tz = settings.timezone || 'Asia/Dhaka';

  return (
    <div
      id={forPrint ? undefined : 'printable-invoice'}
      className={
        forPrint
          ? 'bg-white p-8 text-slate-900 space-y-6'
          : 'bg-white border border-slate-200 rounded-xl p-6 sm:p-8 text-slate-900 space-y-6'
      }
    >
      {/* Shop & Invoice Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-slate-200">
        <div className="flex items-start gap-3.5">
          <ImageWithFallback
            src={settings.logoUrl}
            alt={settings.shopName}
            className="w-12 h-12 rounded-lg object-cover border border-slate-200 shrink-0"
            fallbackClassName="w-12 h-12 rounded-lg bg-emerald-700 text-white flex items-center justify-center shrink-0"
          />
          <div>
            <h3 className="text-lg font-bold text-slate-900">{settings.shopName}</h3>
            {settings.shopAddress && (
              <p className="text-xs text-slate-600 mt-0.5">{settings.shopAddress}</p>
            )}
            <p className="text-xs text-slate-500 mt-0.5">
              {[settings.contactNumber, settings.email].filter(Boolean).join(' · ')}
            </p>
          </div>
        </div>

        <div className="sm:text-right">
          <p className="text-xs font-semibold text-emerald-700 tracking-wide">TAX INVOICE</p>
          <p className="text-base font-bold font-mono text-slate-900 mt-0.5">
            {sale.invoiceNumber}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {formatDateTime(sale.createdAt || sale.saleDate, tz)}
          </p>
        </div>
      </div>

      {/* Customer & Payment Meta */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
        <div>
          <p className="font-semibold text-slate-500 mb-1">Bill To</p>
          <p className="text-sm font-semibold text-slate-900">{sale.customerName}</p>
          <p className="text-slate-600 font-mono mt-0.5">
            {sale.customerPhone || 'Walk-in Customer'}
          </p>
        </div>
        <div className="sm:text-right">
          <p className="font-semibold text-slate-500 mb-1">Transaction Details</p>
          <p className="text-slate-800">
            Payment: <span className="font-medium">{sale.paymentMethod}</span> ({sale.paymentStatus})
          </p>
          <p className="text-slate-600 mt-0.5">Cashier: {sale.cashierName}</p>
        </div>
      </div>

      {/* Line Items */}
      <div className="border border-slate-200 rounded-lg overflow-hidden">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
              <th className="py-2.5 px-3">Item</th>
              <th className="py-2.5 px-3 text-right">Qty</th>
              <th className="py-2.5 px-3 text-right">Unit Price</th>
              <th className="py-2.5 px-3 text-right">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.map((item) => (
              <tr key={item.id}>
                <td className="py-2.5 px-3 font-medium text-slate-900">{item.productName}</td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                  {item.quantity}
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                  {formatCurrency(item.unitPrice, sym)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium text-slate-900">
                  {formatCurrency(item.lineTotal, sym)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Totals */}
      <div className="flex justify-end">
        <div className="w-full sm:w-64 space-y-2 text-xs">
          <div className="flex justify-between text-slate-600">
            <span>Subtotal</span>
            <span className="font-mono tabular-nums">{formatCurrency(sale.subtotal, sym)}</span>
          </div>
          <div className="flex justify-between text-slate-600">
            <span>Discount</span>
            <span className="font-mono tabular-nums">- {formatCurrency(sale.discount, sym)}</span>
          </div>
          <div className="flex justify-between text-slate-600">
            <span>
              {settings.taxLabel || 'Tax'} ({settings.taxRate || 0}%)
            </span>
            <span className="font-mono tabular-nums">{formatCurrency(sale.taxAmount, sym)}</span>
          </div>
          {sale.totalAmount - (sale.subtotal - sale.discount + sale.taxAmount) > 0.009 && (
            <div className="flex justify-between text-slate-600">
              <span>Delivery Fee</span>
              <span className="font-mono tabular-nums">
                {formatCurrency(
                  sale.totalAmount - (sale.subtotal - sale.discount + sale.taxAmount),
                  sym
                )}
              </span>
            </div>
          )}
          <div className="flex justify-between pt-2 border-t border-slate-200 text-sm font-bold text-slate-900">
            <span>Total Amount</span>
            <span className="font-mono tabular-nums">{formatCurrency(sale.totalAmount, sym)}</span>
          </div>
          <div className="flex justify-between text-emerald-700 font-medium">
            <span>Paid Amount</span>
            <span className="font-mono tabular-nums">{formatCurrency(sale.paidAmount, sym)}</span>
          </div>
          {sale.dueAmount > 0 && (
            <div className="flex justify-between text-red-600 font-medium">
              <span>Due Amount</span>
              <span className="font-mono tabular-nums">{formatCurrency(sale.dueAmount, sym)}</span>
            </div>
          )}
        </div>
      </div>

      {/* Footer */}
      {settings.invoiceFooter && (
        <div className="pt-4 border-t border-slate-100 text-center text-xs text-slate-500">
          {settings.invoiceFooter}
        </div>
      )}
    </div>
  );
}

export function InvoicePreviewModal({
  sale,
  items,
  settings,
  onClose,
}: InvoicePreviewModalProps) {
  if (!sale) return null;

  const tz = settings.timezone || 'Asia/Dhaka';

  return (
    <>
      <Modal
        open={Boolean(sale)}
        onClose={onClose}
        title={`Invoice ${sale.invoiceNumber}`}
        subtitle={`Issued ${formatDateTime(sale.createdAt || sale.saleDate, tz)}`}
        maxWidthClass="max-w-2xl"
      >
        <div className="space-y-5">
          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-end gap-2.5 no-print">
            <button
              type="button"
              onClick={() => downloadInvoicePdf(sale, items, settings)}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Download PDF
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              Print Invoice
            </button>
          </div>

          {/* Printable Invoice Surface */}
          <InvoiceSheet sale={sale} items={items} settings={settings} />
        </div>
      </Modal>
      {typeof document !== 'undefined' &&
        createPortal(
          <div id="print-portal-root" className="hidden print:block">
            <InvoiceSheet sale={sale} items={items} settings={settings} forPrint />
          </div>,
          document.body
        )}
    </>
  );
}
