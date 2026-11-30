/**
 * Shift summary + roster report builder shared by the nightly scheduler, the
 * System Settings "Run now" action and the printable/downloadable archive.
 */

'use client';

import { format } from 'date-fns';
import { setDocument } from '@/lib/firestore';
import { sendEmail } from '@/lib/cloudFunctions';
import { DEFAULT_WORK_HOURS_PER_DAY, formatMinutes, recordWorkedMinutes } from '@/lib/attendance-logic';

export interface AttendanceRosterEntry {
  employeeId: string;
  empNo: string;
  name: string;
  department: string;
  shift: string;
  timeIn: string | null;
  timeOut: string | null;
  isLate: boolean;
  /** Net rendered minutes across every session of the day. */
  workedMinutes: number;
  /** Minutes rendered beyond the required daily hours. */
  overtimeMinutes: number;
}

export interface DepartmentBreakdown {
  name: string;
  total: number;
  present: number;
  late: number;
  absent: number;
}

export interface AttendanceReportSummary {
  dateKey: string;
  generatedAt: string;
  totalEmployees: number;
  present: number;
  late: number;
  absent: number;
  completion: number;
  departments: DepartmentBreakdown[];
}

const secondsOf = (value?: string | null) => {
  if (!value) return -1;
  const [hours, minutes, seconds] = value.split(':').map(Number);
  return (hours || 0) * 3600 + (minutes || 0) * 60 + (seconds || 0);
};

/** Read clock in/out from the day, night or legacy flat attendance shape. */
export function resolveShiftTimes(record: any): { timeIn: string | null; timeOut: string | null } {
  let timeIn: string | null = null;
  let timeOut: string | null = null;

  // Every session of the day counts: show the first clock-in and the latest out.
  if (Array.isArray(record?.sessions) && record.sessions.length) {
    const sessions = record.sessions.filter((session: any) => session?.clockIn);
    const lastCompleted = [...sessions].reverse().find((session: any) => session?.clockOut);
    return {
      timeIn: sessions[0]?.clockIn || null,
      timeOut: lastCompleted?.clockOut || null,
    };
  }

  if (record?.dayShift) {
    timeIn = record.dayShift.clockIn || null;
    timeOut = record.dayShift.clockOut || null;
  }

  if (record?.nightShift && (!timeIn || record.nightShift.clockIn)) {
    timeIn = record.nightShift.clockIn || timeIn;
    timeOut = record.nightShift.clockOut || timeOut;
  }

  if (!timeIn && record?.clockIn) {
    timeIn = record.clockIn;
    timeOut = record.clockOut || null;
  }

  return { timeIn, timeOut };
}

const csvCell = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`;

const hoursBetween = (timeIn: string | null, timeOut: string | null) => {
  if (!timeIn || !timeOut) return '—';
  let diff = secondsOf(timeOut) - secondsOf(timeIn);
  if (diff < 0) diff += 86400;
  const hours = Math.floor(diff / 3600);
  return `${hours}h ${Math.floor((diff % 3600) / 60)}m`;
};

export function buildAttendanceReport(
  employees: any[],
  attendanceRecords: Record<string, any>,
  dateKey: string,
  salaryConfig?: any,
): { summary: AttendanceReportSummary; csv: string; rows: AttendanceRosterEntry[] } {
  const dayRecords = attendanceRecords?.[dateKey] || {};

  const rows: AttendanceRosterEntry[] = (employees || [])
    .filter((emp) => emp && emp.role !== 'Admin' && emp.status !== 'Inactive')
    .map((emp) => {
      const record = dayRecords[emp.id];
      const { timeIn, timeOut } = resolveShiftTimes(record);
      const shift = emp.shift || 'Day Shift';
      // Flexible 8-hour policy: lateness is never charged; only overtime is.
      const isLate = false;
      const workedMinutes = recordWorkedMinutes(record, shift, salaryConfig);
      const requiredWorkMinutes =
        (salaryConfig?.workHoursPerDay || DEFAULT_WORK_HOURS_PER_DAY) * 60;
      const overtimeMinutes = Math.max(0, workedMinutes - requiredWorkMinutes);

      return {
        employeeId: emp.id,
        empNo: emp.empNo || emp.employeeId || emp.id,
        name: emp.name || 'Unnamed employee',
        department: (emp.department || 'Unassigned').trim() || 'Unassigned',
        shift,
        timeIn,
        timeOut,
        isLate,
        workedMinutes,
        overtimeMinutes,
      };
    });

  const departmentMap = new Map<string, DepartmentBreakdown>();
  rows.forEach((row) => {
    const entry =
      departmentMap.get(row.department) ??
      { name: row.department, total: 0, present: 0, late: 0, absent: 0 };
    entry.total += 1;
    if (row.timeIn || row.timeOut) {
      entry.present += 1;
      if (row.isLate && row.timeIn) entry.late += 1;
    } else {
      entry.absent += 1;
    }
    departmentMap.set(row.department, entry);
  });

  const departments = Array.from(departmentMap.values()).sort(
    (a, b) => b.absent - a.absent || a.name.localeCompare(b.name),
  );

  const present = rows.filter((row) => row.timeIn || row.timeOut).length;
  const late = rows.filter((row) => row.isLate && row.timeIn).length;
  const totalEmployees = rows.length;

  const summary: AttendanceReportSummary = {
    dateKey,
    generatedAt: new Date().toISOString(),
    totalEmployees,
    present,
    late,
    absent: Math.max(0, totalEmployees - present),
    completion: totalEmployees > 0 ? Math.round((present / totalEmployees) * 100) : 0,
    departments,
  };

  const lines: string[][] = [
    [`YMP Attendance — ${dateKey}`],
    ['Department', 'Total', 'Present', 'Late', 'Absent'],
    ...departments.map((dept) => [
      dept.name,
      String(dept.total),
      String(dept.present),
      String(dept.late),
      String(dept.absent),
    ]),
    ['All departments', String(totalEmployees), String(present), String(late), String(summary.absent)],
    [],
    ['Employee', 'Employee No', 'Department', 'Shift', 'Time In', 'Time Out', 'Hours', 'Overtime', 'Status', 'Late'],
  ];

  departments.forEach((dept) => {
    lines.push([`Department: ${dept.name}`, `${dept.present} present`, `${dept.late} late`, `${dept.absent} absent`]);
    rows
      .filter((row) => row.department === dept.name)
      .forEach((row) => {
        lines.push([
          row.name,
          row.empNo,
          row.department,
          row.shift,
          row.timeIn || '—',
          row.timeOut || '—',
          row.workedMinutes > 0 ? formatMinutes(row.workedMinutes) : hoursBetween(row.timeIn, row.timeOut),
          row.overtimeMinutes > 0 ? formatMinutes(row.overtimeMinutes) : '—',
          row.timeOut ? 'Clocked out' : row.timeIn ? 'Clocked in' : 'Absent',
          row.isLate ? 'Yes' : 'No',
        ]);
      });
  });

  const csv = lines.map((line) => line.map(csvCell).join(',')).join('\r\n');

  return { summary, csv, rows };
}

/**
 * Build the report, archive it in `attendanceReports` and (when recipients are
 * configured) hand it to the project's sendEmail callable.
 */
export async function generateAttendanceReport(options: {
  employees: any[];
  attendanceDocs: any[];
  dateKey?: string;
  recipients?: string;
  source?: 'scheduled' | 'manual';
  salaryConfig?: any;
}): Promise<{ dateKey: string; summary: AttendanceReportSummary; emailStatus: string }> {
  const dateKey = options.dateKey || format(new Date(), 'yyyy-MM-dd');

  const records = (options.attendanceDocs || []).reduce<Record<string, any>>((acc, doc: any) => {
    if (doc?.id) acc[doc.id] = doc;
    return acc;
  }, {});

  const { summary, csv } = buildAttendanceReport(
    options.employees || [],
    records,
    dateKey,
    options.salaryConfig,
  );

  const recipients = String(options.recipients || '')
    .split(/[,;\s]+/)
    .map((value) => value.trim())
    .filter((value) => value.includes('@'));

  let emailStatus = 'no-recipients';

  if (recipients.length) {
    const subject = `YMP Attendance — ${dateKey}`;
    const body = [
      `Shift summary for ${dateKey}`,
      `Checked in: ${summary.present} / ${summary.totalEmployees} (${summary.completion}%)`,
      `Late: ${summary.late}`,
      `Absent: ${summary.absent}`,
      '',
      'Department breakdown',
      ...summary.departments.map(
        (dept) => `- ${dept.name}: ${dept.present}/${dept.total} present · ${dept.late} late · ${dept.absent} absent`,
      ),
      '',
      'The full roster CSV is archived in Attendance Reports (System Settings).',
    ].join('\n');

    try {
      await Promise.all(
        recipients.map((to) => sendEmail({
          to,
          subject,
          body,
          documentId: `attendance-${dateKey}`,
          templateKey: 'attendance-report',
          templateData: {
            date: dateKey,
            present: String(summary.present),
            totalEmployees: String(summary.totalEmployees),
            late: String(summary.late),
            absent: String(summary.absent),
            completion: String(summary.completion),
          },
        })),
      );
      emailStatus = 'sent';
    } catch (error) {
      console.error('[AttendanceReport] Email delivery failed', error);
      emailStatus = 'unavailable';
    }
  }

  await setDocument('attendanceReports', dateKey, {
    ...summary,
    csv,
    source: options.source || 'scheduled',
    recipients: recipients.join(', '),
    emailStatus,
  });

  return { dateKey, summary, emailStatus };
}
