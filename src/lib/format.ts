import { jsPDF } from 'jspdf';
import type { Order, OrderItem, Sale, SaleItem, ShopSettings } from '../types';

export const DEFAULT_TIMEZONE = 'Asia/Dhaka';

export function sanitizeImageUrl(raw: string | undefined | null): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/src/assets/') || trimmed.startsWith('/assets/')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Invalid URL
  }
  return '';
}

export function getDiscountedPrice(sellingPrice: number, discountPercent = 0): number {
  const safePrice = Number.isFinite(sellingPrice) ? Math.max(0, sellingPrice) : 0;
  const safePct = Number.isFinite(discountPercent)
    ? Math.min(90, Math.max(0, discountPercent))
    : 0;
  if (safePct <= 0) return Number(safePrice.toFixed(2));
  return Number((safePrice * (1 - safePct / 100)).toFixed(2));
}

export function formatCurrency(amount: number, symbol = '৳'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `${symbol} ${safe.toLocaleString('en-BD', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function getDateInTimezone(date: Date = new Date(), timeZone = DEFAULT_TIMEZONE): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function getMonthKey(dateStr: string): string {
  return dateStr.slice(0, 7); // YYYY-MM
}

export function toJsDate(ts: unknown): Date {
  if (!ts) return new Date();
  if (ts instanceof Date) return ts;
  if (typeof ts === 'object' && ts !== null && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
    return (ts as { toDate: () => Date }).toDate();
  }
  if (typeof ts === 'string' || typeof ts === 'number') {
    const parsed = new Date(ts);
    return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  }
  return new Date();
}

export function formatDateTime(ts: unknown, timeZone = DEFAULT_TIMEZONE): string {
  const date = toJsDate(ts);
  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

export function formatDateOnly(ts: unknown, timeZone = DEFAULT_TIMEZONE): string {
  const date = toJsDate(ts);
  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: 'short',
    day: '2-digit',
  }).format(date);
}

export function generateInvoiceNumber(timeZone = DEFAULT_TIMEZONE): string {
  const dateCompact = getDateInTimezone(new Date(), timeZone).replace(/-/g, '');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `INV-${dateCompact}-${rand}`;
}

export function generateOrderNumber(timeZone = DEFAULT_TIMEZONE): string {
  const dateCompact = getDateInTimezone(new Date(), timeZone).replace(/-/g, '');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `ORD-${dateCompact}-${rand}`;
}

export function generatePurchaseNumber(timeZone = DEFAULT_TIMEZONE): string {
  const dateCompact = getDateInTimezone(new Date(), timeZone).replace(/-/g, '');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `PO-${dateCompact}-${rand}`;
}

export function exportToCsv(filename: string, headers: string[], rows: (string | number)[][]): void {
  const escape = (val: string | number) => {
    const s = String(val ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const csvContent = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function downloadInvoicePdf(sale: Sale, items: SaleItem[], settings: ShopSettings): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const rawSym = settings.currencySymbol || 'BDT';
  const asciiSym = settings.currency === 'BDT' || /[^\x20-\x7E]/.test(rawSym)
    ? `${settings.currency || 'BDT'} `
    : `${rawSym} `;
  const money = (v: number) => `${asciiSym}${(Number.isFinite(v) ? v : 0).toFixed(2)}`;

  let y = 48;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(15, 23, 42);
  doc.text(settings.shopName || 'Freshly Smart Groceries', 44, y);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(8, 122, 69);
  doc.text(sale.orderType === 'online' ? 'ONLINE ORDER INVOICE' : 'TAX INVOICE', 550, y, { align: 'right' });

  y += 18;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  if (settings.shopAddress) {
    const addrLines = doc.splitTextToSize(settings.shopAddress, 340) as string[];
    doc.text(addrLines, 44, y);
    y += addrLines.length * 13;
  }
  if (settings.contactNumber || settings.email) {
    doc.text([settings.contactNumber, settings.email].filter(Boolean).join('  |  '), 44, y);
    y += 14;
  }

  y += 8;
  doc.setDrawColor(226, 232, 240);
  doc.line(44, y, 550, y);
  y += 20;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`Invoice No: ${sale.invoiceNumber}`, 44, y);
  doc.text(`Bill To: ${sale.customerName}`, 320, y);
  y += 15;

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text(`Date: ${formatDateTime(sale.createdAt || sale.saleDate, settings.timezone)}`, 44, y);
  doc.text(`Phone: ${sale.customerPhone || 'Walk-in Customer'}`, 320, y);
  y += 15;
  doc.text(`Staff: ${sale.cashierName}`, 44, y);
  doc.text(`Payment: ${sale.paymentMethod} (${sale.paymentStatus})`, 320, y);
  y += 24;

  doc.setFillColor(248, 250, 252);
  doc.rect(44, y - 14, 506, 22, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(51, 65, 85);
  doc.text('Item', 52, y);
  doc.text('Qty', 310, y, { align: 'right' });
  doc.text('Unit Price', 415, y, { align: 'right' });
  doc.text('Total', 542, y, { align: 'right' });
  y += 18;

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  for (const item of items) {
    if (y > 740) {
      doc.addPage();
      y = 48;
    }
    const name = item.productName.length > 42 ? `${item.productName.slice(0, 39)}...` : item.productName;
    doc.text(name, 52, y);
    doc.text(String(item.quantity), 310, y, { align: 'right' });
    doc.text(money(item.unitPrice), 415, y, { align: 'right' });
    doc.text(money(item.lineTotal), 542, y, { align: 'right' });
    y += 18;
  }

  y += 8;
  doc.setDrawColor(226, 232, 240);
  doc.line(320, y, 550, y);
  y += 18;

  const extraCharge = Math.max(
    0,
    Number((sale.totalAmount - (sale.subtotal - sale.discount + sale.taxAmount)).toFixed(2))
  );

  const summaryRows: [string, string, boolean?][] = [
    ['Subtotal', money(sale.subtotal)],
    ['Discount', `- ${money(sale.discount)}`],
    [`${settings.taxLabel || 'Tax'} (${settings.taxRate || 0}%)`, money(sale.taxAmount)],
  ];
  if (extraCharge > 0.009) {
    summaryRows.push(['Delivery Fee', money(extraCharge)]);
  }
  summaryRows.push(
    ['Total Amount', money(sale.totalAmount), true],
    ['Paid Amount', money(sale.paidAmount)],
    ['Due Amount', money(sale.dueAmount)]
  );

  for (const [label, value, bold] of summaryRows) {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(bold ? 10.5 : 9.5);
    doc.setTextColor(bold ? 15 : 71, bold ? 23 : 85, bold ? 42 : 105);
    doc.text(label, 350, y);
    doc.text(value, 542, y, { align: 'right' });
    y += bold ? 18 : 15;
  }

  if (settings.invoiceFooter) {
    y += 24;
    if (y > 760) {
      doc.addPage();
      y = 48;
    }
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    const footerLines = doc.splitTextToSize(settings.invoiceFooter, 480) as string[];
    doc.text(footerLines, 297, y, { align: 'center' });
  }

  doc.save(`${sale.invoiceNumber}.pdf`);
}

export function downloadOrderInvoicePdf(
  order: Order,
  items: OrderItem[],
  settings: ShopSettings
): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const rawSym = settings.currencySymbol || 'BDT';
  const asciiSym = settings.currency === 'BDT' || /[^\x20-\x7E]/.test(rawSym)
    ? `${settings.currency || 'BDT'} `
    : `${rawSym} `;
  const money = (v: number) => `${asciiSym}${(Number.isFinite(v) ? v : 0).toFixed(2)}`;

  let y = 48;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(15, 23, 42);
  doc.text(settings.shopName || 'Freshly Smart Groceries', 44, y);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(8, 122, 69);
  doc.text('ORDER RECEIPT', 550, y, { align: 'right' });

  y += 18;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  if (settings.shopAddress) {
    const addrLines = doc.splitTextToSize(settings.shopAddress, 340) as string[];
    doc.text(addrLines, 44, y);
    y += addrLines.length * 13;
  }
  if (settings.contactNumber || settings.email) {
    doc.text([settings.contactNumber, settings.email].filter(Boolean).join('  |  '), 44, y);
    y += 14;
  }

  y += 8;
  doc.setDrawColor(226, 232, 240);
  doc.line(44, y, 550, y);
  y += 20;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`Order No: ${order.orderNumber}`, 44, y);
  doc.text(`Deliver To: ${order.customerName}`, 300, y);
  y += 15;

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text(`Date: ${formatDateTime(order.createdAt, settings.timezone)}`, 44, y);
  doc.text(`Phone: ${order.customerPhone}`, 300, y);
  y += 15;
  doc.text(`Status: ${order.status}`, 44, y);
  doc.text(`Payment: ${order.paymentMethod} (${order.paymentStatus})`, 300, y);
  y += 15;
  const deliveryLines = doc.splitTextToSize(`Address: ${order.deliveryAddress}`, 250) as string[];
  doc.text(deliveryLines, 300, y);
  y += Math.max(15, deliveryLines.length * 13) + 10;

  doc.setFillColor(248, 250, 252);
  doc.rect(44, y - 14, 506, 22, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(51, 65, 85);
  doc.text('Item', 52, y);
  doc.text('Qty', 310, y, { align: 'right' });
  doc.text('Price', 415, y, { align: 'right' });
  doc.text('Total', 542, y, { align: 'right' });
  y += 18;

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  for (const item of items) {
    if (y > 740) {
      doc.addPage();
      y = 48;
    }
    const name = item.productName.length > 42 ? `${item.productName.slice(0, 39)}...` : item.productName;
    doc.text(name, 52, y);
    doc.text(`${item.quantity} ${item.unit}`, 310, y, { align: 'right' });
    doc.text(money(item.sellingPrice), 415, y, { align: 'right' });
    doc.text(money(item.lineTotal), 542, y, { align: 'right' });
    y += 18;
  }

  y += 8;
  doc.setDrawColor(226, 232, 240);
  doc.line(320, y, 550, y);
  y += 18;

  const summaryRows: [string, string, boolean?][] = [
    ['Subtotal', money(order.subtotal)],
    ['Product Discounts', `- ${money(order.discount)}`],
    [`${settings.taxLabel || 'VAT'} (${settings.taxRate || 0}%)`, money(order.taxAmount)],
    ['Delivery Fee', order.deliveryFee <= 0 ? 'FREE' : money(order.deliveryFee)],
    ['Total Payable', money(order.totalAmount), true],
  ];

  for (const [label, value, bold] of summaryRows) {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(bold ? 10.5 : 9.5);
    doc.setTextColor(bold ? 15 : 71, bold ? 23 : 85, bold ? 42 : 105);
    doc.text(label, 350, y);
    doc.text(value, 542, y, { align: 'right' });
    y += bold ? 18 : 15;
  }

  if (settings.invoiceFooter) {
    y += 24;
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    const footerLines = doc.splitTextToSize(settings.invoiceFooter, 480) as string[];
    doc.text(footerLines, 297, y, { align: 'center' });
  }

  doc.save(`${order.orderNumber}.pdf`);
}
