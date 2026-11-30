"use client"

import * as React from "react"
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react"
import { DayPicker, type DayPickerProps, type DropdownProps } from "react-day-picker"

import { cn } from "@/lib/utils"
import { buttonVariants } from "@/components/ui/button"

export type CalendarProps = DayPickerProps

function CustomDropdown({
  value,
  onChange,
  children,
  name,
  className,
  style,
  "aria-label": ariaLabel,
}: DropdownProps & { "aria-label"?: string }) {
  const options = React.Children.toArray(children) as React.ReactElement<React.HTMLProps<HTMLOptionElement>>[]
  const selected = options.find((child) => child.props.value === value)
  const displayLabel = selected?.props?.children ?? value

  return (
    <div
      className={cn(
        "relative inline-flex items-center rounded-md border border-input/60 bg-background/80 shadow-xs backdrop-blur-xs transition-colors hover:bg-accent/40 focus-within:ring-1 focus-within:ring-primary/40 focus-within:border-primary/60",
        className
      )}
      style={style}
    >
      <span className="pointer-events-none px-2.5 py-1 text-xs font-semibold text-foreground tracking-tight select-none">
        {displayLabel}
      </span>
      <ChevronDown className="pointer-events-none mr-2 h-3.5 w-3.5 text-muted-foreground/80 shrink-0" />
      <select
        name={name}
        aria-label={ariaLabel}
        value={value}
        onChange={onChange}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0 text-base"
      >
        {children}
      </select>
    </div>
  )
}

function Calendar({
  className,
  classNames,
  showOutsideDays = true,
  captionLayout,
  ...props
}: CalendarProps) {
  const isDropdown = captionLayout === "dropdown" || captionLayout === "dropdown-buttons"

  return (
    <DayPicker
      showOutsideDays={showOutsideDays}
      captionLayout={captionLayout}
      className={cn("p-3", className)}
      classNames={{
        months: "flex flex-col sm:flex-row space-y-4 sm:space-x-4 sm:space-y-0",
        month: "space-y-3",
        caption: cn(
          "flex items-center justify-between pt-1 pb-1 relative",
          isDropdown ? "px-1" : "justify-center"
        ),
        caption_label: isDropdown ? "hidden" : "text-sm font-semibold tracking-tight",
        caption_dropdowns: "flex items-center justify-center gap-1.5 mx-auto",
        dropdown_month: "relative inline-flex items-center",
        dropdown_year: "relative inline-flex items-center",
        dropdown: "hidden",
        vhidden: "sr-only",
        nav: "flex items-center space-x-1",
        nav_button: cn(
          buttonVariants({ variant: "outline" }),
          "h-7 w-7 bg-background/60 p-0 text-muted-foreground transition-colors hover:text-foreground hover:bg-accent/60 border-input/60"
        ),
        nav_button_previous: isDropdown ? "static" : "absolute left-1",
        nav_button_next: isDropdown ? "static" : "absolute right-1",
        table: "w-full border-collapse space-y-1 mt-2",
        head_row: "flex justify-between",
        head_cell:
          "text-muted-foreground rounded-md w-9 font-medium text-[0.8rem] text-center",
        row: "flex w-full justify-between mt-1.5",
        cell: "h-9 w-9 text-center text-sm p-0 relative [&:has([aria-selected].day-range-end)]:rounded-r-md [&:has([aria-selected].day-outside)]:bg-accent/40 [&:has([aria-selected])]:bg-accent first:[&:has([aria-selected])]:rounded-l-md last:[&:has([aria-selected])]:rounded-r-md focus-within:relative focus-within:z-20",
        day: cn(
          buttonVariants({ variant: "ghost" }),
          "h-9 w-9 p-0 font-normal transition-colors aria-selected:opacity-100 hover:bg-accent hover:text-accent-foreground"
        ),
        day_range_end: "day-range-end",
        day_selected:
          "bg-primary text-primary-foreground font-semibold shadow-xs hover:bg-primary hover:text-primary-foreground focus:bg-primary focus:text-primary-foreground",
        day_today: "bg-accent/70 text-accent-foreground font-semibold border border-primary/20",
        day_outside:
          "day-outside text-muted-foreground/50 opacity-50 aria-selected:bg-accent/40 aria-selected:text-muted-foreground",
        day_disabled: "text-muted-foreground/40 opacity-40 cursor-not-allowed",
        day_range_middle:
          "aria-selected:bg-accent aria-selected:text-accent-foreground",
        day_hidden: "invisible",
        ...classNames,
      }}
      components={{
        IconLeft: () => <ChevronLeft className="h-4 w-4" />,
        IconRight: () => <ChevronRight className="h-4 w-4" />,
        Dropdown: (dropdownProps) => <CustomDropdown {...dropdownProps} />,
      }}
      {...props}
    />
  )
}
Calendar.displayName = "Calendar"

export { Calendar }
