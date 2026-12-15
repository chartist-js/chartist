import { orderOfMagnitude, rho, roundWithPrecision } from './math';

describe('Core', () => {
  describe('Math', () => {
    describe('orderOfMagnitude', () => {
      it('is the exponent of every power of ten', () => {
        for (let e = -20; e <= 20; e++) {
          expect(orderOfMagnitude(Number(`1e${e}`))).toBe(e);
        }
      });

      it('rounds down between powers of ten', () => {
        expect(orderOfMagnitude(999)).toBe(2);
        expect(orderOfMagnitude(1001)).toBe(3);
        expect(orderOfMagnitude(0.0099)).toBe(-3);
        expect(orderOfMagnitude(-1000)).toBe(3);
      });
    });

    describe('roundWithPrecision', () => {
      it('rounds to whole numbers with 0 digits (#1470)', () => {
        expect(roundWithPrecision(3.14159, 0)).toBe(3);
        expect(roundWithPrecision(3.5, 0)).toBe(4);
        expect(roundWithPrecision(-2.7, 0)).toBe(-3);
      });

      it('rounds to the given digits', () => {
        expect(roundWithPrecision(3.14159, 2)).toBe(3.14);
        expect(roundWithPrecision(3.14159, 4)).toBe(3.1416);
      });

      it('rounds to 8 digits without digits', () => {
        expect(roundWithPrecision(1.2345678901)).toBe(1.23456789);
        expect(roundWithPrecision(0.1 + 0.2)).toBe(0.3);
      });
    });

    describe('rho', () => {
      it('finds the smallest factor', () => {
        expect(rho(1)).toBe(1);
        expect(rho(12)).toBe(2);
        expect(rho(15)).toBe(3);
        expect(rho(49)).toBe(7);
      });

      it('returns non-finite input instead of looping (#1057)', () => {
        expect(rho(NaN)).toBeNaN();
        expect(rho(Infinity)).toBe(Infinity);
        expect(rho(-Infinity)).toBe(-Infinity);
      });
    });
  });
});
