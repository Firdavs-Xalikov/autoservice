import { dec, round2, sum, ZERO } from '../src/common/utils/money';

describe('money utilities (Decimal-based, no float errors)', () => {
  it('sums decimals without floating point drift', () => {
    const total = sum(['0.1', '0.2', '0.3']);
    expect(total.toString()).toBe('0.6');
  });

  it('rounds to 2 decimal places', () => {
    expect(round2('10.005').toString()).toBe('10.01');
    expect(round2(dec('3.333')?.times(3)).toString()).toBe('10');
  });

  it('handles large UZS amounts precisely', () => {
    const a = dec('999999999.99');
    const b = dec('0.01');
    expect(a.plus(b).toString()).toBe('1000000000');
  });

  it('ZERO is immutable-safe', () => {
    expect(ZERO.toString()).toBe('0');
  });

  it('computes line totals like POS does', () => {
    // 3 items @ 15000.50 with 1000 discount
    const lineTotal = dec('15000.50').times(3).minus(1000);
    expect(round2(lineTotal).toString()).toBe('44001.5');
  });
});
