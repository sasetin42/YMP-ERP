
'use client';

import * as React from 'react';
import { motion } from 'framer-motion';
import { cn } from '@/lib/utils';

interface TerminalOverlayProps {
    isFullScreen: boolean;
}

export function TerminalOverlay({ isFullScreen }: TerminalOverlayProps) {
    if (!isFullScreen) return null;

    return (
        <div className="fixed inset-0 pointer-events-none z-[200] overflow-hidden">
            {/* Corner Brackets */}
            <div className="absolute top-8 left-8">
                <div className="w-12 h-12 border-t-2 border-l-2 border-foreground/20" />
                <div className="absolute top-2 left-2 font-mono text-[8px] text-foreground/15 uppercase tracking-[0.2em]">SEC_01</div>
            </div>
            
            <div className="absolute top-8 right-8 flex flex-col items-end gap-4">
                <div className="w-12 h-12 border-t-2 border-r-2 border-foreground/20" />
                <div className="absolute top-2 right-2 font-mono text-[8px] text-foreground/15 uppercase tracking-[0.2em]">SYS_ACTIVE</div>
                <div className="flex items-center gap-2 px-3 py-1 bg-background/40 backdrop-blur-md rounded-full border border-border/40 mt-14">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse shadow-[0_0_8px_rgba(16,185,129,0.8)]" />
                </div>
            </div>

            <div className="absolute bottom-8 left-8 flex flex-col gap-4">
                <div className="w-12 h-12 border-b-2 border-l-2 border-foreground/20" />
                <div className="absolute bottom-14 left-0">
                    <BiometricWaveform />
                </div>
            </div>

            <div className="absolute bottom-8 right-8">
                <div className="w-12 h-12 border-b-2 border-r-2 border-foreground/20" />
                <div className="absolute bottom-2 right-2 font-mono text-[8px] text-foreground/15 uppercase tracking-[0.2em]">TRM_ID_88</div>
            </div>

            {/* Edge Sub-ticks */}
            <div className="absolute top-1/2 left-4 -translate-y-1/2 flex flex-col gap-8 opacity-20">
                {[...Array(5)].map((_, i) => (
                    <div key={i} className="w-2 h-[1px] bg-foreground/40" />
                ))}
            </div>
            <div className="absolute top-1/2 right-4 -translate-y-1/2 flex flex-col gap-8 opacity-20">
                {[...Array(5)].map((_, i) => (
                    <div key={i} className="w-2 h-[1px] bg-foreground/40" />
                ))}
            </div>
        </div>
    );
}

function BiometricWaveform() {
    return (
        <svg width="80" height="24" viewBox="0 0 80 24" className="text-foreground opacity-25">
            <motion.path
                d="M 0 12 L 15 12 L 20 4 L 25 20 L 30 12 L 50 12 L 55 4 L 60 20 L 65 12 L 80 12"
                fill="transparent"
                stroke="currentColor"
                strokeWidth="1.5"
                initial={{ pathLength: 0 }}
                animate={{ pathLength: 1, opacity: [0.3, 1, 0.3] }}
                transition={{ duration: 3, repeat: Infinity, ease: "linear" }}
            />
        </svg>
    );
}
