
# Firestore Data Model: Semi-Monthly Payroll Periods

This document outlines the recommended Firestore data model for managing the company's specific semi-monthly payroll periods.

## 1. Collection & Document Structure

**Collection:** `payrollPeriods`

**Document ID:** Use the payout date in `YYYY-MM-DD` format (e.g., `2024-06-15`).

**Document Fields:**

```json
{
  "payoutDate": "Timestamp",
  "startDate": "Timestamp",
  "endDate": "Timestamp",
  "status": "upcoming" | "processing" | "completed" | "archived",
  "periodName": "String"
}
```

---

## 2. Design Rationale & Query Efficiency

This model is designed for query efficiency and scalability.

*   **Sortable Document IDs:** Using the payout date (`YYYY-MM-DD`) as the document ID is the most critical design choice. Firestore natively indexes document IDs, allowing for extremely fast lookups and inherent chronological sorting without needing a separate index. For example, fetching all periods for a given month is a simple prefix-based range query on the document ID.

*   **Efficient Current Period Lookups:** To find the payroll period that covers today's date, you can use a single, efficient query. This is the most common and important query for a payroll system.

    *Query to find the current active period (requires a composite index):*
    ```javascript
    // (Requires a composite index on startDate and endDate)
    const today = new Date();
    const q = query(collection(db, "payrollPeriods"),
      where("startDate", "<=", today),
      where("endDate", ">=", today),
      limit(1)
    );
    ```
    This precisely identifies which cutoff period an employee's timesheet falls into, which is essential for calculating hours, overtime, and deductions correctly.

*   **Status-Based Queries:** The `status` field allows for clear workflow management. You can easily query for all periods that are `upcoming` to prepare for the next payroll run, or all `completed` periods for historical reporting.

*   **Denormalized Dates:** Storing explicit `startDate` and `endDate` timestamps avoids complex and error-prone date calculations on the client side. This makes the application logic simpler and queries more direct and performant.

---

## 3. Sample Document

This is a sample JSON representation for the payroll to be processed on **June 15, 2024**.

**Document ID:** `2024-06-15`

**Content:**
```json
{
  "payoutDate": {
    "_seconds": 1718409600,
    "_nanoseconds": 0
  },
  "startDate": {
    "_seconds": 1716681600,
    "_nanoseconds": 0
  },
  "endDate": {
    "_seconds": 1718063999,
    "_nanoseconds": 0
  },
  "status": "completed",
  "periodName": "June 1st Half Payroll (2024)"
}
```
*Note: The timestamps above represent the following dates in UTC:*
-   `payoutDate`: June 15, 2024, 00:00:00 UTC
-   `startDate`: May 26, 2024, 00:00:00 UTC
-   `endDate`: June 10, 2024, 23:59:59 UTC
