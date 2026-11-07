# Plan: Automatic Role-Based Landing Redirection After Login

## Context & Objective
Currently, when a user logs in via [src/app/login/page.tsx](file:///c:/Users/User/OneDrive/Desktop/SASE%20PROJECT/YAMASHITA%20PROJECT/YAMASHITA%20APP/src/app/login/page.tsx) or when an active session is revalidated by [src/hooks/useAuthSession.tsx](file:///c:/Users/User/OneDrive/Desktop/SASE%20PROJECT/YAMASHITA%20PROJECT/YAMASHITA%20APP/src/hooks/useAuthSession.tsx), users are routed generically:
- If `mustChangePassword === true`, they go to `/dashboard/employee-page`.
- Otherwise, they are routed to `/dashboard` (the executive operations overview).

However, ordinary employees, HR specialists, supervisors, and department users should automatically and directly land on their specific authorized dashboard/portal matching their assigned user role:
- **Employee (Self-Service)**: Lands directly on `/dashboard/employee-page` (their personal portal for attendance, leaves, payslips, and profile).
- **HR Manager**: Lands on `/dashboard/employees` (or HR overview `/dashboard/hrm/report`).
- **Supervisor**: Lands on `/dashboard/attendance`.
- **Inventory Specialist / Officer**: Lands on `/dashboard/inventory/products`.
- **Sales Specialist**: Lands on `/dashboard/sales/orders`.
- **Procurement Officer**: Lands on `/dashboard/purchases/orders`.
- **Accountant**: Lands on `/dashboard/accounting/chart-of-accounts`.
- **Administrator / Super Admin**: Lands on `/dashboard` (Executive overview & operations KPI).

---

## Architecture & Implementation Strategy

### 1. Role-to-Route Resolver Utility (`src/lib/role-routing.ts`)
Create a single source of truth for role dashboard routing that handles:
1. Specific role template IDs and role names (`administrator`, `hr-manager`, `supervisor`, `employee`, `accounting`, `inventory`, `sales`, etc.).
2. Fallback resolution based on user permissions:
   - If user has `dashboard:main:read`, route to `/dashboard`.
   - If user has `employees:read` or `payroll:read`, route to `/dashboard/employees`.
   - If user has `attendance:read:all`, route to `/dashboard/attendance`.
   - If user only has self-service permissions (`:self`), route to `/dashboard/employee-page`.
3. Handles password change requirement: `mustChangePassword` always takes priority to `/dashboard/employee-page`.

### 2. Update `useAuth.tsx` & `useAuthSession.tsx`
- In `useAuth.tsx` `login()` function:
  - Query user's role/permissions from Firestore.
  - Compute target route via `getRoleLandingRoute(userData, role)`.
  - Execute `router.push(targetRoute)` immediately.
- In `useAuthSession.tsx`:
  - When auto-redirecting from `/login` or `/` for an authenticated user, resolve their role and redirect directly to their role-specific dashboard instead of hardcoding `/dashboard`.

### 3. Dashboard Root Guard (`src/app/dashboard/layout.tsx` or `/dashboard/page.tsx`)
- If an employee who lacks `dashboard:main:read` tries to visit `/dashboard` directly via URL, automatically redirect them to `/dashboard/employee-page`.

---

## Agent Orchestration Plan
1. **`project-planner`**: Formulate plan and role mapping schema (Completed in docs/PLAN.md).
2. **`backend-specialist` & `frontend-specialist`**:
   - Implement `src/lib/role-routing.ts`.
   - Update `useAuth.tsx`, `useAuthSession.tsx`, and `/dashboard` guard.
3. **`test-engineer`**:
   - Add unit tests verifying route resolution for each role.
   - Run `npm run typecheck`, `npm test`, and `npm run build`.

---

## Verification Criteria
- [ ] Users logging in as Employee land directly on `/dashboard/employee-page`.
- [ ] Users logging in as HR Manager land directly on their HR workspace.
- [ ] Users logging in as Super Admin / Admin land on `/dashboard`.
- [ ] Direct navigation to `/dashboard` for self-service accounts redirects to `/dashboard/employee-page`.
- [ ] Unit tests pass and production build succeeds.
