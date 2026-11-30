'use client';

import type { ReactNode } from 'react';
import { Check, RotateCcw, SlidersHorizontal } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';

interface FilterSheetProps {
  children: ReactNode;
  activeCount?: number;
  label?: string;
  title?: string;
  description?: string;
  onClear?: () => void;
  triggerClassName?: string;
}

export function FilterSheet({
  children,
  activeCount = 0,
  label = 'Filters',
  title = 'Filter results',
  description = 'Narrow the list without leaving this page.',
  onClear,
  triggerClassName,
}: FilterSheetProps) {
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button
          variant="outline"
          className={cn(
            'h-10 w-full justify-between gap-3 rounded-full border-border/70 bg-card px-4 text-sm text-foreground shadow-xs transition-colors hover:bg-muted/40',
            triggerClassName
          )}
        >
          <span className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-muted-foreground" />
            {label}
          </span>
          {activeCount > 0 ? (
            <Badge className="h-5 min-w-5 rounded-full bg-primary px-1.5 text-[10px] font-semibold text-primary-foreground">
              {activeCount}
            </Badge>
          ) : (
            <span className="text-[11px] font-medium text-muted-foreground">None</span>
          )}
        </Button>
      </SheetTrigger>

      <SheetContent side="bottom" className="max-h-[88dvh] gap-0 overflow-y-auto p-0">
        <SheetHeader className="border-b border-border/60 bg-muted/20 px-5 py-4 pr-14 text-left">
          <SheetTitle className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <SlidersHorizontal className="h-4 w-4" />
            </span>
            {title}
          </SheetTitle>
          <SheetDescription>{description}</SheetDescription>
        </SheetHeader>

        <div className="space-y-4 p-5">{children}</div>

        <SheetFooter className="sticky bottom-0 flex-row gap-2 border-t border-border/60 bg-card/95 p-4 backdrop-blur-xl">
          {onClear && (
            <Button
              type="button"
              variant="ghost"
              onClick={onClear}
              className="flex-1 justify-center gap-2"
            >
              <RotateCcw className="h-4 w-4" />
              Clear
            </Button>
          )}
          <SheetClose asChild>
            <Button type="button" className="flex-1 justify-center gap-2">
              <Check className="h-4 w-4" />
              Done
            </Button>
          </SheetClose>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
