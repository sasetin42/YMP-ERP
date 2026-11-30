# Plan: Icon-Only Export & Clear Logs Buttons on Daily Attendance Record

## Context & User Goal
The user requested via `/orchestrate`:
> "Export, and Clear Logs button please remove all the text details and remain only the icon make it functional and working completely."

Based on the uploaded screenshot, the top action bar in the Daily Attendance Record card has:
1. `<Button variant="outline"><Download className="mr-2 h-4 w-4" /> Export</Button>`
2. `<Button variant="destructive"><Trash2 className="mr-2 h-4 w-4" /> Clear Logs</Button>`

The user wants both buttons to be icon-only (e.g. `<Button size="icon">` with `<Download className="h-4 w-4" />` and `<Trash2 className="h-4 w-4" />`), keeping them fully functional, properly styled, accessible with tooltips and aria-labels, and remaining completely operational.

---

## Phase 1: Subagent Orchestration Workflow
We will coordinate 3 specialized subagents:
1. `project-planner`: Requirements validation and task specification (this document).
2. `frontend-specialist`: Update `src/app/dashboard/(dashboard)/attendance/page.tsx` to transform both buttons into icon-only buttons (`size="icon"` or compact icon buttons) with tooltips (`Export current view as PDF` and `Permanently delete all attendance records for the selected date`) and `aria-label`s.
3. `test-engineer`: Run verification scripts (typecheck / lint / security scan).

---

## Technical Details

### 1. `src/app/dashboard/(dashboard)/attendance/page.tsx`
- In `DailyAttendanceRecordTab`:
  - Change:
    ```tsx
    <Tooltip>
        <TooltipTrigger asChild>
            <Button variant="outline" size="icon" onClick={handleExport} aria-label="Export as PDF">
                <Download className="h-4 w-4" />
            </Button>
        </TooltipTrigger>
        <TooltipContent>
            <p>Export current view as PDF</p>
        </TooltipContent>
    </Tooltip>
    <Tooltip>
        <TooltipTrigger asChild>
            <Button variant="destructive" size="icon" onClick={() => onClearLogs(filterDate)} aria-label="Clear Logs">
                <Trash2 className="h-4 w-4" />
            </Button>
        </TooltipTrigger>
        <TooltipContent>
            <p>Permanently delete all attendance records for the selected date</p>
        </TooltipContent>
    </Tooltip>
    ```
- Ensure the delete dialog and export functions remain 100% operational.
- Tooltips display full descriptions on hover ("Export current view as PDF" and "Permanently delete all attendance records for the selected date") for seamless UX and accessibility.

### 2. Verification
- Run typescript compilation (`npx tsc --noEmit` or `npm run build` / linting).
- Verify layout alignment inline with the date picker and status/shift dropdown filters.
