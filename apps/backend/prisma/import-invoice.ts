/**
 * Import Wizzo spare parts catalog + historical invoice 000014969.
 * Idempotent: safe to run multiple times. Does NOT touch stock quantities
 * or post financial/inventory movements for the historical invoice.
 *
 * Run: DATABASE_URL=... npx ts-node prisma/import-invoice.ts
 */
import { PrismaClient, InvoiceStatus, InvoicePaymentStatus } from '@prisma/client';
import { dec, round2 } from '../src/common/utils/money';

const prisma = new PrismaClient();
const RATE = 12000; // UZS per USD (historical invoice rate)

interface Row {
  name: string; qty: number; priceUsd: number; priceUzs: number;
}

const PRODUCTS: Row[] = [
  { name: 'WIZZO GRANATA TASHQI MATIZ/TICO 96273570', qty: 30, priceUsd: 8, priceUzs: 96000 },
  { name: 'WIZZO GRANATA TASHQI COBALT 96639213 AT', qty: 19, priceUsd: 10, priceUzs: 120000 },
  { name: 'WIZZO GRANATA TASHQI NEXIA-3 96391551', qty: 30, priceUsd: 10, priceUzs: 120000 },
  { name: 'WIZZO GRANATA TASHQI SPARK 11D1839B', qty: 30, priceUsd: 9, priceUzs: 108000 },
  { name: 'WIZZO GRANATA TASHQI GENTRA 96273760ABS', qty: 30, priceUsd: 11, priceUzs: 132000 },
  { name: 'WIZZO GRANATA TASHQI COBALT 94760581 MT', qty: 30, priceUsd: 10, priceUzs: 120000 },
  { name: 'WIZZO GRANATA ICHKI NEXIA 96243576', qty: 10, priceUsd: 11, priceUzs: 132000 },
  { name: 'WIZZO GRANATA ICHKI COBALT 12K1236B MT', qty: 10, priceUsd: 11, priceUzs: 132000 },
  { name: 'WIZZO GRANATA ICHKI GENTRA/NEXIA R3 95332631 AT-LH', qty: 10, priceUsd: 13, priceUzs: 156000 },
  { name: 'WIZZO GRANATA ICHKI LACETTI 1.6 5B05A AT', qty: 10, priceUsd: 12, priceUzs: 144000 },
  { name: 'WIZZO POMPA DAMAS/LABO 94581872', qty: 20, priceUsd: 7, priceUzs: 84000 },
  { name: 'WIZZO POMPA MATIZ/TICO 96563958', qty: 20, priceUsd: 7, priceUzs: 84000 },
  { name: 'WIZZO POMPA NEXIA SOHC 96352648', qty: 10, priceUsd: 7, priceUzs: 84000 },
  { name: 'WIZZO Datchik xolostoy xod LACETTI 1.8 93744875', qty: 20, priceUsd: 3, priceUzs: 36000 },
  { name: 'SRR Datchik xolostoy xod NEXIA SOHC 17 05 9602 B ICV-52001', qty: 30, priceUsd: 3, priceUzs: 36000 },
  { name: 'WIZZO Datchik xolostoy xod MATIZ 93740918', qty: 20, priceUsd: 3, priceUzs: 36000 },
  { name: 'WIZZO Bobina COBALT 96983945', qty: 30, priceUsd: 7.5, priceUzs: 90000 },
  { name: 'WIZZO Bobina SPARK 1.25/GENTRA 96875090', qty: 20, priceUsd: 6.5, priceUzs: 78000 },
  { name: 'WIZZO Bobina EPICA 25181813', qty: 10, priceUsd: 7.5, priceUzs: 90000 },
  { name: 'WIZZO Benzonasos v sbore LACETTI 96495939', qty: 10, priceUsd: 21, priceUzs: 252000 },
  { name: 'WIZZO Korzina 3-1 nabor MATIZ BEST/SPARK DWK-060', qty: 5, priceUsd: 28, priceUzs: 336000 },
  { name: 'WIZZO Benzonasos v sbore CAPTIVA-1 20895923', qty: 2, priceUsd: 33, priceUzs: 396000 },
  { name: 'WIZZO MUNDSHTUK BOBINA MALIBU-2 TURBO 25202791', qty: 40, priceUsd: 0.75, priceUzs: 9000 },
  { name: 'WIZZO MUNDSHTUK BOBINA ORLANDO/CRUZE', qty: 20, priceUsd: 0.38, priceUzs: 4560 },
  { name: 'WIZZO VIJIMNOY COBALT 96890028', qty: 15, priceUsd: 15, priceUzs: 180000 },
  { name: 'WIZZO VIJIMNOY LACETTI 96286828', qty: 10, priceUsd: 15, priceUzs: 180000 },
  { name: 'WIZZO PODSHIPNIK ORQA SPARK/NEXIA R3 DT255237HLDB52', qty: 50, priceUsd: 4, priceUzs: 48000 },
  { name: 'WIZZO Radiator COBALT 95460094 AT', qty: 5, priceUsd: 31, priceUzs: 372000 },
  { name: 'WIZZO RULEVAYA KOLONKA V SBORE MATIZ prostoy 96316282', qty: 4, priceUsd: 27, priceUzs: 324000 },
];

// ── Classification helpers ──────────────────────────────────

function classify(name: string) {
  const n = name.toUpperCase();
  let type = 'OTHER';
  let typeRu = 'Прочие запчасти';
  let typeUz = 'Boshqa ehtiyot qismlar';
  if (n.includes('GRANATA')) { type = 'GRANATA'; typeRu = 'Фонарь Granata'; typeUz = 'Granata chirog\'i'; }
  else if (n.includes('POMPA')) { type = 'POMPA'; typeRu = 'Помпа'; typeUz = 'Nasos'; }
  else if (n.includes('DATCHIK') || n.includes('ДATCHIK')) { type = 'SENSOR'; typeRu = 'Датчик'; typeUz = 'Datchik'; }
  else if (n.includes('BOBINA')) { type = 'COIL'; typeRu = 'Катушка'; typeUz = 'Bobina'; }
  else if (n.includes('BENZONASOS')) { type = 'FUEL_PUMP'; typeRu = 'Топливный насос'; typeUz = 'Benzonasos'; }
  else if (n.includes('KORZINA')) { type = 'CLUTCH'; typeRu = 'Сцепление (комплект)'; typeUz = 'Mufta (to\'plam)'; }
  else if (n.includes('MUNDSHTUK')) { type = 'COIL_HOLDER'; typeRu = 'Катушка бобины'; typeUz = 'Bobina mundshtugi'; }
  else if (n.includes('VIJIMNOY') || n.includes('ВИЖИМНОЙ')) { type = 'BEARING'; typeRu = 'Подшипник'; typeUz = 'Podshipnik'; }
  else if (n.includes('PODSHIPNIK') || n.includes('ПОДШИПНИК')) { type = 'BEARING'; typeRu = 'Подшипник'; typeUz = 'Podshipnik'; }
  else if (n.includes('RADIATOR')) { type = 'RADIATOR'; typeRu = 'Радиатор'; typeUz = 'Radiator'; }
  else if (n.includes('RULEVAYA') || n.includes('РУЛЕВАЯ')) { type = 'STEERING'; typeRu = 'Рулевая колонка'; typeUz = 'Rul ustuni'; }

  // Brand
  const brand = n.startsWith('SRR') ? 'SRR' : n.startsWith('WIZZO') ? 'WIZO' : 'WIZZO';

  // Article: last token that looks like an article code
  const tokens = name.trim().split(/\s+/);
  const article = [...tokens].reverse().find((t) => /[0-9A-Z]{5,}/i.test(t) && /\d/.test(t)) ?? null;

  // Vehicle compatibility: known car names in the string
  const cars = ['MATIZ', 'TICO', 'NEXIA', 'SPARK', 'GENTRA', 'LACETTI', 'COBALT', 'EPICA', 'CAPTIVA', 'DAMAS', 'LANOS', 'VITZ', 'PRIUS', 'AQUA', 'RAV4', 'COROLLA', 'CAMRY', 'HILUX', 'FORTUNER', 'LAND', 'CRUISER', 'HIACE', 'KIA', 'MALIBU', 'ORLANDO', 'CRUZE', 'SPARK', 'NEXIA-3', 'BEST', 'SOHC'];
  const compat = [...new Set(cars.filter((c) => n.includes(c)))].join(', ') || null;

  // Product type RU/UZ names for product itself
  return { type, typeRu, typeUz, brand, article, compat };
}

async function ensureCategory(type: string, typeRu: string, typeUz: string) {
  const existing = await prisma.category.findFirst({ where: { name: type } });
  if (existing) {
    await prisma.category.update({
      where: { id: existing.id },
      data: { nameRu: typeRu, nameUz: typeUz },
    });
    return existing.id;
  }
  const cat = await prisma.category.create({
    data: { name: type, nameRu: typeRu, nameUz: typeUz },
  });
  return cat.id;
}

async function main() {
  console.log('Importing Wizzo products...');
  const productIds: string[] = [];
  let created = 0, updated = 0;

  for (let i = 0; i < PRODUCTS.length; i++) {
    const p = PRODUCTS[i];
    const info = classify(p.name);
    const categoryId = await ensureCategory(info.type, info.typeRu, info.typeUz);
    const sku = `WZ-${String(i + 1).padStart(3, '0')}`;
    const salePriceUzs = p.priceUzs;
    // purchasePrice = salePrice (no invented margin per requirements)
    const data = {
      sku,
      articleNumber: info.article,
      name: p.name,
      nameRu: p.name,
      nameUz: p.name,
      brand: info.brand,
      vehicleCompatibility: info.compat,
      description: `${info.brand} ${info.type} — ${info.compat ?? ' universal'}`,
      categoryId,
      purchasePrice: salePriceUzs,
      salePrice: salePriceUzs,
      stockQty: 0, // historical quantities are NOT current stock
      minStockQty: 1,
      isArchived: false,
    };
    const existing = await prisma.product.findUnique({ where: { sku } });
    const prod = existing
      ? await prisma.product.update({ where: { id: existing.id }, data })
      : await prisma.product.create({ data });
    if (existing) updated++; else created++;
    productIds.push(prod.id);
  }
  console.log(`Products: ${created} created, ${updated} updated`);

  // ── Customer ─────────────────────────────────────────────
  let customer = await prisma.customer.findUnique({ where: { phone: '+998905648984' } });
  if (!customer) {
    customer = await prisma.customer.create({
      data: { firstName: 'AYUBXON', lastName: "QO\u2019QON", phone: '+998905648984' },
    });
    console.log('Customer created');
  } else {
    console.log('Customer exists');
  }

  // ── Responsible user (manager) ───────────────────────────
  const manager = await prisma.user.findUnique({ where: { email: 'manager@autoservice.uz' } });
  if (!manager) throw new Error('manager@autoservice.uz not found — run seed first');

  // ── Historical invoice 000014969 ─────────────────────────
  const existingInv = await prisma.invoice.findUnique({ where: { number: '000014969' } });
  if (existingInv) {
    console.log('Invoice 000014969 already exists — skipping');
  } else {
    // verify totals
    const totalQty = PRODUCTS.reduce((a, p) => a + p.qty, 0);
    const totalUzs = PRODUCTS.reduce((a, p) => a + p.qty * p.priceUzs, 0);
    const totalUsd = round2(dec(totalUzs).div(RATE));
    console.log(`Expected: qty=${totalQty} totalUzs=${totalUzs.toLocaleString()} totalUsd=$${totalUsd}`);
    if (totalQty !== 550 || totalUzs !== 52579200) {
      console.warn('WARNING: totals differ from reference values!');
    }

    const invDate = new Date('2026-12-24T01:16:11+05:00');
    const invoice = await prisma.invoice.create({
      data: {
        number: '000014969',
        customerId: customer.id,
        customerName: 'AYUBXON QO\u2019QON',
        customerPhone: '+998905648984',
        warehouse: 'SKLAD',
        currency: 'USD',
        exchangeRate: RATE,
        responsibleId: manager.id,
        status: InvoiceStatus.CONFIRMED,
        paymentStatus: InvoicePaymentStatus.UNPAID,
        totalQty,
        totalUsd,
        totalUzs,
        paidAmount: 0,
        paidAmountUzs: 0,
        debtAmount: totalUsd,
        discount: 0,
        isImported: true,
        note: 'Historical import — stock/financial postings intentionally skipped',
        confirmedAt: invDate,
        createdAt: invDate,
      },
    });
    await prisma.invoiceItem.createMany({
      data: PRODUCTS.map((p, idx) => {
        const info = classify(p.name);
        const lineUzs = p.qty * p.priceUzs;
        const lineUsd = round2(dec(lineUzs).div(RATE));
        return {
          invoiceId: invoice.id,
          productId: productIds[idx],
          name: p.name,
          nameRu: p.name,
          nameUz: p.name,
          sku: `WZ-${String(idx + 1).padStart(3, '0')}`,
          article: info.article,
          qty: p.qty,
          priceUsd: p.priceUsd,
          priceUzs: p.priceUzs,
          discount: 0,
          totalUsd: lineUsd,
          totalUzs: lineUzs,
        };
      }),
    });
    console.log(`Invoice 000014969 created: ${totalQty} pcs, ${totalUzs.toLocaleString()} UZS / $${totalUsd}`);
  }

  console.log('Import complete.');
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
