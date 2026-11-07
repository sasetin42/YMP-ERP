'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useToast } from '@/hooks/use-toast';
import { Cog, Shield, Bell, Database, CheckCircle, RefreshCw, Save, Palette, Upload, MonitorPlay, Cpu, WifiOff, CalendarClock, Download, Building2, FileText, MapPin, Phone, Mail, Globe, Hash, Image as ImageIcon, CheckCircle2 } from 'lucide-react';
import { useCollection, setDocument, updateDocument } from '@/lib/firestore';
import { generateAttendanceReport } from '@/lib/reports/attendance-report';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Textarea } from '@/components/ui/textarea';
import { SentryTerminalTab } from '@/components/system-settings/sentry-terminal-tab';
import { OfflineAttendanceQueue } from '@/components/system-settings/offline-attendance-queue';
import { OfflineSyncLog } from '@/components/system-settings/offline-sync-log';
import { EmailSmtpTab } from '@/components/system-settings/email-smtp-tab';
import { createDefaultEmailTemplates } from '@/lib/email-templates';

const initialSettings = {
    id: 'main',
    systemName: 'Philippine ERP System',
    timezone: 'Asia/Manila',
    dateFormat: 'DD/MM/YYYY',
    currency: 'PHP',
    decimalPlaces: 2,
    language: 'English',
    sessionTimeout: 30,
    passwordExpiry: 90,
    maxLoginAttempts: 3,
    twoFactorAuth: false,
    ipWhitelist: false,
    emailNotifications: true,
    smsNotifications: false,
    pushNotifications: true,
    systemAlerts: true,
    // Transactional email / SMTP
    emailDeliveryEnabled: true,
    emailProvider: 'auto',
    emailFromName: 'Yamashita Mold Philippines Corporation',
    emailFromAddress: '',
    emailReplyTo: '',
    emailBcc: '',
    emailSignature: 'Yamashita Mold Philippines Corporation',
    emailSmtpHost: '',
    emailSmtpPort: 587,
    emailSmtpSecure: false,
    emailSmtpRequireTls: true,
    emailSmtpRejectUnauthorized: true,
    emailSmtpUser: '',
    emailSmtpPasswordSet: false,
    emailSmtpConnectionTimeout: 20,
    emailTestRecipient: '',
    emailLastTestAt: '',
    emailLastTestStatus: 'not-tested',
    emailLastTestMessage: '',
    emailTemplates: createDefaultEmailTemplates(),
    backupFrequency: 'daily',
    retentionPeriod: 30,
    autoBackup: true,
    maintenanceMode: false,
    companyName: 'Yamashita Mold PH | ERP',
    invoiceHeaderName: 'Yamashita Mold PH | ERP',
    companyLogo: '/ymplogo.png',
    loadingScreenLogo: '',
    loadingScreenTitle: 'YAMASHITA MOLD PHILIPPINES CORPORATION',
    loadingScreenSubtitle: 'Initializing ERP System...',
    invoiceLogo: '',
    companyAddress: '',
    companyPhone: '',
    companyEmail: '',
    companyWebsite: '',
    companyTin: '',
    // SENTRY Terminal Settings
    sentryTerminalIp: '192.168.1.150',
    sentryPort: '8080',
    sentryApiKey: 'sen_live_98327189427198a',
    sentryAutoSync: true,
    sentrySyncInterval: 5,
    sentryTerminalLocation: 'Main Gate Terminal 01 (Biometric)',
    // QR attendance kiosk defaults
    kioskIdleSeconds: 60,
    kioskSummarySeconds: 20,
    // Nightly attendance report
    attendanceReportEnabled: false,
    attendanceReportTime: '22:00',
    attendanceReportRecipients: '',
    attendanceReportLastRun: '',
};

type Settings = typeof initialSettings;

const usePersistentSingleDocState = <T extends object>(collectionName: string, docId: string, defaultValue: T) => {
    const [state, setState] = useState<T>(defaultValue);
    const [isInitialized, setIsInitialized] = useState(false);
    const { data, loading } = useCollection<T>(collectionName);

    useEffect(() => {
        if (!loading && !isInitialized) {
            const docData = data.find(d => (d as any).id === docId);
            if (docData) {
                setState(prev => ({...defaultValue, ...prev, ...docData}));
            } else if (data.length === 0) {
                 setDocument(collectionName, docId, defaultValue);
            }
            setIsInitialized(true);
        }
    }, [collectionName, docId, loading, data, isInitialized, defaultValue]);
    
    const handleSave = useCallback(() => {
        if (isInitialized) {
             const { id, ...dataToSave } = state as any;
             updateDocument(collectionName, docId, dataToSave);
        }
    }, [state, collectionName, docId, isInitialized]);
    
    return [state, setState, handleSave, isInitialized] as const;
};


export default function SystemSettingsPage() {
    const [settings, setSettings, saveSettings, isInitialized] = usePersistentSingleDocState<Settings>('settings', 'main', initialSettings);
    const { toast } = useToast();
    const logoInputRef = useRef<HTMLInputElement>(null);
    const invoiceLogoInputRef = useRef<HTMLInputElement>(null);
    const loadingLogoInputRef = useRef<HTMLInputElement>(null);

    // Nightly attendance report data + actions
    const { data: reportEmployees } = useCollection<any>('employees');
    const { data: reportAttendance } = useCollection<any>('dailyAttendance');
    const { data: attendanceReports } = useCollection<any>('attendanceReports');
    const [reportRunning, setReportRunning] = useState(false);

    const recentReports = React.useMemo(
        () => [...(attendanceReports || [])]
            .sort((a, b) => String(b.id).localeCompare(String(a.id)))
            .slice(0, 5),
        [attendanceReports]
    );

    const handleRunReportNow = async () => {
        setReportRunning(true);
        try {
            const { dateKey, summary, emailStatus } = await generateAttendanceReport({
                employees: reportEmployees || [],
                attendanceDocs: reportAttendance || [],
                recipients: settings.attendanceReportRecipients,
                source: 'manual',
            });
            await updateDocument('settings', 'main', { attendanceReportLastRun: dateKey });
            toast({
                title: 'Attendance report generated',
                description: `${summary.present}/${summary.totalEmployees} checked in · ${emailStatus === 'sent' ? 'emailed to managers' : emailStatus === 'no-recipients' ? 'no recipients configured' : 'email delivery unavailable, report archived'}.`,
            });
        } catch (error) {
            console.error('Attendance report generation failed', error);
            toast({ variant: 'destructive', title: 'Report failed', description: 'Could not build the attendance report.' });
        } finally {
            setReportRunning(false);
        }
    };

    const downloadReportCsv = (report: any) => {
        if (!report?.csv) {
            toast({ variant: 'destructive', title: 'No CSV stored', description: 'Re-run the report to regenerate its file.' });
            return;
        }
        const blob = new Blob([`\uFEFF${report.csv}`], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `ymp-attendance-${report.dateKey || report.id}.csv`;
        link.click();
        URL.revokeObjectURL(url);
    };

    const handleInputChange = (field: keyof Settings | string, value: any) => {
        setSettings(prev => ({...prev, [field]: value}));
    };
    
    const handleSwitchChange = (field: keyof Settings | string, checked: boolean) => {
        setSettings(prev => ({...prev, [field]: checked}));
    };
    
    const handleSelectChange = (field: keyof Settings | string, value: any) => {
        setSettings(prev => ({...prev, [field]: value}));
    };

    const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>, field: 'companyLogo' | 'invoiceLogo' | 'loadingScreenLogo') => {
        const file = e.target.files?.[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (event) => {
            const img = document.createElement('img');
            img.onload = () => {
                const canvas = document.createElement('canvas');
                const MAX_WIDTH = 128;
                const MAX_HEIGHT = 128;
                let width = img.width;
                let height = img.height;

                if (width > height) {
                    if (width > MAX_WIDTH) {
                        height *= MAX_WIDTH / width;
                        width = MAX_WIDTH;
                    }
                } else {
                    if (height > MAX_HEIGHT) {
                        height *= MAX_HEIGHT / height;
                        height = MAX_HEIGHT;
                    }
                }
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                ctx?.drawImage(img, 0, 0, width, height);
                
                const webpDataUrl = canvas.toDataURL('image/webp', 0.85);
                
                const sizeInBytes = atob(webpDataUrl.split(',')[1]).length;
                if (sizeInBytes > 50 * 1024) { // 50KB limit
                    toast({
                        variant: 'destructive',
                        title: 'Upload Failed',
                        description: `Image is too large (${(sizeInBytes / 1024).toFixed(1)}KB). Please use an image under 50KB.`,
                    });
                } else {
                    setSettings(prev => ({ ...prev, [field]: webpDataUrl }));
                    toast({
                        title: 'Upload Successful',
                        description: `Logo optimized to WebP (${(sizeInBytes / 1024).toFixed(1)}KB).`,
                    });
                }
            };
            img.src = event.target?.result as string;
        };
        reader.readAsDataURL(file);
    };

    const handleSaveConfiguration = () => {
        saveSettings();
        toast({
            title: "Configuration Saved & Stored",
            description: "All system settings, including SENTRY Terminal configuration, have been saved to Firestore.",
            action: <CheckCircle className="text-green-500" />,
        });
    };

    const handleResetToDefault = () => {
        setSettings(initialSettings);
        toast({
            title: "Settings Reset",
            description: "All settings have been reset to default values. Click 'Save All Settings' to persist.",
        });
    };


    return (
        <div className="space-y-8 pb-10">
             <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div>
                    <h1 className="text-3xl font-bold tracking-tight">System Configuration</h1>
                    <p className="text-muted-foreground">Manage ERP branding, hardware terminals, security, and operational parameters.</p>
                </div>
                <div className="grid w-full grid-cols-1 gap-2 min-[420px]:grid-cols-2 sm:flex sm:w-auto sm:flex-wrap">
                    <Button variant="outline" asChild className="w-full sm:w-auto">
                        <Link href="/dashboard/design-system"><Palette className="mr-2 h-4 w-4"/> Design System</Link>
                    </Button>
                    <Button variant="outline" onClick={handleResetToDefault} className="w-full sm:w-auto"><RefreshCw className="mr-2 h-4 w-4"/> Reset to Default</Button>
                    <Button onClick={handleSaveConfiguration} className="w-full sm:w-auto"><Save className="mr-2 h-4 w-4"/> Save All Settings</Button>
                </div>
            </div>
            
            <Tabs defaultValue="sentry" className="space-y-6">
                <TabsList className="grid w-full grid-cols-2 md:grid-cols-3 lg:grid-cols-6 h-auto p-1 gap-1">
                    <TabsTrigger value="branding" className="flex items-center gap-2 py-2.5">
                        <Palette className="h-4 w-4" /> Branding & Appearance
                    </TabsTrigger>
                    <TabsTrigger value="sentry" className="flex items-center gap-2 py-2.5 font-semibold text-primary">
                        <Cpu className="h-4 w-4 text-emerald-500" /> SENTRY Terminal
                    </TabsTrigger>
                    <TabsTrigger value="general" className="flex items-center gap-2 py-2.5">
                        <Cog className="h-4 w-4" /> General & Database
                    </TabsTrigger>
                    <TabsTrigger value="security" className="flex items-center gap-2 py-2.5">
                        <Shield className="h-4 w-4" /> Security & Alerts
                    </TabsTrigger>
                    <TabsTrigger value="email" className="flex items-center gap-2 py-2.5">
                        <Mail className="h-4 w-4" /> Email &amp; SMTP
                    </TabsTrigger>
                    <TabsTrigger value="offline" className="flex items-center gap-2 py-2.5">
                        <WifiOff className="h-4 w-4" /> Offline Sync
                    </TabsTrigger>
                </TabsList>

                {/* SENTRY TERMINAL TAB */}
                <TabsContent value="sentry">
                    <SentryTerminalTab
                        settings={settings}
                        onInputChange={handleInputChange}
                        onSwitchChange={handleSwitchChange}
                        onSaveConfiguration={handleSaveConfiguration}
                    />
                </TabsContent>

                {/* BRANDING TAB */}
                <TabsContent value="branding" className="space-y-6">
                    <Card className="border-border/80 shadow-sm">
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2"><Palette className="h-5 w-5 text-primary"/> Branding & Company Identity</CardTitle>
                            <CardDescription>Configure system branding, logos, and printed document headers displayed across the ERP.</CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-8">
                            {/* Company Names */}
                            <div className="grid gap-6 md:grid-cols-2">
                                <div className="space-y-2">
                                    <Label htmlFor="companyName" className="flex items-center gap-1.5 font-medium">
                                        <Building2 className="h-4 w-4 text-primary" />
                                        Company Name (Sidebar & Navigation)
                                    </Label>
                                    <Input id="companyName" value={settings.companyName} onChange={e => handleInputChange('companyName', e.target.value)} placeholder="Yamashita Mold PH | ERP" className="h-10" />
                                    <p className="text-xs text-muted-foreground">Appears at the top of the sidebar and in system notifications.</p>
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="invoiceHeaderName" className="flex items-center gap-1.5 font-medium">
                                        <FileText className="h-4 w-4 text-primary" />
                                        Document Header Name (Invoices & POs)
                                    </Label>
                                    <Input id="invoiceHeaderName" value={settings.invoiceHeaderName} onChange={e => handleInputChange('invoiceHeaderName', e.target.value)} placeholder="Yamashita Mold Philippines Corporation" className="h-10" />
                                    <p className="text-xs text-muted-foreground">Printed on official invoices, receipts, and purchase orders.</p>
                                </div>
                            </div>

                            {/* Logo Display Section */}
                            <div className="space-y-3">
                                <div>
                                    <h3 className="text-sm font-semibold tracking-tight flex items-center gap-2">
                                        <ImageIcon className="h-4 w-4 text-primary" />
                                        System Logos & Brand Assets
                                    </h3>
                                    <p className="text-xs text-muted-foreground mt-0.5">High-resolution previews of logos used throughout the workspace.</p>
                                </div>

                                <div className="grid gap-6 md:grid-cols-2">
                                    {/* Sidebar Logo */}
                                    <div className="rounded-xl border border-border/80 bg-card p-4 space-y-3 shadow-xs">
                                        <div className="flex items-center justify-between">
                                            <Label className="font-semibold text-sm flex items-center gap-1.5">
                                                <Building2 className="h-3.5 w-3.5 text-primary" />
                                                Company Logo (Sidebar)
                                            </Label>
                                            {settings.companyLogo ? (
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                                                    <CheckCircle2 className="h-3 w-3" /> Active
                                                </span>
                                            ) : (
                                                <span className="text-[11px] text-muted-foreground">Default Fallback</span>
                                            )}
                                        </div>

                                        <div className="flex flex-col sm:flex-row items-center gap-4 pt-1">
                                            <div className="h-28 w-28 sm:h-24 sm:w-24 rounded-lg border-2 border-dashed border-border flex items-center justify-center bg-muted/20 p-2 overflow-hidden shrink-0 relative group">
                                                {settings.companyLogo ? (
                                                    /* eslint-disable-next-line @next/next/no-img-element */
                                                    <img
                                                        src={settings.companyLogo}
                                                        alt="Company Logo Preview"
                                                        className="max-h-full max-w-full object-contain drop-shadow-xs"
                                                    />
                                                ) : (
                                                    <div className="text-center p-2 text-muted-foreground">
                                                        <ImageIcon className="h-8 w-8 mx-auto opacity-40 mb-1" />
                                                        <span className="text-[10px] leading-tight block">No logo uploaded</span>
                                                    </div>
                                                )}
                                            </div>

                                            <div className="space-y-2 text-center sm:text-left flex-1">
                                                <Button type="button" variant="outline" size="sm" onClick={() => logoInputRef.current?.click()} className="w-full sm:w-auto font-medium">
                                                    <Upload className="mr-2 h-3.5 w-3.5"/> {settings.companyLogo ? 'Replace Logo' : 'Upload Logo'}
                                                </Button>
                                                <Input ref={logoInputRef} type="file" className="hidden" accept="image/*" onChange={(e) => handleImageUpload(e, 'companyLogo')} />
                                                <p className="text-[11px] text-muted-foreground leading-relaxed">
                                                    Rendered in the workspace sidebar. Recommended: 128×128px PNG/WebP, max 50KB.
                                                </p>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Invoice Logo */}
                                    <div className="rounded-xl border border-border/80 bg-card p-4 space-y-3 shadow-xs">
                                        <div className="flex items-center justify-between">
                                            <Label className="font-semibold text-sm flex items-center gap-1.5">
                                                <FileText className="h-3.5 w-3.5 text-primary" />
                                                Invoice & PO Document Logo
                                            </Label>
                                            {settings.invoiceLogo ? (
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                                                    <CheckCircle2 className="h-3 w-3" /> Active
                                                </span>
                                            ) : (
                                                <span className="text-[11px] text-muted-foreground">Default Fallback</span>
                                            )}
                                        </div>

                                        <div className="flex flex-col sm:flex-row items-center gap-4 pt-1">
                                            <div className="h-28 w-28 sm:h-24 sm:w-24 rounded-lg border-2 border-dashed border-border flex items-center justify-center bg-muted/20 p-2 overflow-hidden shrink-0 relative group">
                                                {settings.invoiceLogo ? (
                                                    /* eslint-disable-next-line @next/next/no-img-element */
                                                    <img
                                                        src={settings.invoiceLogo}
                                                        alt="Invoice Logo Preview"
                                                        className="max-h-full max-w-full object-contain drop-shadow-xs"
                                                    />
                                                ) : (
                                                    <div className="text-center p-2 text-muted-foreground">
                                                        <ImageIcon className="h-8 w-8 mx-auto opacity-40 mb-1" />
                                                        <span className="text-[10px] leading-tight block">No logo uploaded</span>
                                                    </div>
                                                )}
                                            </div>

                                            <div className="space-y-2 text-center sm:text-left flex-1">
                                                <Button type="button" variant="outline" size="sm" onClick={() => invoiceLogoInputRef.current?.click()} className="w-full sm:w-auto font-medium">
                                                    <Upload className="mr-2 h-3.5 w-3.5"/> {settings.invoiceLogo ? 'Replace Logo' : 'Upload Logo'}
                                                </Button>
                                                <Input ref={invoiceLogoInputRef} type="file" className="hidden" accept="image/*" onChange={(e) => handleImageUpload(e, 'invoiceLogo')} />
                                                <p className="text-[11px] text-muted-foreground leading-relaxed">
                                                    Printed on receipts, invoices, and purchase orders. Transparent PNG recommended.
                                                </p>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Contact & Registration Details */}
                            <div className="space-y-4 pt-2 border-t border-border/60">
                                <div>
                                    <h3 className="text-sm font-semibold tracking-tight">Company Contact & Legal Information</h3>
                                    <p className="text-xs text-muted-foreground mt-0.5">Used for billing statements, tax receipts, and official communications.</p>
                                </div>

                                <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                                    <div className="space-y-2 md:col-span-2 lg:col-span-3">
                                        <Label className="flex items-center gap-1.5 font-medium">
                                            <MapPin className="h-4 w-4 text-primary" />
                                            Company Physical Address
                                        </Label>
                                        <Textarea
                                            value={settings.companyAddress || ''}
                                            onChange={e => handleInputChange('companyAddress', e.target.value)}
                                            placeholder="123 Industrial Park, Special Economic Zone, Laguna, Philippines"
                                            rows={2}
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <Label className="flex items-center gap-1.5 font-medium">
                                            <Phone className="h-4 w-4 text-primary" />
                                            Official Phone Number
                                        </Label>
                                        <Input
                                            value={settings.companyPhone || ''}
                                            onChange={e => handleInputChange('companyPhone', e.target.value)}
                                            placeholder="(049) 541-1234 / +63 917 123 4567"
                                            className="h-10"
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <Label className="flex items-center gap-1.5 font-medium">
                                            <Mail className="h-4 w-4 text-primary" />
                                            Corporate Email Address
                                        </Label>
                                        <Input
                                            type="email"
                                            value={settings.companyEmail || ''}
                                            onChange={e => handleInputChange('companyEmail', e.target.value)}
                                            placeholder="contact@yamashitamold.ph"
                                            className="h-10"
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <Label className="flex items-center gap-1.5 font-medium">
                                            <Globe className="h-4 w-4 text-primary" />
                                            Corporate Website
                                        </Label>
                                        <Input
                                            value={settings.companyWebsite || ''}
                                            onChange={e => handleInputChange('companyWebsite', e.target.value)}
                                            placeholder="https://yamashitamold.ph"
                                            className="h-10"
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <Label className="flex items-center gap-1.5 font-medium">
                                            <Hash className="h-4 w-4 text-primary" />
                                            Tax Identification Number (TIN)
                                        </Label>
                                        <Input
                                            value={settings.companyTin || ''}
                                            onChange={e => handleInputChange('companyTin', e.target.value)}
                                            placeholder="000-123-456-000-VAT"
                                            className="h-10 font-mono"
                                        />
                                    </div>
                                </div>
                            </div>
                        </CardContent>
                    </Card>

                    {/* LOADING SCREEN CUSTOMIZATION */}
                    <Card className="border-border/80 shadow-sm">
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2"><MonitorPlay className="h-5 w-5 text-primary"/> System Loading Screen</CardTitle>
                            <CardDescription>Customize the splash screen displayed during initial workspace boot and session restore.</CardDescription>
                        </CardHeader>
                        <CardContent className="grid gap-6 md:grid-cols-2 items-start">
                            <div className="rounded-xl border border-border/80 bg-card p-4 space-y-3 shadow-xs">
                                <div className="flex items-center justify-between">
                                    <Label className="font-semibold text-sm flex items-center gap-1.5">
                                        <ImageIcon className="h-3.5 w-3.5 text-primary" />
                                        Splash Logo
                                    </Label>
                                    {settings.loadingScreenLogo ? (
                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                                            <CheckCircle2 className="h-3 w-3" /> Active
                                        </span>
                                    ) : (
                                        <span className="text-[11px] text-muted-foreground">Default Fallback</span>
                                    )}
                                </div>

                                <div className="flex flex-col sm:flex-row items-center gap-4 pt-1">
                                    <div className="h-28 w-28 sm:h-24 sm:w-24 rounded-lg border-2 border-dashed border-border flex items-center justify-center bg-muted/20 p-2 overflow-hidden shrink-0">
                                        {settings.loadingScreenLogo ? (
                                            /* eslint-disable-next-line @next/next/no-img-element */
                                            <img
                                                src={settings.loadingScreenLogo}
                                                alt="Loading Screen Logo Preview"
                                                className="max-h-full max-w-full object-contain drop-shadow-xs"
                                            />
                                        ) : (
                                            <div className="text-center p-2 text-muted-foreground">
                                                <ImageIcon className="h-8 w-8 mx-auto opacity-40 mb-1" />
                                                <span className="text-[10px] leading-tight block">No logo</span>
                                            </div>
                                        )}
                                    </div>

                                    <div className="space-y-2 text-center sm:text-left flex-1">
                                        <Button type="button" variant="outline" size="sm" onClick={() => loadingLogoInputRef.current?.click()} className="w-full sm:w-auto font-medium">
                                            <Upload className="mr-2 h-3.5 w-3.5"/> {settings.loadingScreenLogo ? 'Replace Logo' : 'Upload Logo'}
                                        </Button>
                                        <Input ref={loadingLogoInputRef} type="file" className="hidden" accept="image/*" onChange={(e) => handleImageUpload(e, 'loadingScreenLogo')} />
                                        <p className="text-[11px] text-muted-foreground leading-relaxed">
                                            Rendered on the startup boot screen. Max 50KB.
                                        </p>
                                    </div>
                                </div>
                            </div>

                            <div className="space-y-4">
                                <div className="space-y-2">
                                    <Label htmlFor="loadingScreenTitle" className="font-medium">Loading Screen Title</Label>
                                    <Input id="loadingScreenTitle" value={settings.loadingScreenTitle} onChange={e => handleInputChange('loadingScreenTitle', e.target.value)} placeholder="Yamashita Mold PH | ERP" className="h-10" />
                                    <p className="text-xs text-muted-foreground">Primary greeting header on the boot screen.</p>
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="loadingScreenSubtitle" className="font-medium">Loading Screen Subtitle</Label>
                                    <Input id="loadingScreenSubtitle" value={settings.loadingScreenSubtitle} onChange={e => handleInputChange('loadingScreenSubtitle', e.target.value)} placeholder="Initializing System & Real-Time Sync..." className="h-10" />
                                    <p className="text-xs text-muted-foreground">Secondary progress label during session initialization.</p>
                                </div>
                            </div>
                        </CardContent>
                    </Card>
                </TabsContent>

                {/* GENERAL & DATABASE TAB */}
                <TabsContent value="general" className="space-y-6">
                    <Card>
                        <CardHeader><CardTitle className="flex items-center gap-2"><Cog className="h-5 w-5"/> General Settings</CardTitle><CardDescription>Basic system configuration and localization</CardDescription></CardHeader>
                        <CardContent className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                            <div className="space-y-2"><Label>System Name</Label><Input value={settings.systemName} onChange={e => handleInputChange('systemName', e.target.value)} /></div>
                            <div className="space-y-2"><Label>Timezone</Label><Select value={settings.timezone} onValueChange={v => handleSelectChange('timezone', v)}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent><SelectItem value="Asia/Manila">Asia/Manila (PHT)</SelectItem></SelectContent></Select></div>
                            <div className="space-y-2"><Label>Date Format</Label><Select value={settings.dateFormat} onValueChange={v => handleSelectChange('dateFormat', v)}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent><SelectItem value="DD/MM/YYYY">DD/MM/YYYY</SelectItem><SelectItem value="MM/DD/YYYY">MM/DD/YYYY</SelectItem><SelectItem value="YYYY-MM-DD">YYYY-MM-DD</SelectItem></SelectContent></Select></div>
                            <div className="space-y-2"><Label>Currency</Label><Select value={settings.currency} onValueChange={v => handleSelectChange('currency', v)}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent><SelectItem value="PHP">PHP - Philippine Peso</SelectItem><SelectItem value="USD">USD - US Dollar</SelectItem></SelectContent></Select></div>
                            <div className="space-y-2">
                                <Label>Decimal Places</Label>
                                <Select value={String(settings.decimalPlaces)} onValueChange={v => handleSelectChange('decimalPlaces', Number(v))}>
                                    <SelectTrigger><SelectValue/></SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="2">2 Decimal Places</SelectItem>
                                        <SelectItem value="3">3 Decimal Places</SelectItem>
                                        <SelectItem value="4">4 Decimal Places</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-2"><Label>Language</Label><Select value={settings.language} onValueChange={v => handleSelectChange('language', v)}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent><SelectItem value="English">English</SelectItem></SelectContent></Select></div>
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader><CardTitle className="flex items-center gap-2"><MonitorPlay className="h-5 w-5"/> Attendance Kiosk</CardTitle><CardDescription>Default idle behaviour for QR attendance terminals.</CardDescription></CardHeader>
                        <CardContent className="grid gap-6 md:grid-cols-2 items-start">
                            <div className="space-y-2">
                                <Label htmlFor="kioskIdleSeconds">Screensaver delay (default)</Label>
                                <Select value={String(settings.kioskIdleSeconds)} onValueChange={v => handleSelectChange('kioskIdleSeconds', Number(v))}>
                                    <SelectTrigger id="kioskIdleSeconds"><SelectValue/></SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="30">30 seconds</SelectItem>
                                        <SelectItem value="60">1 minute</SelectItem>
                                        <SelectItem value="120">2 minutes</SelectItem>
                                        <SelectItem value="300">5 minutes</SelectItem>
                                        <SelectItem value="600">10 minutes</SelectItem>
                                    </SelectContent>
                                </Select>
                                <p className="text-sm text-muted-foreground">Idle time before the kiosk shows the shift summary and clock screensaver. Saved with the rest of the configuration.</p>
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="kioskSummarySeconds">Shift summary display (default)</Label>
                                <Select value={String(settings.kioskSummarySeconds)} onValueChange={v => handleSelectChange('kioskSummarySeconds', Number(v))}>
                                    <SelectTrigger id="kioskSummarySeconds"><SelectValue/></SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="0">Off — go straight to the clock</SelectItem>
                                        <SelectItem value="10">10 seconds</SelectItem>
                                        <SelectItem value="20">20 seconds</SelectItem>
                                        <SelectItem value="30">30 seconds</SelectItem>
                                        <SelectItem value="45">45 seconds</SelectItem>
                                    </SelectContent>
                                </Select>
                                <p className="text-sm text-muted-foreground">How long the department shift summary stays up before the clock screensaver.</p>
                            </div>
                            <div className="rounded-lg border bg-muted/30 p-4 text-sm text-muted-foreground">
                                <p className="font-medium text-foreground">Per-terminal override</p>
                                <p className="mt-1">Open QR Attendance → Settings → <span className="font-medium text-foreground">Screensaver after</span> to pick a delay for that device only. A terminal override always wins over this default.</p>
                            </div>
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader><CardTitle className="flex items-center gap-2"><CalendarClock className="h-5 w-5"/> Nightly Attendance Report</CardTitle><CardDescription>Email the shift summary and YMP Attendance roster to managers every night.</CardDescription></CardHeader>
                        <CardContent className="space-y-4">
                            <div className="flex items-center justify-between rounded-lg border p-4">
                                <div className="space-y-0.5">
                                    <Label className="text-base">Send nightly report</Label>
                                    <p className="text-sm text-muted-foreground">Archives the same summary the kiosk shows, with the full roster CSV.</p>
                                </div>
                                <Switch checked={settings.attendanceReportEnabled} onCheckedChange={c => handleSwitchChange('attendanceReportEnabled', c)} />
                            </div>
                            <div className="grid gap-4 md:grid-cols-2">
                                <div className="space-y-2">
                                    <Label htmlFor="attendanceReportTime">Send time</Label>
                                    <Input id="attendanceReportTime" type="time" value={settings.attendanceReportTime} onChange={e => handleInputChange('attendanceReportTime', e.target.value)} />
                                    <p className="text-xs text-muted-foreground">Cloud Scheduler checks every 15 minutes and sends one report per day at this Asia/Manila time.</p>
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="attendanceReportRecipients">Manager recipients</Label>
                                    <Input id="attendanceReportRecipients" value={settings.attendanceReportRecipients} onChange={e => handleInputChange('attendanceReportRecipients', e.target.value)} placeholder="hr@company.ph, plant@company.ph" />
                                    <p className="text-xs text-muted-foreground">Comma separated. Email uses the deployed <code>sendEmail</code> function; without it the report is still archived below.</p>
                                </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-3">
                                <Button variant="outline" onClick={handleRunReportNow} disabled={reportRunning}>
                                    <RefreshCw className={`mr-2 h-4 w-4 ${reportRunning ? 'animate-spin' : ''}`} />
                                    {reportRunning ? 'Building report…' : 'Run report now'}
                                </Button>
                                {settings.attendanceReportLastRun && <span className="text-xs text-muted-foreground">Last run: {settings.attendanceReportLastRun}</span>}
                            </div>
                            <div className="space-y-2">
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Recent reports</p>
                                {recentReports.length === 0 ? (
                                    <p className="text-sm text-muted-foreground">No attendance reports archived yet.</p>
                                ) : (
                                    <div className="divide-y rounded-lg border">
                                        {recentReports.map((report: any) => (
                                            <div key={report.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                                                <div className="min-w-0">
                                                    <p className="font-medium">{report.dateKey || report.id}</p>
                                                    <p className="text-xs text-muted-foreground">
                                                        {report.present ?? 0}/{report.totalEmployees ?? 0} present · {report.late ?? 0} late · {report.absent ?? 0} absent
                                                        {report.emailStatus === 'sent' ? ' · emailed' : report.emailStatus === 'unavailable' ? ' · email unavailable' : ''}
                                                    </p>
                                                </div>
                                                <Button size="sm" variant="outline" onClick={() => downloadReportCsv(report)}>
                                                    <Download className="mr-1.5 h-3.5 w-3.5" /> CSV
                                                </Button>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader><CardTitle className="flex items-center gap-2"><Database className="h-5 w-5"/> Database Settings</CardTitle><CardDescription>Configure database backup and maintenance</CardDescription></CardHeader>
                        <CardContent className="space-y-6">
                            <div className="grid gap-6 md:grid-cols-2">
                                 <div className="space-y-2"><Label>Backup Frequency</Label><Select value={settings.backupFrequency} onValueChange={v => handleSelectChange('backupFrequency', v)}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent><SelectItem value="daily">Daily</SelectItem><SelectItem value="weekly">Weekly</SelectItem><SelectItem value="monthly">Monthly</SelectItem></SelectContent></Select></div>
                                 <div className="space-y-2"><Label>Retention Period (days)</Label><Input type="number" value={settings.retentionPeriod} onChange={e => handleInputChange('retentionPeriod', e.target.valueAsNumber)} /></div>
                            </div>
                            <div className="space-y-4">
                                 <div className="flex items-center justify-between rounded-lg border p-4"><div className="space-y-0.5"><Label className="text-base">Auto Backup</Label><p className="text-sm text-muted-foreground">Automatically backup database at scheduled intervals</p></div><Switch checked={settings.autoBackup} onCheckedChange={c => handleSwitchChange('autoBackup', c)} /></div>
                                 <div className="flex items-center justify-between rounded-lg border p-4"><div className="space-y-0.5"><Label className="text-base">Maintenance Mode</Label><p className="text-sm text-muted-foreground">Enable maintenance mode for system updates</p></div><Switch checked={settings.maintenanceMode} onCheckedChange={c => handleSwitchChange('maintenanceMode', c)} /></div>
                            </div>
                        </CardContent>
                    </Card>
                </TabsContent>

                {/* SECURITY & NOTIFICATIONS TAB */}
                <TabsContent value="security" className="space-y-6">
                    <Card>
                        <CardHeader><CardTitle className="flex items-center gap-2"><Shield className="h-5 w-5"/> Security Settings</CardTitle><CardDescription>Configure security policies and authentication</CardDescription></CardHeader>
                        <CardContent className="space-y-6">
                            <div className="grid gap-6 md:grid-cols-3">
                                <div className="space-y-2"><Label>Session Timeout (minutes)</Label><Input type="number" value={settings.sessionTimeout} onChange={e => handleInputChange('sessionTimeout', e.target.valueAsNumber)} /></div>
                                <div className="space-y-2"><Label>Password Expiry (days)</Label><Input type="number" value={settings.passwordExpiry} onChange={e => handleInputChange('passwordExpiry', e.target.valueAsNumber)} /></div>
                                <div className="space-y-2"><Label>Max Login Attempts</Label><Input type="number" value={settings.maxLoginAttempts} onChange={e => handleInputChange('maxLoginAttempts', e.target.valueAsNumber)} /></div>
                            </div>
                            <div className="space-y-4">
                                <div className="flex items-center justify-between rounded-lg border p-4"><div className="space-y-0.5"><Label className="text-base">Two-Factor Authentication</Label><p className="text-sm text-muted-foreground">Require additional verification for login</p></div><Switch checked={settings.twoFactorAuth} onCheckedChange={c => handleSwitchChange('twoFactorAuth', c)} /></div>
                                <div className="flex items-center justify-between rounded-lg border p-4"><div className="space-y-0.5"><Label className="text-base">IP Whitelist</Label><p className="text-sm text-muted-foreground">Restrict access to specific IP addresses</p></div><Switch checked={settings.ipWhitelist} onCheckedChange={c => handleSwitchChange('ipWhitelist', c)} /></div>
                            </div>
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader><CardTitle className="flex items-center gap-2"><Bell className="h-5 w-5"/> Notification Settings</CardTitle><CardDescription>Configure system notifications and alerts</CardDescription></CardHeader>
                        <CardContent className="space-y-4">
                            <div className="flex items-center justify-between rounded-lg border p-4"><div className="space-y-0.5"><Label className="text-base">Email Notifications</Label><p className="text-sm text-muted-foreground">Send notifications via email</p></div><Switch checked={settings.emailNotifications} onCheckedChange={c => handleSwitchChange('emailNotifications', c)} /></div>
                            <div className="flex items-center justify-between rounded-lg border p-4"><div className="space-y-0.5"><Label className="text-base">SMS Notifications</Label><p className="text-sm text-muted-foreground">Send notifications via SMS</p></div><Switch checked={settings.smsNotifications} onCheckedChange={c => handleSwitchChange('smsNotifications', c)} /></div>
                            <div className="flex items-center justify-between rounded-lg border p-4"><div className="space-y-0.5"><Label className="text-base">Push Notifications</Label><p className="text-sm text-muted-foreground">Send browser push notifications</p></div><Switch checked={settings.pushNotifications} onCheckedChange={c => handleSwitchChange('pushNotifications', c)} /></div>
                            <div className="flex items-center justify-between rounded-lg border p-4"><div className="space-y-0.5"><Label className="text-base">System Alerts</Label><p className="text-sm text-muted-foreground">Show critical system alerts</p></div><Switch checked={settings.systemAlerts} onCheckedChange={c => handleSwitchChange('systemAlerts', c)} /></div>
                        </CardContent>
                    </Card>
                </TabsContent>

                {/* EMAIL / SMTP TAB */}
                <TabsContent value="email">
                    <EmailSmtpTab
                        settings={settings}
                        onInputChange={handleInputChange}
                        onSwitchChange={handleSwitchChange}
                        onSaveConfiguration={handleSaveConfiguration}
                    />
                </TabsContent>

                {/* OFFLINE ATTENDANCE SYNC TAB */}
                <TabsContent value="offline" className="space-y-6">
                    <OfflineAttendanceQueue />
                    <OfflineSyncLog />
                </TabsContent>
            </Tabs>
        </div>
    );
}
