# Plan: Add "Custom Schedule Shift" Action to Employee Table

## Context & User Goal
The user requested via `/orchestrate`:
> "in the Action column please add Custom Schedule shift functional and working."

From the attached screenshot of the Employee list page (`/dashboard/employees`), in the `...` (MoreHorizontal) Action dropdown menu:
Current options:
- Personal Account Page
- View Details
- Edit
- Deactivate / Activate
- Delete

The user wants a **"Custom Schedule Shift"** (or **"Custom Shift Window"**) item in this Action dropdown menu that is fully functional and working:
1. Clicking it opens a dedicated dialog allowing HR/Admin to configure or clear the employee's custom shift schedule (`shiftStartTime`, `shiftEndTime`, and optionally base shift).
2. It saves directly to Firestore `employees/{employeeId}` (`shiftStartTime`, `shiftEndTime`).
3. If saved, it overrides the standard shift window immediately across Attendance calculation, Live Feeds, and Reports (`employeeShiftWindow`).
4. Includes option to reset/remove custom schedule to revert back to standard company shift templates.

---

## Phase 1: Subagent Orchestration Workflow
We will coordinate 3 specialized subagents:
1. `project-planner`: Technical design and data schema alignment (this plan).
2. `frontend-specialist`: Implement the "Custom Schedule Shift" dropdown action item, the modal dialog (`CustomScheduleDialog`), validation, and Firestore update logic in `src/app/dashboard/(dashboard)/employees/page.tsx`.
3. `test-engineer`: Verify TypeScript compilation, linting, and regression tests.

---

## Technical Details

### 1. `src/app/dashboard/(dashboard)/employees/page.tsx`
- State:
  - `customScheduleEmployee: Employee | null`
  - `isCustomScheduleOpen: boolean`
  - `customShiftStart: string` (e.g. "08:00")
  - `customShiftEnd: string` (e.g. "17:00")
  - `customBaseShift: string` (Day Shift / Night Shift)
- Dropdown Menu:
  - Add `<DropdownMenuItem onClick={() => handleOpenCustomSchedule(employee)}>`
  - Icon: `<Clock className="mr-2 h-4 w-4" />`
  - Text: `Custom Schedule Shift`
- Dialog (`Dialog` from `@/components/ui/dialog`):
  - Title: `Custom Schedule Shift - {employee.name}`
  - Description: `Configure a personalized work shift window for this employee (overrides company default).`
  - Inputs:
    - Base Shift selector (`Day Shift` / `Night Shift` or shifts list).
    - Custom Shift Start Time (`<Input type="time" ... />` or `TimePicker24h`).
    - Custom Shift End Time (`<Input type="time" ... />` or `TimePicker24h`).
  - Actions:
    - `Reset to Default`: Clears `shiftStartTime` and `shiftEndTime` (sets to empty or removes override).
    - `Save Schedule`: Updates `updateDocument('employees', employee.id, { shift: customBaseShift, shiftStartTime, shiftEndTime })`.
    - Toast notifications on success/error.

### 2. Verification
- Typecheck with `npx tsc --noEmit`.
- Run security scanning.
- Verify persistence in Firestore and seamless integration with `employeeShiftWindow`.
