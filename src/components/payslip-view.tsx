

'use client';

import React, { useMemo } from 'react';
import { format, parseISO } from 'date-fns';
import { Building2 } from 'lucide-react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Separator } from './ui/separator';
import { useCollection } from '@/lib/firestore';
import { getInvoiceGrandTotal, getPurchaseOrderGrandTotal } from '@/lib/invoice-totals';
import type { InventoryItem } from '@/lib/data';
import NextImage from 'next/image';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { Badge } from './ui/badge';
import { cn } from '@/lib/utils';

const formatTotalWorkTime = (hours: number) => {
    if (hours <= 0) return '0h 0m';
    const totalMinutes = hours * 60;
    const h = Math.floor(totalMinutes / 60);
    const m = Math.round(totalMinutes % 60);
    return `${h}h ${m}m`;
};

const getInvoiceStatusBadgeVariant = (status: string) => {
    switch (status?.toLowerCase()) {
        case "paid":
            return "bg-green-100 text-green-800 border-green-200";
        case "sent":
            return "bg-info/10 text-info border-info/25";
        case "overdue":
            return "bg-red-100 text-red-800 border-red-200";
        case "draft":
            return "bg-muted text-foreground/80 border-border";
        default:
            return "secondary";
    }
};

interface PayslipViewProps {
    payslip: any;
    employee: any;
    leaveTypes: any[];
    payslipSettings: any;
    systemSettings: any;
    isPurchaseOrder?: boolean;
}

export const PayslipView = React.forwardRef<HTMLDivElement, PayslipViewProps>(
    ({ payslip, employee, leaveTypes, payslipSettings, systemSettings, isPurchaseOrder = false }, ref) => {
        const { data: inventory } = useCollection<InventoryItem>('inventory');
        
        const isInvoice = useMemo(() => !!payslip?.customerName && !isPurchaseOrder, [payslip, isPurchaseOrder]);

        const discountAmount = useMemo(() => {
            if (!payslip || !isInvoice || !payslip.discountValue || payslip.discountValue === 0) return 0;
            if (payslip.discountType === 'Fixed') {
                return payslip.discountValue;
            }
            if (payslip.discountType === 'Percentage') {
                const subtotal = (payslip.vatableSales || 0) + (payslip.vatExemptSales || 0) + (payslip.zeroRatedSales || 0);
                return subtotal * (payslip.discountValue / 100);
            }
            return 0;
        }, [isInvoice, payslip]);

        if (!payslip) return null;

        const printColor = payslipSettings?.accentColor || 'hsl(221, 88%, 34%)';
        const documentLogo = systemSettings?.invoiceLogo || systemSettings?.companyLogo || '/ymplogo.png';

        // Adapt for both Payslip and Invoice
        const invoiceItems = payslip.items || payslip.salesOrder?.items || [];
        const invoiceNotes = payslip.notes || payslip.salesOrder?.notes || payslipSettings.defaultNotes;

        const totalAmountDue = isInvoice
            ? getInvoiceGrandTotal(payslip)
            : isPurchaseOrder
                ? getPurchaseOrderGrandTotal(payslip)
                : (payslip.netPay || 0);

        const billToLabel = isPurchaseOrder ? 'SUPPLIER:' : 'BILL TO:';
        const billToName = isPurchaseOrder ? payslip.vendorName : (isInvoice ? payslip.customerName : payslip.employeeName);
        const documentTitle = isPurchaseOrder ? 'Purchase Order' : (isInvoice ? 'Sales Invoice' : 'Payslip');
        const documentDateLabel = isPurchaseOrder ? 'Order Date:' : 'Date:';
        const documentDueDateLabel = isPurchaseOrder ? 'Expected Delivery:' : 'Due Date:';

        return (
            <div ref={ref} id="printable-content" className="p-8 bg-white text-black font-body text-xs flex flex-col min-h-[1000px]" style={{ '--print-color': printColor } as React.CSSProperties}>
                <header className="flex justify-between items-start pb-4 border-b-2" style={{ borderColor: 'var(--print-color)' }}>
                    <div className="flex-1 flex gap-4 items-start">
                        {documentLogo ? (
                            <NextImage 
                                src={documentLogo}
                                alt="Company Logo" 
                                width={120} 
                                height={80} 
                                className="h-20 w-auto mt-1 object-contain" 
                                unoptimized
                            />
                        ) : (
                            <div className="h-20 w-20 bg-muted flex items-center justify-center text-muted-foreground text-sm">Logo</div>
                        )}
                        <div className="text-xs">
                            <p className="font-bold text-lg" style={{ color: 'var(--print-color)', lineHeight: '20px' }}>{systemSettings?.invoiceHeaderName || 'YAMASHITA MOLD PHILIPPINES CORPORATION'}</p>
                            <p>{systemSettings?.companyAddress || 'Lot 8, Block 1, Daichi Industrail Park-SEZ, Brgy. Maguyam, Silang, Cavite Philippines'}</p>
                            <p>TIN: {systemSettings?.companyTin || '005-231-131-00000'}</p>
                            <p className="whitespace-nowrap">Phone:&nbsp;{systemSettings?.companyPhone || '(046) 972-1848; 430-0057; 430-0058; (02) 886-4463'}</p>
                            <p>Website: {systemSettings?.companyWebsite || 'www.yamashitamold.ph'}</p>
                        </div>
                    </div>
                    <div className="text-right flex-1">
                        <h1 className="font-bold uppercase mb-2" style={{ color: 'var(--print-color)', fontSize: '23px', lineHeight: '26px' }}>
                            {documentTitle}
                        </h1>
                        <div className="space-y-1 text-xs">
                            {!isInvoice && !isPurchaseOrder && <p><span className="font-semibold text-muted-foreground">Run ID:</span> {payslip?.runId || 'N/A'}</p>}
                            {!isInvoice && !isPurchaseOrder && <p><span className="font-semibold text-muted-foreground">Period:</span> {payslip?.runPeriod || 'N/A'}</p>}
                            {isInvoice && <p><span className="font-semibold text-muted-foreground">Invoice ID:</span> {payslip.id}</p>}
                            <p><span className="font-semibold text-muted-foreground">{documentDateLabel}</span> {format(parseISO(payslip.orderDate || payslip.date || payslip.runDate || '2025-08-06'), "MMM dd, yyyy")}</p>
                            {payslipSettings?.showDueDate && (payslip.deliveryDate || payslip.dueDate || isInvoice || isPurchaseOrder) && <p><span className="font-semibold text-muted-foreground">{documentDueDateLabel}</span> {format(parseISO(payslip.deliveryDate || payslip.dueDate || payslip.runDate || '2025-09-05'), "MMM dd, yyyy")}</p>}
                            {isInvoice && (payslip.salesOrder?.customerPoNumber || 'YMP-10089532') && <p><span className="font-semibold text-muted-foreground">P.O. No:</span> {payslip.salesOrder?.customerPoNumber || 'YMP-10089532'}</p>}
                        </div>
                    </div>
                </header>

                <div className="mt-4 mb-4 grid grid-cols-2">
                    <div>
                        <p className="font-bold uppercase text-black text-base">{billToLabel}</p>
                        <p className="font-bold text-base" style={{ color: 'var(--print-color)' }}>{billToName}</p>
                        {isInvoice || isPurchaseOrder ? (
                            <>
                                <p>{employee?.billingAddress?.address}</p>
                                {employee?.contactName && <p>Attn: {employee.contactName}</p>}
                                {employee?.taxNumber && <p>TIN: {employee.taxNumber}</p>}
                                {employee?.phone && <p>Phone: {employee.phone}</p>}
                            </>
                        ) : (
                            <>
                                <p className="text-muted-foreground">{payslip?.employeeEmail}</p>
                                <p className="text-muted-foreground">
                                    Emp. No.: {(payslip?.empNo || employee?.empNo || '').trim() || '—'}
                                </p>
                            </>
                        )}
                    </div>
                    {!isInvoice && !isPurchaseOrder && employee && (
                        <div>
                            <p className="font-bold uppercase text-black text-base">EMPLOYMENT DETAILS:</p>
                            <p><span className="font-semibold text-muted-foreground">Section:</span> {employee.department}</p>
                            <p><span className="font-semibold text-muted-foreground">Position:</span> {employee.designation}</p>
                            <p><span className="font-semibold text-muted-foreground">Date Hired:</span> {format(parseISO(employee.dateOfJoining), "MMM dd, yyyy")}</p>
                            <p><span className="font-semibold text-muted-foreground">Cutoff:</span> {payslip.cutoff || 'N/A'}</p>
                        </div>
                    )}
                    {isInvoice && (
                        <div className="text-right">
                            <p className="font-bold uppercase text-black text-base">Payment Status</p>
                            <Badge className={cn('text-lg mt-1', getInvoiceStatusBadgeVariant(payslip.status))}>{payslip.status}</Badge>
                        </div>
                    )}
                </div>

                <div className="flex-grow">
                    {isInvoice || isPurchaseOrder ? (
                        <>
                            <div className="relative">
                                <Table className="mt-4">
                                    <TableHeader>
                                        <TableRow style={{ backgroundColor: 'var(--print-color)' }} className="text-white">
                                            <TableHead className="text-white">Description</TableHead>
                                            <TableHead className="text-right text-white">Qty</TableHead>
                                            <TableHead className="text-right text-white">Unit Price</TableHead>
                                            <TableHead className="text-right text-white">Total</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {invoiceItems.map((item: any, index: number) => {
                                            return (
                                                <TableRow key={index}>
                                                    <TableCell>
                                                        <div className="font-semibold">{item.description || item.name}</div>
                                                    </TableCell>
                                                    <TableCell className="text-right">{item.quantity}</TableCell>
                                                    <TableCell className="text-right">₱{item.unitPrice.toLocaleString('en-US', { minimumFractionDigits: 2 })}</TableCell>
                                                    <TableCell className="text-right">₱{(item.quantity * item.unitPrice).toLocaleString('en-US', { minimumFractionDigits: 2 })}</TableCell>
                                                </TableRow>
                                            )
                                        })}
                                    </TableBody>
                                </Table>
                            </div>
                        </>
                    ) : (
                        <section className="mt-6 grid grid-cols-2 gap-8">
                            <div>
                                <h3 className="font-bold border-b-2 pb-1 mb-2" style={{ borderColor: 'var(--print-color)' }}>Earnings</h3>
                                <div className="space-y-1 text-sm">
                                    <div className="flex justify-between"><span>Basic Pay:</span> <span>₱{payslip?.basePay.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span></div>
                                    {payslip?.allowances.map((a: any, i: number) => (
                                        <div key={`allowance-${i}`} className="flex justify-between"><span>{a.name}:</span> <span>₱{a.amount.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span></div>
                                    ))}
                                    <div className="flex justify-between"><span>Overtime Pay:</span> <span>₱{payslip?.overtimePay.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span></div>

                                    {/* Manual Adjustments */}
                                    {payslip?.rgotPay > 0 && <div className="flex justify-between"><span>Regular OT (RGOT):</span> <span>₱{payslip.rgotPay.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span></div>}
                                    {payslip?.rdotPay > 0 && <div className="flex justify-between"><span>Rest Day OT (RDOT):</span> <span>₱{payslip.rdotPay.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span></div>}
                                    {payslip?.rdnotPay > 0 && <div className="flex justify-between"><span>Rest Day Night OT (RDNOT):</span> <span>₱{payslip.rdnotPay.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span></div>}
                                    {payslip?.hdotPay > 0 && <div className="flex justify-between"><span>Holiday OT (HDOT):</span> <span>₱{payslip.hdotPay.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span></div>}

                                    <div className="flex justify-between"><span>Night Differential:</span> <span>₱{payslip?.nightDifferential.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span></div>
                                    <div className="flex justify-between"><span>Holiday Pay:</span> <span>₱{payslip?.holidayPay.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span></div>
                                    <Separator className="my-2" />
                                    <div className="flex justify-between font-bold"><span>Gross Pay:</span> <span>₱{payslip?.grossPay.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span></div>
                                </div>
                            </div>
                            <div>
                                <h3 className="font-bold border-b-2 pb-1 mb-2" style={{ borderColor: 'var(--print-color)' }}>Deductions</h3>
                                <div className="space-y-1 text-sm">
                                    <div className="flex justify-between"><span>Withholding Tax:</span> <span>- ₱{payslip?.withholdingTax.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span></div>
                                    <div className="flex justify-between"><span>SSS Contribution:</span> <span>- ₱{payslip?.sssContribution.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span></div>
                                    <div className="flex justify-between"><span>PhilHealth:</span> <span>- ₱{payslip?.philhealthContribution.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span></div>
                                    <div className="flex justify-between"><span>Pag-IBIG:</span> <span>- ₱{payslip?.pagibigContribution.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span></div>
                                    <div className="flex justify-between"><span>Tardiness/Undertime:</span> <span>- ₱{(payslip?.lateDeductions + payslip?.earlyLeavingDeductions).toLocaleString('en-US', { minimumFractionDigits: 2 })}</span></div>
                                    <div className="flex justify-between"><span>Absences ({payslip?.daysAbsent || 0}d):</span> <span>- ₱{(payslip?.absenceDeductions || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
                                    {payslip?.otherDeductions.map((d: any, i: number) => (
                                        <div key={`deduction-${i}`} className="flex justify-between"><span>{d.name}:</span> <span>- ₱{d.amount.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span></div>
                                    ))}
                                    {payslip?.loanPayments.map((l: any, i: number) => (
                                        <div key={`loan-${i}`} className="flex justify-between"><span>{l.name}:</span> <span>- ₱{l.amount.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span></div>
                                    ))}
                                    <Separator className="my-2" />
                                    <div className="flex justify-between font-bold"><span>Total Deductions:</span> <span>- ₱{payslip?.totalDeductions.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span></div>
                                </div>
                            </div>
                        </section>
                    )}
                </div>

                {isInvoice || isPurchaseOrder ? (
                    <div className="grid grid-cols-2 mt-auto pt-8 items-end">
                        <div className="pr-8">
                            {payslipSettings?.showNotes && invoiceNotes && (
                                <div>
                                    <h4 className="font-bold">Notes:</h4>
                                    <p className="text-[12px] leading-[16px] text-muted-foreground whitespace-pre-wrap">{invoiceNotes}</p>
                                </div>
                            )}
                        </div>
                        <div className="space-y-2">
                            {payslipSettings?.showVatBreakdown && (
                                <>
                                    <div className="flex justify-between text-xs"><span className="text-muted-foreground">Vatable Sales:</span><span>₱{(payslip.vatableSales || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}</span></div>
                                    <div className="flex justify-between text-xs"><span className="text-muted-foreground">VAT-Exempt Sales:</span><span>₱{(payslip.vatExemptSales || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}</span></div>
                                    <div className="flex justify-between text-xs"><span className="text-muted-foreground">Zero-Rated Sales:</span><span>₱{(payslip.zeroRatedSales || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}</span></div>
                                    <div className="flex justify-between font-semibold"><span >Total Sales:</span><span>₱{(payslip.totalAmount).toLocaleString('en-US', { minimumFractionDigits: 2 })}</span></div>
                                </>
                            )}
                            <div className="flex justify-between"><span>Subtotal:</span><span>₱{payslip?.totalAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span></div>
                            {discountAmount > 0 && <div className="flex justify-between"><span className="text-muted-foreground">Discount:</span><span>- ₱{discountAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span></div>}
                            {payslipSettings?.showVatBreakdown && <div className="flex justify-between"><span>VAT (12%):</span><span>₱{payslip?.vat.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span></div>}
                            <Separator />
                            <div className="flex justify-between font-bold text-base"><span >Total:</span><span style={{ color: 'var(--print-color)' }}>₱{(totalAmountDue || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}</span></div>
                        </div>
                    </div>
                ) : (
                    <section className="mt-8">
                        <Separator className="my-4" />
                        <div className="flex justify-between items-center text-xl font-bold">
                            <span>Net Pay</span>
                            <span style={{ color: 'var(--print-color)' }}>₱{payslip?.netPay.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span>
                        </div>
                    </section>
                )}

                <footer className='mt-auto pt-8 text-xs'>
                    <div className="grid grid-cols-3 gap-4 text-center">
                        <div className="flex flex-col items-center">
                            <div className="h-12">
                                {payslipSettings.preparedByName && payslipSettings.preparedBySignature && <NextImage src={payslipSettings.preparedBySignature} alt="Signature" width={120} height={48} className="object-contain" />}
                            </div>
                            <div className="border-t w-full pt-1">
                                <p className="font-semibold">{payslipSettings.preparedByName || ''}</p>
                                <p className="text-muted-foreground">{payslipSettings.preparedByLabel}</p>
                            </div>
                        </div>
                        <div className="flex flex-col items-center">
                            <div className="h-12"></div>
                            <div className="border-t w-full pt-1">
                                <p className="font-semibold">{payslipSettings.receivedByName || ''}</p>
                                <p className="text-muted-foreground">{payslipSettings.receivedByLabel}</p>
                            </div>
                        </div>
                        <div className="flex flex-col items-center">
                            <div className="h-12"></div>
                            <div className="border-t w-full pt-1">
                                <p className="font-semibold">{payslipSettings.verifiedByName || ''}</p>
                                <p className="text-muted-foreground">{payslipSettings.verifiedByLabel}</p>
                            </div>
                        </div>
                    </div>
                    {payslipSettings?.showNotes && payslipSettings?.footerMessage && (
                        <p className="mt-8 pt-4 border-t text-center text-muted-foreground">{payslipSettings.footerMessage}</p>
                    )}
                </footer>
            </div>
        );
    }
);

PayslipView.displayName = 'PayslipView';
