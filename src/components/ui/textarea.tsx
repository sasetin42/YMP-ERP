import * as React from 'react';

import {cn} from '@/lib/utils';

const Textarea = React.forwardRef<HTMLTextAreaElement, React.ComponentProps<'textarea'>>(
  ({className, id, name, ...props}, ref) => {
    const generatedId = React.useId();
    const finalId = id || props.placeholder?.replace(/\s+/g, '-').toLowerCase() || generatedId;
    const finalName = name || finalId;
    return (
      <textarea
        id={finalId}
        name={finalName}
        className={cn(
          'flex min-h-[88px] w-full rounded-lg border border-input bg-card px-3.5 py-2.5 text-sm text-foreground shadow-xs transition-[border-color,box-shadow] duration-200',
          'placeholder:text-muted-foreground/70',
          'hover:border-border',
          'focus-visible:border-primary focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-primary/15',
          'disabled:cursor-not-allowed disabled:bg-muted/60 disabled:opacity-60',
          className
        )}
        ref={ref}
        {...props}
      />
    );
  }
);
Textarea.displayName = 'Textarea';

export {Textarea};
