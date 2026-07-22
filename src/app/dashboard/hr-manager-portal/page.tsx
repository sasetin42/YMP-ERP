
'use client';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuthSession } from "@/hooks/useAuthSession";

export default function HrManagerPortal() {
    const { user } = useAuthSession();

    return (
        <div className="space-y-6">
            <Card>
                <CardHeader>
                    <CardTitle>HR Manager Portal</CardTitle>
                    <CardDescription>
                        Welcome, {user?.displayName || 'HR Manager'}. Manage all HR-related tasks from here.
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    <p>This page is under construction. You can manage employees, payroll, and leave requests from the sidebar menu.</p>
                </CardContent>
            </Card>
        </div>
    );
}
