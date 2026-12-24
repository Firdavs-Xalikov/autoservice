import { Prisma } from '@prisma/client';

export type Decimal = Prisma.Decimal;

export function dec(value: Prisma.Decimal | number | string): Prisma.Decimal {
  return new Prisma.Decimal(value);
}

export function round2(value: Prisma.Decimal | number | string): Prisma.Decimal {
  return new Prisma.Decimal(value).toDecimalPlaces(2);
}

/** Sum decimal values safely. */
export function sum(values: Array<Prisma.Decimal | number | string>): Prisma.Decimal {
  return values.reduce<Prisma.Decimal>((acc, v) => acc.plus(dec(v)), new Prisma.Decimal(0));
}

export const ZERO = new Prisma.Decimal(0);
