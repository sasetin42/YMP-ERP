/**
 * Nightly attendance report.
 *
 * Runs on Cloud Scheduler at 22:00 Asia/Manila, builds the same summary the
 * kiosk shows, archives the roster CSV in `attendanceReports/{dateKey}` and
 * emails managers when recipients (or a manager role) are configured.
 */
const { onSchedule } = require('firebase-functions/v2/scheduler');
const admin = require('firebase-admin');
const { deliverEmail } = require('./mailer');

const TIME_ZONE = 'Asia/Manila';
const MANAGER_PERMISSIONS = ['system:users', 'reports:export', 'reports:attendance', 'leaves:read:all', 'payroll:read'];

const secondsOf = (value) => {
    if (!value) return -1;
    const [hours, minutes, seconds] = String(value).split(':').map(Number);
    return (hours || 0) * 3600 + (minutes || 0) * 60 + (seconds || 0);
};

const resolveTimes = (record) => {
    let timeIn = null;
    let timeOut = null;

    if (record && record.dayShift) {
        timeIn = record.dayShift.clockIn || null;
        timeOut = record.dayShift.clockOut || null;
    }
    if (record && record.nightShift && (!timeIn || record.nightShift.clockIn)) {
        timeIn = record.nightShift.clockIn || timeIn;
        timeOut = record.nightShift.clockOut || timeOut;
    }
    if (!timeIn && record && record.clockIn) {
        timeIn = record.clockIn;
        timeOut = record.clockOut || null;
    }

    return { timeIn, timeOut };
};

const csvCell = (value) => `"${String(value === undefined || value === null ? '' : value).replace(/"/g, '""')}"`;

function buildReport(employees, dayRecords, dateKey) {
    const rows = (employees || [])
        .filter((employee) => employee && employee.role !== 'Admin' && employee.status !== 'Inactive')
        .map((employee) => {
            const record = dayRecords ? dayRecords[employee.id] : null;
            const { timeIn, timeOut } = resolveTimes(record);
            return {
                name: employee.name || 'Unnamed employee',
                empNo: employee.empNo || employee.employeeId || employee.id,
                department: (employee.department || 'Unassigned').trim() || 'Unassigned',
                shift: employee.shift || 'Day Shift',
                timeIn,
                timeOut,
                isLate: Boolean(timeIn) && secondsOf(timeIn) > 8 * 3600 + 15 * 60,
            };
        });

    const departmentMap = new Map();
    rows.forEach((row) => {
        const entry = departmentMap.get(row.department)
            || { name: row.department, total: 0, present: 0, late: 0, absent: 0 };
        entry.total += 1;
        if (row.timeIn || row.timeOut) {
            entry.present += 1;
            if (row.isLate && row.timeIn) entry.late += 1;
        } else {
            entry.absent += 1;
        }
        departmentMap.set(row.department, entry);
    });

    const departments = Array.from(departmentMap.values())
        .sort((a, b) => b.absent - a.absent || a.name.localeCompare(b.name));

    const present = rows.filter((row) => row.timeIn || row.timeOut).length;
    const late = rows.filter((row) => row.isLate && row.timeIn).length;

    const summary = {
        dateKey,
        generatedAt: new Date().toISOString(),
        totalEmployees: rows.length,
        present,
        late,
        absent: Math.max(0, rows.length - present),
        completion: rows.length ? Math.round((present / rows.length) * 100) : 0,
        departments,
    };

    const lines = [
        [`YMP Attendance — ${dateKey}`],
        ['Department', 'Total', 'Present', 'Late', 'Absent'],
        ...departments.map((dept) => [dept.name, dept.total, dept.present, dept.late, dept.absent]),
        ['All departments', rows.length, present, late, summary.absent],
        [],
        ['Employee', 'Employee No', 'Department', 'Shift', 'Time In', 'Time Out', 'Status', 'Late'],
    ];

    departments.forEach((dept) => {
        lines.push([`Department: ${dept.name}`, `${dept.present} present`, `${dept.late} late`, `${dept.absent} absent`]);
        rows.filter((row) => row.department === dept.name).forEach((row) => {
            lines.push([
                row.name,
                row.empNo,
                row.department,
                row.shift,
                row.timeIn || '—',
                row.timeOut || '—',
                row.timeOut ? 'Clocked out' : row.timeIn ? 'Clocked in' : 'Absent',
                row.isLate ? 'Yes' : 'No',
            ]);
        });
    });

    return {
        summary,
        csv: lines.map((line) => line.map(csvCell).join(',')).join('\r\n'),
    };
}

async function collectRecipients(db, settings) {
    const configured = String(settings.attendanceReportRecipients || '')
        .split(/[,;\s]+/)
        .map((value) => value.trim())
        .filter((value) => value.includes('@'));

    if (configured.length) return Array.from(new Set(configured));

    const [usersSnap, rolesSnap] = await Promise.all([
        db.collection('users').get(),
        db.collection('roles').get(),
    ]);
    const roles = new Map(rolesSnap.docs.map((doc) => [doc.id, doc.data()]));
    const recipients = new Set();

    usersSnap.forEach((doc) => {
        const user = doc.data();
        const role = roles.get(user.roleId);
        const permissions = (role && role.permissions) || [];
        const isManager = MANAGER_PERMISSIONS.some((permission) => permissions.includes(permission));
        if (isManager && user.email && user.status !== 'inactive') {
            recipients.add(user.email);
        }
    });

    return Array.from(recipients);
}

exports.nightlyAttendanceReport = onSchedule(
    {
        schedule: '*/15 * * * *',
        timeZone: TIME_ZONE,
        timeoutSeconds: 540,
        memory: '512MiB',
    },
    async () => {
        const db = admin.firestore();
        const settingsDoc = await db.collection('settings').doc('main').get();
        const settings = settingsDoc.exists ? settingsDoc.data() : {};

        if (settings.attendanceReportEnabled !== true) {
            console.log('[nightlyAttendanceReport] Disabled in settings/main.');
            return;
        }

        const dateKey = new Intl.DateTimeFormat('en-CA', {
            timeZone: TIME_ZONE,
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
        }).format(new Date());

        const timeParts = new Intl.DateTimeFormat('en-GB', {
            timeZone: TIME_ZONE,
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
        }).formatToParts(new Date());
        const currentMinutes = Number(timeParts.find((part) => part.type === 'hour').value) * 60
            + Number(timeParts.find((part) => part.type === 'minute').value);
        const [targetHour, targetMinute] = String(settings.attendanceReportTime || '22:00').split(':').map(Number);
        const targetMinutes = (Number.isFinite(targetHour) ? targetHour : 22) * 60
            + (Number.isFinite(targetMinute) ? targetMinute : 0);

        if (settings.attendanceReportLastRun === dateKey) {
            return;
        }
        if (currentMinutes < targetMinutes || currentMinutes >= targetMinutes + 15) {
            return;
        }

        const [employeesSnap, attendanceDoc] = await Promise.all([
            db.collection('employees').get(),
            db.collection('dailyAttendance').doc(dateKey).get(),
        ]);
        const employees = employeesSnap.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
        const dayRecords = attendanceDoc.exists ? attendanceDoc.data() : {};

        const { summary, csv } = buildReport(employees, dayRecords, dateKey);
        const recipients = await collectRecipients(db, settings);

        let emailStatus = 'no-recipients';
        if (recipients.length) {
            const body = [
                `Shift summary for ${dateKey}`,
                `Checked in: ${summary.present} / ${summary.totalEmployees} (${summary.completion}%)`,
                `Late: ${summary.late}`,
                `Absent: ${summary.absent}`,
                '',
                'Department breakdown',
                ...summary.departments.map(
                    (dept) => `- ${dept.name}: ${dept.present}/${dept.total} present · ${dept.late} late · ${dept.absent} absent`
                ),
                '',
                'The full roster CSV is attached.',
            ].join('\n');

            try {
                const result = await deliverEmail({
                    to: recipients,
                    subject: `YMP Attendance — ${dateKey}`,
                    text: body,
                    attachments: [
                        {
                            filename: `ymp-attendance-${dateKey}.csv`,
                            content: Buffer.from(csv, 'utf8').toString('base64'),
                        },
                    ],
                });
                emailStatus = result.delivered ? 'sent' : 'unavailable';
            } catch (error) {
                console.error('[nightlyAttendanceReport] Email delivery failed', error);
                emailStatus = 'failed';
            }
        }

        await db.collection('attendanceReports').doc(dateKey).set(
            {
                ...summary,
                csv,
                dateKey,
                source: 'scheduled',
                recipients: recipients.join(', '),
                emailStatus,
            },
            { merge: true }
        );
        await db.collection('settings').doc('main').set({ attendanceReportLastRun: dateKey }, { merge: true });

        console.log(`[nightlyAttendanceReport] Archived ${dateKey}: ${summary.present}/${summary.totalEmployees} present, email=${emailStatus}`);
    }
);
