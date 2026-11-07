import { describe, it, expect } from 'vitest';
import { getRoleLandingRoute } from '../role-routing';

describe('getRoleLandingRoute', () => {
  it('redirects to /dashboard/employee-page if mustChangePassword is true', () => {
    const route = getRoleLandingRoute(
      { roleId: 'administrator', mustChangePassword: true },
      { id: 'administrator', name: 'Administrator', permissions: ['dashboard:main:read'] }
    );
    expect(route).toBe('/dashboard/employee-page');
  });

  it('routes employee role to /dashboard/employee-page', () => {
    const route = getRoleLandingRoute(
      { roleId: 'employee', role: 'Employee' },
      { id: 'employee', name: 'Employee', permissions: ['dashboard:personal:read'] }
    );
    expect(route).toBe('/dashboard/employee-page');
  });

  it('routes hr-manager role to /dashboard/employees', () => {
    const route = getRoleLandingRoute(
      { roleId: 'hr-manager', role: 'HR Manager' },
      { id: 'hr-manager', name: 'HR Manager', permissions: ['employees:read', 'payroll:read'] }
    );
    expect(route).toBe('/dashboard/employees');
  });

  it('routes supervisor role to /dashboard/attendance', () => {
    const route = getRoleLandingRoute(
      { roleId: 'supervisor', role: 'Supervisor' },
      { id: 'supervisor', name: 'Supervisor', permissions: ['attendance:read:all'] }
    );
    expect(route).toBe('/dashboard/attendance');
  });

  it('routes accountant / accounting role to /dashboard/accounting/chart-of-accounts', () => {
    const route = getRoleLandingRoute(
      { roleId: 'accounting', role: 'Accountant' },
      { id: 'accounting', name: 'Accounting Officer', permissions: ['accounting:read'] }
    );
    expect(route).toBe('/dashboard/accounting/chart-of-accounts');
  });

  it('routes inventory role to /dashboard/inventory/products', () => {
    const route = getRoleLandingRoute(
      { roleId: 'inventory', role: 'Warehouse Custodian' },
      { id: 'inventory', name: 'Inventory Specialist', permissions: ['inventory:read'] }
    );
    expect(route).toBe('/dashboard/inventory/products');
  });

  it('routes sales role to /dashboard/sales/orders', () => {
    const route = getRoleLandingRoute(
      { roleId: 'sales', role: 'Sales Executive' },
      { id: 'sales', name: 'Sales', permissions: ['sales:orders:read'] }
    );
    expect(route).toBe('/dashboard/sales/orders');
  });

  it('routes procurement role to /dashboard/purchases/orders', () => {
    const route = getRoleLandingRoute(
      { roleId: 'procurement', role: 'Purchasing Officer' },
      { id: 'procurement', name: 'Procurement', permissions: ['procurement:orders:read'] }
    );
    expect(route).toBe('/dashboard/purchases/orders');
  });

  it('routes administrator to /dashboard', () => {
    const route = getRoleLandingRoute(
      { roleId: 'administrator', role: 'Super Admin' },
      { id: 'administrator', name: 'Administrator', permissions: ['dashboard:main:read'] }
    );
    expect(route).toBe('/dashboard');
  });

  it('falls back to /dashboard/employee-page for unrecognized accounts without main dashboard permission', () => {
    const route = getRoleLandingRoute(
      { roleId: 'custom-role-123' },
      { id: 'custom-role-123', name: 'Custom User', permissions: ['profile:read:self'] }
    );
    expect(route).toBe('/dashboard/employee-page');
  });
});
