# Night Shift Calculation Verification

## Requirement
Night Shift: 20:00 - 05:00 = 8 working hours

## Current Implementation

### Calculation Flow
1. **Clock In**: 20:00 (8 PM)
2. **Clock Out**: 05:00 (5 AM next day)
3. **Gross Duration**: 9 hours (540 minutes)
4. **Break Deduction**: 1 hour (60 minutes) - automatic for shifts > 6 hours
5. **Net Working Hours**: 8 hours (480 minutes) ✅

### Code Reference
File: `src/lib/attendance-logic.ts`

```typescript
// Line 14-21: Break calculation
export const calculateBreakHours = (clockInDate: Date, clockOutDate: Date): number => {
    const shiftDurationHours = differenceInMilliseconds(clockOutDate, clockInDate) / (1000 * 60 * 60);
    if (shiftDurationHours > 6) return 1; // 1 hour break for shifts > 6 hours
    return 0;
};

// Line 161-164: Net work calculation
const breakHours = calculateBreakHours(clockInDate, clockOutDate);
const breakMinutes = breakHours * 60; // 60 minutes
const grossWorkMinutes = differenceInMinutes(clockOutDate, clockInDate); // 540 minutes
const netWorkMinutes = Math.max(0, grossWorkMinutes - breakMinutes); // 480 minutes = 8 hours
```

## Status
✅ **CORRECT** - The system already calculates night shift 20:00-05:00 as 8 working hours.

## Example Calculation
- Employee clocks in at 20:00
- Employee clocks out at 05:00 (next day)
- System calculates: 9 hours gross - 1 hour break = **8 hours net work**
- Display shows: "8h" in Total Work column

## Notes
- Cross-midnight handling is automatic (line 157-159)
- Break is only deducted for shifts > 6 hours
- Overtime is calculated based on 8-hour standard (line 166-167)
