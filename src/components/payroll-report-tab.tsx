
'use client';

import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "./ui/button";
import { CalendarIcon, FileText } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";
import { Calendar } from "./ui/calendar";
import { format } from 'date-fns';
import { cn } from "@/lib/utils";
import type { DateRange } from "react-day-picker";
import { PayrollReportPreview } from "./payroll-report-preview";

type ReportType = 'payrollSummary' | 'bankAdvice' | 'statutory';

export function PayrollReportTab({ payrollHistory }: { payrollHistory: any[] }) {
    const [dateRange, setDateRange] = useState<DateRange | undefined>();
    const [selectedReport, setSelectedReport] = useState<ReportType>('payrollSummary');

    return (
        <Card>
            <CardHeader>
                <CardTitle>Payroll Reports</CardTitle>
                <CardDescription>
                    Select a report and date range to generate a preview.
                </CardDescription>
                 <div className="pt-2">
                    <Popover>
                        <PopoverTrigger asChild>
                            <Button
                                id="date"
                                variant={"outline"}
                                className={cn("w-full sm:w-[260px] justify-start text-left font-normal", !dateRange && "text-muted-foreground")}
                            >
                                <CalendarIcon className="mr-2 h-4 w-4" />
                                {dateRange?.from ? (
                                    dateRange.to ? (
                                        <>
                                            {format(dateRange.from, "LLL dd, y")} - {format(dateRange.to, "LLL dd, y")}
                                        </>
                                    ) : (
                                        format(dateRange.from, "LLL dd, y")
                                    )
                                ) : (
                                    <span>Pick a date range</span>
                                )}
                            </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-auto p-0" align="start">
                            <Calendar
                                initialFocus
                                mode="range"
                                defaultMonth={dateRange?.from}
                                selected={dateRange}
                                onSelect={setDateRange}
                                numberOfMonths={2}
                            />
                        </PopoverContent>
                    </Popover>
                </div>
            </CardHeader>
            <CardContent>
                <div className="grid grid-cols-1 md:grid-cols-[280px_1fr] gap-6">
                    <div className="space-y-2">
                        <Button
                            variant={selectedReport === 'payrollSummary' ? 'secondary' : 'ghost'}
                            className="w-full justify-start text-left"
                            onClick={() => setSelectedReport('payrollSummary')}
                        >
                           <div className="flex flex-col items-start">
                                <span className="font-semibold">Payroll Summary</span>
                                <span className="text-xs text-muted-foreground font-normal">A summary of all payroll runs.</span>
                           </div>
                        </Button>
                        <Button
                            variant={selectedReport === 'bankAdvice' ? 'secondary' : 'ghost'}
                            className="w-full justify-start text-left"
                            onClick={() => setSelectedReport('bankAdvice')}
                        >
                            <div className="flex flex-col items-start">
                                <span className="font-semibold">Bank Advice Report</span>
                                <span className="text-xs text-muted-foreground font-normal">List of net pay for bank transfers.</span>
                           </div>
                        </Button>
                         <Button
                            variant={selectedReport === 'statutory' ? 'secondary' : 'ghost'}
                            className="w-full justify-start text-left"
                            onClick={() => setSelectedReport('statutory')}
                        >
                            <div className="flex flex-col items-start">
                                <span className="font-semibold">Statutory Contributions</span>
                                <span className="text-xs text-muted-foreground font-normal">SSS, PhilHealth, and Pag-IBIG.</span>
                           </div>
                        </Button>
                    </div>
                    <div className="border rounded-lg min-h-[400px]">
                       <PayrollReportPreview
                            reportType={selectedReport}
                            dateRange={dateRange}
                            payrollHistory={payrollHistory}
                       />
                    </div>
                </div>
            </CardContent>
        </Card>
    );
}
