
'use client';

import { useState, useMemo } from 'react';
import type { DateRange } from 'react-day-picker';
import jsPDF from 'jspdf';
import 'jspdf-autotable';
import { format, isWithinInterval, parseISO } from 'date-fns';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Separator } from '@/components/ui/separator';
import { ChartContainer, ChartTooltip, ChartTooltipContent, ChartConfig } from '@/components/ui/chart';
import { Bar, BarChart, XAxis, YAxis, CartesianGrid } from 'recharts';
import { Badge } from '@/components/ui/badge';
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { Button } from '@/components/ui/button';
import { Calendar as CalendarIcon, FileDown } from 'lucide-react';
import { cn } from '@/lib/utils';

const getStatusBadgeClass = (status: string) => {
    switch (status.toLowerCase()) {
      case 'approved':
        return 'bg-green-100 text-green-800';
      case 'pending':
        return 'bg-yellow-100 text-yellow-800';
      case 'denied':
        return 'bg-red-100 text-red-800';
      default:
        return 'bg-muted text-foreground/80';
    }
};

interface LeaveReportTabProps {
    leaveRequests: any[];
}

export function LeaveReportTab({ leaveRequests }: LeaveReportTabProps) {
    const [dateRange, setDateRange] = useState<DateRange | undefined>();

    const filteredRequests = useMemo(() => {
        if (!dateRange?.from) return [];
        return leaveRequests.filter(req => {
            const reqStart = parseISO(req.startDate);
            return isWithinInterval(reqStart, { start: dateRange.from!, end: dateRange.to || dateRange.from! });
        });
    }, [dateRange, leaveRequests]);

    const chartData = useMemo(() => {
        const leaveStatusCounts = filteredRequests.reduce((acc, req) => {
            acc[req.status] = (acc[req.status] || 0) + 1;
            return acc;
        }, {} as {[key: string]: number});
        return Object.entries(leaveStatusCounts).map(([name, count]) => ({ name, count }));
    }, [filteredRequests]);

    const chartConfig = {
        count: {
            label: "Count",
            color: "hsl(var(--primary))",
        },
    } satisfies ChartConfig;
    
    const handleDownloadPdf = () => {
        const doc = new jsPDF();
        
        doc.setFontSize(18);
        doc.text("Leave Requests Report", 14, 22);
        doc.setFontSize(11);
        doc.setTextColor(100);
        if (dateRange?.from) {
             doc.text(`For Period: ${format(dateRange.from, 'PPP')} - ${format(dateRange.to || dateRange.from, 'PPP')}`, 14, 30);
        }

        (doc as any).autoTable({
            startY: 40,
            head: [['Employee', 'Leave Type', 'Start Date', 'End Date', 'Status']],
            body: filteredRequests.map(req => [
                req.employeeName,
                req.leaveType,
                format(parseISO(req.startDate), 'yyyy-MM-dd'),
                format(parseISO(req.endDate), 'yyyy-MM-dd'),
                req.status
            ]),
            theme: 'striped',
            headStyles: { fillColor: [37, 99, 235] },
        });

        doc.save('leave-requests-report.pdf');
    }

    return (
        <Card>
            <CardHeader>
                <CardTitle>Leave Report</CardTitle>
                <CardDescription>Generate a summary of leave requests for a specific period.</CardDescription>
                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 pt-4">
                    <Popover>
                        <PopoverTrigger asChild>
                            <Button
                                id="date-range-picker"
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
                     <Button onClick={handleDownloadPdf} disabled={filteredRequests.length === 0}>
                      <FileDown className="mr-2 h-4 w-4" />
                      Download Report
                    </Button>
                </div>
            </CardHeader>
            <CardContent>
                {filteredRequests.length > 0 ? (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                        <div className="space-y-4">
                             <h3 className="font-semibold">Request Details</h3>
                             <Table>
                              <TableHeader>
                                <TableRow>
                                  <TableHead>Employee</TableHead>
                                  <TableHead>Type</TableHead>
                                  <TableHead>Status</TableHead>
                                </TableRow>
                              </TableHeader>
                              <TableBody>
                                {filteredRequests.map(req => (
                                  <TableRow key={req.id}>
                                    <TableCell>{req.employeeName}</TableCell>
                                    <TableCell>{req.leaveType}</TableCell>
                                    <TableCell>
                                        <Badge variant="outline" className={getStatusBadgeClass(req.status)}>{req.status}</Badge>
                                    </TableCell>
                                  </TableRow>
                                ))}
                              </TableBody>
                            </Table>
                        </div>
                        <div className="space-y-4">
                            <h3 className="font-semibold">Summary by Status</h3>
                            <ChartContainer config={chartConfig} className="min-h-[200px] w-full">
                                <BarChart accessibilityLayer data={chartData} layout="vertical" margin={{ left: 10 }}>
                                    <CartesianGrid horizontal={false} />
                                    <YAxis
                                        dataKey="name"
                                        type="category"
                                        tickLine={false}
                                        tickMargin={10}
                                        axisLine={false}
                                    />
                                    <XAxis dataKey="count" type="number" hide />
                                    <ChartTooltip cursor={false} content={<ChartTooltipContent />} />
                                    <Bar dataKey="count" fill="var(--color-count)" radius={4} />
                                </BarChart>
                            </ChartContainer>
                        </div>
                    </div>
                ) : (
                    <div className="text-center text-muted-foreground py-16">
                        <p>No leave requests found for the selected period.</p>
                        <p className="text-sm">Please select a date range to generate a report.</p>
                    </div>
                )}
            </CardContent>
        </Card>
    );
}
