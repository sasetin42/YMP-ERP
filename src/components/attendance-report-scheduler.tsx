'use client';

import * as React from 'react';
import { format } from 'date-fns';
import { useCollection, updateDocument } from '@/lib/firestore';
import { generateAttendanceReport } from '@/lib/reports/attendance-report';
import { useToast } from '@/hooks/use-toast';

/**
 * Nightly attendance report runner.
 *
 * The schedule, recipients and enable switch live in settings/main. While any
 * signed-in user has the app open the runner wakes every minute and, once the
 * scheduled time has passed for the day, archives the shift summary and roster
 * CSV and hands them to email delivery. It is a no-op when disabled.
 */
export function AttendanceReportScheduler() {
  const { data: settingsDocs } = useCollection<any>('settings');
  const { data: employees } = useCollection<any>('employees');
  const { data: attendanceDocs } = useCollection<any>('dailyAttendance');
  const { toast } = useToast();
  const runningRef = React.useRef(false);

  const settings = React.useMemo(
    () => (settingsDocs || []).find((doc) => doc.id === 'main') || ({} as any),
    [settingsDocs],
  );

  const runReport = React.useCallback(
    async (source: 'scheduled' | 'manual') => {
      if (runningRef.current || !employees?.length) return null;
      runningRef.current = true;
      try {
        const { dateKey, summary, emailStatus } = await generateAttendanceReport({
          employees,
          attendanceDocs: attendanceDocs || [],
          recipients: settings.attendanceReportRecipients,
          source,
        });

        await updateDocument('settings', 'main', { attendanceReportLastRun: dateKey });

        if (source === 'scheduled') {
          toast({
            title: 'Nightly attendance report ready',
            description: `${summary.present}/${summary.totalEmployees} checked in on ${dateKey} · ${
              emailStatus === 'sent'
                ? 'emailed to managers'
                : emailStatus === 'no-recipients'
                  ? 'no recipients configured'
                  : 'email delivery unavailable, report archived'
            }.`,
          });
        }

        return { dateKey, summary, emailStatus };
      } catch (error) {
        console.error('[AttendanceReportScheduler] Failed to build the nightly report', error);
        return null;
      } finally {
        runningRef.current = false;
      }
    },
    [employees, attendanceDocs, settings.attendanceReportRecipients, toast],
  );

  React.useEffect(() => {
    if (!settings.attendanceReportEnabled) return;
    if (!employees?.length) return;

    const check = () => {
      const now = new Date();
      const todayKey = format(now, 'yyyy-MM-dd');
      if (settings.attendanceReportLastRun === todayKey) return;

      const [hours, minutes] = String(settings.attendanceReportTime || '22:00')
        .split(':')
        .map(Number);
      const dueAt = (Number.isFinite(hours) ? hours : 22) * 60 + (Number.isFinite(minutes) ? minutes : 0);

      if (now.getHours() * 60 + now.getMinutes() >= dueAt) {
        void runReport('scheduled');
      }
    };

    check();
    const timer = window.setInterval(check, 60_000);
    return () => window.clearInterval(timer);
  }, [
    settings.attendanceReportEnabled,
    settings.attendanceReportTime,
    settings.attendanceReportLastRun,
    employees?.length,
    runReport,
  ]);

  return null;
}
