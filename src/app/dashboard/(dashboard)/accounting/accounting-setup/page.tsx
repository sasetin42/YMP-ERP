
'use client';

import React, { useState, useEffect } from 'react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { Separator } from '@/components/ui/separator';
import { useCollection, setDocument } from '@/lib/firestore';

const initialSettings = {
    id: 'main', // Fixed doc ID
    fiscalYearStartMonth: '1', // January
    accountingMethod: 'accrual',
};

export default function AccountingSetupPage() {
    const [settings, setSettings] = useState(initialSettings);
    const { data: savedSettings, loading } = useCollection<typeof initialSettings>('accountingSettings');
    const { toast } = useToast();

    useEffect(() => {
        if (!loading && savedSettings && savedSettings.length > 0) {
            const mainSettings = savedSettings.find(s => s.id === 'main');
            if (mainSettings) {
                setSettings(mainSettings);
            }
        }
    }, [loading, savedSettings]);

    const handleSave = async () => {
        await setDocument('accountingSettings', 'main', settings);
        toast({
            title: "Settings Saved",
            description: "Your accounting settings have been updated.",
        });
    };

    const handleSelectChange = (field: keyof typeof initialSettings, value: string) => {
        setSettings(prev => ({...prev, [field]: value}));
    }

    return (
        <Card>
            <CardHeader>
                <CardTitle>Accounting Setup</CardTitle>
                <CardDescription>
                    Configure your fundamental accounting settings, such as fiscal year and accounting method.
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-8">
                <div className="space-y-4">
                    <h3 className="text-lg font-medium">Fiscal Year</h3>
                    <div className="max-w-xs space-y-2">
                         <Label htmlFor="fiscalYearStartMonth">First Month of Fiscal Year</Label>
                         <Select value={settings.fiscalYearStartMonth} onValueChange={v => handleSelectChange('fiscalYearStartMonth', v)}>
                             <SelectTrigger id="fiscalYearStartMonth"><SelectValue /></SelectTrigger>
                             <SelectContent>
                                 <SelectItem value="1">January</SelectItem>
                                 <SelectItem value="2">February</SelectItem>
                                 <SelectItem value="3">March</SelectItem>
                                 <SelectItem value="4">April</SelectItem>
                                 <SelectItem value="5">May</SelectItem>
                                 <SelectItem value="6">June</SelectItem>
                                 <SelectItem value="7">July</SelectItem>
                                 <SelectItem value="8">August</SelectItem>
                                 <SelectItem value="9">September</SelectItem>
                                 <SelectItem value="10">October</SelectItem>
                                 <SelectItem value="11">November</SelectItem>
                                 <SelectItem value="12">December</SelectItem>
                             </SelectContent>
                         </Select>
                         <p className="text-sm text-muted-foreground">
                             The starting month of your company's financial year.
                         </p>
                    </div>
                </div>
                <Separator />
                 <div className="space-y-4">
                    <h3 className="text-lg font-medium">Accounting Method</h3>
                    <div className="max-w-xs space-y-2">
                         <Label htmlFor="accountingMethod">Method</Label>
                         <Select value={settings.accountingMethod} onValueChange={v => handleSelectChange('accountingMethod', v)}>
                             <SelectTrigger id="accountingMethod"><SelectValue /></SelectTrigger>
                             <SelectContent>
                                 <SelectItem value="accrual">Accrual Basis</SelectItem>
                                 <SelectItem value="cash">Cash Basis</SelectItem>
                             </SelectContent>
                         </Select>
                         <p className="text-sm text-muted-foreground">
                             Accrual basis records income/expenses when they occur, not when cash is exchanged.
                         </p>
                    </div>
                </div>
            </CardContent>
            <CardFooter>
                <Button onClick={handleSave}>Save Settings</Button>
            </CardFooter>
        </Card>
    );
}
