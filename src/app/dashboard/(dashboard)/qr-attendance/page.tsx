
'use client';

import * as React from 'react';
import { useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { LiveAttendanceFeed } from "@/components/live-attendance-feed";
import { useToast } from "@/hooks/use-toast";
import { useCollection, useQueryCollection, setDocument } from '@/lib/firestore';
import { format } from 'date-fns';
import { QrScanner } from '@/components/qr-scanner';
import { KioskClock } from '@/components/kiosk-clock';
import { KioskScreensaver } from '@/components/kiosk-screensaver';
import { audioFeedback } from '@/lib/audio-feedback';
import { errorEmitter } from '@/lib/firebase/error-emitter';
import { FirestorePermissionError } from '@/lib/firebase/errors';
import { auth, getDb } from '@/lib/firebase/config';
import { EmailAuthProvider, reauthenticateWithCredential } from 'firebase/auth';
import { doc, onSnapshot, where, documentId } from 'firebase/firestore';
import { validateShiftTime } from '@/lib/attendance-logic';
import { getLogicalDate } from '@/lib/time-utils';
import { Button } from '@/components/ui/button';
import { Maximize2, Minimize2, Users, UserCheck, UserX, Clock, TrendingUp, Shield } from 'lucide-react';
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
import { FileDown, Plus, Settings, Volume2, VolumeX, Camera, ChevronDown, Save, Zap, ZapOff } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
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

export default function QrAttendancePage() {

    const { data: rawEmployees } = useCollection<Employee>('employees');
    
    const [selectedDate, setSelectedDate] = React.useState<Date>(new Date());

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
    const [localScanHistory, setLocalScanHistory] = React.useState<ScanData[]>([]);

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

    const lastScannedId = React.useRef<string | null>(null);
    const lastScanTimestamp = React.useRef<number>(0);
    const [securitySettings] = React.useState({ antiSpam: true });
    const { toast } = useToast();
    const [isFullScreen, setIsFullScreen] = React.useState(false);
    const [showPasswordDialog, setShowPasswordDialog] = React.useState(false);
    const [password, setPassword] = React.useState('');
    const [passwordError, setPasswordError] = React.useState('');
    const [showPassword, setShowPassword] = React.useState(false);
    const [lastScanResult, setLastScanResult] = React.useState<ScanData | null>(null);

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
        restrictTime: true
    });
    const isInitialLoad = React.useRef(true);

    // Sync settings with Firestore
    useEffect(() => {
        const db = getDb();
        const settingsRef = doc(db, 'settings', 'qr-scanner');

        const unsubscribe = onSnapshot(settingsRef, (snapshot) => {
            if (snapshot.exists()) {
                const data = snapshot.data();
                setSettings(prev => ({
                    ...prev,
                    ...data
                }));
            }
            isInitialLoad.current = false;
        });

        return () => unsubscribe();
    }, []);

    // --- PERSISTENCE FOR SCANS ----
    // Load from localStorage on mount
    React.useEffect(() => {
        const saved = localStorage.getItem('yamashita_attendance_history');
        if (saved) {
            try {
                setLocalScanHistory(JSON.parse(saved));
            } catch (e) {
                console.error('Error loading scan history:', e);
            }
        }
    }, []);

    // Save to localStorage when localScanHistory changes
    React.useEffect(() => {
        // Increase limit to 100 scans for better persistence
        localStorage.setItem('yamashita_attendance_history', JSON.stringify(localScanHistory.slice(0, 100)));
    }, [localScanHistory]);

    const updateSetting = React.useCallback(async (key: string, value: any) => {
        const newSettings = { ...settings, [key]: value };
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

    const handleQrScan = React.useCallback(async (scannedText: string) => {
        const now = new Date();
        const nowTime = now.getTime();
        const cleanedData = scannedText.trim();
        const employee = employees.find(e => e.employeeId === cleanedData || e.id === cleanedData || e.empNo === cleanedData);

        if (!employee) {
            const failedScan: ScanData = {
                success: false,
                name: 'Unknown Employee',
                designation: 'N/A',
                shift: 'N/A',
                message: 'Employee not found.',
                time: format(now, 'HH:mm:ss'),
                date: format(now, 'yyyy-MM-dd'),
                employeeId: 'unknown',
                type: 'in'
            };
            setLocalScanHistory(prev => [failedScan, ...prev]);
            playAudio('error');
            speak('Employee not found. Please use a valid QR code.');
            return;
        }

        // Determine Shift FIRST to calculate correct Date Key
        const empShift = employee.shift || employee.schedule || '';
        const dateKey = getLogicalDate(now, empShift); // Use Logical Date (handles Night Shift cross-midnight)
        const time = format(now, 'HH:mm');
        const currentHour = now.getHours();

        // Get current attendance status to check for existing clock-in
        const todaysAttendance = attendanceRecords[dateKey]?.[employee.id];
        const hasNightShiftClockIn = todaysAttendance?.nightShift?.clockIn && !todaysAttendance?.nightShift?.clockOut;

        // SHIFT VALIDATION: Check if employee can clock in/out at current time (only if restriction is enabled)
        const shiftTemplate = (shiftTemplates || []).find((s: ShiftTemplate) => s.name === empShift);
        const shiftValidation = settings.restrictTime
            ? validateShiftTime(empShift, now, hasNightShiftClockIn, shiftTemplate)
            : { isValid: true, message: '' };

        if (!shiftValidation.isValid) {
            // Anti-spam check
            if (securitySettings.antiSpam && lastScannedId.current === employee.id && (nowTime - lastScanTimestamp.current < 5000)) {
                return;
            }

            lastScannedId.current = employee.id;
            lastScanTimestamp.current = nowTime;

            const failedScan: ScanData = {
                success: false,
                name: employee.name,
                designation: employee.position || employee.designation || 'Staff',
                shift: empShift,
                message: shiftValidation.message,
                time: format(now, 'HH:mm:ss'),
                date: format(now, 'yyyy-MM-dd'),
                employeeId: employee.id,
                empNo: employee.empNo || '',
                profilePicture: employee.profilePicture,
                type: 'in'
            };
            setLocalScanHistory(prev => [failedScan, ...prev]);
            playAudio('error');
            speak(`${employee.name}, ${shiftValidation.message}`);
            toast({
                variant: "destructive",
                title: "Invalid Shift Time",
                description: shiftValidation.message
            });
            return;
        }

        // --- STANDARD LOGIC FOR CURRENT DAY ---

        // Check if both shifts are complete (reuse todaysAttendance from above)
        const dayShift = todaysAttendance?.dayShift;
        const nightShift = todaysAttendance?.nightShift;
        const dayComplete = dayShift?.clockIn && dayShift?.clockOut;
        const nightComplete = nightShift?.clockIn && nightShift?.clockOut;

        if (dayComplete && nightComplete) {
            if (securitySettings.antiSpam && lastScannedId.current === employee.id && (nowTime - lastScanTimestamp.current < 5000)) {
                return;
            }
            lastScannedId.current = employee.id;
            lastScanTimestamp.current = nowTime;

            const message = 'Already clocked in and out for both shifts today.';
            const designation = employee.position || employee.designation || 'Staff';
            const shift = employee.shift || employee.schedule || 'Regular Shift';
            const scanData: ScanData = {
                success: false,
                name: employee.name,
                designation,
                shift,
                message,
                time: format(now, 'HH:mm:ss'),
                date: format(now, 'yyyy-MM-dd'),
                profilePicture: employee.profilePicture,
                employeeId: employee.id,
                empNo: employee.empNo || '',
                type: 'in'
            };
            setLocalScanHistory(prev => [scanData, ...prev].slice(0, 100));
            playAudio('error');
            speak(`${employee.name}, you have already completed your attendance for both shifts today.`);
            return;
        }

        if (securitySettings.antiSpam && lastScannedId.current === employee.id && (nowTime - lastScanTimestamp.current < 1000)) { // 1-second cooldown
            toast({
                variant: "destructive",
                title: "Anti-Spam Triggered",
                description: `${employee.name}'s QR was scanned recently. Please wait a moment.`,
            });
            playAudio('error');
            return;
        }

        lastScannedId.current = employee.id;
        lastScanTimestamp.current = nowTime;

        let newStatus = '';
        let voiceMessage = '';
        let scanType: 'in' | 'out' = 'in';

        // Determine shift based ONLY on employee profile (validation already passed)
        let shiftKey = '';
        let shiftDisplayName = '';

        const normalizedShift = empShift.toLowerCase();

        if (normalizedShift.includes('night')) {
            shiftKey = 'nightShift';
            shiftDisplayName = 'Night';
        } else if (normalizedShift.includes('day')) {
            shiftKey = 'dayShift';
            shiftDisplayName = 'Day';
        } else {
            // This should not happen since validateShiftTime would have caught it
            // But as a safety measure, reject the scan
            toast({
                variant: "destructive",
                title: "Invalid Shift Configuration",
                description: "Employee shift is not properly configured."
            });
            return;
        }


        const currentDayRecord = attendanceRecords[dateKey] ? { ...attendanceRecords[dateKey] } : { id: dateKey };
        const currentEmployeeAttendance = (currentDayRecord[employee.id] as EmployeeAttendanceDetails) || {};

        // Get the current shift record
        const currentShiftRecord = currentEmployeeAttendance[shiftKey] || {};

        // Determine if this is clock-in or clock-out based on shift record
        if (!currentShiftRecord.clockIn) {
            // First scan of this shift → Clock In
            currentShiftRecord.clockIn = time;
            currentEmployeeAttendance[shiftKey] = currentShiftRecord;
            currentEmployeeAttendance.status = 'Present';
            newStatus = `Clocked In (${shiftDisplayName} Shift)`;
            voiceMessage = `${employee.name} clocked in successfully for ${shiftDisplayName.toLowerCase()} shift.`;
            scanType = 'in';
        } else if (!currentShiftRecord.clockOut) {
            // Second scan of this shift → Clock Out

            // Special handling for Night Shift cross-midnight clock-out
            if (shiftKey === 'nightShift') {
                const clockInHour = parseInt(currentShiftRecord.clockIn.split(':')[0]);
                const clockOutHour = parseInt(time.split(':')[0]);

                // Validate cross-midnight scenario:
                // Clock-in: 18:00-23:59 (PM), Clock-out: 00:00-06:00 (AM next day)
                if (clockInHour >= 18 && clockOutHour < 6) {
                    // Valid cross-midnight clock-out
                    currentShiftRecord.clockOut = time;
                } else if (clockOutHour >= clockInHour) {
                    // Normal same-day clock-out (both PM or both AM)
                    currentShiftRecord.clockOut = time;
                } else {
                    // Invalid: trying to clock out before clock-in on same day
                    toast({
                        variant: "destructive",
                        title: "Invalid Clock Out",
                        description: "Clock out time cannot be earlier than clock in time."
                    });
                    playAudio('error');
                    speak(`${employee.name}, invalid clock out time. Please contact your supervisor.`);
                    return;
                }
            } else {
                // Day Shift - normal validation (clock-out must be after clock-in)
                currentShiftRecord.clockOut = time;
            }

            currentEmployeeAttendance[shiftKey] = currentShiftRecord;
            newStatus = `Clocked Out (${shiftDisplayName} Shift)`;
            voiceMessage = `${employee.name} clocked out successfully from ${shiftDisplayName.toLowerCase()} shift.`;
            scanType = 'out';
        } else {
            // Already clocked in and out for this shift
            newStatus = '';
            voiceMessage = `${employee.name}, you have already completed ${shiftDisplayName.toLowerCase()} shift attendance.`;

            if (securitySettings.antiSpam && lastScannedId.current === employee.id && (nowTime - lastScanTimestamp.current < 5000)) {
                return;
            }
            lastScannedId.current = employee.id;
            lastScanTimestamp.current = nowTime;

            const designation = employee.position || employee.designation || 'Staff';
            const shift = employee.shift || employee.schedule || 'Regular Shift';
            const scanData: ScanData = {
                success: false,
                name: employee.name,
                designation,
                shift: `${shiftDisplayName} Shift`,
                message: `Already completed ${shiftDisplayName.toLowerCase()} shift attendance`,
                time: format(now, 'HH:mm:ss'),
                date: format(now, 'yyyy-MM-dd'),
                profilePicture: employee.profilePicture,
                employeeId: employee.id,
                empNo: employee.empNo || '',
                type: scanType
            };
            setLocalScanHistory(prev => [scanData, ...prev].slice(0, 100));
            playAudio('error');
            speak(voiceMessage);
            return;
        }

        currentDayRecord[employee.id] = currentEmployeeAttendance;

        const db = getDb();
        const docRef = doc(db, 'dailyAttendance', dateKey);

        if (typeof navigator !== 'undefined' && !navigator.onLine) {
            // Offline: keep the scan on this device and reflect it in the UI immediately
            const offlineScan = {
                dateKey,
                employeeId: employee.id,
                employeeName: employee.name,
                empNo: employee.empNo,
                shiftKey: shiftKey as 'dayShift' | 'nightShift',
                time,
                type: scanType,
                status: newStatus,
            };
            queueAttendanceScan(offlineScan);
            setQueuedCount(getQueuedCount());
            toast({
                title: 'Saved offline',
                description: `${employee.name} — attendance queued and will sync when the connection returns.`,
            });
        } else {
            setDocument('dailyAttendance', dateKey, currentDayRecord).catch(async (serverError) => {
                const offlineScan = {
                    dateKey,
                    employeeId: employee.id,
                    employeeName: employee.name,
                    empNo: employee.empNo,
                    shiftKey: shiftKey as 'dayShift' | 'nightShift',
                    time,
                    type: scanType,
                    status: newStatus,
                };
                queueAttendanceScan(offlineScan);
                setQueuedCount(getQueuedCount());
                const permissionError = new FirestorePermissionError({
                    path: docRef.path,
                    operation: 'write',
                    requestResourceData: currentDayRecord,
                });
                errorEmitter.emit('permission-error', permissionError);
            });
        }

        if (newStatus) {
            const designation = employee.position || employee.designation || 'Staff';
            const shift = employee.shift || employee.schedule || 'Regular Shift';

            // Calculate lateness
            let isLate = false;
            if (scanType === 'in' && shiftTemplate) {
                const [startHour, startMin] = shiftTemplate.startTime.split(':').map(Number);
                const shiftStart = new Date(now);
                shiftStart.setHours(startHour, startMin, 0, 0);
                
                // For night shift starting late at night, if now is before 6am, shiftStart was likely yesterday
                if (shiftDisplayName === 'Night' && now.getHours() < 6 && startHour >= 18) {
                    shiftStart.setDate(shiftStart.getDate() - 1);
                }
                
                // Late if > 15 mins after start
                if (now.getTime() > (shiftStart.getTime() + 15 * 60 * 1000)) {
                    isLate = true;
                }
            }

            // Add to live feed
            const scanData: ScanData = {
                success: true,
                name: employee.name,
                designation,
                shift: `${shiftDisplayName} Shift`,
                message: newStatus,
                time: format(now, 'HH:mm:ss'),
                date: dateKey,
                profilePicture: employee.profilePicture,
                employeeId: employee.id,
                empNo: employee.empNo || '',
                type: scanType,
                isLate
            };
            setLocalScanHistory(prev => [scanData, ...prev].slice(0, 100));

            // Set last scan for central overlay
            setLastScanResult(scanData);
            setTimeout(() => setLastScanResult(null), 2500);

            toast({ title: 'Attendance Recorded', description: `${employee.name} has been ${newStatus.toLowerCase()}.` });
            
            if (isLate) {
                playAudio('warning');
            } else {
                playAudio('success');
            }
            speak(voiceMessage);
        }
    }, [employees, attendanceRecords, securitySettings.antiSpam, toast, speak, playAudio, settings.restrictTime, shiftTemplates]);



    const flushOfflineScans = React.useCallback(async () => {
        if (typeof navigator === 'undefined' || !navigator.onLine) return;
        if (flushingRef.current) return;
        const pending = getQueuedScans();
        if (!pending.length) return;
        flushingRef.current = true;
        try {
            const synced = await flushQueuedAttendance(
                (dateKey, record) => setDocument('dailyAttendance', dateKey, record),
                attendanceRecords as Record<string, any>
            );
            setQueuedCount(getQueuedCount());
            if (synced > 0) {
                toast({ title: 'Offline scans synced', description: `${synced} queued attendance scan${synced === 1 ? '' : 's'} uploaded.` });
            }
        } finally {
            flushingRef.current = false;
        }
    }, [attendanceRecords, toast]);

    React.useEffect(() => {
        flushOfflineScans();
        window.addEventListener('online', flushOfflineScans);
        return () => window.removeEventListener('online', flushOfflineScans);
    }, [flushOfflineScans]);

    const handleExport = React.useCallback(() => {
        const dateKey = format(selectedDate, 'yyyy-MM-dd');
        const records = attendanceRecords[dateKey] || {};
        const employeeMap = new Map<string, Employee>((employees || []).map((e: Employee) => [e.id, e]));

        const csvRows = [
            ['Employee ID', 'Name', 'Department', 'Date', 'Clock In', 'Clock Out', 'Status', 'Late']
        ];

        Object.entries(records).forEach(([id, record]) => {
            if (id === 'id') return;
            const empDetails = record as EmployeeAttendanceDetails;
            if (!empDetails.clockIn && !empDetails.clockOut && !empDetails.dayShift && !empDetails.nightShift) return;
            const emp = employeeMap.get(id);
            if (!emp) return;

            const clockInTime = record.clockIn ? parseISO(`${dateKey}T${record.clockIn}`) : null;
            const standardTime = parseISO(`${dateKey}T08:00`);
            const isLate = clockInTime && differenceInMinutes(clockInTime, standardTime) > 15 ? 'Yes' : 'No';

            csvRows.push([
                emp.employeeId || emp.id,
                emp.name,
                emp.department || 'N/A',
                dateKey,
                record.clockIn || '-',
                record.clockOut || '-',
                record.status || '-',
                isLate
            ]);
        });

        const csvContent = "data:text/csv;charset=utf-8," + csvRows.map(e => e.join(",")).join("\n");
        const encodedUri = encodeURI(csvContent);
        const link = document.createElement("a");
        link.setAttribute("href", encodedUri);
        link.setAttribute("download", `attendance_report_${dateKey}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);

        toast({ title: "Report Exported", description: `Attendance report for ${dateKey} downloaded.` });
    }, [attendanceRecords, employees, selectedDate, toast]);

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



    // Calculate daily statistics
    const dailyStats = React.useMemo(() => {
        const dateKey = format(selectedDate, 'yyyy-MM-dd');
        const todayRecords = attendanceRecords[dateKey] || {};
        const totalEmployees = employees.length;

        let presentCount = 0;
        let lateCount = 0;
        let totalScans = 0;

        employees.forEach((emp: Employee) => {
            const empAttendance = todayRecords[emp.id];
            if (!empAttendance) return;

            let isEmpPresent = false;
            let isEmpLate = false;

            const checkShift = (shift: any, shiftName: string) => {
                if (shift?.clockIn) {
                    totalScans++;
                    isEmpPresent = true;
                    
                    // Improved lateness logic
                    const [hour, min] = shift.clockIn.split(':').map(Number);
                    const shiftLower = shiftName.toLowerCase();
                    if (shiftLower.includes('day')) {
                        if (hour > 8 || (hour === 8 && min > 15)) isEmpLate = true;
                    } else if (shiftLower.includes('night')) {
                        // Night shift typically starts at 18:00
                        if (hour > 18 || (hour === 18 && min > 15)) isEmpLate = true;
                    }
                }
                if (shift?.clockOut) {
                    totalScans++;
                }
            };

            if (empAttendance.dayShift) checkShift(empAttendance.dayShift, 'Day');
            if (empAttendance.nightShift) checkShift(empAttendance.nightShift, 'Night');
            
            // Legacy/Simple support
            if (!empAttendance.dayShift && !empAttendance.nightShift) {
                if (empAttendance.clockIn) {
                    totalScans++;
                    isEmpPresent = true;
                    const [hour, min] = empAttendance.clockIn.split(':').map(Number);
                    if (hour > 8 || (hour === 8 && min > 15)) isEmpLate = true;
                }
                if (empAttendance.clockOut) totalScans++;
            }

            if (isEmpPresent) presentCount++;
            if (isEmpLate) lateCount++;
        });

        const presentPercentage = totalEmployees > 0 ? Math.round((presentCount / totalEmployees) * 100) : 0;
        const onTimeRate = presentCount > 0 ? Math.round(((presentCount - lateCount) / presentCount) * 100) : 0;

        return {
            totalScans,
            presentCount,
            absentCount: totalEmployees - presentCount,
            lateCount,
            presentPercentage,
            onTimeRate,
            totalEmployees
        };
    }, [employees, attendanceRecords, selectedDate]);

    // Calculate employee list for the feed
    const employeeList = React.useMemo(() => {
        const dateKey = format(selectedDate, 'yyyy-MM-dd');
        const todayRecords = attendanceRecords[dateKey] || {};

        const list = employees.map((emp: Employee) => {
            const record = todayRecords[emp.id];
            
            let timeIn: string | null = null;
            let timeOut: string | null = null;
            let isLate = false;

            // 1. Start with Firestore record
            if (record) {
                // Check all possible shift keys to find attendance
                if (record.dayShift) {
                    timeIn = record.dayShift.clockIn || null;
                    timeOut = record.dayShift.clockOut || null;
                }
                
                // If nightShift has data, it might be the active one or more recent
                if (record.nightShift) {
                    if (!timeIn || record.nightShift.clockIn) {
                        timeIn = record.nightShift.clockIn || timeIn;
                        timeOut = record.nightShift.clockOut || timeOut;
                    }
                }
                
                // Legacy / flat structure support
                if (!timeIn && record.clockIn) {
                    timeIn = record.clockIn;
                    timeOut = record.clockOut;
                }
                
                if (record.isLate) isLate = true;
            }

            // 2. Supplement with Local Scan History for instant UI feedback
            const localScans = localScanHistory.filter(s => 
                (s.employeeId === emp.id || s.employeeId === emp.employeeId) && 
                s.date === dateKey && 
                s.success
            );

            if (localScans.length > 0) {
                const sortedLocal = [...localScans].sort((a, b) => b.time.localeCompare(a.time));
                
                sortedLocal.forEach(scan => {
                    if (scan.type === 'in' && !timeIn) {
                        timeIn = scan.time;
                    } else if (scan.type === 'out' && !timeOut) {
                        timeOut = scan.time;
                    }
                    if (scan.isLate) isLate = true;
                });
            }

            // 3. Re-calculate isLate if not already determined
            if (timeIn && !isLate) {
                const shiftName = emp.shift || emp.schedule || '';
                const shiftLower = shiftName.toLowerCase();
                const [hour, min] = timeIn.split(':').map(Number);
                
                if (shiftLower.includes('night')) {
                    const startHour = 18; 
                    if (hour > startHour || (hour === startHour && min > 15)) isLate = true;
                } else {
                    const startHour = 8;
                    if (hour > startHour || (hour === startHour && min > 15)) isLate = true;
                }
            }

            return {
                id: emp.id,
                employeeId: emp.employeeId || emp.id,
                empNo: emp.empNo || '',
                name: emp.name,
                designation: emp.position || emp.designation || 'Staff',
                department: emp.department || 'General',
                shift: emp.shift || emp.schedule || 'Regular Shift',
                profilePicture: emp.profilePicture,
                timeIn,
                timeOut,
                isLate
            };
        });

        // Helper to parse time for sorting
        const parseToMinutes = (timeStr: string | null) => {
            if (!timeStr) return -1;
            const parts = timeStr.split(':');
            const h = parseInt(parts[0], 10) || 0;
            const m = parseInt(parts[1], 10) || 0;
            const s = parseInt(parts[2], 10) || 0;
            return h * 3600 + m * 60 + s;
        };

        // ONLY display employees who have attendance (Time In or Time Out)
        const attendedEmployees = list.filter(emp => emp.timeIn !== null || emp.timeOut !== null);

        // Sort: most recent activity first
        return attendedEmployees.sort((a, b) => {
            const aTime = Math.max(parseToMinutes(a.timeIn), parseToMinutes(a.timeOut));
            const bTime = Math.max(parseToMinutes(b.timeIn), parseToMinutes(b.timeOut));
            return bTime - aTime;
        });
    }, [employees, attendanceRecords, selectedDate, localScanHistory]);

    // Enter kiosk mode. The in-app layout always switches, even when the
    // browser refuses the Fullscreen API (embedded webviews, iOS Safari), so
    // the expand button never silently does nothing.
    const enterFullScreen = React.useCallback(() => {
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

    // Keyboard shortcuts with password protection
    React.useEffect(() => {
        const handleKeyPress = (e: KeyboardEvent) => {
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
    }, [isFullScreen, handleExitRequest]);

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
                        {/* Voice Recognition Indicator - Prominent */}
                        <button
                            onClick={() => updateSetting('voice', !settings.voice)}
                            className={cn(
                                "flex h-9 items-center gap-2 rounded-xl border px-3 text-xs font-semibold transition-all duration-300",
                                settings.voice
                                    ? "border-success/25 bg-success/10 text-success hover:bg-success/15"
                                    : "border-border/70 bg-muted/40 text-muted-foreground hover:bg-muted"
                            )}
                            title={settings.voice ? "Voice feedback ON — click to disable" : "Voice feedback OFF — click to enable"}
                        >
                            {settings.voice ? (
                                <>
                                    <motion.div
                                        animate={{ scale: [1, 1.2, 1] }}
                                        transition={{ duration: 1.5, repeat: Infinity }}
                                        className="flex items-end gap-px h-3"
                                    >
                                        <span className="w-[2px] h-1 bg-emerald-500 rounded-full" />
                                        <span className="w-[2px] h-2 bg-emerald-500 rounded-full" />
                                        <span className="w-[2px] h-3 bg-emerald-500 rounded-full" />
                                        <span className="w-[2px] h-2 bg-emerald-500 rounded-full" />
                                        <span className="w-[2px] h-1 bg-emerald-500 rounded-full" />
                                    </motion.div>
                                    <Volume2 className="h-3.5 w-3.5 text-success" />
                                    <span>Voice ON</span>
                                </>
                            ) : (
                                <>
                                    <VolumeX className="h-3.5 w-3.5 text-muted-foreground" />
                                    <span>Voice OFF</span>
                                </>
                            )}
                        </button>

                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon" className="h-9 w-9 rounded-xl">
                                    <Settings className="h-4 w-4 text-muted-foreground" />
                                </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-64 rounded-xl border-border/70 bg-popover p-1 shadow-xl">
                                <DropdownMenuLabel className="px-2 py-1.5 text-[9px] uppercase tracking-widest text-muted-foreground">Settings</DropdownMenuLabel>
                                <DropdownMenuSeparator className="bg-border/70" />
                                <div className="p-2 space-y-3">
                                    <div className="flex items-center justify-between">
                                        <div>
                                            <Label className="text-xs font-semibold text-foreground">Voice Feedback</Label>
                                            <p className="mt-0.5 text-[10px] text-muted-foreground">Announce attendance events</p>
                                        </div>
                                        <Switch checked={settings.voice} onCheckedChange={(v) => updateSetting('voice', v)} />
                                    </div>
                                    <div className="flex items-center justify-between">
                                        <div>
                                            <Label className="text-xs font-semibold text-foreground">Restrict Time</Label>
                                            <p className="mt-0.5 text-[10px] text-muted-foreground">Enforce shift schedules</p>
                                        </div>
                                        <Switch checked={settings.restrictTime} onCheckedChange={(v) => updateSetting('restrictTime', v)} />
                                    </div>
                                    <div className="space-y-1.5">
                                        <div className="flex items-center justify-between">
                                            <Label className="text-xs font-semibold text-foreground">Screensaver after</Label>
                                            <span className="text-[10px] text-muted-foreground">this terminal</span>
                                        </div>
                                        <div className="grid grid-cols-4 gap-1">
                                            {[30, 60, 120, 300].map((seconds) => (
                                                <button
                                                    key={seconds}
                                                    type="button"
                                                    onClick={() => updateKioskIdleSeconds(seconds)}
                                                    className={cn(
                                                        'rounded-md border py-1 text-[10px] font-semibold transition-colors',
                                                        kioskIdleSeconds === seconds
                                                            ? 'border-primary bg-primary/10 text-primary'
                                                            : 'border-border/70 text-muted-foreground hover:bg-muted'
                                                    )}
                                                >
                                                    {seconds < 60 ? `${seconds}s` : `${seconds / 60}m`}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                    <div className="space-y-1.5">
                                        <div className="flex items-center justify-between">
                                            <Label className="text-xs font-semibold text-foreground">Summary display</Label>
                                            <span className="text-[10px] text-muted-foreground">this terminal</span>
                                        </div>
                                        <div className="grid grid-cols-4 gap-1">
                                            {[0, 10, 20, 30].map((seconds) => (
                                                <button
                                                    key={seconds}
                                                    type="button"
                                                    onClick={() => updateKioskSummarySeconds(seconds)}
                                                    className={cn(
                                                        'rounded-md border py-1 text-[10px] font-semibold transition-colors',
                                                        kioskSummarySeconds === seconds
                                                            ? 'border-primary bg-primary/10 text-primary'
                                                            : 'border-border/70 text-muted-foreground hover:bg-muted'
                                                    )}
                                                >
                                                    {seconds === 0 ? 'Off' : `${seconds}s`}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                    <div className="space-y-1.5">
                                        <div className="flex items-center justify-between">
                                            <Label className="text-xs font-semibold text-foreground">Full-screen split</Label>
                                            <span className="text-[10px] text-muted-foreground">{kioskSplit}% scanner</span>
                                        </div>
                                        <div className="grid grid-cols-4 gap-1">
                                            {[35, 40, 50, 60].map((percent) => (
                                                <button
                                                    key={percent}
                                                    type="button"
                                                    onClick={() => updateKioskSplit(percent)}
                                                    className={cn(
                                                        'rounded-md border py-1 text-[10px] font-semibold transition-colors',
                                                        kioskSplit === percent
                                                            ? 'border-primary bg-primary/10 text-primary'
                                                            : 'border-border/70 text-muted-foreground hover:bg-muted'
                                                    )}
                                                >
                                                    {percent}%
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                    <Button size="sm" variant="outline" className="h-8 w-full rounded-lg text-[10px] font-semibold" onClick={testVoice}>
                                        <Volume2 className="h-3 w-3 mr-1.5" /> Test Voice
                                    </Button>
                                </div>
                            </DropdownMenuContent>
                        </DropdownMenu>

                        <Button
                            variant="ghost"
                            size="icon"
                            className="h-9 w-9 rounded-xl"
                            onClick={() => setShowManualEntry(true)}
                        >
                            <Plus className="h-4 w-4 text-muted-foreground" />
                        </Button>

                        <div className="mx-1 h-4 w-px bg-border/70" />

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

            {/* Main Content Area */}
            <main className={cn(
                "relative flex flex-1 flex-col transition-all duration-700",
                isFullScreen
                    ? "fixed inset-0 z-[90] gap-0 overflow-hidden bg-background p-0 dark:bg-[radial-gradient(circle_at_top,_#0b1220,_#050505_62%)]"
                    : "z-10 gap-4 overflow-y-auto p-3 sm:p-4 lg:overflow-hidden"
            )}>
                {isFullScreen && (
                    <div className="relative z-10 flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border/70 bg-card/70 px-4 py-2.5 backdrop-blur-xl dark:border-white/10 dark:bg-white/[0.03] xl:px-6">
                        <div className="flex min-w-0 items-center gap-3">
                            <div className="grid h-9 w-9 place-items-center rounded-xl bg-primary/15 text-primary ring-1 ring-primary/20">
                                <Users className="h-4 w-4" />
                            </div>
                            <div className="min-w-0">
                                <p className="truncate text-sm font-semibold leading-none text-foreground">YMP Attendance</p>
                                <p className="mt-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                                    <span className="relative flex h-1.5 w-1.5">
                                        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-60" />
                                        <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-success" />
                                    </span>
                                    QR terminal · live
                                </p>
                            </div>
                        </div>
                        <div className="flex items-center gap-2 xl:gap-3">
                            <div className="hidden items-center gap-2 rounded-xl border border-border/70 bg-card/70 px-3 py-1.5 sm:flex dark:border-white/10 dark:bg-white/5">
                                <UserCheck className="h-3.5 w-3.5 text-success" />
                                <span className="text-[11px] font-semibold tabular-nums text-foreground/80">
                                    {dailyStats.presentCount} checked in
                                </span>
                            </div>
                            <ThemeToggle />
                            <KioskClock />
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={handleExitRequest}
                                className="h-8 gap-1.5 rounded-lg border-border/70 bg-card px-2.5 text-[11px] font-semibold text-foreground hover:bg-muted dark:border-white/15 dark:bg-white/5 dark:text-white dark:hover:bg-white/15"
                            >
                                <Minimize2 className="h-3.5 w-3.5" />
                                Exit
                            </Button>
                        </div>
                    </div>
                )}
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
                        {/* QR Scanner Section */}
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
                                antiSpamActive={securitySettings.antiSpam}
                                isFullScreen={isFullScreen}
                            />
                            


                            {/* Success Overlay - Professional Kiosk Style */}
                            <AnimatePresence mode="wait">
                                {lastScanResult && (
                                    <motion.div
                                        initial={{ opacity: 0 }}
                                        animate={{ opacity: 1 }}
                                        exit={{ opacity: 0 }}
                                        className="absolute inset-0 z-[100] flex items-center justify-center p-6 bg-black/40 backdrop-blur-xl"
                                    >
                                        <motion.div
                                            initial={{ scale: 0.8, y: 40, rotateX: 15 }}
                                            animate={{ scale: 1, y: 0, rotateX: 0 }}
                                            exit={{ scale: 1.1, opacity: 0, y: -40 }}
                                            transition={{ type: "spring", damping: 20, stiffness: 300 }}
                                            className={cn(
                                                "relative flex w-full max-w-lg flex-col items-center gap-6 overflow-hidden rounded-[2rem] border border-border/70 bg-card/95 p-6 text-foreground shadow-[0_32px_64px_-16px_rgba(0,0,0,0.35)] backdrop-blur-2xl transition-all duration-500 sm:rounded-[3rem] sm:p-10"
                                            )}
                                        >
                                            {/* Decorative Background Glow */}
                                            <div className={cn(
                                                "absolute top-0 left-1/2 -translate-x-1/2 w-full h-1/2 blur-[80px] opacity-20 pointer-events-none",
                                                !lastScanResult.success ? "bg-red-500" : (lastScanResult.isLate ? "bg-amber-500" : "bg-emerald-500")
                                            )} />

                                            {/* Status Header */}
                                            <div className="flex flex-col items-center gap-3 relative z-10">
                                                <motion.div
                                                    initial={{ scale: 0 }}
                                                    animate={{ scale: 1 }}
                                                    transition={{ delay: 0.1, type: "spring" }}
                                                    className={cn(
                                                        "w-20 h-20 rounded-full flex items-center justify-center shadow-inner",
                                                        !lastScanResult.success ? "bg-red-500/20 text-red-500" : (lastScanResult.isLate ? "bg-amber-500/20 text-amber-500" : "bg-emerald-500/20 text-emerald-500")
                                                    )}
                                                >
                                                    {lastScanResult.success ? (
                                                        <UserCheck className="h-10 w-10" />
                                                    ) : (
                                                        <UserX className="h-10 w-10" />
                                                    )}
                                                </motion.div>
                                                
                                                <h2 className={cn(
                                                    "text-4xl font-semibold tracking-tighter uppercase",
                                                    !lastScanResult.success ? "text-red-500" : (lastScanResult.isLate ? "text-amber-500" : "text-emerald-500")
                                                )}>
                                                    {!lastScanResult.success 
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
                                                            !lastScanResult.success ? "border-red-500" : (lastScanResult.isLate ? "border-amber-500" : "border-emerald-500")
                                                        )} 
                                                    />
                                                    <Avatar className="relative h-40 w-40 border-[6px] border-border/70 shadow-2xl">
                                                        <AvatarImage src={lastScanResult.profilePicture} className="object-cover" />
                                                        <AvatarFallback className={cn(
                                                            "text-white text-5xl font-semibold transition-colors duration-300",
                                                            !lastScanResult.success ? "bg-red-600" : (lastScanResult.isLate ? "bg-amber-600" : "bg-emerald-600")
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
                                                            !lastScanResult.success ? "text-red-500" : (lastScanResult.isLate ? "text-amber-500" : "text-emerald-500")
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

                                            {/* Progress Timer Bar */}
                                            <div className="absolute bottom-0 left-0 right-0 h-1.5 bg-muted/70">
                                                <motion.div
                                                    initial={{ width: "100%" }}
                                                    animate={{ width: "0%" }}
                                                    transition={{ duration: 2.5, ease: "linear" }}
                                                    className={cn(
                                                        "h-full",
                                                        !lastScanResult.success ? "bg-red-500" : (lastScanResult.isLate ? "bg-amber-500" : "bg-emerald-500")
                                                    )}
                                                />
                                            </div>
                                        </motion.div>
                                    </motion.div>
                                )}
                            </AnimatePresence>
                        </motion.div>

                        {/* Stats Row - Compact, Below Scanner */}
                        {!isFullScreen && (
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
                            setSelectedDate={setSelectedDate}
                            stats={dailyStats}
                            onToggleFullScreen={handleExitRequest}
                        />
                    </div>
                </div>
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
