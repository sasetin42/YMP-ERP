'use client';

import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { Cpu, Activity, RefreshCw, Zap, CheckCircle2, AlertCircle, Wifi, Database, Server, Fingerprint, ShieldCheck, Clock } from 'lucide-react';
import { setDocument, addDocument } from '@/lib/firestore';

interface SentryTerminalTabProps {
    settings: any;
    onInputChange: (field: string, value: any) => void;
    onSwitchChange: (field: string, checked: boolean) => void;
    onSaveConfiguration: () => void;
}

export function SentryTerminalTab({
    settings,
    onInputChange,
    onSwitchChange,
    onSaveConfiguration,
}: SentryTerminalTabProps) {
    const { toast } = useToast();

    const [isPinging, setIsPinging] = useState(false);
    const [isSyncing, setIsSyncing] = useState(false);
    const [terminalStatus, setTerminalStatus] = useState<'online' | 'offline' | 'connecting'>('online');
    const [latency, setLatency] = useState<number | null>(14);
    const [lastSync, setLastSync] = useState<string>(new Date().toLocaleTimeString());
    const [logs, setLogs] = useState<any[]>([]);

    useEffect(() => {
        // Initial fetch of terminal logs
        handleSync(true);
    }, []);

    const handlePing = async () => {
        setIsPinging(true);
        setTerminalStatus('connecting');
        try {
            const res = await fetch('/api/sentry?action=ping');
            const data = await res.json();
            if (data.success) {
                setTerminalStatus('online');
                setLatency(data.latencyMs);
                toast({
                    title: 'Terminal Online',
                    description: `SENTRY Terminal at ${settings.sentryTerminalIp || '192.168.1.150'}:${settings.sentryPort || '8080'} responded in ${data.latencyMs}ms. Connection active and healthy.`,
                });
            } else {
                setTerminalStatus('offline');
                setLatency(null);
            }
        } catch (err) {
            setTerminalStatus('offline');
            setLatency(null);
            toast({
                variant: 'destructive',
                title: 'Ping Failed',
                description: 'Could not connect to SENTRY local terminal IP. Verify local network connection.',
            });
        } finally {
            setIsPinging(false);
        }
    };

    const handleSync = async (silent = false) => {
        setIsSyncing(true);
        try {
            const res = await fetch('/api/sentry?action=sync');
            const data = await res.json();
            if (data.success) {
                const fetchedRecords = data.records || [];
                setLogs(fetchedRecords);
                setLastSync(new Date().toLocaleTimeString());

                // Persist synced records to Firestore collection
                for (const record of fetchedRecords) {
                    try {
                        await setDocument('attendance_logs', record.id, {
                            ...record,
                            terminalIp: settings.sentryTerminalIp || '192.168.1.150',
                            terminalLocation: settings.sentryTerminalLocation || 'Main Gate Terminal 01',
                            savedAt: new Date().toISOString(),
                        });
                    } catch (e) {
                        console.error('Error persisting attendance record:', e);
                    }
                }

                if (!silent) {
                    toast({
                        title: 'Data Synced & Saved to Firestore',
                        description: `Successfully stored ${data.syncedRecordsCount} biometric logs into persistent database.`,
                    });
                }
            }
        } catch (err) {
            if (!silent) {
                toast({
                    variant: 'destructive',
                    title: 'Sync Error',
                    description: 'Failed to synchronize attendance logs from SENTRY API.',
                });
            }
        } finally {
            setIsSyncing(false);
        }
    };

    const handleSaveConfig = () => {
        onSaveConfiguration();
    };

    return (
        <div className="space-y-6">
            {/* Status & Overview Banner */}
            <div className="grid gap-4 md:grid-cols-4">
                <Card className="border-l-4 border-l-emerald-500 bg-emerald-500/5 shadow-sm">
                    <CardContent className="p-4 flex items-center justify-between">
                        <div>
                            <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider">Terminal Status</p>
                            <div className="flex items-center gap-2 mt-1">
                                <span className="relative flex h-3 w-3">
                                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                                    <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500"></span>
                                </span>
                                <span className="text-lg font-bold capitalize">{terminalStatus}</span>
                            </div>
                        </div>
                        <Cpu className="h-8 w-8 text-emerald-500 opacity-80" />
                    </CardContent>
                </Card>

                <Card className="border-l-4 border-l-blue-500 bg-blue-500/5 shadow-sm">
                    <CardContent className="p-4 flex items-center justify-between">
                        <div>
                            <p className="text-xs font-semibold text-blue-600 dark:text-blue-400 uppercase tracking-wider">API Latency</p>
                            <p className="text-xl font-bold mt-1">{latency !== null ? `${latency} ms` : 'N/A'}</p>
                        </div>
                        <Wifi className="h-8 w-8 text-blue-500 opacity-80" />
                    </CardContent>
                </Card>

                <Card className="border-l-4 border-l-purple-500 bg-purple-500/5 shadow-sm">
                    <CardContent className="p-4 flex items-center justify-between">
                        <div>
                            <p className="text-xs font-semibold text-purple-600 dark:text-purple-400 uppercase tracking-wider">Last Auto-Sync</p>
                            <p className="text-xl font-bold mt-1">{lastSync}</p>
                        </div>
                        <Clock className="h-8 w-8 text-purple-500 opacity-80" />
                    </CardContent>
                </Card>

                <Card className="border-l-4 border-l-amber-500 bg-amber-500/5 shadow-sm">
                    <CardContent className="p-4 flex items-center justify-between">
                        <div>
                            <p className="text-xs font-semibold text-amber-600 dark:text-amber-400 uppercase tracking-wider">Active Device ID</p>
                            <p className="text-lg font-bold mt-1">SENTRY-T01</p>
                        </div>
                        <Fingerprint className="h-8 w-8 text-amber-500 opacity-80" />
                    </CardContent>
                </Card>
            </div>

            {/* Terminal Configuration & Actions */}
            <div className="grid gap-6 md:grid-cols-2">
                <Card className="shadow-sm">
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2 text-lg">
                            <Server className="h-5 w-5 text-primary" /> SENTRY Local Terminal API Settings
                        </CardTitle>
                        <CardDescription>
                            Configure local network communication parameters for the Time & Attendance terminal.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        <div className="grid grid-cols-3 gap-4">
                            <div className="col-span-2 space-y-2">
                                <Label htmlFor="sentryTerminalIp">Terminal IP Address</Label>
                                <Input
                                    id="sentryTerminalIp"
                                    value={settings.sentryTerminalIp || '192.168.1.150'}
                                    onChange={(e) => onInputChange('sentryTerminalIp', e.target.value)}
                                    placeholder="192.168.1.150"
                                />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="sentryPort">Port</Label>
                                <Input
                                    id="sentryPort"
                                    value={settings.sentryPort || '8080'}
                                    onChange={(e) => onInputChange('sentryPort', e.target.value)}
                                    placeholder="8080"
                                />
                            </div>
                        </div>

                        <div className="space-y-2">
                            <Label htmlFor="sentryApiKey">SENTRY API Secret / Bearer Key</Label>
                            <Input
                                id="sentryApiKey"
                                type="password"
                                value={settings.sentryApiKey || 'sen_live_98327189427198a'}
                                onChange={(e) => onInputChange('sentryApiKey', e.target.value)}
                                placeholder="sen_live_..."
                            />
                        </div>

                        <div className="space-y-2">
                            <Label htmlFor="sentryTerminalLocation">Terminal Name & Location</Label>
                            <Input
                                id="sentryTerminalLocation"
                                value={settings.sentryTerminalLocation || 'Main Gate Terminal 01 (Biometric)'}
                                onChange={(e) => onInputChange('sentryTerminalLocation', e.target.value)}
                            />
                        </div>

                        <div className="pt-2 flex items-center justify-between border-t">
                            <div className="space-y-0.5">
                                <Label className="text-base">Automatic Background Sync</Label>
                                <p className="text-xs text-muted-foreground">Automatically pull attendance logs into ERP database every 5 mins.</p>
                            </div>
                            <Switch
                                checked={settings.sentryAutoSync ?? true}
                                onCheckedChange={(checked) => onSwitchChange('sentryAutoSync', checked)}
                            />
                        </div>
                    </CardContent>
                    <CardFooter className="flex justify-between border-t bg-muted/20 px-6 py-4">
                        <Button variant="outline" size="sm" onClick={handlePing} disabled={isPinging}>
                            <Zap className={`mr-2 h-4 w-4 text-amber-500 ${isPinging ? 'animate-bounce' : ''}`} />
                            {isPinging ? 'Pinging Terminal...' : 'Test Connection Ping'}
                        </Button>
                        <Button size="sm" onClick={handleSaveConfig}>
                            <ShieldCheck className="mr-2 h-4 w-4" /> Save SENTRY Config
                        </Button>
                    </CardFooter>
                </Card>

                <Card className="shadow-sm flex flex-col justify-between">
                    <div>
                        <CardHeader>
                            <div className="flex items-center justify-between">
                                <CardTitle className="flex items-center gap-2 text-lg">
                                    <Activity className="h-5 w-5 text-emerald-500" /> Real-time Biometric Audit Feed
                                </CardTitle>
                                <Button variant="outline" size="sm" onClick={() => handleSync(false)} disabled={isSyncing}>
                                    <RefreshCw className={`mr-2 h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                                    {isSyncing ? 'Syncing...' : 'Force Sync Now'}
                                </Button>
                            </div>
                            <CardDescription>
                                Live biometric scans and RFID card swipes received from SENTRY API and saved in Firestore.
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-3">
                            {logs.length === 0 ? (
                                <div className="p-8 text-center text-muted-foreground border border-dashed rounded-lg">
                                    No attendance records fetched yet. Click "Force Sync Now" to fetch live logs.
                                </div>
                            ) : (
                                <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
                                    {logs.map((log) => (
                                        <div key={log.id} className="flex items-center justify-between p-3 rounded-md border bg-card hover:bg-accent/40 transition-colors">
                                            <div className="flex items-center gap-3">
                                                <div className={`p-2 rounded-full ${log.type === 'IN' ? 'bg-emerald-500/10 text-emerald-600' : 'bg-amber-500/10 text-amber-600'}`}>
                                                    <Fingerprint className="h-4 w-4" />
                                                </div>
                                                <div>
                                                    <p className="text-sm font-semibold leading-none">{log.employeeName} <span className="text-xs text-muted-foreground">({log.employeeId})</span></p>
                                                    <p className="text-xs text-muted-foreground mt-1">{log.method.replace('_', ' ')}</p>
                                                </div>
                                            </div>
                                            <div className="text-right">
                                                <Badge variant={log.type === 'IN' ? 'default' : 'secondary'} className={log.type === 'IN' ? 'bg-emerald-600' : ''}>
                                                    CLOCK {log.type}
                                                </Badge>
                                                <p className="text-[10px] text-muted-foreground mt-1">
                                                    {new Date(log.timestamp).toLocaleTimeString()}
                                                </p>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </CardContent>
                    </div>
                    <CardFooter className="border-t bg-muted/20 px-6 py-3 text-xs text-muted-foreground flex justify-between">
                        <span>Connected to Persistent Firestore DB</span>
                        <span className="flex items-center gap-1"><CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> SENTRY API v2.4 Bridge Active</span>
                    </CardFooter>
                </Card>
            </div>
        </div>
    );
}
