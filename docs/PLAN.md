# Implementation Plan: Alphalist Placement & Button Size Optimization

## Overview
Based on user request and confirmation:
1. **Move Alphalist Status**: Relocate the Alphalist status badge from having its own dedicated column to being neatly stacked directly underneath the employee's `Status` badge inside the Status table cell.
2. **Remove Alphalist Column Header**: Remove the redundant `<TableHead>` for Alphalist so the table headers stay aligned with data columns.
3. **Decrease Button Sizes**:
   - Top action buttons: Decrease size of `Alphalist Report` and `Add Employee` buttons to compact size (`h-8 px-3 text-xs`).
   - Work Shift dropdown triggers: Compact size (`h-6 px-2 text-[10px] min-w-[96px]`).
   - Filter / Bulk Change buttons: Harmonize sizes to compact styles where applicable.

## Affected File
- `src/app/dashboard/(dashboard)/employees/page.tsx`
