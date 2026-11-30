/**
 * Pie labels gain their slice's series class in v2 (#942). Add that one
 * intentional difference to the 1.x output before comparing the rest.
 */
import { alphaNumerate } from '../../src/core/lang';
import type {
  PieChartData,
  PieChartOptions
} from '../../src/charts/PieChart/PieChart.types';

export function addLabelSeriesClass(
  element: { addClass(names: string): unknown },
  index: number,
  data: PieChartData,
  options?: PieChartOptions
) {
  const series = data.series[index];
  const customClass =
    typeof series === 'object' && series !== null && 'className' in series
      ? series.className
      : undefined;
  element.addClass(
    customClass ||
      `${options?.classNames?.series ?? 'ct-series'}-${alphaNumerate(index)}`
  );
}
