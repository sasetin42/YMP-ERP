
'use client';

import React from 'react';
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import {
    Command,
    CommandEmpty,
    CommandGroup,
    CommandInput,
    CommandItem,
    CommandList,
    CommandSeparator,
} from '@/components/ui/command';
import { Check, ChevronsUpDown, ExternalLink, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { Account } from '@/lib/chartOfAccountsData';

interface AccountComboboxProps {
    accounts: Account[];
    value: string;
    onChange: (value: string) => void;
    disabled?: boolean;
    placeholder?: string;
    loading?: boolean;
}

const ACCOUNT_TYPE_ORDER = [
    'Asset',
    'Liability',
    'Capital',
    'Revenue',
    'Cost of Sales',
    'General & Admin Expenses',
] as const;

const TYPE_BADGE_COLORS: Record<string, string> = {
    'Asset':                     'bg-blue-100 text-blue-700',
    'Liability':                 'bg-red-100 text-red-700',
    'Capital':                   'bg-purple-100 text-purple-700',
    'Revenue':                   'bg-green-100 text-green-700',
    'Cost of Sales':             'bg-orange-100 text-orange-700',
    'General & Admin Expenses':  'bg-yellow-100 text-yellow-700',
};

export function AccountCombobox({
    accounts,
    value,
    onChange,
    disabled,
    placeholder = 'Select account...',
    loading = false,
}: AccountComboboxProps) {
    const [open, setOpen] = React.useState(false);
    const [search, setSearch] = React.useState('');

    const selectedAccount = React.useMemo(
        () => accounts.find(acc => acc.id === value),
        [accounts, value]
    );

    // Pre-compute active accounts so cmdk native filtering handles search
    const activeAccounts = React.useMemo(
        () => accounts.filter(acc => acc.status === 'active'),
        [accounts]
    );

    // Dynamically build order of types, keeping default types first and appending new custom types
    const accountTypesOrder = React.useMemo(() => {
        const order = [...ACCOUNT_TYPE_ORDER] as string[];
        const seen = new Set<string>(order);
        for (const acc of accounts) {
            if (acc.type && !seen.has(acc.type)) {
                order.push(acc.type);
                seen.add(acc.type);
            }
        }
        return order;
    }, [accounts]);

    // Group by type in defined order (only non-empty groups render)
    const grouped = React.useMemo(() => {
        const map: Record<string, Account[]> = {};
        for (const type of accountTypesOrder) map[type] = [];
        for (const acc of activeAccounts) {
            if (map[acc.type]) {
                map[acc.type].push(acc);
            } else {
                map[acc.type] = [acc];
            }
        }
        return map;
    }, [accountTypesOrder, activeAccounts]);

    const hasActiveAccounts = activeAccounts.length > 0;

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <Button
                    variant="outline"
                    role="combobox"
                    aria-expanded={open}
                    className={cn(
                        'w-full justify-between font-normal',
                        !selectedAccount && 'text-muted-foreground'
                    )}
                    disabled={disabled || loading}
                >
                    {loading ? (
                        <span className="flex items-center gap-2 text-muted-foreground">
                            <Loader2 className="h-4 w-4 animate-spin" />
                            Loading accounts…
                        </span>
                    ) : (
                        <span className="truncate">
                            {selectedAccount
                                ? `${selectedAccount.code} – ${selectedAccount.name}`
                                : placeholder}
                        </span>
                    )}
                    <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                </Button>
            </PopoverTrigger>

            <PopoverContent
                className="w-[--radix-popover-trigger-width] min-w-[280px] p-0 shadow-lg"
                align="start"
                side="bottom"
                sideOffset={4}
            >
                <Command>
                    <CommandInput
                        placeholder="Search by code or name…"
                        className="h-9"
                        value={search}
                        onValueChange={setSearch}
                    />

                    <CommandList className="max-h-72 overflow-y-auto">
                        {/* Currently selected — quick-clear row */}
                        {selectedAccount && (
                            <>
                                <CommandGroup heading="Selected">
                                    <CommandItem
                                        value="__clear__"
                                        onSelect={() => {
                                            onChange('');
                                            setOpen(false);
                                            setSearch('');
                                        }}
                                        className="flex items-center gap-2 text-muted-foreground italic"
                                    >
                                        <Check className="h-4 w-4 text-primary" />
                                        <span className="font-mono text-xs w-12 shrink-0">{selectedAccount.code}</span>
                                        <span className="truncate">{selectedAccount.name}</span>
                                        <span className="ml-auto text-xs text-muted-foreground">(clear)</span>
                                    </CommandItem>
                                </CommandGroup>
                                <CommandSeparator />
                            </>
                        )}

                        {/* Empty state */}
                        <CommandEmpty className="py-6 text-center text-sm">
                            {!hasActiveAccounts ? (
                                <div className="flex flex-col items-center gap-2 px-4">
                                    <p className="font-medium">No accounts found</p>
                                    <p className="text-muted-foreground text-xs">
                                        Visit Chart of Accounts to add your accounts first.
                                    </p>
                                    <a
                                        href="/dashboard/accounting/chart-of-accounts"
                                        target="_blank"
                                        rel="noreferrer"
                                        className="mt-1 inline-flex items-center gap-1 text-xs text-primary hover:underline font-medium"
                                        onClick={() => setOpen(false)}
                                    >
                                        <ExternalLink className="h-3 w-3" />
                                        Open Chart of Accounts
                                    </a>
                                </div>
                            ) : (
                                <span>No results for &ldquo;{search}&rdquo;</span>
                            )}
                        </CommandEmpty>

                        {/* Account groups in defined order */}
                        {accountTypesOrder.map((type, idx) => {
                            const typeAccounts = grouped[type];
                            if (!typeAccounts || typeAccounts.length === 0) return null;
                            return (
                                <React.Fragment key={type}>
                                    {idx > 0 && <CommandSeparator />}
                                    <CommandGroup
                                        heading={
                                            <span className={cn(
                                                'inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide',
                                                TYPE_BADGE_COLORS[type] ?? 'bg-muted text-muted-foreground'
                                            )}>
                                                {type} ({typeAccounts.length})
                                            </span>
                                        }
                                    >
                                        {typeAccounts.map(account => (
                                            <CommandItem
                                                key={account.id}
                                                value={`${account.code} ${account.name} ${account.description || ''}`}
                                                onSelect={() => {
                                                    onChange(account.id);
                                                    setOpen(false);
                                                    setSearch('');
                                                }}
                                                className="flex items-center gap-2 cursor-pointer"
                                            >
                                                <Check
                                                    className={cn(
                                                        'h-4 w-4 shrink-0',
                                                        value === account.id
                                                            ? 'opacity-100 text-primary'
                                                            : 'opacity-0'
                                                    )}
                                                />
                                                <span className="font-mono text-xs text-muted-foreground w-12 shrink-0">
                                                    {account.code}
                                                </span>
                                                <span className="truncate">{account.name}</span>
                                                {account.parentId && (
                                                    <span className="text-[10px] text-muted-foreground/50 ml-auto shrink-0">sub</span>
                                                )}
                                            </CommandItem>
                                        ))}
                                    </CommandGroup>
                                </React.Fragment>
                            );
                        })}
                    </CommandList>

                    {/* Footer */}
                    <div className="border-t p-2 bg-muted/40">
                        <a
                            href="/dashboard/accounting/chart-of-accounts"
                            target="_blank"
                            rel="noreferrer"
                            className="flex items-center justify-center gap-1.5 text-xs text-primary hover:underline font-medium py-1 w-full"
                            onClick={() => setOpen(false)}
                        >
                            <ExternalLink className="h-3 w-3" />
                            Manage Chart of Accounts
                        </a>
                    </div>
                </Command>
            </PopoverContent>
        </Popover>
    );
}
