
'use client';

import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "@/components/ui/card";
import { Settings, Save } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { useCollection, setDocument } from "@/lib/firestore";
import { useState, useEffect } from "react";
import { useToast } from "@/hooks/use-toast";

interface PurchaseSettings {
    id: 'main';
    poPrefix: string;
    nextPoNumber: number;
    defaultNotes: string;
}

const initialPurchaseSettings: PurchaseSettings = {
    id: 'main',
    poPrefix: 'P.O-',
    nextPoNumber: 1,
    defaultNotes: 'Please deliver items to the main warehouse. Contact purchasing for any questions.'
};

export function PurchaseSettingsTab() {
    const { data: settingsData, loading } = useCollection<PurchaseSettings>('purchaseSettings');
    const [settings, setSettings] = useState<PurchaseSettings>(initialPurchaseSettings);
    const { toast } = useToast();

    useEffect(() => {
        if (!loading && settingsData) {
            const mainSettings = settingsData.find(s => s.id === 'main');
            if (mainSettings) {
                setSettings(mainSettings);
            } else if (settingsData.length === 0) {
                setDocument('purchaseSettings', 'main', initialPurchaseSettings);
            }
        }
    }, [loading, settingsData]);

    const handleSettingsChange = (field: keyof PurchaseSettings, value: string | number) => {
        setSettings(prev => ({ ...prev, [field]: value }));
    };

    const handleSave = () => {
        const { id, ...dataToSave } = settings;
        setDocument('purchaseSettings', 'main', dataToSave);
        toast({
            title: "Settings Saved",
            description: "Your purchase settings have been updated.",
        });
    };

    return (
        <Card>
            <CardHeader>
                <CardTitle>Purchase Settings</CardTitle>
                <CardDescription>Configure default settings for purchase orders and procurement workflows.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-2">
                        <Label htmlFor="poPrefix">Purchase Order Prefix</Label>
                        <Input 
                            id="poPrefix" 
                            value={settings.poPrefix}
                            onChange={e => handleSettingsChange('poPrefix', e.target.value)}
                        />
                        <p className="text-xs text-muted-foreground">The prefix for all generated PO numbers (e.g., P.O-YYYY-).</p>
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="nextPoNumber">Next Purchase Order Number</Label>
                        <Input 
                            id="nextPoNumber" 
                            type="number"
                            value={settings.nextPoNumber}
                            onChange={e => handleSettingsChange('nextPoNumber', Number(e.target.value))}
                        />
                        <p className="text-xs text-muted-foreground">The system will auto-increment from this number for the current year.</p>
                    </div>
                </div>
                <div className="space-y-2">
                    <Label htmlFor="defaultNotes">Default Notes / Terms</Label>
                    <Textarea
                        id="defaultNotes"
                        value={settings.defaultNotes}
                        onChange={e => handleSettingsChange('defaultNotes', e.target.value)}
                        className="min-h-[100px]"
                    />
                     <p className="text-xs text-muted-foreground">This text will appear on the bottom of every new purchase order.</p>
                </div>
            </CardContent>
            <CardFooter>
                <Button onClick={handleSave}>
                    <Save className="mr-2 h-4 w-4" /> Save Settings
                </Button>
            </CardFooter>
        </Card>
    );
}
