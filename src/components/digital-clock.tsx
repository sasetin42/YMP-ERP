
'use client';

import * as React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';

interface DigitalClockProps {
    className?: string;
    showSeconds?: boolean;
    isTerminal?: boolean;
}

export function DigitalClock({ className, showSeconds = true, isTerminal = false }: DigitalClockProps) {
    const [time, setTime] = React.useState(new Date());

    React.useEffect(() => {
        const timer = setInterval(() => {
            setTime(new Date());
        }, 1000);
        return () => clearInterval(timer);
    }, []);

    const timeStr = format(time, showSeconds ? 'HH:mm:ss' : 'HH:mm');
    const dateStr = format(time, 'EEEE, MMMM dd, yyyy');

    return (
        <div className={cn("flex flex-col items-center justify-center", className)}>
            <motion.div 
                layout
                className={cn(
                    "font-mono font-bold tracking-tighter leading-none transition-all duration-500",
                    isTerminal ? "text-white text-6xl md:text-8xl drop-shadow-[0_0_20px_rgba(255,255,255,0.3)]" : "text-foreground text-4xl"
                )}
            >
                {timeStr.split('').map((char, index) => (
                    <motion.span
                        key={`${index}-${char}`}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="inline-block"
                    >
                        {char}
                    </motion.span>
                ))}
            </motion.div>
            <motion.div 
                initial={{ opacity: 0 }}
                animate={{ opacity: 0.6 }}
                className={cn(
                    "mt-2 font-medium tracking-[0.2em] uppercase",
                    isTerminal ? "text-white/60 text-xs md:text-sm" : "text-muted-foreground/70 text-[10px]"
                )}
            >
                {dateStr}
            </motion.div>
        </div>
    );
}
