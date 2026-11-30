"use client"

import * as React from "react"
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select"
import { cn } from "@/lib/utils"
import { Clock } from "lucide-react"

const HOURS = Array.from({ length: 24 }, (_, i) => i.toString().padStart(2, "0"))
const MINUTES = Array.from({ length: 60 }, (_, i) => i.toString().padStart(2, "0"))
const TIME_24H_PATTERN = /^(\d{1,2}):(\d{2})$/

interface TimePicker24hProps {
    value?: string
    onChange: (value: string) => void
    className?: string
    disabled?: boolean
    id?: string
    ariaLabelPrefix?: string
}

export function TimePicker24h({
    value,
    onChange,
    className,
    disabled,
    id,
    ariaLabelPrefix,
}: TimePicker24hProps) {
    const match = value ? TIME_24H_PATTERN.exec(value.trim()) : null
    const hour = match ? match[1].padStart(2, "0") : ""
    const minute = match ? match[2] : ""
    const hasValue = Boolean(hour && minute)

    const handleHourChange = (newHour: string) => {
        onChange(`${newHour}:${minute || "00"}`)
    }

    const handleMinuteChange = (newMinute: string) => {
        onChange(`${hour || "00"}:${newMinute}`)
    }

    const labelPrefix = ariaLabelPrefix ? `${ariaLabelPrefix} ` : ""

    return (
        <div
            className={cn(
                "inline-flex h-10 items-center gap-1 rounded-lg border border-input bg-card px-2 shadow-xs transition-[border-color,box-shadow,background-color] duration-200",
                "hover:border-border focus-within:border-primary focus-within:ring-[3px] focus-within:ring-primary/15",
                disabled && "cursor-not-allowed bg-muted/60 opacity-60 hover:border-input",
                className
            )}
        >
            <Clock
                className="mr-0.5 h-4 w-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
            />

            <div className="flex min-w-0 flex-1 items-center gap-1">
                <Select
                    value={hour}
                    onValueChange={handleHourChange}
                    disabled={disabled}
                >
                    <SelectTrigger
                        id={id}
                        aria-label={`${labelPrefix}Hour (24-hour)`}
                        className={cn(
                            "h-8 min-w-[56px] flex-1 justify-center gap-1 rounded-md border-0 bg-transparent px-1.5 py-0 font-mono text-sm tabular-nums shadow-none",
                            "hover:bg-muted/60 focus:ring-0 data-[state=open]:bg-muted/60 data-[state=open]:ring-0",
                            !hour && "text-muted-foreground"
                        )}
                    >
                        <SelectValue placeholder="--" />
                    </SelectTrigger>
                    <SelectContent className="max-h-56 min-w-[6.5rem]">
                        {HOURS.map((h) => (
                            <SelectItem key={h} value={h} className="font-mono tabular-nums">
                                {h}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>

                <span
                    aria-hidden="true"
                    className={cn(
                        "select-none font-mono text-sm font-semibold",
                        hasValue ? "text-foreground/75" : "text-muted-foreground/50"
                    )}
                >
                    :
                </span>

                <Select
                    value={minute}
                    onValueChange={handleMinuteChange}
                    disabled={disabled}
                >
                    <SelectTrigger
                        aria-label={`${labelPrefix}Minute`}
                        className={cn(
                            "h-8 min-w-[56px] flex-1 justify-center gap-1 rounded-md border-0 bg-transparent px-1.5 py-0 font-mono text-sm tabular-nums shadow-none",
                            "hover:bg-muted/60 focus:ring-0 data-[state=open]:bg-muted/60 data-[state=open]:ring-0",
                            !minute && "text-muted-foreground"
                        )}
                    >
                        <SelectValue placeholder="--" />
                    </SelectTrigger>
                    <SelectContent className="max-h-56 min-w-[6.5rem]">
                        {MINUTES.map((m) => (
                            <SelectItem key={m} value={m} className="font-mono tabular-nums">
                                {m}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            </div>
        </div>
    )
}
