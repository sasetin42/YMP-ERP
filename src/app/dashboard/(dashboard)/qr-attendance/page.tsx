
'use client';

import * as React from 'react';
import { useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { LiveAttendanceFeed } from "@/components/live-attendance-feed";
import { useToast } from "@/hooks/use-toast";
import { useCollection, useQueryCollection, setDocument } from '@/lib/firestore';
import { format } from 'date-fns';
import { QrScanner } from '@/components/qr-scanner';
import { audioFeedback } from '@/lib/audio-feedback';
import { errorEmitter } from '@/lib/firebase/error-emitter';
import { FirestorePermissionError } from '@/lib/firebase/errors';
import { getDb } from '@/lib/firebase/config';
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

    const employees = React.useMemo(() => {
        return (rawEmployees || []).filter(emp => emp.role !== 'Admin');
    }, [rawEmployees]);

    const attendanceRecords = React.useMemo(() => {
        return (dailyAttendance || []).reduce((acc: Record<string, DailyAttendanceDoc>, doc: DailyAttendanceDoc) => {
            acc[doc.id] = doc;
            return acc;
        }, {});
    }, [dailyAttendance]);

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

    // Admin password - secured via environment variable with a local fallback
    const ADMIN_PASSWORD = process.env.NEXT_PUBLIC_ADMIN_PASSWORD || 'Sasetin4242#';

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
        const employee = employees.find(e => e.employeeId === cleanedData || e.id === cleanedData);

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

        setDocument('dailyAttendance', dateKey, currentDayRecord)
            .catch(async (serverError) => {
                const permissionError = new FirestorePermissionError({
                    path: docRef.path,
                    operation: 'write',
                    requestResourceData: currentDayRecord,
                });
                errorEmitter.emit('permission-error', permissionError);
            });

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

    // Enter full-screen (no password needed)
    const enterFullScreen = React.useCallback(() => {
        if (!document.fullscreenElement) {
            document.documentElement.requestFullscreen().then(() => {
                setIsFullScreen(true);
            }).catch((err) => {
                console.error('Error attempting to enable full-screen:', err);
            });
        }
    }, []);

    // Exit full-screen (after password validation)
    const exitFullScreen = React.useCallback(() => {
        if (document.exitFullscreen && document.fullscreenElement) {
            document.exitFullscreen().then(() => {
                setIsFullScreen(false);
            });
        }
    }, []);

    // Validate password and exit
    const validatePassword = React.useCallback(() => {
        if (password === ADMIN_PASSWORD) {
            exitFullScreen();
            setShowPasswordDialog(false);
            setPassword('');
            setPasswordError('');
            toast({ title: 'Success', description: 'Exited full-screen mode.' });
        } else {
            setPasswordError('Incorrect password. Please try again.');
        }
    }, [password, ADMIN_PASSWORD, exitFullScreen, toast]);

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
        <div className="flex flex-col h-screen bg-[#f8fafc] text-slate-900 overflow-hidden font-sans selection:bg-primary/10 relative">
            {/* Background Decorative Elements */}
            <div className="absolute inset-0 overflow-hidden pointer-events-none">
                <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-primary/5 blur-[120px] rounded-full" />
                <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-slate-300/10 blur-[120px] rounded-full" />
            </div>

            <TerminalOverlay isFullScreen={isFullScreen} />

            {/* Header Section - Modern & Brand Aligned */}
            {!isFullScreen && (
                <header className="relative z-10 flex items-center justify-between px-6 py-3 bg-white/80 backdrop-blur-md border-b border-slate-200">
                    <div className="flex items-center gap-4">
                        <div className="p-2 bg-primary/10 rounded-xl">
                            <Camera className="h-5 w-5 text-primary" />
                        </div>
                        <div>
                            <h1 className="text-lg font-semibold tracking-tight text-slate-900 leading-none">
                                QR Attendance <span className="text-primary">Portal</span>
                            </h1>
                            <div className="flex items-center gap-2 mt-1">
                                <span className="flex h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                <span className="text-[9px] font-semibold uppercase tracking-widest text-slate-400">Terminal Live • {format(new Date(), 'MMM dd, yyyy')}</span>
                            </div>
                        </div>
                    </div>

                    <div className="flex items-center gap-2">
                        {/* Voice Recognition Indicator - Prominent */}
                        <button
                            onClick={() => updateSetting('voice', !settings.voice)}
                            className={cn(
                                "flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-all duration-300",
                                settings.voice
                                    ? "bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100"
                                    : "bg-slate-50 border-slate-200 text-slate-400 hover:bg-slate-100"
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
                                    <Volume2 className="h-3.5 w-3.5 text-emerald-600" />
                                    <span>Voice ON</span>
                                </>
                            ) : (
                                <>
                                    <VolumeX className="h-3.5 w-3.5 text-slate-400" />
                                    <span>Voice OFF</span>
                                </>
                            )}
                        </button>

                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon" className="rounded-xl hover:bg-slate-100 h-9 w-9">
                                    <Settings className="h-4 w-4 text-slate-400" />
                                </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-60 bg-white border-slate-200 shadow-xl rounded-xl p-1">
                                <DropdownMenuLabel className="text-slate-400 text-[9px] uppercase tracking-widest px-2 py-1.5">Settings</DropdownMenuLabel>
                                <DropdownMenuSeparator className="bg-slate-100" />
                                <div className="p-2 space-y-3">
                                    <div className="flex items-center justify-between">
                                        <div>
                                            <Label className="text-slate-700 font-semibold text-xs">Voice Feedback</Label>
                                            <p className="text-[10px] text-slate-400 mt-0.5">Announce attendance events</p>
                                        </div>
                                        <Switch checked={settings.voice} onCheckedChange={(v) => updateSetting('voice', v)} />
                                    </div>
                                    <div className="flex items-center justify-between">
                                        <div>
                                            <Label className="text-slate-700 font-semibold text-xs">Restrict Time</Label>
                                            <p className="text-[10px] text-slate-400 mt-0.5">Enforce shift schedules</p>
                                        </div>
                                        <Switch checked={settings.restrictTime} onCheckedChange={(v) => updateSetting('restrictTime', v)} />
                                    </div>
                                    <Button size="sm" variant="outline" className="w-full text-[10px] h-8 border-slate-200 rounded-lg font-semibold" onClick={testVoice}>
                                        <Volume2 className="h-3 w-3 mr-1.5" /> Test Voice
                                    </Button>
                                </div>
                            </DropdownMenuContent>
                        </DropdownMenu>

                        <Button
                            variant="ghost"
                            size="icon"
                            className="rounded-xl hover:bg-slate-100 h-9 w-9"
                            onClick={() => setShowManualEntry(true)}
                        >
                            <Plus className="h-4 w-4 text-slate-400" />
                        </Button>

                        <div className="h-4 w-px bg-slate-200 mx-1" />

                        <Button
                            variant="outline"
                            size="sm"
                            className="rounded-xl border-slate-200 hover:bg-slate-50 text-slate-600 h-9 gap-2 font-semibold px-3"
                            onClick={handleExitRequest}
                        >
                            <Maximize2 className="h-3.5 w-3.5" />
                            <span className="text-xs">Kiosk</span>
                        </Button>

                        <Button
                            variant="outline"
                            size="sm"
                            className="rounded-xl border-slate-200 hover:bg-slate-50 text-slate-600 h-9 gap-2 font-semibold px-3"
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
                "relative flex-1 flex flex-col transition-all duration-700 overflow-hidden",
                isFullScreen ? "fixed inset-0 z-[100] bg-[#050505] p-0 gap-0" : "z-10 gap-4 p-4"
            )}>
                <div className={cn(
                    "flex-1 flex min-h-0",
                    isFullScreen ? "flex-row" : "flex-row gap-4"
                )}>
                    {/* Left Side: Scanner & Stats */}
                    <div className={cn(
                        "flex flex-col min-w-0",
                        isFullScreen ? "flex-1 gap-0 p-0" : "w-[480px] shrink-0 gap-3"
                    )}>
                        {/* QR Scanner Section */}
                        <motion.div
                            layout
                            className={cn(
                                "relative border transition-all duration-500",
                                isFullScreen
                                    ? "flex-1 bg-transparent border-transparent rounded-none"
                                    : "bg-white border-slate-200 rounded-2xl shadow-sm overflow-hidden"
                            )}
                            style={{ flex: isFullScreen ? 1 : undefined, height: isFullScreen ? undefined : '480px' } as any}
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
                                                "relative overflow-hidden border rounded-[3.5rem] p-10 flex flex-col items-center gap-6 max-w-lg w-full shadow-[0_32px_64px_-16px_rgba(0,0,0,0.5)] transition-all duration-500",
                                                isFullScreen 
                                                    ? "bg-black/60 border-white/10 text-white" 
                                                    : "bg-white/90 border-slate-200/50 text-slate-900"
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
                                                    <Avatar className="h-40 w-40 border-[6px] border-white/10 shadow-2xl relative">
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
                                                        <span className="px-3 py-1 rounded-full bg-slate-500/10 text-slate-500 text-[10px] font-bold tracking-wider uppercase">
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
                                                        <p className={cn("text-[10px] opacity-70 leading-tight", isFullScreen ? "text-amber-200" : "text-amber-700")}>
                                                            Your arrival time exceeds the 15-minute grace period for your shift.
                                                        </p>
                                                    </div>
                                                </motion.div>
                                            )}

                                            {/* Details Grid */}
                                            <div className="w-full grid grid-cols-2 gap-px bg-white/5 border border-white/5 rounded-3xl overflow-hidden relative z-10 mt-2">
                                                <div className="bg-white/5 p-4 flex flex-col items-center gap-1">
                                                    <span className="text-[9px] uppercase tracking-[0.2em] opacity-40 font-bold">Action Time</span>
                                                    <span className="text-xl font-mono font-semibold">{lastScanResult.time}</span>
                                                </div>
                                                <div className="bg-white/5 p-4 flex flex-col items-center gap-1">
                                                    <span className="text-[9px] uppercase tracking-[0.2em] opacity-40 font-bold">Assigned Shift</span>
                                                    <span className="text-sm font-bold uppercase truncate max-w-full">{lastScanResult.shift}</span>
                                                </div>
                                            </div>

                                            {/* Progress Timer Bar */}
                                            <div className="absolute bottom-0 left-0 right-0 h-1.5 bg-white/5">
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
                            <div className="grid grid-cols-4 gap-3">
                                {[
                                    { label: 'Present', value: dailyStats.presentCount, sub: `${dailyStats.presentPercentage}%`, color: 'text-emerald-600', bg: 'bg-emerald-50', border: 'border-emerald-100' },
                                    { label: 'Late', value: dailyStats.lateCount, sub: 'of present', color: 'text-amber-600', bg: 'bg-amber-50', border: 'border-amber-100' },
                                    { label: 'Absent', value: dailyStats.absentCount, sub: 'unaccounted', color: 'text-red-600', bg: 'bg-red-50', border: 'border-red-100' },
                                    { label: 'On-Time', value: `${dailyStats.onTimeRate}%`, sub: 'rate', color: 'text-primary', bg: 'bg-primary/5', border: 'border-primary/10' },
                                ].map((stat) => (
                                    <div key={stat.label} className={cn("rounded-xl border p-3 flex flex-col gap-1", stat.bg, stat.border)}>
                                        <span className="text-[9px] font-bold uppercase tracking-widest text-slate-500">{stat.label}</span>
                                        <span className={cn("text-xl font-bold leading-none", stat.color)}>{stat.value}</span>
                                        <span className="text-[9px] text-slate-400">{stat.sub}</span>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>

                    {/* Right Side: Live Feed */}
                    <div className={cn(
                        "flex-1 min-w-0 transition-all duration-500",
                        isFullScreen ? "bg-[#0a0a0a] border-l border-white/5 p-6" : ""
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
                <DialogContent className="sm:max-w-[425px] bg-white border-slate-200 shadow-2xl rounded-[2rem]">
                    <DialogHeader>
                        <DialogTitle className="text-slate-900 font-semibold tracking-tight">Terminal Override</DialogTitle>
                        <DialogDescription className="text-slate-500 font-medium">
                            Manually record attendance for an employee.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="grid gap-4 py-4">
                        <div className="grid gap-2">
                            <Label htmlFor="employee" className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">Select Employee</Label>
                            <Select
                                value={manualEntryData.employeeId}
                                onValueChange={(val) => setManualEntryData(prev => ({ ...prev, employeeId: val }))}
                            >
                                <SelectTrigger className="bg-slate-50 border-slate-200 text-slate-900 h-11 rounded-xl">
                                    <SelectValue placeholder="Choose employee..." />
                                </SelectTrigger>
                                <SelectContent className="bg-white border-slate-200 text-slate-900 max-h-[300px] rounded-xl">
                                    {employees.map((emp: Employee) => (
                                        <SelectItem key={emp.id} value={emp.id} className="hover:bg-slate-50 transition-colors">
                                            {emp.name} ({emp.employeeId || 'N/A'})
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    </div>
                    <DialogFooter className="gap-2">
                        <Button variant="ghost" onClick={() => setShowManualEntry(false)} className="text-slate-500 font-semibold">
                            Cancel
                        </Button>
                        <Button onClick={handleManualEntrySubmit} className="bg-primary hover:bg-primary/90 text-white shadow-lg shadow-primary/20 font-semibold rounded-xl px-6">
                            Record Attendance
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Kiosk Protection Dialog (Modern Light) */}
            <Dialog open={showPasswordDialog} onOpenChange={setShowPasswordDialog}>
                <DialogContent className="sm:max-w-[425px] bg-white border-slate-200 shadow-2xl rounded-[2rem]">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2 text-slate-900 font-semibold tracking-tight">
                            <Shield className="h-5 w-5 text-primary" />
                            Kiosk Protection
                        </DialogTitle>
                        <DialogDescription className="text-slate-500 font-medium">
                            Enter administrator password to unlock the terminal.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="grid gap-4 py-4">
                        <div className="grid gap-2">
                            <Label htmlFor="password" className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">Security Code</Label>
                            <div className="relative">
                                <Input
                                    id="password"
                                    type={showPassword ? "text" : "password"}
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    className="bg-slate-50 border-slate-200 text-slate-900 pr-10 h-11 rounded-xl"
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
                                    className="absolute right-0 top-0 h-full px-3 py-2 hover:bg-transparent text-slate-400"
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
                        <Button variant="ghost" onClick={handlePasswordCancel} className="text-slate-500 font-semibold">
                            Cancel
                        </Button>
                        <Button onClick={validatePassword} className="bg-primary hover:bg-primary/90 text-white shadow-lg shadow-primary/20 font-semibold rounded-xl px-6">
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
                    background: ${isFullScreen ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.05)'};
                    border-radius: 20px;
                }
                .custom-scrollbar::-webkit-scrollbar-thumb:hover {
                    background: ${isFullScreen ? 'rgba(255, 255, 255, 0.2)' : 'rgba(0, 0, 0, 0.1)'};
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
