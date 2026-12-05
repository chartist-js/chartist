/** Shared value-axis extents for stacked cartesian layers. */
import type { NormalizedSeries } from '../core/types';
import type { AxisExtent } from '../scales/axis';
import { isNumeric } from '../utils/utils';

/** A value along one dimension; holes and missing values count as 0. */
function valueAlong(value: unknown, dimension: 'x' | 'y') {
  const raw =
    value !== null && typeof value === 'object'
      ? (value as Record<string, unknown>)[dimension]
      : value;
  return isNumeric(raw) ? Number(raw) : 0;
}

/**
 * The range stacked series reach on the value axis: per index, the running
 * sums of the values in series order (`accumulate`), or of the positive
 * and the negative values apart (`accumulate-relative`). Undefined
 * without values.
 */
export function stackedExtent(
  series: readonly NormalizedSeries[],
  dimension: 'x' | 'y',
  relative = false
): AxisExtent | undefined {
  const positive: number[] = [];
  const negative: number[] = [];
  let low = Infinity;
  let high = -Infinity;
  for (const values of series) {
    values.forEach((value, index) => {
      const amount = valueAlong(value, dimension);
      const sums = relative && amount < 0 ? negative : positive;
      sums[index] = (sums[index] ?? 0) + amount;
      low = Math.min(low, sums[index]);
      high = Math.max(high, sums[index]);
    });
  }
  return low <= high ? { low, high } : undefined;
}
