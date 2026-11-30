
'use client';

import { useState } from 'react';
import type { DateRange } from 'react-day-picker';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { CalendarIcon, Printer } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { format, startOfMonth, endOfMonth } from 'date-fns';
import { cn } from '@/lib/utils';
import dynamic from 'next/dynamic';

// HrmReport carries recharts and jsPDF; load it after the page shell so the
// route's first-load JS stays small. The skeleton matches the report height.
const HrmReport = dynamic(() => import('@/components/hrm-report').then((mod) => mod.HrmReport), {
  ssr: false,
  loading: () => <div className="h-96 animate-pulse rounded-lg bg-muted/40" />,
});

export default function HrmReportPage() {
  const [dateRange, setDateRange] = useState<DateRange | undefined>({
    from: startOfMonth(new Date()),
    to: endOfMonth(new Date()),
  });

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <CardTitle>HRM Reports</CardTitle>
            <CardDescription>
              Generate a comprehensive HRM report for a selected date range.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  id="date"
                  variant={'outline'}
                  className={cn('w-[260px] justify-start text-left font-normal', !dateRange && 'text-muted-foreground')}
                >
                  <CalendarIcon className="mr-2 h-4 w-4" />
                  {dateRange?.from ? (
                    dateRange.to ? (
                      <>
                        {format(dateRange.from, 'LLL dd, y')} - {format(dateRange.to, 'LLL dd, y')}
                      </>
                    ) : (
                      format(dateRange.from, 'LLL dd, y')
                    )
                  ) : (
                    <span>Pick a date range</span>
                  )}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="end">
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
            <Button onClick={handlePrint} className="no-print">
              <Printer className="mr-2 h-4 w-4" />
              Print / Download PDF
            </Button>
          </div>
        </CardHeader>
      </Card>

      <div className="printable-area bg-white p-8 rounded-lg shadow-lg">
        <HrmReport dateRange={dateRange} />
      </div>
    </div>
  );
}
