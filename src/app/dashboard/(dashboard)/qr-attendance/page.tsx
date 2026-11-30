
'use client';

import * as React from 'react';
import { useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { LiveAttendanceFeed } from "@/components/live-attendance-feed";
import { useToast } from "@/hooks/use-toast";
import { useCollection, useQueryCollection, setDocument } from '@/lib/firestore';
import { format } from 'date-fns';
import { QrScanner } from '@/components/qr-scanner';
import { LogicOwlScannerCard } from '@/components/logicowl-barcode-scanner';
import { LOGICOWL_SELF_TEST_CODE, useLogicOwlScanner } from '@/hooks/use-logicowl-scanner';
import {
    MAX_SCAN_TRACE,
    SCAN_HISTORY_STORAGE_KEY,
    SCAN_TRACE_DAY_KEY,
    SCAN_TRACE_STORAGE_KEY,
    parseStoredScanTrace,
    serializeScanTrace,
    type ScanTraceEntry,
} from '@/lib/scanner-trace';
import { DailyCheckInGenerator } from '@/components/qr-attendance/daily-checkin-generator';
import { IdBadgeStudio } from '@/components/qr-attendance/id-badge-studio';
import { NumpadEntry } from '@/components/qr-attendance/numpad-entry';
import { KioskClock } from '@/components/kiosk-clock';
import { KioskScreensaver } from '@/components/kiosk-screensaver';
import { OfflineWarmPages } from '@/components/offline-warm-pages';
import { audioFeedback } from '@/lib/audio-feedback';
import { errorEmitter } from '@/lib/firebase/error-emitter';
import { FirestorePermissionError } from '@/lib/firebase/errors';
import { auth, getDb } from '@/lib/firebase/config';
import { EmailAuthProvider, reauthenticateWithCredential } from 'firebase/auth';
import { addDoc, collection, doc, onSnapshot, serverTimestamp, where, documentId } from 'firebase/firestore';
import {
    calculateSessionsMetrics,
    formatMinutes,
    employeeShiftWindow,
    shiftWindowLabel,
    sessionsFromRecord,
} from '@/lib/attendance-logic';
import { resolveShiftDayKey } from '@/lib/time-utils';
import { runScanPipeline } from '@/lib/scan-pipeline';
import { resolveAntiSpamSetting, type ScanGuardState } from '@/lib/scan-guard';
import { createPunchWriter } from '@/lib/scan-wiring';
import { getTerminalId } from '@/lib/clock-skew';
import { buildScanAuditRow } from '@/lib/scan-audit';
import { TerminalHealthStrip } from '@/components/qr-attendance/terminal-health-strip';
import {
    buildTerminalRoster,
    filterTerminalRoster,
    summarizeTerminalRoster,
    type TerminalEmployee,
    type TerminalShiftFilter,
} from '@/lib/terminal-roster';
import { Button } from '@/components/ui/button';
import { Maximize2, Minimize2, Users, UserCheck, UserX, Clock, TrendingUp, Shield, ShieldCheck } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { StatCard } from '@/components/stat-card';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { DigitalClock } from '@/components/digital-clock';

import { subDays, startOfDay, endOfDay, isWithinInterval, parseISO, differenceInMinutes, isSameDay } from 'date-fns';
import { FileDown, Plus, Settings, Volume2, VolumeX, Camera, ChevronDown, Save, Zap, ZapOff, ScanBarcode, QrCode, CalendarCheck, Hash } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { TerminalOverlay } from '@/components/terminal-overlay';
import { ThemeToggle } from '@/components/theme-toggle';
import { useNetworkStatus } from '@/hooks/use-network-status';
import {
    queueAttendanceScan,
    flushQueuedAttendance,
    getQueuedScans,
    getQueuedCount,
    applyQueuedScans,
    subscribeAttendanceQueue,
} from '@/lib/offline/attendance-queue';


interface ScanData {
    employeeId: string;
    empNo?: string;
    name: string;
    designation: string;
    shift: string;
    profilePicture?: string;
    department?: string;
    message: string;
    time: string;
    date: string; // Added date to track across days
    success: boolean;
    type?: 'in' | 'out';
    isLate?: boolean;
    policyReason?: 'already-complete' | 'min-session-guard';
    recordedTimeIn?: string;
    recordedTimeOut?: string;
}

interface ShiftTemplate {
    id: string;
    name: string;
    startTime: string;
    endTime: string;
    gracePeriod?: number;
}

interface Employee {
    id: string;
    employeeId: string;
    name: string;
    role: string;
    position?: string;
    designation?: string;
    department?: string;
    shift?: string;
    schedule?: string;
    profilePicture?: string;
    empNo?: string;
}

interface AttendanceShift {
    clockIn?: string;
    clockOut?: string;
}

interface EmployeeAttendanceDetails {
    dayShift?: AttendanceShift;
    nightShift?: AttendanceShift;
    clockIn?: string;
    clockOut?: string;
    status?: string;
    [key: string]: any;
}

interface DailyAttendanceDoc {
    id: string;
    [employeeId: string]: EmployeeAttendanceDetails | any;
}

type TerminalTab = 'scanner' | 'daily' | 'badge' | 'numpad';

const TERMINAL_TABS: { id: TerminalTab; label: string; icon: React.ElementType }[] = [
    { id: 'scanner', label: 'Scanner kiosk', icon: ScanBarcode },
    { id: 'daily', label: 'Daily code', icon: CalendarCheck },
    { id: 'badge', label: 'ID badges', icon: QrCode },
    { id: 'numpad', label: 'Numpad', icon: Hash },
];

const SETTINGS_READY_TIMEOUT_MS = 3000;

/**
 * Waits for the first server `settings/qr-scanner` snapshot, bounded so an
 * unreachable Firestore can never leave a scan hanging at the kiosk.
 *
 * Only the first scan waits: once it has given up, later scans go straight to
 * the pipeline (with the policy still marked unknown, so nothing is refused on
 * shift time), and a snapshot that arrives meanwhile resolves it for good.
 */
async function waitForSettings(
    ready: Promise<void> | null,
    hydrated: React.MutableRefObject<boolean>,
    waited: React.MutableRefObject<boolean>
): Promise<void> {
    if (!ready || hydrated.current || waited.current) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
        ready,
        new Promise<void>((resolve) => {
            timer = setTimeout(resolve, SETTINGS_READY_TIMEOUT_MS);
        }),
    ]);
    if (timer) clearTimeout(timer);
    waited.current = true;
}

export default function QrAttendancePage() {

    const { data: rawEmployees } = useCollection<Employee>('employees');
    
    const [selectedDate, setSelectedDate] = React.useState<Date>(() => new Date());
    // The terminal follows the live calendar day until the operator picks a
    // date. Without this a kiosk left running overnight keeps querying
    // yesterday and the new day's punches never appear.
    const [followToday, setFollowToday] = React.useState(true);
    React.useEffect(() => {
        if (!followToday) return;
        const tick = () => {
            const now = new Date();
            setSelectedDate((prev) =>
                format(prev, 'yyyy-MM-dd') === format(now, 'yyyy-MM-dd') ? prev : now
            );
        };
        tick();
        const timer = window.setInterval(tick, 30_000);
        return () => window.clearInterval(timer);
    }, [followToday]);
    const handleSelectedDateChange = React.useCallback((date: Date) => {
        setFollowToday(false);
        setSelectedDate(date);
    }, []);

    // Terminal roster clock. A 20:00–05:00 night shift is one attendance day,
    // so the roster has to re-resolve its shift days on its own.
    const [rosterNow, setRosterNow] = React.useState<Date>(() => new Date());
    React.useEffect(() => {
        const timer = window.setInterval(() => setRosterNow(new Date()), 30_000);
        return () => window.clearInterval(timer);
    }, []);

    // Scoped query for daily attendance to improve performance
    const dailyAttendanceQuery = React.useMemo(() => {
        const dateKey = format(selectedDate, 'yyyy-MM-dd');
        // We also want to include yesterday for night shift carry-over
        const yesterday = new Date(selectedDate);
        yesterday.setDate(yesterday.getDate() - 1);
        const prevDateKey = format(yesterday, 'yyyy-MM-dd');
        
        return [where(documentId(), 'in', [dateKey, prevDateKey])];
    }, [selectedDate]);

    const { data: dailyAttendance } = useQueryCollection<DailyAttendanceDoc>('dailyAttendance', dailyAttendanceQuery);
    const { data: shiftTemplates } = useCollection<ShiftTemplate>('shifts');
    // HRM Settings → Work Schedules: company day/night windows + required daily hours.
    const { data: salaryConfigDocs } = useCollection<any>('salaryConfig');
    const salaryConfig = React.useMemo(
        () =>
            (salaryConfigDocs || []).find((doc: any) => doc.id === 'main') ||
            (salaryConfigDocs || [])[0] ||
            null,
        [salaryConfigDocs]
    );
    const [localScanHistory, setLocalScanHistory] = React.useState<ScanData[]>([]);
    const [scanTrace, setScanTrace] = React.useState<ScanTraceEntry[]>([]);

    // Persistent on-screen scan trace: what the scanner delivered, who matched,
    // and how far the attendance pipeline got with it.
    const recordScanTrace = React.useCallback(
        (entry: Omit<ScanTraceEntry, 'id' | 'at'> & { employeeId?: string | null }) => {
            const { employeeId, ...trace } = entry;

            setScanTrace(prev => [
                {
                    ...trace,
                    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                    at: Date.now(),
                },
                ...prev,
            ].slice(0, MAX_SCAN_TRACE));

            // Append-only audit in Firestore. The on-screen trace is capped and
            // wiped at midnight, so a punch dispute needs a durable row.
            void addDoc(collection(getDb(), 'securityLogs'), {
                ...buildScanAuditRow(
                    { ...trace, employeeId },
                    getTerminalId(),
                    new Date().toISOString()
                ),
                timestamp: serverTimestamp(),
            }).catch(() => {
                // Never block a punch on auditing.
            });
        },
        []
    );

    // Keep the trace and this device's last-scan history across reloads, but only
    // for the current day: a kiosk left running overnight starts clean.
    const traceHydratedRef = React.useRef(false);
    const historyHydratedRef = React.useRef(false);

    React.useEffect(() => {
        const today = format(new Date(), 'yyyy-MM-dd');
        let storedDay: string | null = null;
        try {
            storedDay = window.localStorage.getItem(SCAN_TRACE_DAY_KEY);
        } catch {
            storedDay = null;
        }

        // A new calendar day since this terminal last ran — drop yesterday's evidence.
        if (storedDay && storedDay !== today) {
            try {
                window.localStorage.removeItem(SCAN_TRACE_STORAGE_KEY);
                window.localStorage.removeItem(SCAN_HISTORY_STORAGE_KEY);
                window.localStorage.setItem(SCAN_TRACE_DAY_KEY, today);
            } catch {
                // Storage unavailable — a fresh mount is already empty.
            }
        } else {
            try {
                const savedHistory = window.localStorage.getItem(SCAN_HISTORY_STORAGE_KEY);
                if (savedHistory) {
                    const parsed = JSON.parse(savedHistory);
                    if (Array.isArray(parsed)) setLocalScanHistory(parsed);
                }
                const storedTrace = parseStoredScanTrace(
                    window.localStorage.getItem(SCAN_TRACE_STORAGE_KEY)
                );
                if (storedTrace.entries.length) setScanTrace(storedTrace.entries);
                window.localStorage.setItem(SCAN_TRACE_DAY_KEY, today);
            } catch {
                // Storage unavailable (private mode) — start with empty history.
            }
        }

        traceHydratedRef.current = true;
        historyHydratedRef.current = true;
    }, []);

    React.useEffect(() => {
        if (!traceHydratedRef.current) return;
        try {
            window.localStorage.setItem(
                SCAN_TRACE_STORAGE_KEY,
                serializeScanTrace(format(new Date(), 'yyyy-MM-dd'), scanTrace)
            );
        } catch {
            // Storage unavailable — the trace stays in memory for this session.
        }
    }, [scanTrace]);

    const { online: isOnline } = useNetworkStatus();
    const [queuedCount, setQueuedCount] = React.useState(0);
    const [queuedScans, setQueuedScans] = React.useState<ReturnType<typeof getQueuedScans>>([]);
    const flushingRef = React.useRef(false);

    React.useEffect(() => {
        const refreshQueue = () => {
            setQueuedCount(getQueuedCount());
            setQueuedScans(getQueuedScans());
        };
        refreshQueue();
        return subscribeAttendanceQueue(refreshQueue);
    }, []);

    const employees = React.useMemo(() => {
        return (rawEmployees || []).filter(emp => emp.role !== 'Admin');
    }, [rawEmployees]);

    const attendanceRecords = React.useMemo(() => {
        const base = (dailyAttendance || []).reduce((acc: Record<string, DailyAttendanceDoc>, doc: DailyAttendanceDoc) => {
            acc[doc.id] = doc;
            return acc;
        }, {});
        // Overlay scans captured while offline so they are visible before syncing
        return applyQueuedScans(base as Record<string, any>, queuedScans) as Record<string, DailyAttendanceDoc>;
    }, [dailyAttendance, queuedScans]);

    // Roster scope: All / Day / Night. The KPI strip and the feed follow it.
    const [shiftFilter, setShiftFilter] = React.useState<TerminalShiftFilter>('all');

    // Terminal surface. Scanning is the default; the other tabs all feed the
    // same attendance pipeline.
    const [activeTab, setActiveTab] = React.useState<TerminalTab>('scanner');

    // ── Shift-day resolution ────────────────────────────────────────────────
    // A 20:00–05:00 night shift is filed under the date it started. Viewing
    // "today" therefore has to read the previous document for night-shift staff
    // after midnight, otherwise their 05:00 clock-out looks like it was never
    // recorded and the terminal reports them as absent.
    const selectedDateKey = format(selectedDate, 'yyyy-MM-dd');
    const rosterDateKeyFor = React.useCallback(
        (emp: TerminalEmployee) =>
            resolveShiftDayKey(
                rosterNow,
                emp.shift || emp.schedule || '',
                selectedDate,
                employeeShiftWindow(emp, shiftTemplates, salaryConfig),
                salaryConfig?.gracePeriodInMinutes
            ),
        [rosterNow, selectedDate, shiftTemplates, salaryConfig]
    );

    // Combine real-time feed with persisted local history and Firestore data
    const memoizedLiveFeed = React.useMemo(() => {
        const dateKey = format(selectedDate, 'yyyy-MM-dd');
        const recordsForDate = attendanceRecords[dateKey] || {};
        
        // Use a Map to merge scans. Key: ID + Full Time + Type + Success
        // This ensures failures and multiple attempts are preserved
        const feedMap = new Map<string, ScanData>();
        
        // 1. Add local scans (Failed scans and recent successes) for the selected date
        localScanHistory.forEach(scan => {
            // Only show local scans for the selected date to avoid mixing logs from different days
            // We use .startsWith for dateKey to handle potential different date formats if any
            if (scan.date === dateKey) {
                const key = `${scan.employeeId}-${scan.time}-${scan.type}-${scan.success}`;
                feedMap.set(key, scan);
            }
        });

        // 2. Supplement with Firestore data (historical or from other kiosks)
        employees.forEach((emp: Employee) => {
            const attendance = recordsForDate[emp.id];
            if (attendance) {
                const pushFromFirestore = (timeStr: string | undefined, type: 'in' | 'out', shift: string) => {
                    if (!timeStr) return;
                    
                    // Firestore only has HH:mm. We check if a local scan already covers this.
                    const timeHHmm = timeStr.substring(0, 5);
                    const localExists = localScanHistory.some(ls => 
                        ls.employeeId === emp.id && 
                        ls.date === dateKey &&
                        ls.type === type && 
                        ls.time.startsWith(timeHHmm) &&
                        ls.success === true
                    );

                    if (!localExists) {
                        const key = `fs-${emp.id}-${timeStr}-${type}`;
                        feedMap.set(key, {
                            employeeId: emp.id || emp.employeeId,
                            empNo: emp.empNo || '',
                            name: emp.name,
                            designation: emp.position || emp.designation || 'Staff',
                            shift,
                            message: type === 'in' ? 'Clocked In' : 'Clocked Out',
                            time: timeStr.length === 5 ? `${timeStr}:00` : timeStr,
                            date: dateKey,
                            success: true,
                            profilePicture: emp.profilePicture,
                            type
                        });
                    }
                };

                if (attendance.dayShift) {
                    pushFromFirestore(attendance.dayShift.clockIn, 'in', 'Day Shift');
                    pushFromFirestore(attendance.dayShift.clockOut, 'out', 'Day Shift');
                }
                if (attendance.nightShift) {
                    pushFromFirestore(attendance.nightShift.clockIn, 'in', 'Night Shift');
                    pushFromFirestore(attendance.nightShift.clockOut, 'out', 'Night Shift');
                }
                if (!attendance.dayShift && !attendance.nightShift) {
                    pushFromFirestore(attendance.clockIn, 'in', emp.shift || emp.schedule || 'Regular Shift');
                    pushFromFirestore(attendance.clockOut, 'out', emp.shift || emp.schedule || 'Regular Shift');
                }
            }
        });

        return Array.from(feedMap.values()).sort((a, b) => {
            // Sort by time descending
            return b.time.localeCompare(a.time);
        }).slice(0, 100);
    }, [localScanHistory, attendanceRecords, employees, selectedDate]);

    // Scans this terminal has accepted, for the duplicate guard.
    const guardRef = React.useRef<ScanGuardState>({
        lastRecordedAt: 0,
        lastScannedId: null,
        lastScanTimestamp: 0,
    });
    const { toast } = useToast();
    const [isFullScreen, setIsFullScreen] = React.useState(false);
    const [showPasswordDialog, setShowPasswordDialog] = React.useState(false);
    const [password, setPassword] = React.useState('');
    const [passwordError, setPasswordError] = React.useState('');
    const [showPassword, setShowPassword] = React.useState(false);
    const [lastScanResult, setLastScanResult] = React.useState<ScanData | null>(null);
    const [lastTimedInEmployee, setLastTimedInEmployee] = React.useState<(ScanData & { timeIn?: string; timeOut?: string }) | null>(null);
    const lastScanTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
    const timeInHistoryRef = React.useRef<Record<string, string>>({});

    // --- PREMIUM SENSORY FEEDBACK (Integrated Utility) ---
    const playAudio = React.useCallback((type: 'success' | 'error' | 'warning' | 'startup') => {
        if (type === 'success') audioFeedback.playSuccess();
        else if (type === 'error') audioFeedback.playError();
        else if (type === 'warning') audioFeedback.playWarning();
        else if (type === 'startup') audioFeedback.playStartup();
    }, []);

    // Startup Sound Effect
    useEffect(() => {
        const timer = setTimeout(() => {
            playAudio('startup');
        }, 1000);
        return () => clearTimeout(timer);
    }, [playAudio]);

    // Settings State
    const [settings, setSettings] = React.useState({
        voice: true,
        quality: '720p',
        antiSpam: true,
        restrictTime: true,
        lockCompletedDay: true,
        earlyTimeoutMinutes: 0,
        // LogicOwl 1D/2D gun (USB / Bluetooth HID keyboard wedge)
        barcodeScanner: true
    });
    const isInitialLoad = React.useRef(true);

    // The punch policy must come from the stored document, not from the startup
    // defaults: `restrictTime` starts `true` while the saved value may be
    // `false`. The first scan waits for the snapshot (see `waitForSettings`),
    // and until that snapshot lands the pipeline is not allowed to refuse a
    // punch on shift time. The ref mirrors the state so the scanner reads the
    // resolved values without a stale render closure.
    const settingsStateRef = React.useRef(settings);
    const settingsHydratedRef = React.useRef(false);
    const settingsWaitedRef = React.useRef(false);
    const settingsReadyRef = React.useRef<Promise<void> | null>(null);
    const resolveSettingsReadyRef = React.useRef<(() => void) | null>(null);
    if (!settingsReadyRef.current) {
        let resolveReady: () => void = () => {};
        settingsReadyRef.current = new Promise<void>((resolve) => {
            resolveReady = resolve;
        });
        resolveSettingsReadyRef.current = resolveReady;
    }

    const applySettings = React.useCallback((next: typeof settings, fromCache: boolean) => {
        settingsStateRef.current = next;
        setSettings(next);
        // A cache snapshot can be empty or stale (the saved `restrictTime` may
        // have changed since this browser last synced), so it must not settle
        // the punch policy. Only the server answer does.
        if (!fromCache && !settingsHydratedRef.current) {
            settingsHydratedRef.current = true;
            resolveSettingsReadyRef.current?.();
        }
    }, []);

    // Sync settings with Firestore
    useEffect(() => {
        const db = getDb();
        const settingsRef = doc(db, 'settings', 'qr-scanner');

        const unsubscribe = onSnapshot(settingsRef, { includeMetadataChanges: true }, (snapshot) => {
            const prev = settingsStateRef.current;
            let next = prev;

            if (snapshot.exists()) {
                const data = snapshot.data();
                // Only values of the expected type are applied. A legacy or
                // partial document can therefore never switch the LogicOwl gun
                // off by omitting (or malforming) its key: the gun is this
                // terminal's default input, while the camera starts paused.
                next = {
                    ...prev,
                    voice: typeof data.voice === 'boolean' ? data.voice : prev.voice,
                    // Duplicate protection defaults on: a legacy or partial
                    // document that omits (or malforms) the key keeps the badge
                    // cooldown, and only an explicit `false` turns it off.
                    antiSpam: resolveAntiSpamSetting(data.antiSpam),
                    restrictTime: typeof data.restrictTime === 'boolean' ? data.restrictTime : prev.restrictTime,
                    lockCompletedDay: typeof data.lockCompletedDay === 'boolean' ? data.lockCompletedDay : prev.lockCompletedDay,
                    earlyTimeoutMinutes: typeof data.earlyTimeoutMinutes === 'number' && data.earlyTimeoutMinutes >= 0 ? data.earlyTimeoutMinutes : prev.earlyTimeoutMinutes,
                    barcodeScanner: typeof data.barcodeScanner === 'boolean' ? data.barcodeScanner : prev.barcodeScanner,
                    quality: typeof data.quality === 'string' ? data.quality : prev.quality,
                };
            }

            isInitialLoad.current = false;
            // A missing document still counts as resolved once the server
            // answers: the stored policy is simply absent, and the terminal
            // must not wait forever for it.
            applySettings(next, snapshot.metadata.fromCache);
        });

        return () => unsubscribe();
    }, [applySettings]);

    // --- PERSISTENCE FOR SCANS ----
    // Hydration happens with the scan trace above, so both stores are dropped
    // together when the calendar day changes; saving waits for that hydration.
    React.useEffect(() => {
        if (!historyHydratedRef.current) return;
        localStorage.setItem(SCAN_HISTORY_STORAGE_KEY, JSON.stringify(localScanHistory.slice(0, 100)));
    }, [localScanHistory]);

    const updateSetting = React.useCallback(async (key: string, value: any) => {
        const newSettings = { ...settingsStateRef.current, [key]: value };
        settingsStateRef.current = newSettings;
        setSettings(newSettings);
        
        // Autosave to Firestore
        try {
            await setDocument('settings', 'qr-scanner', newSettings);
        } catch (error) {
            console.error('Error saving settings:', error);
            toast({
                title: "Sync Error",
                description: "Could not save settings to cloud.",
                variant: "destructive"
            });
        }
    }, [settings, toast]);

    // Manual Entry State
    const [showManualEntry, setShowManualEntry] = React.useState(false);
    const [manualEntryData, setManualEntryData] = React.useState({ employeeId: '', type: 'in' });


    const speak = React.useCallback((text: string) => {
        if (!settings.voice || !('speechSynthesis' in window)) return;

        // Cancel any ongoing speech
        window.speechSynthesis.cancel();

        const utterance = new SpeechSynthesisUtterance(text);
        utterance.rate = 0.95; // Slightly slower for clearer pronunciation
        utterance.pitch = 1.0;
        utterance.volume = 1.0;

        // Get all available voices
        const voices = window.speechSynthesis.getVoices();

        // Try to find Filipino/Philippines voice with multiple fallback patterns
        const phVoice = voices.find(v =>
            // Exact language matches
            v.lang === 'en-PH' ||
            v.lang === 'fil-PH' ||
            v.lang === 'tl-PH' || // Tagalog
            // Language code variations
            v.lang.startsWith('en-PH') ||
            v.lang.startsWith('fil') ||
            v.lang.startsWith('tl') ||
            // Name-based matching (case-insensitive)
            v.name.toLowerCase().includes('philippines') ||
            v.name.toLowerCase().includes('filipino') ||
            v.name.toLowerCase().includes('tagalog') ||
            v.name.toLowerCase().includes('pilipino')
        );

        if (phVoice) {
            utterance.voice = phVoice;
            console.log('Using Filipino voice:', phVoice.name, phVoice.lang);
        } else {
            // Fallback: Try to find any English voice from Asia region
            const asianEnglishVoice = voices.find(v =>
                v.lang.startsWith('en-') && (
                    v.lang.includes('SG') || // Singapore
                    v.lang.includes('IN') || // India
                    v.lang.includes('HK')    // Hong Kong
                )
            );
            if (asianEnglishVoice) {
                utterance.voice = asianEnglishVoice;
                console.log('Using Asian English voice:', asianEnglishVoice.name);
            } else {
                console.log('No Filipino voice found, using default. Available voices:', voices.map(v => `${v.name} (${v.lang})`));
            }
        }

        window.speechSynthesis.speak(utterance);
    }, [settings.voice]);

    const testVoice = React.useCallback(() => {
        speak("Testing voice feedback. If you hear this, sound is working correctly.");
        toast({
            title: "Voice Test",
            description: "Attempting to play audio feedback...",
        });
    }, [speak, toast]);

    // The terminal only wires the pipeline up; resolve, guard, punch and feed
    // all live in scan-pipeline.ts so they are covered by tests.
    const handleQrScan = React.useCallback(async (scannedText: string, options?: { employeeId?: string }) => {
        const presentResult = (scan: ScanData) => {
            if (lastScanTimerRef.current) {
                clearTimeout(lastScanTimerRef.current);
                lastScanTimerRef.current = null;
            }
            if (scan.success) {
                const historyKey = `${scan.date}_${scan.employeeId}`;
                if (scan.type === 'in') {
                    timeInHistoryRef.current[historyKey] = scan.time;
                }
                setLastTimedInEmployee((prev) => {
                    if (scan.type === 'in') {
                        return { ...scan, timeIn: scan.time, timeOut: undefined };
                    }
                    const rec = attendanceRecords[scan.date]?.[scan.employeeId];
                    const sessions = Array.isArray(rec?.sessions) ? rec.sessions : [];
                    const lastSessionIn = sessions.length > 0 ? sessions[sessions.length - 1]?.clockIn : undefined;
                    const isNightShift = String(scan.shift || '').toLowerCase().includes('night');
                    const shiftClockIn = isNightShift
                        ? (rec?.nightShift?.clockIn || rec?.dayShift?.clockIn)
                        : (rec?.dayShift?.clockIn || rec?.nightShift?.clockIn);
                    const rawTimeIn =
                        timeInHistoryRef.current[historyKey] ||
                        (prev?.employeeId === scan.employeeId && prev.timeIn ? prev.timeIn : undefined) ||
                        lastSessionIn ||
                        shiftClockIn;
                    const resolvedTimeIn = rawTimeIn && /^\d{2}:\d{2}$/.test(rawTimeIn) ? `${rawTimeIn}:00` : rawTimeIn;
                    return { ...scan, timeIn: resolvedTimeIn, timeOut: scan.time };
                });
            }
            // Kiosk mode shows the same result card. Suppressing it left the
            // operator with only the audio cue, so a recorded punch could look
            // as if no attendance details ever appeared.
            setLastScanResult(scan);
            lastScanTimerRef.current = setTimeout(() => {
                setLastScanResult(null);
                lastScanTimerRef.current = null;
            }, 2500);
        };

        // A scan that lands before the first snapshot waits for it, so the
        // stored `restrictTime: false` is honoured instead of the startup
        // default. If the document never arrives the policy is unknown and the
        // pipeline is not allowed to refuse the punch on shift time.
        await waitForSettings(
            settingsReadyRef.current,
            settingsHydratedRef,
            settingsWaitedRef
        );
        const policy = settingsStateRef.current;
        const policyKnown = settingsHydratedRef.current;

        await runScanPipeline(scannedText, options, {
            employees,
            attendanceRecords,
            antiSpam: policy.antiSpam,
            restrictTime: policyKnown ? policy.restrictTime : false,
            lockCompletedDay: policy.lockCompletedDay,
            minSessionMinutes: policy.earlyTimeoutMinutes,
            shiftTemplates,
            salaryConfig,
            now: new Date(),
            isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
            terminalId: getTerminalId(),
            selfTestCode: LOGICOWL_SELF_TEST_CODE,
            guard: guardRef.current,
            writePunch: createPunchWriter(getDb()),
            queueScan: queueAttendanceScan,
            onQueued: () => setQueuedCount(getQueuedCount()),
            reportWriteFailure: (dateKey, payload) => {
                errorEmitter.emit('permission-error', new FirestorePermissionError({
                    path: `dailyAttendance/${dateKey}`,
                    operation: 'write',
                    requestResourceData: payload,
                }));
            },
            trace: recordScanTrace,
            toast,
            playAudio,
            speak,
            showResult: presentResult,
            pushHistory: (scan) => setLocalScanHistory(prev => [scan, ...prev].slice(0, 100)),
            onInstantPreview: (scan, voiceMsg) => {
                setLocalScanHistory(prev => [scan, ...prev].slice(0, 100));
                presentResult(scan);
                playAudio('success');
                speak(voiceMsg);
            },
            onRevertPreview: (employeeId, dateKey) => {
                setLocalScanHistory(prev => prev.filter((item, idx) => !(idx === 0 && item.employeeId === employeeId && item.date === dateKey)));
                setLastScanResult(null);
            },
        });
    }, [employees, attendanceRecords, toast, speak, playAudio, shiftTemplates, salaryConfig, recordScanTrace]);

    // Tab panels hand their payloads to the same pipeline the camera and gun use.
    const handleRecordDailyPass = React.useCallback(
        async (payload: string, employeeId: string) => {
            await handleQrScan(payload, { employeeId });
        },
        [handleQrScan]
    );

    const handleTestBadgeScan = React.useCallback(
        async (value: string) => {
            await handleQrScan(value);
        },
        [handleQrScan]
    );

    const handleNumpadSubmit = React.useCallback(
        async (value: string) => {
            await handleQrScan(value);
        },
        [handleQrScan]
    );

    // ── LogicOwl 1D/2D barcode scanner (USB / Bluetooth HID) ────────────────
    // The gun types the badged code into the terminal; it runs through the very
    // same attendance pipeline as the camera, so shifts, lateness, offline
    // queueing and the realtime feed all behave identically.
    const logicOwl = useLogicOwlScanner({
        enabled: settings.barcodeScanner,
        onScan: handleQrScan,
        minLength: 2,
    });

    // One tap before handing the terminal over: drop the on-screen trace, the
    // stored trace and this device's last-scan history. Attendance records in
    // Firestore are never touched.
    const resetLogicOwl = logicOwl.reset;

    const clearScanHistory = React.useCallback(() => {
        setScanTrace([]);
        setLocalScanHistory([]);
        resetLogicOwl();
        try {
            window.localStorage.removeItem(SCAN_TRACE_STORAGE_KEY);
            window.localStorage.removeItem('yamashita_attendance_history');
        } catch {
            // Storage unavailable (private mode) — the in-memory state is cleared.
        }
        toast({
            title: 'Terminal history cleared',
            description: 'Scan trace and last-scan history removed from this terminal. Recorded attendance is untouched.'
        });
    }, [resetLogicOwl, toast]);

    // Midnight rollover: a new calendar day wipes the previous day's trace and
    // history automatically, whether or not the previous shift tapped Clear.
    React.useEffect(() => {
        const rollOver = () => {
            const today = format(new Date(), 'yyyy-MM-dd');
            let current: string | null = null;
            try {
                current = window.localStorage.getItem(SCAN_TRACE_DAY_KEY);
            } catch {
                return;
            }
            if (current === today) return;

            setScanTrace([]);
            setLocalScanHistory([]);
            resetLogicOwl();
            try {
                window.localStorage.removeItem(SCAN_TRACE_STORAGE_KEY);
                window.localStorage.removeItem(SCAN_HISTORY_STORAGE_KEY);
                window.localStorage.setItem(SCAN_TRACE_DAY_KEY, today);
            } catch {
                // Storage unavailable — the in-memory state is already cleared.
            }
        };

        const timer = window.setInterval(rollOver, 60_000);
        document.addEventListener('visibilitychange', rollOver);
        return () => {
            window.clearInterval(timer);
            document.removeEventListener('visibilitychange', rollOver);
        };
    }, [resetLogicOwl]);



    const flushOfflineScans = React.useCallback(async () => {
        if (typeof navigator === 'undefined' || !navigator.onLine) return;
        if (flushingRef.current) return;
        const pending = getQueuedScans();
        if (!pending.length) return;
        flushingRef.current = true;
        try {
            // Replay each queued scan through the punch transaction: it writes
            // only that employee's key and skips a punch id already committed.
            const synced = await flushQueuedAttendance(createPunchWriter(getDb()));
            setQueuedCount(getQueuedCount());
            if (synced > 0) {
                toast({ title: 'Offline scans synced', description: `${synced} queued attendance scan${synced === 1 ? '' : 's'} uploaded.` });
            }
        } finally {
            flushingRef.current = false;
        }
    }, [toast]);

    React.useEffect(() => {
        flushOfflineScans();
        window.addEventListener('online', flushOfflineScans);
        return () => window.removeEventListener('online', flushOfflineScans);
    }, [flushOfflineScans]);

    const handleExport = React.useCallback(() => {
        const csvRows: string[][] = [
            ['Employee ID', 'Name', 'Department', 'Shift', 'Shift Window', 'Shift Date', 'Clock In', 'Clock Out', 'Hours', 'Overtime', 'Status']
        ];

        (employees || []).forEach((emp: Employee) => {
            // Every shift is exported on its own shift day, so a night shift that
            // closes at 05:00 still lands on the date it started.
            const shiftDateKey = rosterDateKeyFor(emp);
            const record = attendanceRecords[shiftDateKey]?.[emp.id];
            if (!record) return;

            const shiftName = emp.shift || emp.schedule || 'Regular Shift';
            const sessions = sessionsFromRecord(record, shiftName, salaryConfig);
            if (!sessions.length && !record.clockIn && !record.clockOut) return;

            const metrics = sessions.length
                ? calculateSessionsMetrics(sessions, salaryConfig, shiftName)
                : null;

            csvRows.push([
                emp.employeeId || emp.id,
                emp.name,
                emp.department || 'N/A',
                shiftName,
                shiftWindowLabel(employeeShiftWindow(emp, shiftTemplates, salaryConfig)),
                shiftDateKey,
                sessions[0]?.clockIn || record.clockIn || '-',
                metrics?.clockOut || record.clockOut || '-',
                metrics ? formatMinutes(metrics.netWorkMinutes) : '-',
                metrics && metrics.overtimeMinutes > 0 ? formatMinutes(metrics.overtimeMinutes) : '-',
                record.status || 'Present',
            ]);
        });

        const csvContent = "data:text/csv;charset=utf-8," + csvRows.map(e => e.join(",")).join("\n");
        const encodedUri = encodeURI(csvContent);
        const link = document.createElement("a");
        link.setAttribute("href", encodedUri);
        link.setAttribute("download", `attendance_report_${selectedDateKey}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);

        toast({
            title: "Report Exported",
            description: `${Math.max(0, csvRows.length - 1)} attendance record(s) across all shifts downloaded.`
        });
    }, [attendanceRecords, employees, rosterDateKeyFor, salaryConfig, selectedDateKey, shiftTemplates, toast]);

    const handleManualEntrySubmit = async () => {
        if (!manualEntryData.employeeId) return;

        const employee = employees.find(e => e.id === manualEntryData.employeeId);
        if (!employee) {
            toast({ variant: "destructive", title: "Error", description: "Employee not found." });
            return;
        }

        // Simulate scan
        await handleQrScan(employee.id); // This reuses the main logic
        setShowManualEntry(false);
        setManualEntryData({ employeeId: '', type: 'in' });
    };



    // Roster rows, each read on the employee's own shift day (a 20:00–05:00
    // night shift stays on the date it started). The roster/KPI engine is pure
    // so the cross-midnight behaviour is covered by tests.
    const terminalRoster = React.useMemo(
        () =>
            buildTerminalRoster(
                employees,
                attendanceRecords,
                rosterDateKeyFor,
                salaryConfig,
                shiftTemplates,
                localScanHistory
            ),
        [employees, attendanceRecords, rosterDateKeyFor, salaryConfig, shiftTemplates, localScanHistory]
    );

    const dailyStats = React.useMemo(
        () => summarizeTerminalRoster(terminalRoster, employees, shiftFilter),
        [terminalRoster, employees, shiftFilter]
    );

    const employeeList = React.useMemo(
        () => filterTerminalRoster(terminalRoster, shiftFilter),
        [terminalRoster, shiftFilter]
    );


    // Enter kiosk mode. The in-app layout always switches, even when the
    // browser refuses the Fullscreen API (embedded webviews, iOS Safari), so
    // the expand button never silently does nothing.
    const enterFullScreen = React.useCallback(() => {
        // Kiosk mode is a scanning surface; keep the tab panels out of it.
        setActiveTab('scanner');
        setIsFullScreen(true);
        if (typeof document === 'undefined') return;
        if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
            document.documentElement.requestFullscreen().catch((err) => {
                console.warn('Browser fullscreen unavailable — staying in in-app kiosk mode.', err);
            });
        }
    }, []);

    // Exit kiosk mode (after password validation)
    const exitFullScreen = React.useCallback(() => {
        setIsFullScreen(false);
        if (typeof document === 'undefined') return;
        if (document.exitFullscreen && document.fullscreenElement) {
            document.exitFullscreen().catch((err) => {
                console.warn('Unable to leave browser fullscreen.', err);
            });
        }
    }, []);

    // Re-authenticate the signed-in operator instead of checking a public
    // NEXT_PUBLIC password (which was embedded in the browser bundle).
    const validatePassword = React.useCallback(async () => {
        const firebaseUser = auth.currentUser;
        if (!firebaseUser?.email) {
            setPasswordError('Your session expired. Sign in again before leaving kiosk mode.');
            return;
        }
        try {
            const credential = EmailAuthProvider.credential(firebaseUser.email, password);
            await reauthenticateWithCredential(firebaseUser, credential);
            exitFullScreen();
            setShowPasswordDialog(false);
            setPassword('');
            setPasswordError('');
            toast({ title: 'Success', description: 'Exited full-screen mode.' });
        } catch {
            setPasswordError('Incorrect password. Please try again.');
        }
    }, [password, exitFullScreen, toast]);

    // Handle exit request (show password dialog)
    const handleExitRequest = React.useCallback(() => {
        if (isFullScreen) {
            setShowPasswordDialog(true);
            setPassword('');
            setPasswordError('');
        } else {
            enterFullScreen();
        }
    }, [isFullScreen, enterFullScreen]);

    // Handle password dialog cancel
    const handlePasswordCancel = React.useCallback(() => {
        setShowPasswordDialog(false);
        setPassword('');
        setPasswordError('');
    }, []);

    // Listen for fullscreen changes
    React.useEffect(() => {
        const handleFullScreenChange = () => {
            setIsFullScreen(!!document.fullscreenElement);
        };

        document.addEventListener('fullscreenchange', handleFullScreenChange);
        return () => document.removeEventListener('fullscreenchange', handleFullScreenChange);
    }, []);

    // Kiosk mode must sit above the dashboard chrome and outside the animated
    // page-transition wrapper, so flag the body while it is active.
    React.useEffect(() => {
        if (typeof document === 'undefined') return;
        document.body.classList.toggle('ymp-kiosk', isFullScreen);
        return () => document.body.classList.remove('ymp-kiosk');
    }, [isFullScreen]);

    // Department breakdown for the kiosk shift summary.
    const departmentSummary = React.useMemo(() => {
        const map = new Map<string, { name: string; total: number; present: number; late: number; absent: number }>();
        (employeeList || []).forEach((emp: any) => {
            const name = (emp.department || 'Unassigned').trim() || 'Unassigned';
            const entry = map.get(name) || { name, total: 0, present: 0, late: 0, absent: 0 };
            entry.total += 1;
            if (emp.timeIn || emp.timeOut) {
                entry.present += 1;
                if (emp.isLate && emp.timeIn) entry.late += 1;
            } else {
                entry.absent += 1;
            }
            map.set(name, entry);
        });
        return Array.from(map.values()).sort((a, b) => b.absent - a.absent || a.name.localeCompare(b.name));
    }, [employeeList]);

    // ── Kiosk idle screensaver ───────────────────────────────────────────────
    const KIOSK_IDLE_STORAGE_KEY = 'yamashita-kiosk-idle-seconds';
    const KIOSK_SUMMARY_STORAGE_KEY = 'yamashita-kiosk-summary-seconds';
    const KIOSK_SPLIT_STORAGE_KEY = 'yamashita-kiosk-split';
    const [kioskIdleSeconds, setKioskIdleSeconds] = React.useState(60);
    const [kioskSummarySeconds, setKioskSummarySeconds] = React.useState(20);
    const [kioskSplit, setKioskSplit] = React.useState(40);
    const [lastActivity, setLastActivity] = React.useState(() => Date.now());
    const [isKioskIdle, setIsKioskIdle] = React.useState(false);
    const lastActivityRef = React.useRef(0);

    // Throttled so pointer movement cannot re-render the terminal repeatedly.
    const markKioskActivity = React.useCallback((force = false) => {
        const now = Date.now();
        if (!force && now - lastActivityRef.current < 1000) return;
        lastActivityRef.current = now;
        setLastActivity(now);
    }, []);

    React.useEffect(() => {
        if (!isFullScreen) {
            setIsKioskIdle(false);
            return;
        }
        markKioskActivity(true);
        const wake = () => markKioskActivity();
        const events = ['pointerdown', 'pointermove', 'keydown', 'touchstart', 'wheel'] as const;
        events.forEach((event) => window.addEventListener(event, wake, { passive: true }));
        return () => events.forEach((event) => window.removeEventListener(event, wake));
    }, [isFullScreen, markKioskActivity]);

    React.useEffect(() => {
        if (!isFullScreen) return;
        const check = () => setIsKioskIdle(Date.now() - lastActivity > kioskIdleSeconds * 1000);
        check();
        const timer = window.setInterval(check, 1000);
        return () => window.clearInterval(timer);
    }, [isFullScreen, lastActivity, kioskIdleSeconds]);

    // Each terminal can override the idle timeout; System Settings holds the default.
    React.useEffect(() => {
        try {
            const stored = Number(window.localStorage.getItem(KIOSK_IDLE_STORAGE_KEY));
            if (stored && stored >= 10) setKioskIdleSeconds(stored);
            const storedSummary = window.localStorage.getItem(KIOSK_SUMMARY_STORAGE_KEY);
            if (storedSummary !== null) setKioskSummarySeconds(Number(storedSummary));
            const storedSplit = Number(window.localStorage.getItem(KIOSK_SPLIT_STORAGE_KEY));
            if (storedSplit >= 25 && storedSplit <= 65) setKioskSplit(storedSplit);
        } catch {
            // Storage unavailable (private mode) — keep the default.
        }
    }, []);

    React.useEffect(() => {
        const db = getDb();
        const unsubscribe = onSnapshot(doc(db, 'settings', 'main'), (snapshot) => {
            let hasDeviceOverride = false;
            try {
                hasDeviceOverride = !!window.localStorage.getItem(KIOSK_IDLE_STORAGE_KEY);
            } catch {
                hasDeviceOverride = false;
            }
            const remote = snapshot.data()?.kioskIdleSeconds;
            if (!hasDeviceOverride && typeof remote === 'number' && remote >= 10) {
                setKioskIdleSeconds(remote);
            }

            let hasSummaryOverride = false;
            try {
                hasSummaryOverride = !!window.localStorage.getItem(KIOSK_SUMMARY_STORAGE_KEY);
            } catch {
                hasSummaryOverride = false;
            }
            const remoteSummary = snapshot.data()?.kioskSummarySeconds;
            if (!hasSummaryOverride && typeof remoteSummary === 'number' && remoteSummary >= 0) {
                setKioskSummarySeconds(remoteSummary);
            }
        });
        return () => unsubscribe();
    }, []);

    const updateKioskIdleSeconds = React.useCallback((seconds: number) => {
        setKioskIdleSeconds(seconds);
        try {
            window.localStorage.setItem(KIOSK_IDLE_STORAGE_KEY, String(seconds));
        } catch {
            // Storage unavailable (private mode) — the change lasts this session only.
        }
        markKioskActivity(true);
    }, [markKioskActivity]);

    const updateKioskSummarySeconds = React.useCallback((seconds: number) => {
        setKioskSummarySeconds(seconds);
        try {
            window.localStorage.setItem(KIOSK_SUMMARY_STORAGE_KEY, String(seconds));
        } catch {
            // Storage unavailable (private mode) — the change lasts this session only.
        }
        markKioskActivity(true);
    }, [markKioskActivity]);

    const updateKioskSplit = React.useCallback((percent: number) => {
        const next = Math.min(65, Math.max(25, Math.round(percent)));
        setKioskSplit(next);
        try {
            window.localStorage.setItem(KIOSK_SPLIT_STORAGE_KEY, String(next));
        } catch {
            // Storage unavailable (private mode) — the change lasts this session only.
        }
        markKioskActivity(true);
    }, [markKioskActivity]);

    // Any recorded scan counts as activity and wakes the screen.
    React.useEffect(() => {
        markKioskActivity(true);
    }, [localScanHistory.length, lastScanResult, markKioskActivity]);

    // Keyboard shortcuts with password protection. A barcode burst must win
    // over single-key shortcuts, so the check is read through a stable ref.
    const isScannerBurstActive = logicOwl.isCapturing;
    React.useEffect(() => {
        const handleKeyPress = (e: KeyboardEvent) => {
            // A badge is mid-scan — never treat its characters as shortcuts.
            if (isScannerBurstActive()) return;
            // F key to toggle (enter or request exit)
            if ((e.key === 'F11' || e.key === 'f') && !e.ctrlKey && !e.altKey) {
                e.preventDefault();
                handleExitRequest();
            }
            // ESC key to request exit (if in full-screen)
            if (e.key === 'Escape' && isFullScreen) {
                e.preventDefault();
                setShowPasswordDialog(true);
                setPassword('');
                setPasswordError('');
            }
        };

        window.addEventListener('keydown', handleKeyPress);
        return () => window.removeEventListener('keydown', handleKeyPress);
    }, [isFullScreen, handleExitRequest, isScannerBurstActive]);

    // Preload voices and handle voice loading
    React.useEffect(() => {
        if ('speechSynthesis' in window) {
            // Initial load
            window.speechSynthesis.getVoices();

            // Some browsers need this event to load voices
            const loadVoices = () => {
                window.speechSynthesis.getVoices();
            };

            if (window.speechSynthesis.onvoiceschanged !== undefined) {
                window.speechSynthesis.onvoiceschanged = loadVoices;
            }

            return () => {
                if (window.speechSynthesis.onvoiceschanged !== undefined) {
                    window.speechSynthesis.onvoiceschanged = null;
                }
            };
        }
    }, []);






    return (
        <div className="relative flex h-[100dvh] min-h-[100dvh] flex-col overflow-x-hidden bg-background font-sans text-foreground selection:bg-primary/10">
            <OfflineWarmPages />
            {(!isOnline || queuedCount > 0) && (
                <div className={cn(
                    'flex items-center justify-center gap-2 border-b px-4 py-2 text-[12px] font-medium',
                    isOnline ? 'border-warning/30 bg-warning/10 text-warning' : 'border-destructive/30 bg-destructive/10 text-destructive'
                )}>
                    <ZapOff className="h-4 w-4" />
                    <span>
                        {isOnline
                            ? `${queuedCount} offline attendance scan${queuedCount === 1 ? '' : 's'} waiting to sync…`
                            : 'Offline mode — QR scans are saved on this device and will sync automatically when the network returns.'}
                    </span>
                </div>
            )}
            {/* Background Decorative Elements */}
            <div className="absolute inset-0 overflow-hidden pointer-events-none">
                <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-primary/5 blur-[120px] rounded-full" />
                <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-slate-300/10 blur-[120px] rounded-full" />
            </div>

            <TerminalOverlay isFullScreen={isFullScreen} />

            {/* Header Section - Modern & Brand Aligned */}
            {!isFullScreen && (
                <header className="relative z-10 flex flex-wrap items-center justify-between gap-3 border-b border-border/70 bg-card/80 px-4 py-3 backdrop-blur-md sm:px-6">
                    <div className="flex items-center gap-4">
                        <div className="grid h-10 w-10 place-items-center rounded-2xl bg-primary/10 ring-1 ring-primary/15">
                            <Camera className="h-5 w-5 text-primary" />
                        </div>
                        <div>
                            <h1 className="text-lg font-semibold tracking-tight text-foreground leading-none">
                                QR Attendance <span className="text-primary">Portal</span>
                            </h1>
                            <div className="flex items-center gap-2 mt-1">
                                <span className="flex h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                <span className="text-[9px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">Terminal live • {format(new Date(), 'MMM dd, yyyy')}</span>
                            </div>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                        <ThemeToggle />
                        

                        <Button
                            variant="ghost"
                            size="icon"
                            className="h-9 w-9 rounded-xl"
                            onClick={() => setShowManualEntry(true)}
                        >
                            <Plus className="h-4 w-4 text-muted-foreground" />
                        </Button>

                        <div className="mx-1 h-4 w-px bg-border/70" />

                        <Popover>
                            <PopoverTrigger asChild>
                                <Button
                                    variant="outline"
                                    size="sm"
                                    className="h-9 gap-2 rounded-xl px-3 font-semibold"
                                    title="Attendance security policy"
                                >
                                    <ShieldCheck className={cn(
                                        "h-3.5 w-3.5",
                                        settings.lockCompletedDay ? "text-emerald-500" : "text-muted-foreground"
                                    )} />
                                    <span className="text-xs">Policy</span>
                                </Button>
                            </PopoverTrigger>
                            <PopoverContent align="end" className="w-80 rounded-2xl p-4 space-y-4">
                                <div className="space-y-1">
                                    <div className="flex items-center gap-2">
                                        <ShieldCheck className="h-4 w-4 text-primary" />
                                        <h4 className="text-sm font-semibold">Terminal Security Policy</h4>
                                    </div>
                                    <p className="text-[11px] text-muted-foreground">
                                        Controls duplicate Time In/Out protection and shift enforcement.
                                    </p>
                                </div>

                                <div className="space-y-3">
                                    <div className="flex items-center justify-between gap-3">
                                        <div className="space-y-0.5">
                                            <Label className="text-xs font-semibold">Daily Punch Lock (1x In/Out)</Label>
                                            <p className="text-[10px] text-muted-foreground">
                                                Block extra scans once Time In &amp; Time Out are both recorded.
                                            </p>
                                        </div>
                                        <Switch
                                            checked={settings.lockCompletedDay}
                                            onCheckedChange={(val) => updateSetting('lockCompletedDay', val)}
                                        />
                                    </div>

                                    <div className="space-y-1.5">
                                        <Label className="text-xs font-semibold">Early Time-Out Guard</Label>
                                        <Select
                                            value={String(settings.earlyTimeoutMinutes)}
                                            onValueChange={(val) => updateSetting('earlyTimeoutMinutes', Number(val))}
                                        >
                                            <SelectTrigger className="h-8 text-xs">
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="0">Instant — No delay (Recommended)</SelectItem>
                                                <SelectItem value="3">3 minutes</SelectItem>
                                                <SelectItem value="5">5 minutes</SelectItem>
                                                <SelectItem value="10">10 minutes</SelectItem>
                                                <SelectItem value="15">15 minutes</SelectItem>
                                                <SelectItem value="30">30 minutes</SelectItem>
                                            </SelectContent>
                                        </Select>
                                        <p className="text-[10px] text-muted-foreground">
                                            Optional wait time after Time In before allowing Time Out.
                                        </p>
                                    </div>

                                    <div className="flex items-center justify-between gap-3">
                                        <div className="space-y-0.5">
                                            <Label className="text-xs font-semibold">Strict Shift Window</Label>
                                            <p className="text-[10px] text-muted-foreground">
                                                Enforce scheduled shift hours on Time In.
                                            </p>
                                        </div>
                                        <Switch
                                            checked={settings.restrictTime}
                                            onCheckedChange={(val) => updateSetting('restrictTime', val)}
                                        />
                                    </div>

                                    <div className="flex items-center justify-between gap-3">
                                        <div className="space-y-0.5">
                                            <Label className="text-xs font-semibold">Badge Anti-Spam (8s)</Label>
                                            <p className="text-[10px] text-muted-foreground">
                                                Ignore rapid repeat scans of the same badge.
                                            </p>
                                        </div>
                                        <Switch
                                            checked={settings.antiSpam}
                                            onCheckedChange={(val) => updateSetting('antiSpam', val)}
                                        />
                                    </div>

                                    <div className="flex items-center justify-between gap-3">
                                        <div className="space-y-0.5">
                                            <Label className="text-xs font-semibold">Voice Announcements</Label>
                                            <p className="text-[10px] text-muted-foreground">
                                                Speak status and policy alerts aloud.
                                            </p>
                                        </div>
                                        <Switch
                                            checked={settings.voice}
                                            onCheckedChange={(val) => updateSetting('voice', val)}
                                        />
                                    </div>
                                </div>
                            </PopoverContent>
                        </Popover>

                        <Button
                            variant="outline"
                            size="sm"
                            className="h-9 gap-2 rounded-xl px-3 font-semibold"
                            onClick={handleExitRequest}
                        >
                            <Maximize2 className="h-3.5 w-3.5" />
                            <span className="text-xs">Kiosk</span>
                        </Button>

                        <Button
                            variant="outline"
                            size="sm"
                            className="h-9 gap-2 rounded-xl px-3 font-semibold"
                            onClick={handleExport}
                        >
                            <FileDown className="h-3.5 w-3.5" />
                            <span className="text-xs">Export</span>
                        </Button>
                    </div>
                </header>
            )}

            {/* Terminal tabs. Scanning is the default surface; every panel feeds
                the same attendance pipeline. */}
            {!isFullScreen && (
                <div className="relative z-10 flex flex-wrap items-center gap-1 border-b border-border/70 bg-card/70 px-3 py-2 backdrop-blur-md sm:px-6">
                    {TERMINAL_TABS.map((tab) => {
                        const Icon = tab.icon;
                        return (
                            <button
                                key={tab.id}
                                type="button"
                                onClick={() => setActiveTab(tab.id)}
                                aria-pressed={activeTab === tab.id}
                                className={cn(
                                    'flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors',
                                    activeTab === tab.id
                                        ? 'bg-primary text-primary-foreground shadow-sm shadow-primary/20'
                                        : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                                )}
                            >
                                <Icon className="h-3.5 w-3.5" />
                                {tab.label}
                            </button>
                        );
                    })}
                </div>
            )}

            {/* Main Content Area */}
            <main className={cn(
                "relative flex flex-1 flex-col transition-all duration-700",
                isFullScreen
                    ? "fixed inset-0 z-[90] gap-0 overflow-hidden bg-background p-0 dark:bg-[radial-gradient(circle_at_top,_#0b1220,_#050505_62%)]"
                    : activeTab === 'scanner'
                        ? "z-10 gap-4 overflow-y-auto p-3 sm:p-4 lg:overflow-hidden"
                        : "z-10 gap-4 overflow-y-auto p-3 sm:p-4"
            )}>
                {activeTab === 'scanner' ? (
                <>
                {/* Answers "did that punch land?" from the scan audit, so a
                    dispute no longer needs a manual Firestore query. */}
                <TerminalHealthStrip className={isFullScreen ? 'mx-4 mt-3' : ''} />
                                <KioskScreensaver
                    active={isFullScreen && isKioskIdle}
                    onDismiss={() => markKioskActivity(true)}
                    summarySeconds={kioskSummarySeconds}
                    stats={{
                        present: dailyStats.presentCount,
                        late: dailyStats.lateCount,
                        absent: dailyStats.absentCount,
                        total: dailyStats.totalEmployees,
                    }}
                    departments={departmentSummary}
                />
                <div
                    className={cn(
                        "flex-1 flex min-h-0",
                        isFullScreen ? "flex-col gap-0 lg:flex-row" : "flex-col gap-4 lg:flex-row"
                    )}
                    style={isFullScreen ? ({ '--kiosk-split': `${kioskSplit}%` } as React.CSSProperties) : undefined}
                >
                    {/* Left Side: Scanner & Stats */}
                    <div className={cn(
                        "flex flex-col min-w-0",
                        isFullScreen ? "kiosk-split-left min-h-0 flex-1 gap-0 p-4 xl:p-6" : "w-full shrink-0 gap-3 lg:w-[480px]"
                    )}>
                        {/* Camera QR capture stays live at all times. The LogicOwl gun is an
                            independent HID peripheral, so both badge types can be scanned at
                            the same terminal — exactly like the HRIS QR attendance terminal. */}
                        <motion.div
                            layout
                            className={cn(
                                "relative border transition-all duration-500",
                                isFullScreen
                                    ? "flex-1 overflow-hidden rounded-3xl border-border/70 bg-card/40 shadow-2xl shadow-black/20 dark:border-white/10 dark:bg-black/50"
                                    : "overflow-hidden rounded-2xl border-border/70 bg-card shadow-card"
                            )}
                            style={{ flex: isFullScreen ? 1 : undefined, height: isFullScreen ? undefined : 'clamp(260px, 52dvh, 480px)' } as any}
                        >
                            <QrScanner 
                                onScan={handleQrScan}
                                antiSpamActive={settings.antiSpam}
                                isFullScreen={isFullScreen}
                                lastTimedInEmployee={lastTimedInEmployee}
                            />
                            


                            {/* Success Overlay - Professional Kiosk Style */}
                            <AnimatePresence mode="wait">
                                {lastScanResult && (
                                    <motion.div
                                        initial={{ opacity: 0 }}
                                        animate={{ opacity: 1 }}
                                        exit={{ opacity: 0 }}
                                        transition={{ duration: 0.18 }}
                                        className="absolute inset-0 z-[100] flex items-center justify-center p-6 bg-black/40 backdrop-blur-xl"
                                    >
                                        <motion.div
                                            initial={{ scale: 0.94, opacity: 0, y: 14 }}
                                            animate={{ scale: 1, opacity: 1, y: 0 }}
                                            exit={{ scale: 0.97, opacity: 0, y: -10 }}
                                            transition={{ type: "spring", damping: 30, stiffness: 420 }}
                                            className={cn(
                                                "relative flex w-full max-w-lg flex-col items-center gap-6 overflow-hidden rounded-[2rem] border border-border/70 bg-card/95 p-6 text-foreground shadow-[0_32px_64px_-16px_rgba(0,0,0,0.35)] backdrop-blur-2xl sm:rounded-[3rem] sm:p-10"
                                            )}
                                        >
                                            {/* Decorative Background Glow */}
                                            <div className={cn(
                                                "absolute top-0 left-1/2 -translate-x-1/2 w-full h-1/2 blur-[80px] opacity-20 pointer-events-none",
                                                lastScanResult.policyReason
                                                    ? "bg-amber-500"
                                                    : !lastScanResult.success
                                                        ? "bg-red-500"
                                                        : lastScanResult.isLate
                                                            ? "bg-amber-500"
                                                            : "bg-emerald-500"
                                            )} />

                                            {/* Status Header */}
                                            <div className="flex flex-col items-center gap-3 relative z-10">
                                                <motion.div
                                                    initial={{ scale: 0.7, opacity: 0 }}
                                                    animate={{ scale: 1, opacity: 1 }}
                                                    transition={{ type: "spring", stiffness: 420, damping: 28 }}
                                                    className={cn(
                                                        "w-20 h-20 rounded-full flex items-center justify-center shadow-inner",
                                                        lastScanResult.policyReason
                                                            ? "bg-amber-500/20 text-amber-500"
                                                            : !lastScanResult.success
                                                                ? "bg-red-500/20 text-red-500"
                                                                : lastScanResult.isLate
                                                                    ? "bg-amber-500/20 text-amber-500"
                                                                    : "bg-emerald-500/20 text-emerald-500"
                                                    )}
                                                >
                                                    {lastScanResult.policyReason ? (
                                                        <ShieldCheck className="h-10 w-10" />
                                                    ) : lastScanResult.success ? (
                                                        <UserCheck className="h-10 w-10" />
                                                    ) : (
                                                        <UserX className="h-10 w-10" />
                                                    )}
                                                </motion.div>
                                                
                                                <h2 className={cn(
                                                    "text-3xl sm:text-4xl font-semibold tracking-tighter uppercase text-center",
                                                    lastScanResult.policyReason
                                                        ? "text-amber-500"
                                                        : !lastScanResult.success
                                                            ? "text-red-500"
                                                            : lastScanResult.isLate
                                                                ? "text-amber-500"
                                                                : "text-emerald-500"
                                                )}>
                                                    {lastScanResult.policyReason
                                                        ? (lastScanResult.policyReason === 'already-complete' ? "COMPLETED TODAY" : "ALREADY TIMED IN")
                                                        : !lastScanResult.success
                                                            ? "ACCESS DENIED"
                                                            : (lastScanResult.type === 'in' ? "WELCOME" : "GOODBYE")
                                                    }
                                                </h2>
                                            </div>

                                            {/* Employee Card */}
                                            <div className="w-full flex flex-col items-center gap-6 relative z-10 mt-2">
                                                <div className="relative group">
                                                    <motion.div 
                                                        animate={{ rotate: [0, 360] }}
                                                        transition={{ duration: 8, repeat: Infinity, ease: "linear" }}
                                                        className={cn(
                                                            "absolute -inset-4 border-2 border-dashed rounded-full opacity-30",
                                                            lastScanResult.policyReason
                                                                ? "border-amber-500"
                                                                : !lastScanResult.success
                                                                    ? "border-red-500"
                                                                    : lastScanResult.isLate
                                                                        ? "border-amber-500"
                                                                        : "border-emerald-500"
                                                        )} 
                                                    />
                                                    <Avatar className="relative h-40 w-40 border-[6px] border-border/70 shadow-2xl">
                                                        <AvatarImage src={lastScanResult.profilePicture} className="object-cover" />
                                                        <AvatarFallback className={cn(
                                                            "text-white text-5xl font-semibold transition-colors duration-300",
                                                            lastScanResult.policyReason
                                                                ? "bg-amber-600"
                                                                : !lastScanResult.success
                                                                    ? "bg-red-600"
                                                                    : lastScanResult.isLate
                                                                        ? "bg-amber-600"
                                                                        : "bg-emerald-600"
                                                        )}>
                                                            {lastScanResult.name[0]}
                                                        </AvatarFallback>
                                                    </Avatar>
                                                    
                                                    {/* Scanning Effect Overlay on Avatar */}
                                                    <motion.div 
                                                        animate={{ top: ['0%', '100%', '0%'] }}
                                                        transition={{ duration: 2, repeat: Infinity, ease: "easeInOut" }}
                                                        className={cn(
                                                            "absolute left-0 right-0 h-1 bg-gradient-to-r from-transparent via-current to-transparent z-20 opacity-50",
                                                            lastScanResult.policyReason
                                                                ? "text-amber-500"
                                                                : !lastScanResult.success
                                                                    ? "text-red-500"
                                                                    : lastScanResult.isLate
                                                                        ? "text-amber-500"
                                                                        : "text-emerald-500"
                                                        )}
                                                    />
                                                </div>

                                                <div className="text-center space-y-1">
                                                    <h3 className="text-3xl font-bold tracking-tight">{lastScanResult.name}</h3>
                                                    <div className="flex items-center justify-center gap-3">
                                                        <span className="rounded-full bg-muted px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                                                            {lastScanResult.empNo ? `Emp. No. ${lastScanResult.empNo}` : lastScanResult.employeeId}
                                                        </span>
                                                        <span className="px-3 py-1 rounded-full bg-primary/10 text-primary text-[10px] font-bold tracking-wider uppercase">
                                                            {lastScanResult.designation}
                                                        </span>
                                                    </div>
                                                </div>
                                            </div>

                                            {/* Security Policy Banner */}
                                            {lastScanResult.policyReason && (
                                                <motion.div
                                                    initial={{ height: 0, opacity: 0 }}
                                                    animate={{ height: 'auto', opacity: 1 }}
                                                    className="w-full bg-amber-500/10 border border-amber-500/25 rounded-2xl p-4 flex items-center gap-4 relative z-10"
                                                >
                                                    <div className="p-2 bg-amber-500 rounded-lg shrink-0">
                                                        <ShieldCheck className="h-5 w-5 text-white" />
                                                    </div>
                                                    <div className="flex-1">
                                                        <h4 className="text-amber-500 font-semibold text-xs uppercase tracking-widest">
                                                            {lastScanResult.policyReason === 'already-complete'
                                                                ? 'Attendance Policy Lock'
                                                                : 'Early Time-Out Guard'}
                                                        </h4>
                                                        <p className="text-[11px] leading-snug text-amber-600 dark:text-amber-300 mt-0.5">
                                                            {lastScanResult.policyReason === 'already-complete'
                                                                ? 'Time In and Time Out are already recorded for this shift day. Contact HR for manual adjustments.'
                                                                : lastScanResult.message}
                                                        </p>
                                                    </div>
                                                </motion.div>
                                            )}

                                            {/* Late Warning - Professional Banner */}
                                            {lastScanResult.isLate && (
                                                <motion.div
                                                    initial={{ height: 0, opacity: 0 }}
                                                    animate={{ height: 'auto', opacity: 1 }}
                                                    className="w-full bg-amber-500/10 border border-amber-500/20 rounded-2xl p-4 flex items-center gap-4 relative z-10"
                                                >
                                                    <div className="p-2 bg-amber-500 rounded-lg">
                                                        <Clock className="h-5 w-5 text-white" />
                                                    </div>
                                                    <div className="flex-1">
                                                        <h4 className="text-amber-500 font-semibold text-xs uppercase tracking-widest">Late Arrival Detected</h4>
                                                        <p className="text-[10px] leading-tight text-amber-600 opacity-80 dark:text-amber-300">
                                                            Your arrival time exceeds the 15-minute grace period for your shift.
                                                        </p>
                                                    </div>
                                                </motion.div>
                                            )}

                                            {/* Details Grid */}
                                            {lastScanResult.policyReason ? (
                                                <div className="relative z-10 mt-2 grid w-full grid-cols-3 gap-px overflow-hidden rounded-2xl border border-border/60 bg-border/40">
                                                    <div className="flex flex-col items-center gap-1 bg-card p-3.5">
                                                        <span className="text-[9px] uppercase tracking-[0.2em] opacity-40 font-bold">Recorded In</span>
                                                        <span className="text-lg font-mono font-semibold">{lastScanResult.recordedTimeIn || '—'}</span>
                                                    </div>
                                                    <div className="flex flex-col items-center gap-1 bg-card p-3.5">
                                                        <span className="text-[9px] uppercase tracking-[0.2em] opacity-40 font-bold">Recorded Out</span>
                                                        <span className="text-lg font-mono font-semibold">{lastScanResult.recordedTimeOut || '—'}</span>
                                                    </div>
                                                    <div className="flex flex-col items-center gap-1 bg-card p-3.5">
                                                        <span className="text-[9px] uppercase tracking-[0.2em] opacity-40 font-bold">Assigned Shift</span>
                                                        <span className="text-xs font-bold uppercase truncate max-w-full">{lastScanResult.shift}</span>
                                                    </div>
                                                </div>
                                            ) : (
                                                <div className="relative z-10 mt-2 grid w-full grid-cols-2 gap-px overflow-hidden rounded-2xl border border-border/60 bg-border/40">
                                                    <div className="flex flex-col items-center gap-1 bg-card p-4">
                                                        <span className="text-[9px] uppercase tracking-[0.2em] opacity-40 font-bold">Action Time</span>
                                                        <span className="text-xl font-mono font-semibold">{lastScanResult.time}</span>
                                                    </div>
                                                    <div className="flex flex-col items-center gap-1 bg-card p-4">
                                                        <span className="text-[9px] uppercase tracking-[0.2em] opacity-40 font-bold">Assigned Shift</span>
                                                        <span className="text-sm font-bold uppercase truncate max-w-full">{lastScanResult.shift}</span>
                                                    </div>
                                                </div>
                                            )}

                                            {/* Progress Timer Bar */}
                                            <div className="absolute bottom-0 left-0 right-0 h-1.5 bg-muted/70">
                                                <motion.div
                                                    initial={{ width: "100%" }}
                                                    animate={{ width: "0%" }}
                                                    transition={{ duration: 2.5, ease: "linear" }}
                                                    className={cn(
                                                        "h-full",
                                                        lastScanResult.policyReason
                                                            ? "bg-amber-500"
                                                            : !lastScanResult.success
                                                                ? "bg-red-500"
                                                                : lastScanResult.isLate
                                                                    ? "bg-amber-500"
                                                                    : "bg-emerald-500"
                                                    )}
                                                />
                                            </div>
                                        </motion.div>
                                    </motion.div>
                                )}
                            </AnimatePresence>
                        </motion.div>

                        {/* LogicOwl barcode scanner status — live capture indicator */}
                        {!isFullScreen && (
                            <LogicOwlScannerCard
                                enabled={settings.barcodeScanner}
                                lastScan={logicOwl.lastScan}
                                lastTrace={logicOwl.lastTrace}
                                trace={scanTrace}
                                onClearTrace={clearScanHistory}
                                scanCount={logicOwl.scanCount}
                                keystrokes={logicOwl.keystrokes}
                                decodedPulse={logicOwl.decodedPulse}
                                onSubmitCode={logicOwl.submitCode}
                                selfTestCode={LOGICOWL_SELF_TEST_CODE}
                                onToggle={(enabled) => updateSetting('barcodeScanner', enabled)}
                            />
                        )}

                        {/* Stats Row - Compact, Below Scanner */}
                        {!isFullScreen && (
                            <>
                            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                                {[
                                    { label: 'Present', value: dailyStats.presentCount, sub: `${dailyStats.presentPercentage}% complete`, icon: UserCheck, tone: 'success' as const, toneClass: 'border-success/20 bg-success/10 text-success' },
                                    { label: 'Late', value: dailyStats.lateCount, sub: 'of present', icon: Clock, tone: 'warning' as const, toneClass: 'border-warning/20 bg-warning/10 text-warning' },
                                    { label: 'Absent', value: dailyStats.absentCount, sub: 'unaccounted', icon: UserX, tone: 'danger' as const, toneClass: 'border-destructive/20 bg-destructive/10 text-destructive' },
                                    { label: 'On-Time', value: `${dailyStats.onTimeRate}%`, sub: 'arrival rate', icon: TrendingUp, tone: 'info' as const, toneClass: 'border-primary/20 bg-primary/10 text-primary' },
                                ].map((stat) => (
                                    <div key={stat.label} className={cn("rounded-xl border bg-card p-3", stat.toneClass.split(' ')[0])}>
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="text-[9px] font-bold uppercase tracking-[0.14em] text-muted-foreground">{stat.label}</span>
                                            <span className={cn("grid h-6 w-6 place-items-center rounded-md border", stat.toneClass)}>
                                                <stat.icon className="h-3.5 w-3.5" />
                                            </span>
                                        </div>
                                        <p className={cn("mt-1.5 text-xl font-bold leading-none tracking-tight tabular-nums", stat.toneClass.split(' ')[2])}>{stat.value}</p>
                                        <p className="mt-1 text-[10px] font-medium text-muted-foreground">{stat.sub}</p>
                                    </div>
                                ))}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                                {([
                                    { key: 'day' as const, label: 'Day shift' },
                                    { key: 'night' as const, label: 'Night shift' },
                                ]).map(({ key, label }) => (
                                    <span
                                        key={key}
                                        className="inline-flex items-center gap-1.5 rounded-lg border border-border/70 bg-card px-2 py-1 text-[10px] font-semibold text-muted-foreground"
                                    >
                                        {label}
                                        <span className="font-mono tabular-nums text-foreground">
                                            {dailyStats.coverage[key].present}/{dailyStats.coverage[key].total}
                                        </span>
                                    </span>
                                ))}
                                <span className="inline-flex items-center rounded-lg border border-dashed border-border/70 px-2 py-1 text-[10px] font-medium text-muted-foreground">
                                    Night shift closes on its start date
                                </span>
                            </div>
                            </>
                        )}
                    </div>

                    {/* Right Side: Live Feed */}
                    <div className={cn(
                        "min-w-0 transition-all duration-500",
                        isFullScreen
                            ? "kiosk-split-right min-h-0 w-full flex-1 border-t border-border/70 bg-card/50 p-3 max-lg:max-h-[50%] dark:border-white/10 dark:bg-[#0a0a0a]/90 lg:min-w-0 lg:max-w-none lg:border-l lg:border-t-0 xl:p-5"
                            : "flex-1"
                    )}>
                        <LiveAttendanceFeed
                            employeeData={employeeList}
                            isFullScreen={isFullScreen}
                            selectedDate={selectedDate}
                            setSelectedDate={handleSelectedDateChange}
                            stats={dailyStats}
                            onToggleFullScreen={handleExitRequest}
                            settings={settings}
                            updateSetting={updateSetting}
                            kioskIdleSeconds={kioskIdleSeconds}
                            updateKioskIdleSeconds={updateKioskIdleSeconds}
                            kioskSummarySeconds={kioskSummarySeconds}
                            updateKioskSummarySeconds={updateKioskSummarySeconds}
                            kioskSplit={kioskSplit}
                            updateKioskSplit={updateKioskSplit}
                            testVoice={testVoice}
                            shiftFilter={shiftFilter}
                            onShiftFilterChange={setShiftFilter}
                        />
                    </div>
                </div>
                </>
                ) : (
                    <div className="flex-1 min-h-0 overflow-y-auto">
                        {activeTab === 'daily' && (
                            <DailyCheckInGenerator employees={employees} onRecordPass={handleRecordDailyPass} />
                        )}
                        {activeTab === 'badge' && (
                            <IdBadgeStudio employees={employees} onTestScan={handleTestBadgeScan} />
                        )}
                        {activeTab === 'numpad' && (
                            <NumpadEntry onSubmit={handleNumpadSubmit} />
                        )}
                    </div>
                )}
            </main>

            {/* Manual Entry Dialog (Modern Light) */}
            <Dialog open={showManualEntry} onOpenChange={setShowManualEntry}>
                <DialogContent className="rounded-[1.5rem] border-border/70 bg-card shadow-2xl sm:max-w-[425px]">
                    <DialogHeader>
                        <DialogTitle className="font-semibold tracking-tight text-foreground">Terminal Override</DialogTitle>
                        <DialogDescription className="font-medium text-muted-foreground">
                            Manually record attendance for an employee.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="grid gap-4 py-4">
                        <div className="grid gap-2">
                            <Label htmlFor="employee" className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">Select Employee</Label>
                            <Select
                                value={manualEntryData.employeeId}
                                onValueChange={(val) => setManualEntryData(prev => ({ ...prev, employeeId: val }))}
                            >
                                <SelectTrigger className="h-11 rounded-xl border-border bg-muted/40 text-foreground">
                                    <SelectValue placeholder="Choose employee..." />
                                </SelectTrigger>
                                <SelectContent className="max-h-[300px] rounded-xl border-border bg-popover text-popover-foreground">
                                    {employees.map((emp: Employee) => (
                                        <SelectItem key={emp.id} value={emp.id} className="transition-colors hover:bg-muted">
                                            {emp.name} ({emp.employeeId || 'N/A'})
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    </div>
                    <DialogFooter className="gap-2">
                        <Button variant="ghost" onClick={() => setShowManualEntry(false)} className="font-semibold text-muted-foreground">
                            Cancel
                        </Button>
                        <Button onClick={handleManualEntrySubmit} className="rounded-xl bg-primary px-6 font-semibold text-primary-foreground shadow-lg shadow-primary/20 hover:bg-primary/90">
                            Record Attendance
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Kiosk Protection Dialog (Modern Light) */}
            <Dialog open={showPasswordDialog} onOpenChange={setShowPasswordDialog}>
                <DialogContent className="rounded-[1.5rem] border-border/70 bg-card shadow-2xl sm:max-w-[425px]">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2 font-semibold tracking-tight text-foreground">
                            <Shield className="h-5 w-5 text-primary" />
                            Kiosk Protection
                        </DialogTitle>
                        <DialogDescription className="font-medium text-muted-foreground">
                            Enter the signed-in operator account password to unlock the terminal.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="grid gap-4 py-4">
                        <div className="grid gap-2">
                            <Label htmlFor="password" className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">Account Password</Label>
                            <div className="relative">
                                <Input
                                    id="password"
                                    type={showPassword ? "text" : "password"}
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    className="h-11 rounded-xl border-border bg-muted/40 pr-10 text-foreground"
                                    placeholder="••••••••"
                                    autoFocus
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') validatePassword();
                                    }}
                                />
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    className="absolute right-0 top-0 h-full px-3 py-2 text-muted-foreground hover:bg-transparent"
                                    onClick={() => setShowPassword(prev => !prev)}
                                >
                                    {showPassword ? <ZapOff className="h-4 w-4" /> : <Zap className="h-4 w-4" />}
                                </Button>
                            </div>
                            {passwordError && (
                                <motion.p 
                                    initial={{ opacity: 0, x: -10 }}
                                    animate={{ opacity: 1, x: 0 }}
                                    className="text-[10px] font-semibold text-red-500 uppercase tracking-widest"
                                >
                                    {passwordError}
                                </motion.p>
                            )}
                        </div>
                    </div>
                    <DialogFooter className="gap-2">
                        <Button variant="ghost" onClick={handlePasswordCancel} className="font-semibold text-muted-foreground">
                            Cancel
                        </Button>
                        <Button onClick={validatePassword} className="rounded-xl bg-primary px-6 font-semibold text-primary-foreground shadow-lg shadow-primary/20 hover:bg-primary/90">
                            Confirm Identity
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <style dangerouslySetInnerHTML={{ __html: `
                .custom-scrollbar::-webkit-scrollbar {
                    width: 6px;
                }
                .custom-scrollbar::-webkit-scrollbar-track {
                    background: transparent;
                }
                .custom-scrollbar::-webkit-scrollbar-thumb {
                    background: hsl(var(--muted-foreground) / 0.35);
                    border-radius: 20px;
                }
                .custom-scrollbar::-webkit-scrollbar-thumb:hover {
                    background: hsl(var(--muted-foreground) / 0.55);
                }
                .scrollbar-hide::-webkit-scrollbar {
                    display: none;
                }
                .scrollbar-hide {
                    -ms-overflow-style: none;
                    scrollbar-width: none;
                }
            `}} />
        </div>
    );
}
