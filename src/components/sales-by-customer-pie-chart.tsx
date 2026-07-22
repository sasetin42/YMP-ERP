
'use client';

import { Pie, PieChart, Cell, Legend, Tooltip } from 'recharts';
import { ChartContainer, ChartTooltip, ChartTooltipContent, ChartConfig } from '@/components/ui/chart';

const chartConfig = {
    value: {
      label: 'Value',
    },
    metro: {
      label: 'Metro Construction',
      color: 'hsl(var(--chart-1))',
    },
    pacific: {
      label: 'Pacific Trading',
      color: 'hsl(var(--chart-2))',
    },
    global: {
      label: 'Global Tech',
      color: 'hsl(var(--chart-3))',
    },
    sunrise: {
      label: 'Sunrise Mfg',
      color: 'hsl(var(--chart-4))',
    },
    others: {
      label: 'Others',
      color: 'hsl(var(--chart-5))',
    },
} satisfies ChartConfig;

export function SalesByCustomerPieChart({ data }: { data: any[] }) {
    return (
        <ChartContainer config={chartConfig} className="min-h-[300px] w-full">
            <PieChart>
                <Tooltip
                    cursor={false}
                    content={<ChartTooltipContent hideLabel nameKey="customer" formatter={(value, name, props) => `${props.payload.customer}: ${value}%`} />}
                />
                <Pie
                    data={data}
                    dataKey="value"
                    nameKey="customer"
                    cx="50%"
                    cy="50%"
                    outerRadius={100}
                    innerRadius={60}
                    paddingAngle={5}
                    labelLine={false}
                    label={({ cx, cy, midAngle, innerRadius, outerRadius, percent, index }) => {
                        const RADIAN = Math.PI / 180;
                        const radius = innerRadius + (outerRadius - innerRadius) * 0.5;
                        const x = cx + radius * Math.cos(-midAngle * RADIAN);
                        const y = cy + radius * Math.sin(-midAngle * RADIAN);
                        return (
                            <text x={x} y={y} fill="white" textAnchor="middle" dominantBaseline="central" className="text-xs font-bold">
                                {`${(percent * 100).toFixed(0)}%`}
                            </text>
                        );
                    }}
                >
                    {data.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.fill} />
                    ))}
                </Pie>
                 <Legend content={({ payload }) => {
                    return (
                        <ul className="grid grid-cols-2 gap-x-6 gap-y-1 mt-4 text-sm">
                            {payload?.map((entry, index) => (
                            <li key={`item-${index}`} className="flex items-center gap-2">
                                <span
                                className="h-2.5 w-2.5 rounded-full"
                                style={{ backgroundColor: entry.color }}
                                />
                                <span>{entry.value}</span>
                            </li>
                            ))}
                        </ul>
                    )
                }} />
            </PieChart>
        </ChartContainer>
    );
}
