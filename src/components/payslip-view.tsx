'use client';

import React, { useMemo } from 'react';
import { format, isValid, parseISO } from 'date-fns';
import {
    AlertTriangle,
    BadgeCheck,
    Banknote,
    Briefcase,
    Building2,
    Calendar,
    CalendarCheck,
    CalendarDays,
    CalendarHeart,
    CalendarX,
    CheckCircle2,
    Clock,
    Coins,
    CreditCard,
    FileCheck2,
    Globe,
    HandCoins,
    Hash,
    HeartPulse,
    Home,
    Landmark,
    LogOut,
    Mail,
    MapPin,
    MinusCircle,
    Moon,
    Phone,
    PlusCircle,
    Receipt,
    Shield,
    ShieldCheck,
    Sparkles,
    Sun,
    Timer,
    TrendingDown,
    TrendingUp,
    User,
    Wallet,
    Zap,
} from 'lucide-react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Separator } from './ui/separator';
import { useCollection } from '@/lib/firestore';
import { getInvoiceGrandTotal, getPurchaseOrderGrandTotal } from '@/lib/invoice-totals';
import { formatMinutes } from '@/lib/attendance-logic';
import { resolvePayslipSettings } from '@/lib/salary-rates';
import type { InventoryItem } from '@/lib/data';
import { holidayTypeShortLabel } from '@/lib/holidayData';
import NextImage from 'next/image';
import { Badge } from './ui/badge';
import { cn } from '@/lib/utils';

const formatTotalWorkTime = (hours: number) => {
    if (!Number.isFinite(hours) || hours <= 0) return '0h 0m';
    const totalMinutes = Math.round(hours * 60);
    const h = Math.floor(totalMinutes / 60);
    const m = totalMinutes % 60;
    return `${h}h ${m}m`;
};

const formatMoney = (value: unknown): string => {
    const num = Number(value);
    const safe = Number.isFinite(num) ? num : 0;
    return safe.toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    });
};

const formatDateSafe = (value?: string | null, pattern = 'MMM dd, yyyy'): string => {
    if (!value) return '—';
    const parsedIso = parseISO(String(value));
    if (isValid(parsedIso)) return format(parsedIso, pattern);
    const parsedNative = new Date(value);
    if (isValid(parsedNative)) return format(parsedNative, pattern);
    return '—';
};

const maskAccountNumber = (accountNumber?: string): string => {
    const cleaned = String(accountNumber || '').trim();
    if (!cleaned) return '';
    if (cleaned.length <= 4) return cleaned;
    return `•••• ${cleaned.slice(-4)}`;
};

const getInvoiceStatusBadgeVariant = (status: string) => {
    switch (status?.toLowerCase()) {
        case 'paid':
            return 'bg-green-100 text-green-800 border-green-200';
        case 'sent':
            return 'bg-info/10 text-info border-info/25';
        case 'overdue':
            return 'bg-red-100 text-red-800 border-red-200';
        case 'draft':
            return 'bg-muted text-foreground/80 border-border';
        default:
            return 'secondary';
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
        useCollection<InventoryItem>('inventory');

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

        const rawSettings: Record<string, any> = payslipSettings || {};
        const safePayslipSettings = resolvePayslipSettings(payslipSettings);
        const safeSystemSettings = systemSettings || {};
        const printColor = safePayslipSettings.accentColor || '#0b44a8';
        const showCompanyLogo = safePayslipSettings.showCompanyLogo !== false;
        const showPayRates = safePayslipSettings.showPayRates !== false;
        const showAttendanceSummary = safePayslipSettings.showAttendanceSummary !== false;
        const showGovIds = safePayslipSettings.showGovIds !== false;
        const showBankDetails = safePayslipSettings.showBankDetails !== false;
        const showLeaveBalances = safePayslipSettings.showLeaveBalances !== false;
        const showSignatories = safePayslipSettings.showSignatories !== false;
        const showNotes = safePayslipSettings.showNotes !== false;
        const documentLogo = safeSystemSettings.invoiceLogo || safeSystemSettings.companyLogo || '/ymplogo.png';
        const companyName =
            safeSystemSettings.invoiceHeaderName ||
            safeSystemSettings.companyName ||
            'YAMASHITA MOLD PHILIPPINES CORPORATION';
        const companyAddress =
            safeSystemSettings.companyAddress ||
            'Lot 8, Block 1, Daichi Industrial Park-SEZ, Brgy. Maguyam, Silang, Cavite Philippines';
        const companyTin = safeSystemSettings.companyTin || '005-231-131-00000';
        const companyPhone = safeSystemSettings.companyPhone || '(046) 972-1848; 430-0057; 430-0058; (02) 886-4463';
        const companyWebsite = safeSystemSettings.companyWebsite || 'www.yamashitamold.ph';

        // Invoice / Purchase Order layout preserved intact
        if (isInvoice || isPurchaseOrder) {
            const invoiceItems = payslip.items || payslip.salesOrder?.items || [];
            const invoiceNotes = payslip.notes || payslip.salesOrder?.notes || rawSettings.defaultNotes;
            const totalAmountDue = isInvoice
                ? getInvoiceGrandTotal(payslip)
                : getPurchaseOrderGrandTotal(payslip);
            const billToLabel = isPurchaseOrder ? 'SUPPLIER:' : 'BILL TO:';
            const billToName = isPurchaseOrder ? payslip.vendorName : payslip.customerName;
            const documentTitle = isPurchaseOrder ? 'Purchase Order' : 'Sales Invoice';
            const documentDateLabel = isPurchaseOrder ? 'Order Date:' : 'Date:';
            const documentDueDateLabel = isPurchaseOrder ? 'Expected Delivery:' : 'Due Date:';

            return (
                <div
                    ref={ref}
                    id="printable-content"
                    className="flex min-h-[1000px] flex-col bg-white p-8 font-body text-xs text-black"
                    style={{ '--print-color': printColor } as React.CSSProperties}
                >
                    <header
                        className="flex items-start justify-between border-b-2 pb-4"
                        style={{ borderColor: 'var(--print-color)' }}
                    >
                        <div className="flex flex-1 items-start gap-4">
                            {documentLogo ? (
                                <NextImage
                                    src={documentLogo}
                                    alt="Company Logo"
                                    width={120}
                                    height={80}
                                    className="mt-1 h-20 w-auto object-contain"
                                    unoptimized
                                />
                            ) : (
                                <div className="flex h-20 w-20 items-center justify-center bg-muted text-sm text-muted-foreground">
                                    Logo
                                </div>
                            )}
                            <div className="text-xs">
                                <p className="text-lg font-bold" style={{ color: 'var(--print-color)', lineHeight: '20px' }}>
                                    {companyName}
                                </p>
                                <p>{companyAddress}</p>
                                <p>TIN: {companyTin}</p>
                                <p className="whitespace-nowrap">Phone:&nbsp;{companyPhone}</p>
                                <p>Website: {companyWebsite}</p>
                            </div>
                        </div>
                        <div className="flex-1 text-right">
                            <h1
                                className="mb-2 font-bold uppercase"
                                style={{ color: 'var(--print-color)', fontSize: '23px', lineHeight: '26px' }}
                            >
                                {documentTitle}
                            </h1>
                            <div className="space-y-1 text-xs">
                                {isInvoice && (
                                    <p>
                                        <span className="font-semibold text-muted-foreground">Invoice ID:</span> {payslip.id}
                                    </p>
                                )}
                                <p>
                                    <span className="font-semibold text-muted-foreground">{documentDateLabel}</span>{' '}
                                    {formatDateSafe(payslip.orderDate || payslip.date || payslip.runDate || '2025-08-06')}
                                </p>
                                {rawSettings.showDueDate && (
                                    <p>
                                        <span className="font-semibold text-muted-foreground">{documentDueDateLabel}</span>{' '}
                                        {formatDateSafe(payslip.deliveryDate || payslip.dueDate || payslip.runDate || '2025-09-05')}
                                    </p>
                                )}
                                {isInvoice && (payslip.salesOrder?.customerPoNumber || 'YMP-10089532') && (
                                    <p>
                                        <span className="font-semibold text-muted-foreground">P.O. No:</span>{' '}
                                        {payslip.salesOrder?.customerPoNumber || 'YMP-10089532'}
                                    </p>
                                )}
                            </div>
                        </div>
                    </header>

                    <div className="mb-4 mt-4 grid grid-cols-2">
                        <div>
                            <p className="text-base font-bold uppercase text-black">{billToLabel}</p>
                            <p className="text-base font-bold" style={{ color: 'var(--print-color)' }}>
                                {billToName}
                            </p>
                            <p>{employee?.billingAddress?.address}</p>
                            {employee?.contactName && <p>Attn: {employee.contactName}</p>}
                            {employee?.taxNumber && <p>TIN: {employee.taxNumber}</p>}
                            {employee?.phone && <p>Phone: {employee.phone}</p>}
                        </div>
                        {isInvoice && (
                            <div className="text-right">
                                <p className="text-base font-bold uppercase text-black">Payment Status</p>
                                <Badge className={cn('mt-1 text-lg', getInvoiceStatusBadgeVariant(payslip.status))}>
                                    {payslip.status}
                                </Badge>
                            </div>
                        )}
                    </div>

                    <div className="flex-grow">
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
                                    {invoiceItems.map((item: any, index: number) => (
                                        <TableRow key={index}>
                                            <TableCell>
                                                <div className="font-semibold">{item.description || item.name}</div>
                                            </TableCell>
                                            <TableCell className="text-right">{item.quantity}</TableCell>
                                            <TableCell className="text-right">₱{formatMoney(item.unitPrice)}</TableCell>
                                            <TableCell className="text-right">
                                                ₱{formatMoney((Number(item.quantity) || 0) * (Number(item.unitPrice) || 0))}
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </div>
                    </div>

                    <div className="mt-auto grid grid-cols-2 items-end pt-8">
                        <div className="pr-8">
                            {safePayslipSettings.showNotes && invoiceNotes && (
                                <div>
                                    <h4 className="font-bold">Notes:</h4>
                                    <p className="whitespace-pre-wrap text-[12px] leading-[16px] text-muted-foreground">
                                        {invoiceNotes}
                                    </p>
                                </div>
                            )}
                        </div>
                        <div className="space-y-2">
                            {rawSettings.showVatBreakdown && (
                                <>
                                    <div className="flex justify-between text-xs">
                                        <span className="text-muted-foreground">Vatable Sales:</span>
                                        <span>₱{formatMoney(payslip.vatableSales)}</span>
                                    </div>
                                    <div className="flex justify-between text-xs">
                                        <span className="text-muted-foreground">VAT-Exempt Sales:</span>
                                        <span>₱{formatMoney(payslip.vatExemptSales)}</span>
                                    </div>
                                    <div className="flex justify-between text-xs">
                                        <span className="text-muted-foreground">Zero-Rated Sales:</span>
                                        <span>₱{formatMoney(payslip.zeroRatedSales)}</span>
                                    </div>
                                    <div className="flex justify-between font-semibold">
                                        <span>Total Sales:</span>
                                        <span>₱{formatMoney(payslip.totalAmount)}</span>
                                    </div>
                                </>
                            )}
                            <div className="flex justify-between">
                                <span>Subtotal:</span>
                                <span>₱{formatMoney(payslip.totalAmount)}</span>
                            </div>
                            {discountAmount > 0 && (
                                <div className="flex justify-between">
                                    <span className="text-muted-foreground">Discount:</span>
                                    <span>- ₱{formatMoney(discountAmount)}</span>
                                </div>
                            )}
                            {rawSettings.showVatBreakdown && (
                                <div className="flex justify-between">
                                    <span>VAT (12%):</span>
                                    <span>₱{formatMoney(payslip.vat)}</span>
                                </div>
                            )}
                            <Separator />
                            <div className="flex justify-between text-base font-bold">
                                <span>Total:</span>
                                <span style={{ color: 'var(--print-color)' }}>₱{formatMoney(totalAmountDue)}</span>
                            </div>
                        </div>
                    </div>

                    <footer className="mt-auto pt-8 text-xs">
                        <div className="grid grid-cols-3 gap-4 text-center">
                            <div className="flex flex-col items-center">
                                <div className="h-12">
                                    {safePayslipSettings.preparedByName && safePayslipSettings.preparedBySignature && (
                                        <NextImage
                                            src={safePayslipSettings.preparedBySignature}
                                            alt="Signature"
                                            width={120}
                                            height={48}
                                            className="object-contain"
                                        />
                                    )}
                                </div>
                                <div className="w-full border-t pt-1">
                                    <p className="font-semibold">{safePayslipSettings.preparedByName || ''}</p>
                                    <p className="text-muted-foreground">{safePayslipSettings.preparedByLabel}</p>
                                </div>
                            </div>
                            <div className="flex flex-col items-center">
                                <div className="h-12" />
                                <div className="w-full border-t pt-1">
                                    <p className="font-semibold">{safePayslipSettings.receivedByName || ''}</p>
                                    <p className="text-muted-foreground">{safePayslipSettings.receivedByLabel}</p>
                                </div>
                            </div>
                            <div className="flex flex-col items-center">
                                <div className="h-12" />
                                <div className="w-full border-t pt-1">
                                    <p className="font-semibold">{safePayslipSettings.verifiedByName || ''}</p>
                                    <p className="text-muted-foreground">{safePayslipSettings.verifiedByLabel}</p>
                                </div>
                            </div>
                        </div>
                        {safePayslipSettings.showNotes && safePayslipSettings.footerMessage && (
                            <p className="mt-8 border-t pt-4 text-center text-muted-foreground">
                                {safePayslipSettings.footerMessage}
                            </p>
                        )}
                    </footer>
                </div>
            );
        }

        // === Enhanced Realtime Payslip Computation & Reconciliation ===
        const empNo = String(payslip.empNo || employee?.empNo || '').trim() || '—';
        const employeeName = payslip.employeeName || employee?.name || 'Employee';
        const employeeEmail = payslip.employeeEmail || employee?.email || '—';
        const isLiveSync = Boolean(payslip.isLive);
        const paymentStatusLabel =
            payslip.paymentStatus === 'Paid' || payslip.accountingStatus === 'Paid' || payslip.runStatus === 'Completed'
                ? 'Paid'
                : 'Pending';

        const monthlySalary = Number(payslip.monthlySalary || employee?.monthlyBasicSalary || 0);
        const workHoursPerDay = Number(payslip.workHoursPerDay || 8);
        const dailyRate = Number(
            payslip.dailyRate || employee?.dailyRate || (monthlySalary > 0 ? monthlySalary / 26 : 0)
        );
        const hourlyRate = Number(
            payslip.hourlyRate || employee?.hourlyRate || (dailyRate > 0 ? dailyRate / workHoursPerDay : 0)
        );
        const overtimePremiumPercent = Number(payslip.overtimePremiumPercent ?? 25);
        const overtimeRate = Number(
            payslip.overtimeRate ||
                employee?.overtimePay ||
                (hourlyRate > 0 ? hourlyRate * (1 + overtimePremiumPercent / 100) : 0)
        );
        const nightPremiumPercent = Number(payslip.nightPremiumPercent ?? 10);

        const basePay = Number(payslip.basePay || 0);
        const overtimePay = Number(payslip.overtimePay || 0);
        const holidayPay = Number(payslip.holidayPay || 0);
        const nightDifferential = Number(payslip.nightDifferential || 0);
        const rgotPay = Number(payslip.rgotPay || 0);
        const rdotPay = Number(payslip.rdotPay || 0);
        const rdnotPay = Number(payslip.rdnotPay || 0);
        const hdotPay = Number(payslip.hdotPay || 0);
        const allowances: Array<{ name: string; amount: number }> = Array.isArray(payslip.allowances)
            ? payslip.allowances
            : [];
        const allowancesSubtotal = allowances.reduce((sum, item) => sum + (Number(item?.amount) || 0), 0);
        const grossPay = Number(
            payslip.grossPay ??
                basePay +
                    overtimePay +
                    holidayPay +
                    nightDifferential +
                    rgotPay +
                    rdotPay +
                    rdnotPay +
                    hdotPay +
                    allowancesSubtotal
        );

        const withholdingTax = Number(payslip.withholdingTax || 0);
        const sssContribution = Number(payslip.sssContribution || 0);
        const philhealthContribution = Number(payslip.philhealthContribution || 0);
        const pagibigContribution = Number(payslip.pagibigContribution || 0);
        const statutoryAndTaxSubtotal =
            withholdingTax + sssContribution + philhealthContribution + pagibigContribution;

        const lateDeductions = Number(payslip.lateDeductions || 0);
        const earlyLeavingDeductions = Number(payslip.earlyLeavingDeductions || 0);
        const absenceDeductions = Number(payslip.absenceDeductions || 0);
        const attendanceDeductionsSubtotal = lateDeductions + earlyLeavingDeductions + absenceDeductions;

        const otherDeductions: Array<{ name: string; amount: number }> = Array.isArray(payslip.otherDeductions)
            ? payslip.otherDeductions
            : [];
        const loanPayments: Array<{ name: string; amount: number }> = Array.isArray(payslip.loanPayments)
            ? payslip.loanPayments
            : [];
        const otherAndLoansSubtotal =
            otherDeductions.reduce((sum, item) => sum + (Number(item?.amount) || 0), 0) +
            loanPayments.reduce((sum, item) => sum + (Number(item?.amount) || 0), 0);

        const rawTotalDeductions = Number(
            payslip.rawTotalDeductions ??
                statutoryAndTaxSubtotal + attendanceDeductionsSubtotal + otherAndLoansSubtotal
        );
        const totalDeductions = Number(payslip.totalDeductions ?? Math.min(grossPay, rawTotalDeductions));
        const isDeductionsCapped = Boolean(
            payslip.isDeductionsCapped ?? rawTotalDeductions - totalDeductions > 0.009
        );
        const netPay = Number(payslip.netPay ?? Math.max(0, grossPay - totalDeductions));

        const scheduledWorkDays = Number(payslip.scheduledWorkDays || 0);
        const daysPresent = Number(payslip.daysPresent ?? payslip.daysWorked ?? 0);
        const daysAbsent = Number(payslip.daysAbsent || 0);
        const absentHours = Number(payslip.absentHours ?? daysAbsent * workHoursPerDay);
        const paidLeaveDays = Number(payslip.paidLeaveDays || 0);
        const paidHolidayDays = Number(payslip.paidHolidayDays || 0);
        const workedHolidayDays = Number(payslip.workedHolidayDays || 0);
        const holidayDays: Array<{
            dateKey: string;
            name: string;
            type?: string;
            worked?: boolean;
            amount?: number;
        }> = Array.isArray(payslip.holidayDays) ? payslip.holidayDays : [];
        const totalWorkHours = Number(payslip.totalWorkHours || 0);
        const totalOvertimeMinutes = Number(payslip.totalOvertimeMinutes || 0);
        const totalLateMinutes = Number(payslip.totalLateMinutes || 0);
        const totalEarlyLeavingMinutes = Number(payslip.totalEarlyLeavingMinutes || 0);
        const totalNightMinutes = Number(payslip.totalNightMinutes || 0);
        const statutoryFactor = Number(payslip.statutoryAttendanceFactor ?? 1);
        const isStatutoryProrated =
            statutoryAndTaxSubtotal > 0 && Number.isFinite(statutoryFactor) && statutoryFactor > 0 && statutoryFactor < 0.999;

        const bankName = String(employee?.bankName || '').trim();
        const maskedAccount = maskAccountNumber(employee?.accountNumber);
        const accountType = String(employee?.accountType || '').trim();

        const govIds = [
            { label: 'TIN', value: employee?.tin },
            { label: 'SSS', value: employee?.sss },
            { label: 'PhilHealth', value: employee?.philhealth },
            { label: 'Pag-IBIG', value: employee?.pagibig },
        ].filter((item) => Boolean(String(item.value || '').trim()));

        const leaveCreditEntries = Object.entries(employee?.leaveBalances || {}).map(([key, days]) => {
            const matched = (leaveTypes || []).find((lt: any) => lt?.id === key || lt?.name === key);
            return {
                id: key,
                name: matched?.name || key,
                days: Number(days) || 0,
            };
        });

        const manualOvertimeRows = [
            { label: 'Regular OT (RGOT)', minutes: Number(payslip.totalRgotMinutes || 0), amount: rgotPay },
            { label: 'Rest Day OT (RDOT)', minutes: Number(payslip.totalRdotMinutes || 0), amount: rdotPay },
            { label: 'Rest Day Night OT (RDNOT)', minutes: Number(payslip.totalRdnotMinutes || 0), amount: rdnotPay },
            { label: 'Holiday OT (HDOT)', minutes: Number(payslip.totalHdotMinutes || 0), amount: hdotPay },
        ].filter((row) => row.amount > 0);

        return (
            <div
                ref={ref}
                id="printable-content"
                aria-label={`Payslip for ${employeeName}`}
                className="flex flex-col gap-5 rounded-xl bg-white p-6 font-body text-xs text-slate-900 sm:p-8"
                style={{ '--print-color': printColor } as React.CSSProperties}
            >
                {/* Company & Payslip Metadata Header */}
                <header
                    className="flex flex-col justify-between gap-4 border-b-2 pb-5 md:flex-row md:items-start"
                    style={{ borderColor: 'var(--print-color)' }}
                >
                    <div className="flex flex-1 items-start gap-4">
                        {showCompanyLogo && (
                            documentLogo ? (
                                <NextImage
                                    src={documentLogo}
                                    alt="Company Logo"
                                    width={112}
                                    height={76}
                                    className="h-[72px] w-auto shrink-0 object-contain"
                                    unoptimized
                                />
                            ) : (
                                <div className="flex h-[72px] w-[72px] shrink-0 items-center justify-center rounded-lg bg-slate-100 text-xs font-semibold text-slate-400">
                                    Logo
                                </div>
                            )
                        )}
                        <div className="space-y-1 text-[11px] leading-relaxed text-slate-600">
                            <p
                                className="text-base font-bold leading-snug tracking-tight sm:text-lg"
                                style={{ color: 'var(--print-color)' }}
                            >
                                {companyName}
                            </p>
                            <p className="flex items-start gap-1.5">
                                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                                <span>{companyAddress}</span>
                            </p>
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5">
                                <span className="inline-flex items-center gap-1">
                                    <Hash className="h-3 w-3 text-slate-400" />
                                    TIN: {companyTin}
                                </span>
                                <span className="inline-flex items-center gap-1">
                                    <Phone className="h-3 w-3 text-slate-400" />
                                    {companyPhone}
                                </span>
                                <span className="inline-flex items-center gap-1">
                                    <Globe className="h-3 w-3 text-slate-400" />
                                    {companyWebsite}
                                </span>
                            </div>
                        </div>
                    </div>

                    <div className="flex shrink-0 flex-col items-start gap-2 md:items-end md:text-right">
                        <div className="flex flex-wrap items-center gap-2">
                            <h1
                                className="text-2xl font-extrabold uppercase tracking-tight"
                                style={{ color: 'var(--print-color)' }}
                            >
                                Payslip
                            </h1>
                            {isLiveSync ? (
                                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                                    Live Synced
                                </span>
                            ) : (
                                <span className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[10px] font-semibold text-blue-700">
                                    <CheckCircle2 className="h-3 w-3" />
                                    {paymentStatusLabel}
                                </span>
                            )}
                        </div>
                        <div className="space-y-1 text-[11px] text-slate-600">
                            <p className="flex items-center gap-1.5 md:justify-end">
                                <Hash className="h-3 w-3 text-slate-400" />
                                <span className="font-medium text-slate-500">Run ID:</span>
                                <span className="font-mono font-semibold text-slate-900">{payslip.runId || 'N/A'}</span>
                            </p>
                            <p className="flex items-center gap-1.5 md:justify-end">
                                <CalendarDays className="h-3 w-3 text-slate-400" />
                                <span className="font-medium text-slate-500">Pay Period:</span>
                                <span className="font-semibold text-slate-900">{payslip.runPeriod || 'N/A'}</span>
                            </p>
                            <p className="flex items-center gap-1.5 md:justify-end">
                                <Calendar className="h-3 w-3 text-slate-400" />
                                <span className="font-medium text-slate-500">Issued:</span>
                                <span className="font-medium text-slate-900">
                                    {formatDateSafe(payslip.runDate || payslip.date)}
                                </span>
                                {payslip.cutoff && (
                                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                                        {payslip.cutoff}
                                    </span>
                                )}
                            </p>
                        </div>
                    </div>
                </header>

                {/* Employee Information & Employment / Disbursement Details */}
                <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div className="rounded-xl border border-slate-200/90 bg-slate-50/60 p-4">
                        <div className="mb-2.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                            <User className="h-3.5 w-3.5" style={{ color: 'var(--print-color)' }} />
                            <span>Employee Information</span>
                        </div>
                        <p className="text-base font-bold leading-snug" style={{ color: 'var(--print-color)' }}>
                            {employeeName}
                        </p>
                        <div className="mt-2 space-y-1 text-[11px] text-slate-600">
                            <p className="flex items-center gap-1.5">
                                <Hash className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                                <span className="font-medium text-slate-500">Emp. No.:</span>
                                <span className="font-mono font-semibold text-slate-900">{empNo}</span>
                            </p>
                            <p className="flex items-center gap-1.5">
                                <Mail className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                                <span className="truncate">{employeeEmail}</span>
                            </p>
                            {(employee?.shift || payslip.shiftWindow) && (
                                <p className="flex items-center gap-1.5">
                                    <Clock className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                                    <span className="font-medium text-slate-500">Shift:</span>
                                    <span className="font-medium text-slate-800">
                                        {employee?.shift || 'Assigned Shift'}
                                        {payslip.shiftWindow ? ` (${payslip.shiftWindow})` : ''}
                                    </span>
                                </p>
                            )}
                        </div>
                        {showGovIds && govIds.length > 0 && (
                            <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 border-t border-slate-200/80 pt-2 text-[10px] text-slate-600">
                                {govIds.map((item) => (
                                    <span key={item.label} className="inline-flex items-center gap-1">
                                        <span className="font-semibold text-slate-500">{item.label}:</span>
                                        <span className="font-mono text-slate-800">{item.value}</span>
                                    </span>
                                ))}
                            </div>
                        )}
                    </div>

                    <div className="rounded-xl border border-slate-200/90 bg-slate-50/60 p-4">
                        <div className="mb-2.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                            <Briefcase className="h-3.5 w-3.5" style={{ color: 'var(--print-color)' }} />
                            <span>Employment &amp; Disbursement</span>
                        </div>
                        <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[11px]">
                            <p className="flex items-center gap-1.5 text-slate-600">
                                <Building2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                                <span className="text-slate-500">Section:</span>
                                <span className="truncate font-semibold text-slate-900">
                                    {employee?.department || '—'}
                                </span>
                            </p>
                            <p className="flex items-center gap-1.5 text-slate-600">
                                <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                                <span className="text-slate-500">Position:</span>
                                <span className="truncate font-semibold text-slate-900">
                                    {employee?.designation || '—'}
                                </span>
                            </p>
                            <p className="flex items-center gap-1.5 text-slate-600">
                                <FileCheck2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                                <span className="text-slate-500">Status:</span>
                                <span className="font-semibold text-slate-900">
                                    {employee?.employmentType || 'Regular'}
                                </span>
                            </p>
                            <p className="flex items-center gap-1.5 text-slate-600">
                                <Calendar className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                                <span className="text-slate-500">Hired:</span>
                                <span className="font-semibold text-slate-900">
                                    {formatDateSafe(employee?.dateOfJoining || employee?.dateHired)}
                                </span>
                            </p>
                        </div>
                        {showBankDetails && (
                            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 pt-2.5 text-[11px]">
                                <span className="inline-flex items-center gap-1.5 text-slate-600">
                                    <Landmark className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                                    <span className="text-slate-500">Disbursement:</span>
                                    <span className="font-semibold text-slate-900">
                                        {bankName
                                            ? `${bankName}${accountType ? ` (${accountType})` : ''}${maskedAccount ? ` · ${maskedAccount}` : ''}`
                                            : 'Company Payroll Disbursement'}
                                    </span>
                                </span>
                                <span
                                    className={cn(
                                        'rounded-md px-2 py-0.5 text-[10px] font-semibold',
                                        paymentStatusLabel === 'Paid'
                                            ? 'bg-emerald-100 text-emerald-800'
                                            : 'bg-amber-100 text-amber-800'
                                    )}
                                >
                                    {paymentStatusLabel}
                                </span>
                            </div>
                        )}
                    </div>
                </section>

                {/* Pay Rate Reference & Attendance Summary */}
                {(showPayRates || showAttendanceSummary) && (
                    <section className="space-y-2.5">
                        {showPayRates && (
                            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                                <div className="rounded-lg border border-slate-200/80 bg-white px-3 py-2">
                                    <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                                        <Wallet className="h-3 w-3 text-blue-600" />
                                        <span>Monthly Basic</span>
                                    </div>
                                    <p className="mt-0.5 font-mono text-xs font-bold tabular-nums text-slate-900">
                                        ₱{formatMoney(monthlySalary)}
                                    </p>
                                </div>
                                <div className="rounded-lg border border-slate-200/80 bg-white px-3 py-2">
                                    <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                                        <CalendarDays className="h-3 w-3 text-blue-600" />
                                        <span>Daily Rate</span>
                                    </div>
                                    <p className="mt-0.5 font-mono text-xs font-bold tabular-nums text-slate-900">
                                        ₱{formatMoney(dailyRate)}
                                        <span className="font-sans text-[10px] font-normal text-slate-400"> /day</span>
                                    </p>
                                </div>
                                <div className="rounded-lg border border-slate-200/80 bg-white px-3 py-2">
                                    <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                                        <Clock className="h-3 w-3 text-blue-600" />
                                        <span>Hourly Rate</span>
                                    </div>
                                    <p className="mt-0.5 font-mono text-xs font-bold tabular-nums text-slate-900">
                                        ₱{formatMoney(hourlyRate)}
                                        <span className="font-sans text-[10px] font-normal text-slate-400"> /hr</span>
                                    </p>
                                </div>
                                <div className="rounded-lg border border-slate-200/80 bg-white px-3 py-2">
                                    <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                                        <Zap className="h-3 w-3 text-amber-600" />
                                        <span>OT Rate (+{overtimePremiumPercent}%)</span>
                                    </div>
                                    <p className="mt-0.5 font-mono text-xs font-bold tabular-nums text-slate-900">
                                        ₱{formatMoney(overtimeRate)}
                                        <span className="font-sans text-[10px] font-normal text-slate-400"> /hr</span>
                                    </p>
                                </div>
                            </div>
                        )}

                        {showAttendanceSummary && (
                            <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 sm:grid-cols-3 lg:grid-cols-6">
                                <div>
                                    <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                                        <CalendarCheck className="h-3 w-3 text-emerald-600" />
                                        <span>Days Present</span>
                                    </div>
                                    <p className="mt-0.5 font-mono text-xs font-bold tabular-nums text-slate-900">
                                        {daysPresent}d
                                        {scheduledWorkDays > 0 && (
                                            <span className="font-sans text-[10px] font-normal text-slate-500">
                                                {' '}/ {scheduledWorkDays}d
                                            </span>
                                        )}
                                    </p>
                                </div>
                                <div>
                                    <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                                        <Timer className="h-3 w-3 text-blue-600" />
                                        <span>Hours Rendered</span>
                                    </div>
                                    <p className="mt-0.5 font-mono text-xs font-bold tabular-nums text-slate-900">
                                        {formatTotalWorkTime(totalWorkHours)}
                                    </p>
                                </div>
                                <div>
                                    <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                                        <CalendarX className="h-3 w-3 text-rose-600" />
                                        <span>Absences</span>
                                    </div>
                                    <p className="mt-0.5 font-mono text-xs font-bold tabular-nums text-rose-700">
                                        {daysAbsent}d{' '}
                                        <span className="font-sans text-[10px] font-normal text-slate-500">
                                            ({absentHours}h)
                                        </span>
                                    </p>
                                </div>
                                <div>
                                    <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                                        <Sparkles className="h-3 w-3 text-amber-600" />
                                        <span>Overtime</span>
                                    </div>
                                    <p className="mt-0.5 font-mono text-xs font-bold tabular-nums text-amber-700">
                                        {formatMinutes(totalOvertimeMinutes)}
                                    </p>
                                </div>
                                <div>
                                    <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                                        <AlertTriangle className="h-3 w-3 text-orange-600" />
                                        <span>Late / Early</span>
                                    </div>
                                    <p className="mt-0.5 font-mono text-xs font-bold tabular-nums text-slate-900">
                                        {formatMinutes(totalLateMinutes)} / {formatMinutes(totalEarlyLeavingMinutes)}
                                    </p>
                                </div>
                                <div>
                                    <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                                        <CalendarHeart className="h-3 w-3 text-teal-600" />
                                        <span>Leaves &amp; Hol.</span>
                                    </div>
                                    <p className="mt-0.5 font-mono text-xs font-bold tabular-nums text-slate-900">
                                        {paidLeaveDays}L · {paidHolidayDays + workedHolidayDays}H
                                    </p>
                                </div>
                            </div>
                        )}
                    </section>
                )}

                {/* Earnings & Deductions Side-by-Side Cards */}
                <section className="grid grid-cols-1 gap-5 md:grid-cols-2">
                    {/* Earnings Card */}
                    <div className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white">
                        <div className="flex items-center justify-between border-b border-emerald-200/80 bg-emerald-50/75 px-4 py-2.5">
                            <div className="flex items-center gap-2">
                                <span className="flex h-6 w-6 items-center justify-center rounded-md bg-emerald-600 text-white">
                                    <TrendingUp className="h-3.5 w-3.5" />
                                </span>
                                <h2 className="text-sm font-bold text-emerald-950">Earnings</h2>
                            </div>
                            <span className="rounded-md bg-white/90 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-emerald-800 ring-1 ring-inset ring-emerald-200">
                                ₱{formatMoney(grossPay)}
                            </span>
                        </div>

                        <div className="flex-1 divide-y divide-slate-100 px-4 py-1 text-[13px]">
                            <div className="flex items-center justify-between gap-2 py-2.5">
                                <div className="flex items-center gap-2 text-slate-700">
                                    <Banknote className="h-4 w-4 shrink-0 text-emerald-600" />
                                    <div>
                                        <span className="font-medium text-slate-900">Basic Pay</span>
                                        <span className="ml-1.5 text-[10px] text-slate-400">
                                            ({payslip.salaryType || employee?.salaryType || 'Semi-Monthly'})
                                        </span>
                                    </div>
                                </div>
                                <span className="font-mono font-semibold tabular-nums text-slate-900">
                                    ₱{formatMoney(basePay)}
                                </span>
                            </div>

                            <div className="flex items-center justify-between gap-2 py-2.5">
                                <div className="flex items-center gap-2 text-slate-700">
                                    <Zap className="h-4 w-4 shrink-0 text-amber-500" />
                                    <div>
                                        <span className="font-medium text-slate-900">Overtime Pay</span>
                                        {totalOvertimeMinutes > 0 && (
                                            <span className="ml-1.5 rounded bg-amber-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-amber-700">
                                                {formatMinutes(totalOvertimeMinutes)}
                                            </span>
                                        )}
                                    </div>
                                </div>
                                <span className="font-mono font-semibold tabular-nums text-slate-900">
                                    ₱{formatMoney(overtimePay)}
                                </span>
                            </div>

                            {manualOvertimeRows.map((row) => (
                                <div key={row.label} className="flex items-center justify-between gap-2 py-2.5">
                                    <div className="flex items-center gap-2 text-slate-700">
                                        <Sparkles className="h-4 w-4 shrink-0 text-amber-500" />
                                        <div>
                                            <span className="font-medium text-slate-900">{row.label}</span>
                                            {row.minutes > 0 && (
                                                <span className="ml-1.5 font-mono text-[10px] text-slate-500">
                                                    ({formatMinutes(row.minutes)})
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                    <span className="font-mono font-semibold tabular-nums text-slate-900">
                                        ₱{formatMoney(row.amount)}
                                    </span>
                                </div>
                            ))}

                            <div className="flex items-center justify-between gap-2 py-2.5">
                                <div className="flex items-center gap-2 text-slate-700">
                                    <Moon className="h-4 w-4 shrink-0 text-slate-500" />
                                    <div>
                                        <span className="font-medium text-slate-900">Night Differential</span>
                                        {totalNightMinutes > 0 && (
                                            <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-600">
                                                {formatMinutes(totalNightMinutes)} · +{nightPremiumPercent}%
                                            </span>
                                        )}
                                    </div>
                                </div>
                                <span className="font-mono font-semibold tabular-nums text-slate-900">
                                    ₱{formatMoney(nightDifferential)}
                                </span>
                            </div>

                            <div className="flex items-center justify-between gap-2 py-2.5">
                                <div className="flex items-center gap-2 text-slate-700">
                                    <Sun className="h-4 w-4 shrink-0 text-orange-500" />
                                    <div>
                                        <span className="font-medium text-slate-900">Holiday Pay</span>
                                        {workedHolidayDays > 0 && (
                                            <span className="ml-1.5 rounded bg-orange-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-orange-700">
                                                {workedHolidayDays}d worked
                                            </span>
                                        )}
                                    </div>
                                </div>
                                <span className="font-mono font-semibold tabular-nums text-slate-900">
                                    ₱{formatMoney(holidayPay)}
                                </span>
                            </div>

                            {holidayDays.length > 0 && (
                                <div className="py-2.5 pl-6">
                                    <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                        Company Calendar &amp; Holidays
                                    </p>
                                    <div className="space-y-1">
                                        {holidayDays.map((holiday, index) => {
                                            const parsed = parseISO(String(holiday.dateKey));
                                            const dateLabel = isValid(parsed)
                                                ? format(parsed, 'MMM dd')
                                                : String(holiday.dateKey || '');
                                            return (
                                                <div
                                                    key={`holiday-${holiday.dateKey}-${index}`}
                                                    className="flex items-start justify-between gap-2 text-[11px]"
                                                >
                                                    <span className="min-w-0 text-slate-700">
                                                        <span className="font-mono text-slate-500">{dateLabel}</span>
                                                        {' · '}
                                                        {holiday.name}
                                                        <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-slate-600">
                                                            {holidayTypeShortLabel(holiday.type)}
                                                        </span>
                                                    </span>
                                                    <span className="shrink-0 font-mono text-slate-600">
                                                        {!holiday.worked
                                                            ? 'Paid day off'
                                                            : Number(holiday.amount) > 0
                                                                ? `+₱${formatMoney(Number(holiday.amount))}`
                                                                : 'No premium'}
                                                    </span>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}

                            {allowances.length > 0 && (
                                <div className="py-2.5">
                                    <div className="mb-1.5 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                        <span className="inline-flex items-center gap-1">
                                            <PlusCircle className="h-3 w-3 text-emerald-600" />
                                            Allowances
                                        </span>
                                        <span className="font-mono text-emerald-700">₱{formatMoney(allowancesSubtotal)}</span>
                                    </div>
                                    <div className="space-y-1.5 pl-4">
                                        {allowances.map((a, i) => (
                                            <div key={`allowance-${i}`} className="flex items-center justify-between text-xs">
                                                <span className="text-slate-700">{a.name}</span>
                                                <span className="font-mono font-medium tabular-nums text-slate-900">
                                                    ₱{formatMoney(a.amount)}
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>

                        <div className="mt-auto flex items-center justify-between border-t border-emerald-200 bg-emerald-50/90 px-4 py-3 text-sm font-bold text-emerald-950">
                            <span className="inline-flex items-center gap-2">
                                <Coins className="h-4 w-4 text-emerald-700" />
                                Gross Pay
                            </span>
                            <span className="font-mono text-base tabular-nums">₱{formatMoney(grossPay)}</span>
                        </div>
                    </div>

                    {/* Deductions Card */}
                    <div className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white">
                        <div className="flex items-center justify-between border-b border-rose-200/80 bg-rose-50/75 px-4 py-2.5">
                            <div className="flex items-center gap-2">
                                <span className="flex h-6 w-6 items-center justify-center rounded-md bg-rose-600 text-white">
                                    <TrendingDown className="h-3.5 w-3.5" />
                                </span>
                                <h2 className="text-sm font-bold text-rose-950">Deductions</h2>
                            </div>
                            <span className="rounded-md bg-white/90 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-rose-800 ring-1 ring-inset ring-rose-200">
                                - ₱{formatMoney(totalDeductions)}
                            </span>
                        </div>

                        <div className="flex-1 space-y-3 px-4 py-3 text-[13px]">
                            {/* Statutory & Tax Group */}
                            <div>
                                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                    <span className="inline-flex items-center gap-1">
                                        <ShieldCheck className="h-3.5 w-3.5 text-blue-600" />
                                        Statutory &amp; Tax
                                        {isStatutoryProrated && (
                                            <span className="ml-1 rounded bg-blue-50 px-1.5 py-0.5 font-mono text-[9px] font-semibold normal-case text-blue-700">
                                                Prorated {Math.round(statutoryFactor * 100)}%
                                            </span>
                                        )}
                                    </span>
                                    <span className="font-mono text-slate-700">- ₱{formatMoney(statutoryAndTaxSubtotal)}</span>
                                </div>
                                <div className="divide-y divide-slate-100 rounded-lg border border-slate-100 bg-slate-50/40 px-3">
                                    <div className="flex items-center justify-between py-2">
                                        <span className="inline-flex items-center gap-2 text-slate-700">
                                            <Landmark className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                                            Withholding Tax
                                        </span>
                                        <span className="font-mono font-medium tabular-nums text-slate-900">
                                            - ₱{formatMoney(withholdingTax)}
                                        </span>
                                    </div>
                                    <div className="flex items-center justify-between py-2">
                                        <span className="inline-flex items-center gap-2 text-slate-700">
                                            <Shield className="h-3.5 w-3.5 shrink-0 text-blue-500" />
                                            SSS Contribution
                                        </span>
                                        <span className="font-mono font-medium tabular-nums text-slate-900">
                                            - ₱{formatMoney(sssContribution)}
                                        </span>
                                    </div>
                                    <div className="flex items-center justify-between py-2">
                                        <span className="inline-flex items-center gap-2 text-slate-700">
                                            <HeartPulse className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                                            PhilHealth
                                        </span>
                                        <span className="font-mono font-medium tabular-nums text-slate-900">
                                            - ₱{formatMoney(philhealthContribution)}
                                        </span>
                                    </div>
                                    <div className="flex items-center justify-between py-2">
                                        <span className="inline-flex items-center gap-2 text-slate-700">
                                            <Home className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                                            Pag-IBIG (HDMF)
                                        </span>
                                        <span className="font-mono font-medium tabular-nums text-slate-900">
                                            - ₱{formatMoney(pagibigContribution)}
                                        </span>
                                    </div>
                                </div>
                            </div>

                            {/* Attendance Deductions Group */}
                            <div>
                                <div className="mb-1.5 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                    <span className="inline-flex items-center gap-1">
                                        <Clock className="h-3.5 w-3.5 text-rose-500" />
                                        Attendance Deductions
                                    </span>
                                    <span className="font-mono text-rose-700">
                                        - ₱{formatMoney(attendanceDeductionsSubtotal)}
                                    </span>
                                </div>
                                <div className="divide-y divide-slate-100 rounded-lg border border-slate-100 bg-slate-50/40 px-3">
                                    <div className="flex items-center justify-between py-2">
                                        <span className="inline-flex items-center gap-2 text-slate-700">
                                            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                                            <span>Tardiness (Late)</span>
                                            {totalLateMinutes > 0 && (
                                                <span className="rounded bg-amber-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-amber-700">
                                                    {formatMinutes(totalLateMinutes)}
                                                </span>
                                            )}
                                        </span>
                                        <span className="font-mono font-medium tabular-nums text-slate-900">
                                            - ₱{formatMoney(lateDeductions)}
                                        </span>
                                    </div>
                                    <div className="flex items-center justify-between py-2">
                                        <span className="inline-flex items-center gap-2 text-slate-700">
                                            <LogOut className="h-3.5 w-3.5 shrink-0 text-orange-500" />
                                            <span>Early Leaving / Undertime</span>
                                            {totalEarlyLeavingMinutes > 0 && (
                                                <span className="rounded bg-orange-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-orange-700">
                                                    {formatMinutes(totalEarlyLeavingMinutes)}
                                                </span>
                                            )}
                                        </span>
                                        <span className="font-mono font-medium tabular-nums text-slate-900">
                                            - ₱{formatMoney(earlyLeavingDeductions)}
                                        </span>
                                    </div>
                                    <div className="flex items-center justify-between py-2">
                                        <span className="inline-flex items-center gap-2 text-slate-700">
                                            <CalendarX className="h-3.5 w-3.5 shrink-0 text-rose-500" />
                                            <span>Absences</span>
                                            <span className="rounded bg-rose-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-rose-700">
                                                {daysAbsent}d{absentHours > 0 ? ` · ${absentHours}h` : ''}
                                            </span>
                                        </span>
                                        <span className="font-mono font-medium tabular-nums text-rose-700">
                                            - ₱{formatMoney(absenceDeductions)}
                                        </span>
                                    </div>
                                </div>
                            </div>

                            {/* Other Deductions & Loans Group */}
                            {(otherDeductions.length > 0 || loanPayments.length > 0) && (
                                <div>
                                    <div className="mb-1.5 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                        <span className="inline-flex items-center gap-1">
                                            <CreditCard className="h-3.5 w-3.5 text-slate-600" />
                                            Other Deductions &amp; Loans
                                        </span>
                                        <span className="font-mono text-slate-700">
                                            - ₱{formatMoney(otherAndLoansSubtotal)}
                                        </span>
                                    </div>
                                    <div className="divide-y divide-slate-100 rounded-lg border border-slate-100 bg-slate-50/40 px-3">
                                        {otherDeductions.map((d, i) => (
                                            <div key={`deduction-${i}`} className="flex items-center justify-between py-2">
                                                <span className="inline-flex items-center gap-2 text-slate-700">
                                                    <MinusCircle className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                                                    {d.name}
                                                </span>
                                                <span className="font-mono font-medium tabular-nums text-slate-900">
                                                    - ₱{formatMoney(d.amount)}
                                                </span>
                                            </div>
                                        ))}
                                        {loanPayments.map((l, i) => (
                                            <div key={`loan-${i}`} className="flex items-center justify-between py-2">
                                                <span className="inline-flex items-center gap-2 text-slate-700">
                                                    <HandCoins className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                                                    {l.name}
                                                </span>
                                                <span className="font-mono font-medium tabular-nums text-slate-900">
                                                    - ₱{formatMoney(l.amount)}
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>

                        <div className="mt-auto border-t border-rose-200 bg-rose-50/90 px-4 py-3 text-rose-950">
                            <div className="flex items-center justify-between text-sm font-bold">
                                <span className="inline-flex items-center gap-2">
                                    <Receipt className="h-4 w-4 text-rose-700" />
                                    Total Deductions
                                </span>
                                <span className="font-mono text-base tabular-nums">- ₱{formatMoney(totalDeductions)}</span>
                            </div>
                            {isDeductionsCapped && (
                                <p className="mt-1 text-[10px] font-medium text-amber-800">
                                    Computed deductions (₱{formatMoney(rawTotalDeductions)}) exceed gross pay and are capped at Gross Pay.
                                </p>
                            )}
                        </div>
                    </div>
                </section>

                {/* Net Take-Home Pay Summary Banner */}
                <section
                    className="rounded-xl border-2 bg-slate-50/80 p-4 sm:p-5"
                    style={{ borderColor: 'var(--print-color)' }}
                >
                    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                        <div className="space-y-1">
                            <div className="flex items-center gap-2">
                                <span
                                    className="flex h-8 w-8 items-center justify-center rounded-lg text-white"
                                    style={{ backgroundColor: 'var(--print-color)' }}
                                >
                                    <Wallet className="h-4 w-4" />
                                </span>
                                <div>
                                    <p className="text-sm font-bold uppercase tracking-wide text-slate-900">
                                        Net Take-Home Pay
                                    </p>
                                    <p className="font-mono text-[11px] tabular-nums text-slate-600">
                                        Gross ₱{formatMoney(grossPay)} − Deductions ₱{formatMoney(totalDeductions)}
                                    </p>
                                </div>
                            </div>
                        </div>
                        <div className="sm:text-right">
                            <p
                                className="font-mono text-2xl font-extrabold tabular-nums sm:text-3xl"
                                style={{ color: 'var(--print-color)' }}
                            >
                                ₱{formatMoney(netPay)}
                            </p>
                            <p className="text-[10px] text-slate-500">
                                {isLiveSync
                                    ? 'Live calculation synced with Attendance, Leaves & OT'
                                    : 'Finalized payroll record'}
                            </p>
                        </div>
                    </div>
                </section>

                {/* Remaining Leave Credits Snapshot (if enabled & configured) */}
                {showLeaveBalances && leaveCreditEntries.length > 0 && (
                    <section className="rounded-xl border border-slate-200/80 bg-slate-50/40 px-4 py-3">
                        <div className="mb-2 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                            <CalendarHeart className="h-3.5 w-3.5 text-teal-600" />
                            <span>Available Leave Credits</span>
                        </div>
                        <div className="flex flex-wrap gap-2">
                            {leaveCreditEntries.map((entry) => (
                                <span
                                    key={entry.id}
                                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] text-slate-700"
                                >
                                    <span className="font-medium">{entry.name}:</span>
                                    <span className="font-mono font-bold tabular-nums text-slate-900">
                                        {entry.days}d
                                    </span>
                                </span>
                            ))}
                        </div>
                    </section>
                )}

                {/* Signatories & Compliance Footer */}
                {(showSignatories || (showNotes && safePayslipSettings.footerMessage)) && (
                    <footer className="mt-auto pt-4 text-xs">
                        {showSignatories && (
                            <div className="grid grid-cols-3 gap-6 text-center">
                                <div className="flex flex-col items-center">
                                    <div className="flex h-12 items-end justify-center">
                                        {safePayslipSettings.preparedByName && safePayslipSettings.preparedBySignature && (
                                            <NextImage
                                                src={safePayslipSettings.preparedBySignature}
                                                alt="Signature"
                                                width={120}
                                                height={48}
                                                className="max-h-12 object-contain"
                                            />
                                        )}
                                    </div>
                                    <div className="w-full border-t border-slate-300 pt-1.5">
                                        <p className="font-semibold text-slate-900">{safePayslipSettings.preparedByName || ''}</p>
                                        <p className="text-[11px] text-slate-500">
                                            {safePayslipSettings.preparedByLabel || 'Prepared By'}
                                        </p>
                                    </div>
                                </div>
                                <div className="flex flex-col items-center">
                                    <div className="h-12" />
                                    <div className="w-full border-t border-slate-300 pt-1.5">
                                        <p className="font-semibold text-slate-900">{safePayslipSettings.receivedByName || ''}</p>
                                        <p className="text-[11px] text-slate-500">
                                            {safePayslipSettings.receivedByLabel || 'Received By'}
                                        </p>
                                    </div>
                                </div>
                                <div className="flex flex-col items-center">
                                    <div className="h-12" />
                                    <div className="w-full border-t border-slate-300 pt-1.5">
                                        <p className="font-semibold text-slate-900">{safePayslipSettings.verifiedByName || ''}</p>
                                        <p className="text-[11px] text-slate-500">
                                            {safePayslipSettings.verifiedByLabel || 'Verified By'}
                                        </p>
                                    </div>
                                </div>
                            </div>
                        )}
                        {showNotes && safePayslipSettings.footerMessage && (
                            <p className={cn('border-t border-slate-200 pt-3 text-center text-[11px] text-slate-500', showSignatories && 'mt-6')}>
                                {safePayslipSettings.footerMessage}
                            </p>
                        )}
                    </footer>
                )}
            </div>
        );
    }
);

PayslipView.displayName = 'PayslipView';
