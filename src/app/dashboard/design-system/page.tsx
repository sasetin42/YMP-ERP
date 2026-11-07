'use client';

import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { StatCard } from '@/components/stat-card';
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  CheckCircle2,
  Info,
  Package,
  Plus,
  Search,
  Trash2,
  Users,
} from 'lucide-react';

const palette = [
  { name: 'Primary', token: '--primary', className: 'bg-primary', usage: 'Brand actions, active states, links' },
  { name: 'Accent', token: '--accent', className: 'bg-accent', usage: 'Secondary highlight, positive accents' },
  { name: 'Success', token: '--success', className: 'bg-success', usage: 'Paid, present, completed' },
  { name: 'Warning', token: '--warning', className: 'bg-warning', usage: 'Low stock, pending, due soon' },
  { name: 'Info', token: '--info', className: 'bg-info', usage: 'In progress, sent, neutral notices' },
  { name: 'Destructive', token: '--destructive', className: 'bg-destructive', usage: 'Overdue, absent, irreversible actions' },
  { name: 'Muted', token: '--muted', className: 'bg-muted', usage: 'Subtle surfaces and dividers' },
  { name: 'Border', token: '--border', className: 'bg-border', usage: 'Hairlines, card and table outlines' },
];

const surfaces = [
  { name: 'Background', token: '--background', className: 'bg-background', usage: 'App canvas' },
  { name: 'Card', token: '--card', className: 'bg-card', usage: 'Panels, dialogs, tiles' },
  { name: 'Surface muted', token: '--surface-muted', className: 'bg-surface-muted', usage: 'Recessed rows and footers' },
  { name: 'Sidebar', token: '--sidebar-background', className: 'bg-sidebar', usage: 'Navigation rail (always dark)' },
];

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-[16px] font-semibold tracking-tight text-foreground">{title}</h2>
        <p className="mt-0.5 text-[12.5px] text-muted-foreground">{description}</p>
      </div>
      {children}
    </section>
  );
}

export default function DesignSystemPage() {
  return (
    <div className="space-y-8 pb-10">
      <header className="space-y-1.5">
        <p className="brand-eyebrow">Reference</p>
        <h1 className="page-title">Design system</h1>
        <p className="page-subtitle">
          The single source of truth for colour, type, spacing and components. Build new screens from these
          primitives instead of inventing local styles.
        </p>
      </header>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-[15px]">Brand foundation</CardTitle>
            <CardDescription>
              Deep sapphire for trust, emerald for confirmation, cool neutrals for the canvas. Every colour below is
              a token — never hardcode hex values in feature code.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            {[...palette, ...surfaces].map((color) => (
              <div
                key={color.token}
                className="flex items-center gap-3 rounded-xl border border-border/70 bg-card p-3"
              >
                <span className={`h-10 w-10 shrink-0 rounded-lg border border-border/60 ${color.className}`} />
                <div className="min-w-0">
                  <p className="text-[12.5px] font-semibold text-foreground">{color.name}</p>
                  <p className="truncate font-mono text-[10.5px] text-muted-foreground">{color.token}</p>
                </div>
              </div>
            ))}
          </CardContent>
          <CardFooter className="text-[11.5px] text-muted-foreground">
            Dark mode overrides the same tokens under <code className="font-mono text-[11px]">.dark</code>. Print pins
            the light palette so paper output stays readable.
          </CardFooter>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-[15px]">Type scale</CardTitle>
            <CardDescription>Maven Pro, regular body weight, tight heading tracking.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div>
              <p className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">Page title</p>
              <p className="text-[26px] font-semibold leading-tight tracking-tight">Attendance</p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">Section title</p>
              <p className="text-[16px] font-semibold">Payroll history</p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">Body</p>
              <p className="text-[13px] leading-relaxed">Regular weight, 13px for dense tables and forms.</p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">Eyebrow / label</p>
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">Operations overview</p>
            </div>
          </CardContent>
        </Card>
      </div>

      <Section
        title="Buttons"
        description="Use `brand` for the primary action on a screen, `outline` for secondary actions, `ghost` for toolbars."
      >
        <Card>
          <CardContent className="flex flex-wrap items-center gap-3 p-5">
            <Button variant="brand">
              <Plus className="h-4 w-4" /> New record
            </Button>
            <Button>Default</Button>
            <Button variant="outline">Outline</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="soft">Soft</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="success">Approve</Button>
            <Button variant="warning">Review</Button>
            <Button variant="destructive">
              <Trash2 className="h-4 w-4" /> Delete
            </Button>
            <Button variant="link">Link action</Button>
            <Button size="sm">Small</Button>
            <Button size="xs">Extra small</Button>
            <Button size="icon" aria-label="Search">
              <Search className="h-4 w-4" />
            </Button>
            <Button disabled>Disabled</Button>
          </CardContent>
        </Card>
      </Section>

      <Section
        title="Badges & status"
        description="Status colours carry meaning. Pair a tint with the matching semantic token rather than a raw colour."
      >
        <Card>
          <CardContent className="flex flex-wrap items-center gap-2 p-5">
            <Badge>Default</Badge>
            <Badge variant="secondary">Secondary</Badge>
            <Badge variant="outline">Outline</Badge>
            <Badge variant="success">Paid</Badge>
            <Badge variant="warning">Low stock</Badge>
            <Badge variant="info">In progress</Badge>
            <Badge variant="destructive">Overdue</Badge>
            <Badge variant="muted">Draft</Badge>
          </CardContent>
        </Card>
      </Section>

      <Section title="Forms" description="Inputs keep native fields but share the brand focus ring and radius scale.">
        <Card>
          <CardContent className="grid gap-4 p-5 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="ds-name">Employee name</Label>
              <Input id="ds-name" placeholder="e.g. Juan Dela Cruz" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="ds-search">Search</Label>
              <div className="relative">
                <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                <Input id="ds-search" className="pl-9" placeholder="Search records…" />
              </div>
            </div>
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="ds-notes">Notes</Label>
              <Textarea id="ds-notes" placeholder="Add context for the approver…" />
            </div>
          </CardContent>
        </Card>
      </Section>

      <Section title="StatCard" description="The KPI tile used across dashboards. Always place inside a grid with `auto-rows-fr`.">
        <div className="grid auto-rows-fr gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            title="Total Revenue"
            value="₱1,284,500"
            icon={Banknote}
            description="Total value of all sales orders."
            color="text-primary"
            trend={{ value: 12.5, label: 'vs last month', direction: 'up' }}
          />
          <StatCard
            title="Present Today"
            value="118"
            icon={Users}
            description="Employees who clocked in today."
            color="text-success"
            trend={{ value: 96, label: 'attendance rate', direction: 'up' }}
          />
          <StatCard
            title="Low Stock"
            value="7"
            icon={AlertTriangle}
            description="Items at or below the reorder level."
            color="text-warning"
            trend={{ value: 4, label: 'vs last week', direction: 'down' }}
          />
          <StatCard title="Open Orders" value="23" icon={Package} description="Purchase orders awaiting receipt." color="text-info" />
        </div>
      </Section>

      <Section title="Table" description="Clear headers, soft row dividers, tabular numerals for money and counts.">
        <Card className="overflow-hidden">
          <CardHeader className="border-b border-border/60 pb-4">
            <CardTitle className="text-[15px]">Recent invoices</CardTitle>
            <CardDescription>Example of the standard list view.</CardDescription>
          </CardHeader>
          <CardContent className="pt-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Invoice</TableHead>
                  <TableHead>Customer</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {[
                  { id: 'INV-2026-014', customer: 'Batangas Precision Corp.', status: 'Paid', tone: 'success' as const, amount: '₱128,400.00' },
                  { id: 'INV-2026-015', customer: 'Laguna Tooling Inc.', status: 'Sent', tone: 'info' as const, amount: '₱86,250.00' },
                  { id: 'INV-2026-012', customer: 'Cavite Metalworks', status: 'Overdue', tone: 'destructive' as const, amount: '₱42,900.00' },
                ].map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="font-medium">{row.id}</TableCell>
                    <TableCell>{row.customer}</TableCell>
                    <TableCell>
                      <Badge variant={row.tone}>{row.status}</Badge>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{row.amount}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </Section>

      <Section title="Feedback" description="Alerts, progress and loading states share the same tinted surfaces.">
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-3">
            <Alert variant="success">
              <CheckCircle2 className="h-4 w-4" />
              <AlertTitle>Payroll posted</AlertTitle>
              <AlertDescription>Journal entries were created for the latest run.</AlertDescription>
            </Alert>
            <Alert variant="warning">
              <AlertTriangle className="h-4 w-4" />
              <AlertTitle>Low stock detected</AlertTitle>
              <AlertDescription>7 items are at or below their reorder level.</AlertDescription>
            </Alert>
            <Alert variant="info">
              <Info className="h-4 w-4" />
              <AlertTitle>Sync in progress</AlertTitle>
              <AlertDescription>Attendance records are being reconciled in the background.</AlertDescription>
            </Alert>
          </div>
          <Card>
            <CardHeader>
              <CardTitle className="text-[15px]">Progress & loading</CardTitle>
              <CardDescription>Use skeletons for first loads, never spinners alone.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <div className="flex justify-between text-[11.5px] text-muted-foreground">
                  <span>Monthly target</span>
                  <span className="tabular-nums text-foreground">72%</span>
                </div>
                <Progress value={72} />
              </div>
              <div className="space-y-2">
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-4 w-1/2" />
                <Skeleton className="h-10 w-full" />
              </div>
            </CardContent>
          </Card>
        </div>
      </Section>

      <Section title="Tabs" description="Segmented pill navigation for switching views inside a page.">
        <Card>
          <CardContent className="p-5">
            <Tabs defaultValue="overview">
              <TabsList>
                <TabsTrigger value="overview">Overview</TabsTrigger>
                <TabsTrigger value="details">Details</TabsTrigger>
                <TabsTrigger value="history">History</TabsTrigger>
              </TabsList>
              <TabsContent value="overview">
                <p className="pt-3 text-[13px] text-muted-foreground">
                  Overview content uses the standard body size and muted-foreground for supporting copy.
                </p>
              </TabsContent>
              <TabsContent value="details">
                <p className="pt-3 text-[13px] text-muted-foreground">Details content.</p>
              </TabsContent>
              <TabsContent value="history">
                <p className="pt-3 text-[13px] text-muted-foreground">History content.</p>
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>
      </Section>

      <Section title="Layout rules" description="Spacing and radius conventions that keep screens predictable.">
        <Card className="bg-surface-muted/40">
          <CardContent className="grid gap-3 p-5 text-[13px] text-muted-foreground sm:grid-cols-2">
            <p><span className="font-semibold text-foreground">Page rhythm:</span> stack sections with <code className="font-mono text-[11px]">space-y-6</code>.</p>
            <p><span className="font-semibold text-foreground">Cards:</span> <code className="font-mono text-[11px]">rounded-2xl border-border/70 shadow-card</code>.</p>
            <p><span className="font-semibold text-foreground">Padding:</span> <code className="font-mono text-[11px]">p-5</code> inside cards, <code className="font-mono text-[11px]">p-6</code> on page shells.</p>
            <p><span className="font-semibold text-foreground">Grids:</span> add <code className="font-mono text-[11px]">auto-rows-fr</code> so KPI tiles stay equal height.</p>
            <p><span className="font-semibold text-foreground">Icons:</span> 16px inline, 18px in tiles, tinted via <code className="font-mono text-[11px]">text-*</code> tokens.</p>
            <p><span className="font-semibold text-foreground">Numbers:</span> always <code className="font-mono text-[11px]">tabular-nums</code> for money and counts.</p>
          </CardContent>
          <CardFooter className="flex items-center justify-between text-[11.5px] text-muted-foreground">
            <span>Prefer composition over new one-off styles.</span>
            <span className="inline-flex items-center gap-1.5 text-primary">
              Tokens live in globals.css <ArrowRight className="h-3.5 w-3.5" />
            </span>
          </CardFooter>
        </Card>
      </Section>
    </div>
  );
}
