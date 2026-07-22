
'use client';

import React, { useState, useRef, useEffect } from 'react';
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { useCollection, setDocument, updateDocument } from '@/lib/firestore';
import { Textarea } from '../ui/textarea';
import { Switch } from '../ui/switch';
import { Save, Upload } from 'lucide-react';
import { Avatar, AvatarImage, AvatarFallback } from '../ui/avatar';
import { PayslipView } from '../payslip-view';

type VatType = 'Vatable' | 'VAT-Exempt' | 'Zero-Rated';
type LineItem = { id: number, name: string, quantity: number, unitPrice: number, vatType: VatType };

interface POTemplateSettings {
    id: 'main';
    accentColor: string;
    showDueDate: boolean;
    showNotes: boolean;
    showVatBreakdown: boolean;
    preparedByLabel: string;
    preparedByName: string;
    preparedBySignature: string;
    receivedByLabel: string;
    receivedByName: string;
    verifiedByLabel: string;
    verifiedByName: string;
}

const initialTemplateSettings: POTemplateSettings = {
    id: 'main',
    accentColor: '#0c4a6e',
    showDueDate: true,
    showNotes: true,
    showVatBreakdown: true,
    preparedByLabel: 'Prepared by:',
    preparedByName: '',
    preparedBySignature: '',
    receivedByLabel: 'Received by:',
    receivedByName: '',
    verifiedByLabel: 'Verified by:',
    verifiedByName: '',
};

interface SystemSettings {
    id: 'main',
    companyName: string;
    companyLogo: string;
    invoiceLogo: string;
    companyAddress: string;
    companyPhone: string;
    companyEmail: string;
    companyWebsite: string;
    companyTin: string;
}

const initialSystemSettings: SystemSettings = {
    id: 'main',
    companyName: 'Yamashita Mold PH | ERP',
    companyLogo: '',
    invoiceLogo: '',
    companyAddress: '123 Industrial Park, Laguna, Philippines',
    companyPhone: '(049) 541-1234',
    companyEmail: 'contact@yamashitamold.ph',
    companyWebsite: 'www.yamashitamold.ph',
    companyTin: '',
}

export function PurchaseOrderTemplateTab() {
    const { data: templateSettingsData, loading: loadingTemplateSettings } = useCollection<POTemplateSettings>('purchaseOrderTemplateSettings');
    const [templateSettings, setTemplateSettings] = useState<POTemplateSettings>(initialTemplateSettings);
    
    const { data: systemSettingsData, loading: loadingSystemSettings } = useCollection<any>('settings');
    const [companyDetails, setCompanyDetails] = useState<SystemSettings>(initialSystemSettings);

    const invoiceRef = useRef<HTMLDivElement>(null);
    const logoInputRef = useRef<HTMLInputElement>(null);
    const signatureInputRef = useRef<HTMLInputElement>(null);
    const { toast } = useToast();
    
    useEffect(() => {
        if (!loadingTemplateSettings && templateSettingsData) {
            const mainSettings = templateSettingsData.find(s => s.id === 'main');
            if (mainSettings) {
                setTemplateSettings(prev => ({ ...prev, ...mainSettings }));
            } else if (templateSettingsData.length === 0) {
                setDocument('purchaseOrderTemplateSettings', 'main', initialTemplateSettings);
            }
        }
    }, [loadingTemplateSettings, templateSettingsData]);

    useEffect(() => {
        if (!loadingSystemSettings && systemSettingsData) {
            const mainSettings = systemSettingsData.find(s => s.id === 'main');
            if (mainSettings) {
                setCompanyDetails(prev => ({...prev, ...mainSettings}));
            }
        }
    }, [loadingSystemSettings, systemSettingsData]);


    const handleTemplateSettingChange = (field: keyof POTemplateSettings, value: string | boolean) => {
        setTemplateSettings(prev => ({ ...prev, [field]: value }));
    };

    const handleCompanyDetailsChange = (field: keyof SystemSettings, value: string) => {
        setCompanyDetails(prev => ({ ...prev, [field]: value }));
    }
    
     const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>, field: 'invoiceLogo' | 'preparedBySignature') => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (event) => {
            const dataUrl = event.target?.result as string;
            if (field === 'invoiceLogo') {
              setCompanyDetails(prev => ({ ...prev, invoiceLogo: dataUrl }));
            } else {
              setTemplateSettings(prev => ({ ...prev, preparedBySignature: dataUrl }));
            }
        };
        reader.readAsDataURL(file);
    };
    
    const handleSaveTemplate = () => {
        updateDocument('purchaseOrderTemplateSettings', 'main', templateSettings);
        updateDocument('settings', 'main', {
            companyName: companyDetails.companyName,
            invoiceLogo: companyDetails.invoiceLogo,
            companyAddress: companyDetails.companyAddress,
            companyPhone: companyDetails.companyPhone,
            companyEmail: companyDetails.companyEmail,
            companyWebsite: companyDetails.companyWebsite
        });
        
        toast({
            title: "Template Saved",
            description: "Your purchase order template and company branding have been updated.",
        });
    };
    
    return (
        <Card>
            <CardHeader>
                <div className="flex justify-between items-center">
                    <div>
                        <CardTitle>Purchase Order Template</CardTitle>
                        <CardDescription>Customize the appearance of your purchase order documents.</CardDescription>
                    </div>
                    <Button onClick={handleSaveTemplate}><Save className="mr-2 h-4 w-4" /> Save Template</Button>
                </div>
            </CardHeader>
            <CardContent className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                <div className="lg:col-span-1 space-y-6">
                    <Card>
                        <CardHeader><CardTitle className="text-lg">Appearance & Content</CardTitle></CardHeader>
                        <CardContent className="space-y-4">
                            <div className="space-y-2">
                                <Label htmlFor="accent-color">Accent Color</Label>
                                <div className="flex items-center gap-2">
                                    <Input id="accent-color" type="color" value={templateSettings.accentColor || ''} onChange={e => handleTemplateSettingChange('accentColor', e.target.value)} className="w-12 h-10 p-1" />
                                    <Input value={templateSettings.accentColor || ''} onChange={e => handleTemplateSettingChange('accentColor', e.target.value)} className="flex-1" />
                                </div>
                            </div>
                             <div className="flex items-center justify-between"><Label htmlFor="show-notes">Show Notes Section</Label><Switch id="show-notes" checked={templateSettings.showNotes} onCheckedChange={c => handleTemplateSettingChange('showNotes', c)} /></div>
                             <div className="flex items-center justify-between"><Label htmlFor="show-vat">Show VAT Breakdown</Label><Switch id="show-vat" checked={templateSettings.showVatBreakdown} onCheckedChange={c => handleTemplateSettingChange('showVatBreakdown', c)} /></div>
                        </CardContent>
                    </Card>
                    <Card>
                        <CardHeader><CardTitle className="text-lg">Company Details</CardTitle></CardHeader>
                        <CardContent className="space-y-4">
                            <div className="space-y-2">
                                <Label>Invoice & Purchase Order Logo</Label>
                                <div className="flex items-center gap-4">
                                    <Avatar className="h-16 w-16 rounded-md">
                                        <AvatarImage src={companyDetails.invoiceLogo} />
                                        <AvatarFallback className="rounded-md">YMP</AvatarFallback>
                                    </Avatar>
                                    <Button variant="outline" className="w-full" onClick={() => logoInputRef.current?.click()}>
                                        <Upload className="mr-2 h-4 w-4" /> Upload
                                    </Button>
                                    <Input type="file" ref={logoInputRef} className="hidden" accept="image/*" onChange={e => handleImageUpload(e, 'invoiceLogo')} />
                                </div>
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="company-name">Company Name</Label>
                                <Input id="company-name" value={companyDetails.companyName || ''} onChange={e => handleCompanyDetailsChange('companyName', e.target.value)} />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="company-address">Address</Label>
                                <Textarea id="company-address" value={companyDetails.companyAddress || ''} onChange={e => handleCompanyDetailsChange('companyAddress', e.target.value)} />
                            </div>
                        </CardContent>
                    </Card>
                     <Card>
                        <CardHeader><CardTitle className="text-lg">Footer Settings</CardTitle></CardHeader>
                        <CardContent className="space-y-4">
                            <div className="space-y-2">
                                <Label htmlFor="preparedByLabel">"Prepared by" Label</Label>
                                <Input id="preparedByLabel" value={templateSettings.preparedByLabel || ''} onChange={e => handleTemplateSettingChange('preparedByLabel', e.target.value)} />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="preparedByName">Name</Label>
                                <Input id="preparedByName" value={templateSettings.preparedByName || ''} onChange={e => handleTemplateSettingChange('preparedByName', e.target.value)} />
                            </div>
                             <div className="space-y-2">
                                <Label>Signature</Label>
                                <div className="flex items-center gap-4">
                                    <Avatar className="h-16 w-32 rounded-md border">
                                        <AvatarImage src={templateSettings.preparedBySignature} className="object-contain"/>
                                    </Avatar>
                                    <Button variant="outline" className="w-full" onClick={() => signatureInputRef.current?.click()}>
                                        <Upload className="mr-2 h-4 w-4" /> Upload
                                    </Button>
                                    <Input type="file" ref={signatureInputRef} className="hidden" accept="image/*" onChange={e => handleImageUpload(e, 'preparedBySignature')} />
                                </div>
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="receivedByLabel">"Received by" Label</Label>
                                <Input id="receivedByLabel" value={templateSettings.receivedByLabel || ''} onChange={e => handleTemplateSettingChange('receivedByLabel', e.target.value)} />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="receivedByName">Name</Label>
                                <Input id="receivedByName" value={templateSettings.receivedByName || ''} onChange={e => handleTemplateSettingChange('receivedByName', e.target.value)} />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="verifiedByLabel">"Verified by" Label</Label>
                                <Input id="verifiedByLabel" value={templateSettings.verifiedByLabel || ''} onChange={e => handleTemplateSettingChange('verifiedByLabel', e.target.value)} />
                            </div>
                             <div className="space-y-2">
                                <Label htmlFor="verifiedByName">Name</Label>
                                <Input id="verifiedByName" value={templateSettings.verifiedByName || ''} onChange={e => handleTemplateSettingChange('verifiedByName', e.target.value)} />
                            </div>
                        </CardContent>
                    </Card>
                </div>
                <div className="lg:col-span-2">
                    <Card className="p-4 printable-area">
                        <PayslipView
                            ref={invoiceRef}
                            payslip={{
                                orderNumber: `P.O-2024-001`,
                                vendorName: 'Manila Office Supplies Inc.',
                                date: '2024-07-25',
                                dueDate: '2024-08-10',
                                totalAmount: 11500.00,
                                vat: 1380.00,
                                items: [
                                    { description: 'Bond Paper Ream A4', quantity: 20, unitPrice: 250 },
                                    { description: 'Black Ballpoint Pens (Box of 50)', quantity: 5, unitPrice: 300 },
                                    { description: 'Stapler Set', quantity: 10, unitPrice: 500 },
                                ],
                                notes: 'Please deliver to the main warehouse during office hours. Look for Jane Doe.'
                            }}
                            employee={{
                                billingAddress: { address: '123 Supplier Row, Binondo, Manila' }
                            }}
                            leaveTypes={[]}
                            payslipSettings={templateSettings}
                            systemSettings={companyDetails}
                            isPurchaseOrder={true}
                        />
                    </Card>
                </div>
            </CardContent>
        </Card>
    );
}
