# Night Shift Logic Fix Plan

## Problem Analysis
The current system likely uses the **Calendar Date** (today) as the key for attendance records.
- **Scenario**: Employee starts Night Shift at 20:00 on Jan 30. Record key: `2026-01-30`.
- **Issue**: Employee clocks out at 05:00 on Jan 31.
- **Current Logic**: System looks for record `2026-01-31`. Finds none. Creates NEW record (Clock In).
- **Desired Logic**: System logic must identify that 05:00 falls within the "Logical Day" of Jan 30 for Night Shift employees.

## Implementation Strategy

### 1. Logic Layer (`src/lib/time-utils.ts` & `src/lib/offline/handlers/attendance.ts`)
We need a robust `getShiftDate(timestamp, shiftType)` function.
- If `shiftType === 'Night Shift'` AND `time < Cutoff` (e.g., 12:00 PM), the **Logical Date** is Yesterday.
- If `shiftType === 'Day Shift'`, Logical Date is Today.

### 2. Clock-In/Out Handler Update
- **Clock In**: Always use Today's date (or shift start date).
- **Clock Out**:
    1. Check for Active Record on `Today`.
    2. IF not found AND (CurrentTime < 14:00), Check for Active Record on `Yesterday` (Night Shift).
    3. If found on Yesterday -> Clock Out that record.

### 3. UI Update (`Attendance Page`)
- The screenshot shows a split view: "Day Shift" columns and "Night Shift" columns.
- Ensure the table correctly maps the data.
- **Convention**: A row represents the "Shift Start Date".
  - Jan 30 Row:
    - Day Shift: 08:00 - 17:00 (Jan 30)
    - Night Shift: 20:00 (Jan 30) - 05:00 (Jan 31)

### 4. Code Changes

#### `src/lib/time-utils.ts` (NEW/UPDATE)
- `getLogicalDate(date: Date, shift?: 'Day' | 'Night'): string`

#### `src/lib/offline/handlers/attendance.ts` (Modified)
- `handleAttendance`: Use `getLogicalDate` to find the correct document ID.

#### `src/app/dashboard/(dashboard)/attendance/page.tsx` (Modified)
- Ensure table renders correctly based on the logical grouping.

## Verification
- **Test Case 1**: Clock In 22:00 (Day A) -> Wait -> 05:00 (Day B). Click "Clock Out". Should update Day A record.
- **Test Case 2**: Day Shift normal flow.
