/**
 * Invoice totals are stored in two historical shapes:
 * - older invoices store the pre-discount subtotal in `totalAmount` and VAT in `vat`
 * - newer invoices also persist the final `grandTotal`
 *
 * Always use these helpers instead of adding `totalAmount + vat` directly so a
 * discount cannot be silently dropped from receivables, reports, or payments.
 */
export interface InvoiceAmountFields {
  totalAmount?: number | null;
  vat?: number | null;
  grandTotal?: number | null;
  discountAmount?: number | null;
  discountType?: 'Fixed' | 'Percentage' | string | null;
  discountValue?: number | null;
  vatableSales?: number | null;
  vatExemptSales?: number | null;
  zeroRatedSales?: number | null;
}

export function getInvoiceDiscountedSubtotal(invoice: InvoiceAmountFields): number {
  const subtotal = Number(invoice.totalAmount) || 0;
  const storedDiscount = Number(invoice.discountAmount) || 0;
  if (storedDiscount > 0) return Math.max(0, subtotal - storedDiscount);

  const discountValue = Number(invoice.discountValue) || 0;
  if (discountValue <= 0) return subtotal;

  const discountBase =
    (Number(invoice.vatableSales) || 0) +
    (Number(invoice.vatExemptSales) || 0) +
    (Number(invoice.zeroRatedSales) || 0) || subtotal;
  const discount = invoice.discountType === 'Percentage'
    ? discountBase * (discountValue / 100)
    : discountValue;

  return Math.max(0, subtotal - discount);
}

export function getInvoiceGrandTotal(invoice: InvoiceAmountFields | null | undefined): number {
  if (!invoice) return 0;
  if (typeof invoice.grandTotal === 'number' && Number.isFinite(invoice.grandTotal)) {
    return invoice.grandTotal;
  }
  return getInvoiceDiscountedSubtotal(invoice) + (Number(invoice.vat) || 0);
}

/**
 * Purchase orders have always stored the final payable amount in
 * `totalAmount`; newer documents also persist `grandTotal`.
 */
export function getPurchaseOrderGrandTotal(order: { totalAmount?: number | null; grandTotal?: number | null } | null | undefined): number {
  if (!order) return 0;
  if (typeof order.grandTotal === 'number' && Number.isFinite(order.grandTotal)) {
    return order.grandTotal;
  }
  return Number(order.totalAmount) || 0;
}