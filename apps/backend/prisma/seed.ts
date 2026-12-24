import { PrismaClient, RoleName, PaymentMethod, RepairStatus } from '@prisma/client';
import * as argon2 from 'argon2';
import { ROLE_PERMISSIONS } from '../src/common/permissions';

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding database...');

  // ── Roles ────────────────────────────────────────────────
  const roleMap = new Map<RoleName, string>();
  for (const name of Object.values(RoleName)) {
    const role = await prisma.role.upsert({
      where: { name },
      update: { permissions: ROLE_PERMISSIONS[name] ?? [] },
      create: { name, permissions: ROLE_PERMISSIONS[name] ?? [] },
    });
    roleMap.set(name, role.id);
  }

  // ── Users ────────────────────────────────────────────────
  const hash = (p: string) => argon2.hash(p);
  const usersData = [
    { email: 'admin@autoservice.uz', password: 'Admin123!', firstName: 'Super', lastName: 'Admin', role: RoleName.SUPER_ADMIN, phone: '+998901000001' },
    { email: 'owner@autoservice.uz', password: 'Owner123!', firstName: 'Jasur', lastName: 'Karimov', role: RoleName.OWNER, phone: '+998901000002' },
    { email: 'manager@autoservice.uz', password: 'Manager123!', firstName: 'Sardor', lastName: 'Toshmatov', role: RoleName.MANAGER, phone: '+998901000003' },
    { email: 'accountant@autoservice.uz', password: 'Account123!', firstName: 'Nilufar', lastName: 'Yusupova', role: RoleName.ACCOUNTANT, phone: '+998901000004' },
    { email: 'cashier@autoservice.uz', password: 'Cashier123!', firstName: 'Madina', lastName: 'Rahimova', role: RoleName.CASHIER, phone: '+998901000005' },
    { email: 'mechanic@autoservice.uz', password: 'Mechanic123!', firstName: 'Bekzod', lastName: 'Aliyev', role: RoleName.MECHANIC, phone: '+998901000006' },
    { email: 'warehouse@autoservice.uz', password: 'Warehouse123!', firstName: 'Otabek', lastName: 'Saidov', role: RoleName.WAREHOUSE_MANAGER, phone: '+998901000007' },
  ];

  const userIds: Record<string, string> = {};
  for (const u of usersData) {
    const user = await prisma.user.upsert({
      where: { email: u.email },
      update: { roleId: roleMap.get(u.role)! },
      create: {
        email: u.email,
        passwordHash: await hash(u.password),
        firstName: u.firstName,
        lastName: u.lastName,
        phone: u.phone,
        roleId: roleMap.get(u.role)!,
      },
    });
    userIds[u.email] = user.id;

    // Employee profiles for staff roles
    if (u.role !== RoleName.SUPER_ADMIN) {
      await prisma.employee.upsert({
        where: { userId: user.id },
        update: {},
        create: {
          userId: user.id,
          position: u.role.toLowerCase().replace('_', ' '),
          hireDate: new Date('2024-01-15'),
          salary: u.role === RoleName.MECHANIC ? 5000000 : 4000000,
        },
      });
    }
  }

  // ── Expense categories ───────────────────────────────────
  const expCats = ['Rent', 'Utilities', 'Salaries', 'Parts Purchase', 'Marketing', 'Other'];
  for (const name of expCats) {
    await prisma.expenseCategory.upsert({ where: { name }, update: {}, create: { name } });
  }

  // ── Categories ───────────────────────────────────────────
  const catNames = ['Engine Parts', 'Brakes', 'Suspension', 'Electrical', 'Filters & Oils', 'Body Parts', 'Tires & Wheels', 'Transmission', 'Tools & Equipment'];
  const catIds: Record<string, string> = {};
  for (const name of catNames) {
    const c = await prisma.category.upsert({ where: { name }, update: {}, create: { name } });
    catIds[name] = c.id;
  }

  // ── Suppliers ────────────────────────────────────────────
  const suppliers = [
    { name: 'UzAutoParts LLC', phone: '+998711234567', email: 'sales@uzautoparts.uz' },
    { name: 'Tashkent Auto Import', phone: '+998712345678', email: 'info@tashauto.uz' },
    { name: 'Silk Road Parts', phone: '+998933456789' },
  ];
  const supplierIds: string[] = [];
  for (const s of suppliers) {
    const existing = await prisma.supplier.findFirst({ where: { name: s.name } });
    const sup = existing ?? (await prisma.supplier.create({ data: s }));
    supplierIds.push(sup.id);
  }

  // ── Products ─────────────────────────────────────────────
  const products = [
    // Engine Parts
    { sku: 'ENG-001', name: 'Engine Oil 5W-30 (4L)', cat: 'Filters & Oils', price: 120000, cost: 85000, stock: 40, min: 10 },
    { sku: 'ENG-002', name: 'Oil Filter', cat: 'Filters & Oils', price: 25000, cost: 15000, stock: 60, min: 15 },
    { sku: 'ENG-003', name: 'Air Filter', cat: 'Filters & Oils', price: 45000, cost: 28000, stock: 35, min: 10 },
    { sku: 'ENG-004', name: 'Spark Plug (set of 4)', cat: 'Engine Parts', price: 80000, cost: 55000, stock: 25, min: 8 },
    { sku: 'ENG-005', name: 'Timing Belt Kit', cat: 'Engine Parts', price: 350000, cost: 240000, stock: 12, min: 4 },
    { sku: 'ENG-006', name: 'Water Pump', cat: 'Engine Parts', price: 280000, cost: 190000, stock: 8, min: 3 },
    { sku: 'ENG-007', name: 'Radiator', cat: 'Engine Parts', price: 650000, cost: 450000, stock: 6, min: 2 },
    { sku: 'ENG-008', name: 'Thermostat', cat: 'Engine Parts', price: 55000, cost: 35000, stock: 20, min: 6 },
    // Brakes
    { sku: 'BRK-001', name: 'Brake Pads Front (set)', cat: 'Brakes', price: 180000, cost: 120000, stock: 30, min: 8 },
    { sku: 'BRK-002', name: 'Brake Pads Rear (set)', cat: 'Brakes', price: 150000, cost: 95000, stock: 28, min: 8 },
    { sku: 'BRK-003', name: 'Brake Disc Front', cat: 'Brakes', price: 220000, cost: 150000, stock: 15, min: 5 },
    { sku: 'BRK-004', name: 'Brake Fluid DOT4 (1L)', cat: 'Brakes', price: 35000, cost: 22000, stock: 25, min: 8 },
    { sku: 'BRK-005', name: 'Brake Caliper Repair Kit', cat: 'Brakes', price: 95000, cost: 60000, stock: 10, min: 4 },
    // Suspension
    { sku: 'SUS-001', name: 'Shock Absorber Front', cat: 'Suspension', price: 320000, cost: 210000, stock: 14, min: 4 },
    { sku: 'SUS-002', name: 'Shock Absorber Rear', cat: 'Suspension', price: 280000, cost: 180000, stock: 14, min: 4 },
    { sku: 'SUS-003', name: 'Control Arm Bush Kit', cat: 'Suspension', price: 45000, cost: 28000, stock: 20, min: 6 },
    { sku: 'SUS-004', name: 'Strut Mount', cat: 'Suspension', price: 60000, cost: 38000, stock: 18, min: 5 },
    { sku: 'SUS-005', name: 'Ball Joint', cat: 'Suspension', price: 55000, cost: 34000, stock: 22, min: 6 },
    // Electrical
    { sku: 'ELC-001', name: 'Car Battery 60Ah', cat: 'Electrical', price: 850000, cost: 620000, stock: 10, min: 3 },
    { sku: 'ELC-002', name: 'Alternator', cat: 'Electrical', price: 1200000, cost: 850000, stock: 5, min: 2 },
    { sku: 'ELC-003', name: 'Starter Motor', cat: 'Electrical', price: 950000, cost: 680000, stock: 6, min: 2 },
    { sku: 'ELC-004', name: 'Headlight Bulb H7', cat: 'Electrical', price: 30000, cost: 18000, stock: 50, min: 15 },
    { sku: 'ELC-005', name: 'Oxygen Sensor', cat: 'Electrical', price: 180000, cost: 120000, stock: 12, min: 4 },
    // Tires
    { sku: 'TIR-001', name: 'Tire 195/65 R15', cat: 'Tires & Wheels', price: 950000, cost: 720000, stock: 16, min: 4 },
    { sku: 'TIR-002', name: 'Tire 205/55 R16', cat: 'Tires & Wheels', price: 1150000, cost: 880000, stock: 12, min: 4 },
    { sku: 'TIR-003', name: 'Wheel Rim 15" Steel', cat: 'Tires & Wheels', price: 350000, cost: 250000, stock: 8, min: 3 },
    // Transmission
    { sku: 'TRN-001', name: 'Clutch Kit', cat: 'Transmission', price: 780000, cost: 550000, stock: 4, min: 2 },
    { sku: 'TRN-002', name: 'CV Joint Kit', cat: 'Transmission', price: 220000, cost: 145000, stock: 10, min: 3 },
    { sku: 'TRN-003', name: 'Gearbox Oil 1L', cat: 'Transmission', price: 55000, cost: 35000, stock: 20, min: 6 },
    // Body
    { sku: 'BOD-001', name: 'Windshield Wiper Blade', cat: 'Body Parts', price: 25000, cost: 15000, stock: 45, min: 12 },
    { sku: 'BOD-002', name: 'Side Mirror (L)', cat: 'Body Parts', price: 150000, cost: 95000, stock: 8, min: 3 },
    { sku: 'BOD-003', name: 'Door Handle', cat: 'Body Parts', price: 35000, cost: 22000, stock: 16, min: 5 },
    // Tools
    { sku: 'TLS-001', name: 'Diagnostic Scanner', cat: 'Tools & Equipment', price: 2500000, cost: 1900000, stock: 3, min: 1 },
    { sku: 'TLS-002', name: 'Jack 3T', cat: 'Tools & Equipment', price: 450000, cost: 320000, stock: 5, min: 2 },
    { sku: 'TLS-003', name: 'Torque Wrench', cat: 'Tools & Equipment', price: 280000, cost: 195000, stock: 4, min: 2 },
  ];

  const productIds: Record<string, string> = {};
  for (const p of products) {
    const existing = await prisma.product.findUnique({ where: { sku: p.sku } });
    const prod = existing ?? (await prisma.product.create({
      data: {
        sku: p.sku,
        barcode: `8600000${String(products.indexOf(p) + 1).padStart(6, '0')}`,
        name: p.name,
        categoryId: catIds[p.cat],
        supplierId: supplierIds[products.indexOf(p) % supplierIds.length],
        purchasePrice: p.cost,
        salePrice: p.price,
        stockQty: p.stock,
        minStockQty: p.min,
      },
    }));
    productIds[p.sku] = prod.id;
    if (!existing) {
      await prisma.inventoryMovement.create({
        data: { productId: prod.id, type: 'RESTOCK', qty: p.stock, note: 'Seed stock', refType: 'SEED' },
      });
    }
  }

  // ── Customers & vehicles ─────────────────────────────────
  const customersData = [
    { firstName: 'Anvar', lastName: 'Ismoilov', phone: '+998901112233', vehicles: [{ brand: 'Chevrolet', model: 'Cobalt', year: 2019, plateNumber: '01A123BC', vin: 'XUFEZ52BCKA123456', mileage: 85000 }] },
    { firstName: 'Gulnoza', lastName: 'Saidova', phone: '+998902223344', vehicles: [{ brand: 'Chevrolet', model: 'Lacetti', year: 2018, plateNumber: '01B456DE', vin: 'XUFEZ32B0JA234567', mileage: 92000 }] },
    { firstName: 'Rustam', lastName: 'Nazarov', phone: '+998903334455', vehicles: [{ brand: 'Hyundai', model: 'Accent', year: 2020, plateNumber: '02C789FG', vin: 'KMHDN45DBLU345678', mileage: 64000 }] },
    { firstName: 'Dilnoza', lastName: 'Khamidova', phone: '+998904445566', vehicles: [{ brand: 'Kia', model: 'Rio', year: 2021, plateNumber: '03D012HI', vin: 'U5YDL242MBR456789', mileage: 41000 }] },
    { firstName: 'Sardor', lastName: 'Yusupov', phone: '+998905556677', vehicles: [{ brand: 'Toyota', model: 'Camry', year: 2017, plateNumber: '05E345JK', vin: '4T1BF1FK8HU567890', mileage: 128000 }] },
    { firstName: 'Malika', lastName: 'Tursunova', phone: '+998906667788', vehicles: [{ brand: 'Chevrolet', model: 'Tracker', year: 2022, plateNumber: '06F678LM', vin: '3GCPKSEC2NG678901', mileage: 28000 }] },
  ];

  const customerIds: string[] = [];
  const vehicleIds: string[] = [];
  for (const c of customersData) {
    const customer = await prisma.customer.upsert({
      where: { phone: c.phone },
      update: {},
      create: { firstName: c.firstName, lastName: c.lastName, phone: c.phone, notes: 'Regular customer' },
    });
    customerIds.push(customer.id);
    for (const v of c.vehicles) {
      const existing = await prisma.vehicle.findUnique({ where: { plateNumber: v.plateNumber } });
      const vehicle = existing ?? (await prisma.vehicle.create({
        data: { ...v, customerId: customer.id, fuelType: 'Petrol' },
      }));
      vehicleIds.push(vehicle.id);
    }
  }

  // ── Sample sales (last 11 days) ───────────────────────────
  const cashierId = userIds['cashier@autoservice.uz'];
  console.log('Creating demo sales...');
  const { Prisma } = await import('@prisma/client');
  for (let d = 10; d >= 0; d--) {
    const dayStart = new Date(); dayStart.setDate(dayStart.getDate() - d); dayStart.setHours(9, 0, 0, 0);
    const salesToday = 2 + (d % 3);
    for (let i = 0; i < salesToday; i++) {
      const dayKey = dayStart.toISOString().slice(0, 10);
      const note = `seed-${dayKey}-${i}`;
      const exists = await prisma.sale.findFirst({ where: { note } });
      if (exists) continue;

      const chosen = [...products].sort(() => Math.random() - 0.5).slice(0, 1 + (i % 3));
      const cust = customerIds[i % customerIds.length];
      const itemsData: any[] = [];
      let subtotal = new Prisma.Decimal(0);
      for (const p of chosen) {
        const prod = await prisma.product.findUnique({ where: { id: productIds[p.sku] } });
        if (!prod) continue;
        const qty = 1 + (i % 2);
        const lineTotal = prod.salePrice.times(qty);
        subtotal = subtotal.plus(lineTotal);
        itemsData.push({ productId: prod.id, name: prod.name, sku: prod.sku, qty, unitPrice: prod.salePrice, total: lineTotal });
      }
      if (!itemsData.length) continue;

      await prisma.$transaction(async (tx) => {
        // decrement stock
        for (const it of itemsData) {
          const res = await tx.product.updateMany({
            where: { id: it.productId, stockQty: { gte: it.qty } },
            data: { stockQty: { decrement: it.qty } },
          });
          if (res.count === 0) throw new Error('stock');
          await tx.inventoryMovement.create({
            data: { productId: it.productId, type: 'SALE', qty: -it.qty, refType: 'SEED', userId: cashierId },
          });
        }
        const discount = subtotal.times(0.05).toDecimalPlaces(2); // 5% discount
        const total = subtotal.minus(discount);
        const paid = total;
        await tx.sale.create({
          data: {
            number: `S-${dayKey.replace(/-/g, '')}-${String(i + 1).padStart(4, '0')}`,
            customerId: cust,
            userId: cashierId,
            subtotal, discount, total, paidAmount: paid, debtAmount: 0,
            paymentMethod: i % 4 === 0 ? 'CARD' : 'CASH',
            note,
            items: { create: itemsData },
            payments: { create: { amount: total, method: i % 4 === 0 ? 'CARD' : 'CASH', userId: cashierId } },
            createdAt: new Date(dayStart.getTime() + i * 3600_000),
          },
        });
      }, { timeout: 120000 }).catch(() => {});
    }
  }

  // ── Sample repair orders ─────────────────────────────────
  const managerId = userIds['manager@autoservice.uz'];
  const mechanicId = userIds['mechanic@autoservice.uz'];
  const repairData = [
    { cust: 0, veh: 0, desc: 'Engine overheating — thermostat replacement', status: RepairStatus.DELIVERED, services: [['Thermostat replacement', 150000]], parts: ['ENG-008', 'ENG-001'] },
    { cust: 1, veh: 1, desc: 'Brake noise when stopping', status: RepairStatus.COMPLETED, services: [['Brake inspection', 50000]], parts: ['BRK-001'] },
    { cust: 2, veh: 2, desc: 'AC not cooling', status: RepairStatus.IN_PROGRESS, services: [['AC diagnostics', 100000], ['AC recharge', 200000]], parts: [] },
    { cust: 3, veh: 3, desc: 'Suspension knocking over bumps', status: RepairStatus.PENDING, services: [], parts: [] },
    { cust: 4, veh: 4, desc: 'Timing belt replacement (150k km service)', status: RepairStatus.WAITING_FOR_PARTS, services: [['Timing belt replacement', 400000]], parts: ['ENG-005'] },
    { cust: 5, veh: 5, desc: 'Battery drain issue', status: RepairStatus.DIAGNOSTICS, services: [['Electrical diagnostics', 80000]], parts: [] },
  ];

  for (let i = 0; i < repairData.length; i++) {
    const r = repairData[i];
    const note = `seed-repair-${i}`;
    const exists = await prisma.repairOrder.findFirst({ where: { internalNotes: note } });
    if (exists) continue;

    await prisma.$transaction(async (tx) => {
      const order = await tx.repairOrder.create({
        data: {
          number: `R-2026${String(i + 1).padStart(3, '0')}`,
          customerId: customerIds[r.cust],
          vehicleId: vehicleIds[r.veh],
          description: r.desc,
          status: r.status,
          mechanicId: r.status === 'PENDING' || r.status === 'DIAGNOSTICS' ? null : mechanicId,
          createdById: managerId,
          internalNotes: note,
          expectedDate: new Date(Date.now() + (i + 2) * 86400_000),
          startedAt: ['IN_PROGRESS', 'WAITING_FOR_PARTS', 'COMPLETED', 'DELIVERED'].includes(r.status) ? new Date(Date.now() - 86400_000) : null,
          completedAt: ['COMPLETED', 'DELIVERED'].includes(r.status) ? new Date() : null,
          deliveredAt: r.status === 'DELIVERED' ? new Date() : null,
        },
      });
      for (const [name, price] of r.services as [string, number][]) {
        await tx.repairService.create({ data: { orderId: order.id, name: String(name), price, qty: 1 } });
      }
      for (const sku of r.parts) {
        const prod = await tx.product.findUnique({ where: { id: productIds[sku] } });
        if (!prod) continue;
        const res = await tx.product.updateMany({
          where: { id: prod.id, stockQty: { gte: 1 } },
          data: { stockQty: { decrement: 1 } },
        });
        if (res.count === 0) continue;
        await tx.repairPart.create({
          data: { orderId: order.id, productId: prod.id, qty: 1, unitPrice: prod.salePrice, total: prod.salePrice },
        });
        await tx.inventoryMovement.create({
          data: { productId: prod.id, type: 'REPAIR_USE', qty: -1, refType: 'REPAIR_ORDER', refId: order.id, userId: mechanicId },
        });
      }
      // recalc totals
      const services = await tx.repairService.findMany({ where: { orderId: order.id } });
      const parts = await tx.repairPart.findMany({ where: { orderId: order.id } });
      const labor = services.reduce((a, s) => a.plus(s.price.times(s.qty)), new Prisma.Decimal(0));
      const partsCost = parts.reduce((a, p) => a.plus(p.total), new Prisma.Decimal(0));
      const total = labor.plus(partsCost);
      const paid = r.status === 'DELIVERED' ? total : new Prisma.Decimal(0);
      await tx.repairOrder.update({
        where: { id: order.id },
        data: { laborCost: labor, partsCost, totalCost: total, paidAmount: paid },
      });
      if (paid.gt(0)) {
        await tx.payment.create({
          data: { repairOrderId: order.id, customerId: order.customerId, amount: paid, method: PaymentMethod.CASH, userId: cashierId },
        });
      } else if (['COMPLETED', 'DELIVERED'].includes(r.status)) {
        await tx.debt.create({
          data: { customerId: order.customerId, repairOrderId: order.id, description: `Repair ${order.number}`, amount: total, status: 'OPEN' },
        });
      }
    }, { timeout: 120000 });
  }

  // ── Sample expenses ──────────────────────────────────────
  const expData = [
    { type: 'RENT' as const, amount: 3000000, desc: 'Monthly rent' },
    { type: 'UTILITIES' as const, amount: 450000, desc: 'Electricity + water' },
    { type: 'GENERAL' as const, amount: 1200000, desc: 'Parts purchase — UzAutoParts' },
    { type: 'SALARY' as const, amount: 8500000, desc: 'Monthly salaries' },
    { type: 'OTHER' as const, amount: 200000, desc: 'Cleaning supplies' },
  ];
  for (let i = 0; i < expData.length; i++) {
    const e = expData[i];
    const exists = await prisma.expense.findFirst({ where: { description: e.desc } });
    if (exists) continue;
    await prisma.expense.create({
      data: {
        type: e.type,
        amount: e.amount,
        description: e.desc,
        expenseDate: new Date(Date.now() - i * 3 * 86400_000),
        userId: userIds['accountant@autoservice.uz'],
      },
    });
  }

  // ── Salaries ─────────────────────────────────────────────
  const now = new Date();
  const employees = await prisma.employee.findMany({ include: { user: true } });
  for (const emp of employees) {
    const exists = await prisma.salary.findFirst({
      where: { employeeId: emp.id, month: now.getMonth() + 1, year: now.getFullYear() },
    });
    if (exists || !emp.salary) continue;
    await prisma.salary.create({
      data: {
        employeeId: emp.id,
        month: now.getMonth() + 1,
        year: now.getFullYear(),
        amount: emp.salary,
        status: 'PENDING',
      },
    });
  }

  // ── Settings ─────────────────────────────────────────────
  await prisma.setting.upsert({
    where: { key: 'company_name' },
    update: {},
    create: { key: 'company_name', value: 'Auto Service Pro' },
  });
  await prisma.setting.upsert({
    where: { key: 'currency' },
    update: {},
    create: { key: 'currency', value: 'UZS' },
  });

  console.log('Seed complete.');
  console.log('Demo logins (password shown for local dev only):');
  for (const u of usersData) console.log(`  ${u.email} / ${u.password}  [${u.role}]`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
