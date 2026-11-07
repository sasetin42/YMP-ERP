/**
 * Centralized Role-Based Dashboard Routing
 * Resolves the appropriate landing page for an authenticated user based on their
 * role, permissions, and initial password change requirement.
 */

export interface RoleRoutingInput {
  roleId?: string;
  role?: string;
  mustChangePassword?: boolean;
  permissions?: string[] | Set<string>;
}

export function getRoleLandingRoute(
  user?: { roleId?: string; role?: string; mustChangePassword?: boolean },
  roleDoc?: { id?: string; name?: string; permissions?: string[] }
): string {
  // 1. Mandatory password change gate: always send to employee workspace
  if (user?.mustChangePassword) {
    return '/dashboard/employee-page';
  }

  const roleIdentifier = (roleDoc?.id || user?.roleId || '').trim().toLowerCase();
  const roleName = (roleDoc?.name || user?.role || '').trim().toLowerCase();

  const permissions = new Set<string>([
    ...(roleDoc?.permissions || []),
  ]);

  // 2. Explicit Role Template / Identity Matching
  // Employee / Self-Service role
  if (
    roleIdentifier === 'employee' ||
    roleIdentifier.includes('staff') ||
    roleName.includes('employee') ||
    roleName.includes('operator')
  ) {
    return '/dashboard/employee-page';
  }

  // HR Manager / HR Officer
  if (
    roleIdentifier === 'hr-manager' ||
    roleIdentifier.includes('hr') ||
    roleName.includes('hr manager') ||
    roleName.includes('human resource')
  ) {
    return '/dashboard/employees';
  }

  // Supervisor / Team Lead
  if (
    roleIdentifier === 'supervisor' ||
    roleIdentifier.includes('supervisor') ||
    roleName.includes('supervisor') ||
    roleName.includes('team lead')
  ) {
    return '/dashboard/attendance';
  }

  // Accounting & Finance
  if (
    roleIdentifier === 'accounting' ||
    roleIdentifier === 'accountant' ||
    roleIdentifier.includes('finance') ||
    roleName.includes('accountant') ||
    roleName.includes('accounting') ||
    roleName.includes('finance')
  ) {
    return '/dashboard/accounting/chart-of-accounts';
  }

  // Inventory Specialist / Warehouse
  if (
    roleIdentifier === 'inventory' ||
    roleIdentifier.includes('warehouse') ||
    roleName.includes('inventory') ||
    roleName.includes('warehouse') ||
    roleName.includes('stock')
  ) {
    return '/dashboard/inventory/products';
  }

  // Sales Specialist / CRM
  if (
    roleIdentifier === 'sales' ||
    roleName.includes('sales') ||
    roleName.includes('crm')
  ) {
    return '/dashboard/sales/orders';
  }

  // Procurement / Purchasing
  if (
    roleIdentifier === 'procurement' ||
    roleIdentifier === 'purchasing' ||
    roleName.includes('procurement') ||
    roleName.includes('purchasing') ||
    roleName.includes('buyer')
  ) {
    return '/dashboard/purchases/orders';
  }

  // Manufacturing / Production
  if (
    roleIdentifier === 'manufacturing' ||
    roleIdentifier === 'production' ||
    roleName.includes('manufacturing') ||
    roleName.includes('production')
  ) {
    return '/dashboard/manufacturing/production';
  }

  // Administrator / Super Admin
  if (
    roleIdentifier === 'administrator' ||
    roleIdentifier === 'admin' ||
    roleName.includes('admin') ||
    roleName.includes('executive') ||
    roleName.includes('owner')
  ) {
    return '/dashboard';
  }

  // 3. Permission-based Fallback Resolution
  // Main executive dashboard permission
  if (permissions.has('dashboard:main:read')) {
    return '/dashboard';
  }

  // HR permissions
  if (permissions.has('employees:read') || permissions.has('payroll:read')) {
    return '/dashboard/employees';
  }

  // Attendance permissions
  if (permissions.has('attendance:read:all')) {
    return '/dashboard/attendance';
  }

  // Accounting permissions
  if (permissions.has('accounting:read') || permissions.has('accounting:coa:read')) {
    return '/dashboard/accounting/chart-of-accounts';
  }

  // Inventory permissions
  if (permissions.has('inventory:read')) {
    return '/dashboard/inventory/products';
  }

  // Sales permissions
  if (permissions.has('sales:orders:read') || permissions.has('sales:customers:read')) {
    return '/dashboard/sales/orders';
  }

  // Procurement permissions
  if (permissions.has('procurement:orders:read') || permissions.has('procurement:suppliers:read')) {
    return '/dashboard/purchases/orders';
  }

  // Self-service fallback (for any personal or default account)
  return '/dashboard/employee-page';
}
