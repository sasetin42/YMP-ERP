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

interface TimePicker24hProps {
    value?: string
    onChange: (value: string) => void
    className?: string
    disabled?: boolean
}

export function TimePicker24h({ value, onChange, className, disabled }: TimePicker24hProps) {
    // Parse existing value or default to "00:00"
    const [hour, setHour] = React.useState<string>("00")
    const [minute, setMinute] = React.useState<string>("00")

    // Sync state with prop value
    React.useEffect(() => {
        if (value && /^\d{2}:\d{2}$/.test(value)) {
            const [h, m] = value.split(":")
            setHour(h)
            setMinute(m)
        }
    }, [value])

    // Generate options
    const hours = Array.from({ length: 24 }, (_, i) => i.toString().padStart(2, "0"))
    const minutes = Array.from({ length: 60 }, (_, i) => i.toString().padStart(2, "0"))

    const handleHourChange = (newHour: string) => {
        setHour(newHour)
        onChange(`${newHour}:${minute}`)
    }

    const handleMinuteChange = (newMinute: string) => {
        setMinute(newMinute)
        onChange(`${hour}:${newMinute}`)
    }

    return (
        <div className={cn("flex items-center gap-2", className)}>
            <div className="relative">
                <Select
                    value={hour}
                    onValueChange={handleHourChange}
                    disabled={disabled}
                >
                    <SelectTrigger className="w-[70px] font-mono focus:ring-0">
                        <SelectValue placeholder="HH" />
                    </SelectTrigger>
                    <SelectContent className="h-[200px]">
                        {hours.map((h) => (
                            <SelectItem key={h} value={h}>
                                {h}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
                <span className="absolute -top-3 left-0 text-[10px] text-muted-foreground">Hour</span>
            </div>

            <span className="text-muted-foreground font-bold">:</span>

            <div className="relative">
                <Select
                    value={minute}
                    onValueChange={handleMinuteChange}
                    disabled={disabled}
                >
                    <SelectTrigger className="w-[70px] font-mono focus:ring-0">
                        <SelectValue placeholder="MM" />
                    </SelectTrigger>
                    <SelectContent className="h-[200px]">
                        {minutes.map((m) => (
                            <SelectItem key={m} value={m}>
                                {m}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
                <span className="absolute -top-3 left-0 text-[10px] text-muted-foreground">Min</span>
            </div>

            <Clock className="h-4 w-4 text-muted-foreground ml-1 opacity-50" />
        </div>
    )
}
