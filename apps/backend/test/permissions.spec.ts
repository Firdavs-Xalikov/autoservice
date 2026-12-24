import { PERMISSIONS, ROLE_PERMISSIONS } from '../src/common/permissions';

describe('RBAC permission matrix', () => {
  it('every role has a defined permission set', () => {
    for (const role of ['SUPER_ADMIN', 'OWNER', 'MANAGER', 'ACCOUNTANT', 'CASHIER', 'MECHANIC', 'WAREHOUSE_MANAGER']) {
      expect(ROLE_PERMISSIONS[role]).toBeDefined();
      expect(Array.isArray(ROLE_PERMISSIONS[role])).toBe(true);
    }
  });

  it('SUPER_ADMIN has wildcard', () => {
    expect(ROLE_PERMISSIONS.SUPER_ADMIN).toContain('*');
  });

  it('cashier cannot access finance write or delete products', () => {
    const perms = ROLE_PERMISSIONS.CASHIER;
    expect(perms).not.toContain(PERMISSIONS.FINANCE_WRITE);
    expect(perms).not.toContain(PERMISSIONS.PRODUCTS_WRITE);
    expect(perms).not.toContain(PERMISSIONS.SALES_REFUND);
    expect(perms).not.toContain(PERMISSIONS.USERS_WRITE);
    expect(perms).toContain(PERMISSIONS.SALES_CREATE);
  });

  it('mechanic cannot create sales or view finance', () => {
    const perms = ROLE_PERMISSIONS.MECHANIC;
    expect(perms).not.toContain(PERMISSIONS.SALES_CREATE);
    expect(perms).not.toContain(PERMISSIONS.FINANCE_READ);
    expect(perms).toContain(PERMISSIONS.REPAIRS_WRITE);
  });

  it('warehouse manager cannot refund sales or manage users', () => {
    const perms = ROLE_PERMISSIONS.WAREHOUSE_MANAGER;
    expect(perms).not.toContain(PERMISSIONS.SALES_REFUND);
    expect(perms).not.toContain(PERMISSIONS.USERS_WRITE);
    expect(perms).toContain(PERMISSIONS.INVENTORY_ADJUST);
  });

  it('accountant cannot change repair status or create sales', () => {
    const perms = ROLE_PERMISSIONS.ACCOUNTANT;
    expect(perms).not.toContain(PERMISSIONS.REPAIRS_STATUS);
    expect(perms).not.toContain(PERMISSIONS.SALES_CREATE);
    expect(perms).toContain(PERMISSIONS.FINANCE_WRITE);
  });
});
