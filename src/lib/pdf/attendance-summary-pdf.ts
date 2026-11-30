import jsPDF from 'jspdf';
import 'jspdf-autotable';

export interface AttendanceSummaryPdfShiftDay {
    dateKey: string;
    clockIn: string;
    clockOut: string;
    netMinutes: number;
    overtimeMinutes: number;
    inPeriod: boolean;
    portionNote: string;
}

export interface AttendanceSummaryPdfEmployee {
    name: string;
    shiftWindow: string;
    shiftDay: string;
    absent: number;
    late: number;
    undertime: number;
    rgot: number;
    rgnd: number;
    rgotnd: number;
    rd_rdot: number;
    rdnd: number;
    rdnot: number;
    hdot: number;
    hdnd: number;
    cutoffSplit: string;
    shiftDays: AttendanceSummaryPdfShiftDay[];
    remarks: string;
}

export interface AttendanceSummaryPdfHoliday {
    dateKey: string;
    dateLabel: string;
    name: string;
    typeLabel: string;
}

export interface AttendanceSummaryPdfData {
    title: string;
    range: string;
    summaries: AttendanceSummaryPdfEmployee[];
    /** Holidays in the range — listed under the title, never counted as absences. */
    holidays?: AttendanceSummaryPdfHoliday[];
}

export const formatDuration = (minutes: number): string => {
    if (minutes <= 0) return '—';
    const hours = Math.floor(minutes / 60);
    const mins = Math.round(minutes % 60);

    const parts = [];
    if (hours > 0) parts.push(`${hours}h`);
    if (mins > 0) parts.push(`${mins}m`);

    return parts.join(' ') || '—';
};

/**
 * Builds the printable attendance summary. Payroll reports get a second page —
 * the "Appendix — shift-day breakdown" — listing every shift day behind the
 * totals, with the prorated split of night shifts that cross the cutoff.
 */
export const buildAttendanceSummaryPdf = (
    data: AttendanceSummaryPdfData,
    { includeCutoffSplit }: { includeCutoffSplit: boolean }
): { doc: jsPDF; fileName: string } => {
    const doc = new jsPDF('l'); // Landscape for more columns

    doc.setFontSize(18);
    doc.text(data.title, 14, 22);
    doc.setFontSize(11);
    doc.setTextColor(100);
    doc.text(data.range, 14, 30);

    // Holidays are shown up front so a paid day off is never read as an absence.
    const holidayLine = (data.holidays || [])
        .map((holiday) => `${holiday.dateLabel} ${holiday.name} (${holiday.typeLabel})`)
        .join(' · ');
    const holidayLines = holidayLine ? doc.splitTextToSize(`Holidays: ${holidayLine}`, 260) : [];
    let yPos = 40;
    if (holidayLines.length) {
        doc.setFontSize(9);
        doc.setTextColor(180, 83, 9);
        doc.text(holidayLines, 14, 36);
        doc.setTextColor(100);
        yPos = 36 + holidayLines.length * 4 + 4;
    }

    const headRow = [
        'Employee Name', 'Shift Window', 'Shift Day', 'Absent', 'Late', 'UT',
        'RGOT', 'RGND', 'RGOTND', 'RD/RDOT', 'RDND', 'RDNOT', 'HDOT', 'HDND',
        ...(includeCutoffSplit ? ['Cutoff Split'] : []),
        'Remarks',
    ];
    const bodyRows = data.summaries.map((s) => [
        s.name,
        s.shiftWindow,
        s.shiftDay,
        s.absent > 0 ? s.absent : '-',
        s.late > 0 ? s.late : '-',
        formatDuration(s.undertime),
        formatDuration(s.rgot),
        formatDuration(s.rgnd),
        formatDuration(s.rgotnd),
        formatDuration(s.rd_rdot),
        formatDuration(s.rdnd),
        formatDuration(s.rdnot),
        formatDuration(s.hdot),
        formatDuration(s.hdnd),
        ...(includeCutoffSplit ? [s.cutoffSplit] : []),
        s.remarks,
    ]);

    (doc as any).autoTable({
        startY: yPos,
        head: [headRow],
        body: bodyRows,
        theme: 'striped',
        headStyles: { fillColor: [37, 99, 235], fontSize: 8 },
        styles: {
            cellPadding: 2,
            fontSize: 8,
            valign: 'middle',
            halign: 'center',
        },
        columnStyles: includeCutoffSplit
            ? {
                  0: { halign: 'left', cellWidth: 34 }, // Name column
                  // Wide enough for "3h 33m in · 4h 27m outside" on two lines
                  // instead of the three-line wrap a 15mm auto width produced.
                  14: { cellWidth: 30 },
                  15: { cellWidth: 18 },
              }
            : {
                  0: { halign: 'left', cellWidth: 40 }, // Name column
              },
    });

    // Payroll appendix: one row per shift day so the prorated cutoff is visible
    // in the printed report, not just folded into the OT total.
    if (includeCutoffSplit) {
        const shiftDayRows = data.summaries.flatMap((summary) =>
            summary.shiftDays.map((day) => [
                summary.name,
                day.dateKey,
                day.clockIn,
                day.clockOut,
                formatDuration(day.netMinutes),
                day.overtimeMinutes > 0 ? formatDuration(day.overtimeMinutes) : '-',
                day.inPeriod ? 'In period' : 'Outside',
                day.portionNote || '-',
            ])
        );

        if (shiftDayRows.length) {
            doc.addPage();
            doc.setTextColor(20);
            doc.setFontSize(14);
            doc.text('Appendix — shift-day breakdown', 14, 20);
            doc.setFontSize(9);
            doc.setTextColor(100);
            doc.text(
                'Hours and overtime per shift day. Night shifts crossing the cutoff are prorated at midnight.',
                14,
                27
            );

            (doc as any).autoTable({
                startY: 33,
                head: [['Employee', 'Shift Day', 'In', 'Out', 'Hours', 'OT', 'Cutoff', 'Split']],
                body: shiftDayRows,
                theme: 'grid',
                headStyles: { fillColor: [11, 58, 140], fontSize: 8 },
                styles: { cellPadding: 1.6, fontSize: 7, valign: 'middle', halign: 'center' },
                columnStyles: {
                    0: { halign: 'left', cellWidth: 40 },
                    7: { halign: 'left', cellWidth: 60 },
                },
            });
        }
    }

    return { doc, fileName: `attendance-summary-${data.range.replace(/[ ,]/g, '_')}.pdf` };
};
