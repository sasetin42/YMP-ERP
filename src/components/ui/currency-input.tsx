'use client';

import * as React from 'react';
import { Input, type InputProps } from '@/components/ui/input';
import { cn } from '@/lib/utils';

export function parseCurrencyInputValue(value?: number | string | null): number {
    if (typeof value === 'number') {
        return Number.isFinite(value) ? value : 0;
    }
    if (typeof value === 'string') {
        const cleaned = value.replace(/,/g, '').trim();
        if (!cleaned) return 0;
        const parsed = Number.parseFloat(cleaned);
        return Number.isFinite(parsed) ? parsed : 0;
    }
    return 0;
}

export function formatCurrencyInputValue(value?: number | string | null): string {
    const num = parseCurrencyInputValue(value);
    if (!Number.isFinite(num) || num <= 0) return '';
    return num.toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    });
}

export interface CurrencyInputProps
    extends Omit<InputProps, 'type' | 'value' | 'onChange'> {
    value?: number | string | null;
    onValueChange: (numericValue: number, cleanString: string) => void;
}

export const CurrencyInput = React.forwardRef<HTMLInputElement, CurrencyInputProps>(
    ({ value, onValueChange, onFocus, onBlur, className, placeholder = '0.00', ...props }, ref) => {
        const [display, setDisplay] = React.useState<string>(() => formatCurrencyInputValue(value));
        const [isFocused, setIsFocused] = React.useState(false);

        React.useEffect(() => {
            if (!isFocused) {
                setDisplay(formatCurrencyInputValue(value));
            }
        }, [value, isFocused]);

        const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
            setIsFocused(true);
            onFocus?.(e);
        };

        const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
            const raw = e.target.value.replace(/[^0-9.,]/g, '');
            const noCommas = raw.replace(/,/g, '');
            const dotParts = noCommas.split('.');
            const intRaw = dotParts[0] || '';
            const decRaw = dotParts.length > 1 ? dotParts.slice(1).join('').slice(0, 2) : null;
            const cleanNumeric = decRaw !== null ? `${intRaw}.${decRaw}` : intRaw;

            const intFormatted = intRaw
                ? Number.parseInt(intRaw, 10).toLocaleString('en-US')
                : '';
            const formattedLive =
                decRaw !== null ? `${intFormatted || '0'}.${decRaw}` : intFormatted;

            setDisplay(formattedLive);
            const numeric = cleanNumeric ? Number.parseFloat(cleanNumeric) || 0 : 0;
            onValueChange(numeric, cleanNumeric);
        };

        const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
            setIsFocused(false);
            const numeric = parseCurrencyInputValue(display);
            setDisplay(formatCurrencyInputValue(numeric));
            onBlur?.(e);
        };

        return (
            <Input
                ref={ref}
                type="text"
                inputMode="decimal"
                placeholder={placeholder}
                value={display}
                onFocus={handleFocus}
                onChange={handleChange}
                onBlur={handleBlur}
                className={cn('font-mono tabular-nums', className)}
                {...props}
            />
        );
    }
);

CurrencyInput.displayName = 'CurrencyInput';
