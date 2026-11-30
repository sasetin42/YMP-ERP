# Plan: Reduce Shift and Status Badges Size in Attendance Table

## Context & User Goal
The user uploaded an image displaying the employee table row in Daily Attendance Record:
- **Employee Name**: `Mancilla, Norilene Legazpi`
- **Badges underneath**:
  - `[ ☼ Day Shift ]` (solid blue badge)
  - `[ Absent ]` (solid red badge)

The user asked:
> "/orchestrate please reduce properly the buttons design size."

Currently:
- Height / padding / text: `text-[9px] h-4.5 items-center gap-1 px-1.5 py-0 rounded border font-medium leading-none` with heavy background colors and large visual weight relative to the table row.
- Also, on dark/light themes, subtle pill/badge designs (smaller height `h-4` or `h-3.5`, `text-[8.5px]`, `px-1.5`, lighter subtle tint / modern outline) make the table significantly cleaner, properly proportional, and elegant without overwhelming the employee name or row height.

---

## Phase 1: Planning & Agent Coordination
1. `project-planner`: Analyze sizing, typography, and density for table cells and sub-labels.
2. `frontend-specialist`: Adjust badge sizing, padding, font-size, and icon dimensions in `src/app/dashboard/(dashboard)/attendance/page.tsx` for `Day Shift` / `Night Shift` and `Present` / `Absent`.
3. `test-engineer`: Verify styling and typecheck.

---

## Technical Details

### File: `src/app/dashboard/(dashboard)/attendance/page.tsx`
Lines 944–961:
- Reduce badge height and padding:
  - Shift badge:
    - Change icon from `h-2.5 w-2.5` to `h-2 w-2`.
    - Change classes to: `"text-[8px] h-3.5 items-center gap-0.5 px-1 py-0 rounded font-medium leading-none tracking-tight"`
    - Use refined, elegant background and border styles (clean, readable, proportional).
  - Status badge:
    - Change classes to: `"text-[8px] h-3.5 items-center px-1 py-0 rounded font-medium leading-none tracking-tight"`
- Ensure proper spacing `gap-1` or `gap-1.5` instead of bulky badge tags.

---

## Verification
- Run `npx tsc --noEmit` to verify type safety.
- Review visual balance and responsiveness.
