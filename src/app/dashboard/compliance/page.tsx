'use client';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ShieldAlert, FileText, History } from "lucide-react";
import { BirComplianceTab } from "@/components/bir-compliance-tab";
import { GovernmentReportsTab } from "@/components/government-reports-tab";
import { AuditTrailsTab } from "@/components/audit-trails-tab";

export default function CompliancePage() {
    return (
        <Tabs defaultValue="bir">
            <TabsList className="mb-4">
                <TabsTrigger value="bir">BIR Compliance</TabsTrigger>
                <TabsTrigger value="gov-reports">Gov't Reports</TabsTrigger>
                <TabsTrigger value="audit-trails">Audit Trails</TabsTrigger>
            </TabsList>
            <TabsContent value="bir">
                <BirComplianceTab />
            </TabsContent>
            <TabsContent value="gov-reports">
                <GovernmentReportsTab />
            </TabsContent>
            <TabsContent value="audit-trails">
                <AuditTrailsTab />
            </TabsContent>
        </Tabs>
    );
}
