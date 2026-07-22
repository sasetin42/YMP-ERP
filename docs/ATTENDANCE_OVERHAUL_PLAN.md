# Attendance System Overhaul Plan

## 1. Objective
Enhance the Attendance System to robustly handle Day/Night shifts, eliminate false "Clock-In" errors during night shift clock-outs, and restructure the UI to display "Previous Day" vs "Present Day" contexts.

## 2. Core Logic Enhancements

### A. Predefined Shift Schedules
Every employee will have a detected shift type (stored in profile or detected):
- **Day Shift**: 08:00 - 17:00 (Same Day)
- **Night Shift**: 20:00 - 05:00 (Crosses Midnight)

### B. "Logical Date" Implementation (The Fix)
The system will use a **Logical Date** to group logs, not just the Calendar Date.
- **Rule**: A shift belongs to the date it **STARTED**.
- **Night Shift Logic**:
    - If current time is 00:00 - 14:00 (2pm) AND employee is Night Shift:
        - **Logical Date** = Yesterday.
    - Else: **Logical Date** = Today.

### C. Strict Session Management
- **Status Flow**: `Not Started` -> `Running` -> `Completed` (Present) or `Absent`.
- **Logic**:
    - If status is `Running` -> Next Scan **MUST** be `Clock Out` (regardless of time/date).
    - If status is `Completed` / `Not Started` -> Next Scan is `Clock In`.
    - **Validation**: Prevent double clock-ins.

## 3. UI Restructuring (`src/app/dashboard/(dashboard)/attendance/page.tsx`)

### Columns Redesign
Old: "Day Shift" | "Night Shift"
New: **"Previous Day Attendance"** | **"Present Day Attendance"**

#### Column 1: "Previous Day Attendance (Auto-Detected)"
- Displays the record where `LogicalDate == Yesterday`.
- **Use Case**:
    - Showing a Night Shift employee who clocked in last night (Yesterday) and clocked out this morning.
    - Showing a Day Shift employee's record from yesterday? (Only if relevant, likely focused on the "Night Shift completion" context).

#### Column 2: "Present Day Attendance (Active Session)"
- Displays the record where `LogicalDate == Today`.
- **Use Case**:
    - Showing a Day Shift employee clocking in this morning.
    - Showing a Night Shift employee clocking in tonight.

## 4. Implementation Steps

### Phase 1: Logic Core (`src/lib/offline/handlers/attendance.ts`)
1. Implement `determineShiftState(employee, currentTime)`.
2. Implement `getLogicalDate(currentTime, shiftType)`.
3. Update `handleAttendance` to use strict session check:
   - Check `Present` record.
   - Check `Previous` record (if Night Shift).
   - Resolve "Action" (In vs Out).

### Phase 2: Database / Types
- Ensure `AttendanceRecord` supports the "Shift Type" field if not already present.

### Phase 3: UI Update
- Modify `AttendanceTable` to fetch/subscribe to TWO dates (Yesterday + Today).
- Render columns based on these two datasets.

## 5. Verification Plan
- **Scenario A (Night)**:
    1. Employee Clocks In at 22:00 (Day 1). -> Appears in "Present" (Day 1 View).
    2. Day 2 begins.
    3. Employee Clocks Out at 05:00 (Day 2). -> Appears in "Previous" (Day 2 View) as "Running -> Completed".
    4. System DOES NOT create new "Clock In".

- **Scenario B (Day)**:
    1. Clock In 08:00 (Day 1) -> "Present".
    2. Clock Out 17:00 (Day 1) -> "Present".
