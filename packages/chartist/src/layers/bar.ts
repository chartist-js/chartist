/**
 * Bar layer: bars per series, drawn like 1.x `BarChart` (geometry, stacking,
 * classes and `ct:` attributes).
 */
import { getMetaData } from '../core/data/data';
import { serialize } from '../core/data/serialize';
import { alphaNumerate } from '../core/lang';
import type { NormalizedSeries, Series, SeriesObject } from '../core/types';
import type { Layer, PreparedSeries } from '../pipeline/types';
import { node, withFields, type SceneNode } from '../scene/node';
import { isNumeric, safeHasProperty } from '../utils/utils';
import { stackedExtent } from './stack';

export { stackedExtent } from './stack';

/**
 * The options of the {@link bar} layer. Without them, it draws the bars of
 * each label side by side, 15 px apart, on the first X and Y axis.
 */
export interface BarLayerOptions {
  /** Series to draw, by index or name; default: all series. */
  readonly series?: readonly (number | string)[];
  /** The id of the X axis to draw on; default: the first X axis. */
  readonly x?: string;
  /** The id of the Y axis to draw on; default: the first Y axis. */
  readonly y?: string;
  /** Values on the X axis, labels on the Y axis. */
  readonly horizontalBars?: boolean;
  /**
   * The value a bar grows from, usually 0. Bars below it grow down or
   * to the left. Stacks that add up values still start at zero.
   */
  readonly barBase?: number;
  /**
   * Stacks the bars of a label on each other; `stackMode` says how. The
   * value axis grows to fit the stacks (see {@link Layer.extent}).
   */
  readonly stackBars?: boolean;
  /**
   * How stacked bars stack: `accumulate` (default) adds each value to the
   * ones before, `accumulate-relative` stacks positive values up and
   * negative values down from zero, and `overlap` (or `true`) draws every
   * bar from `barBase`, on top of each other.
   */
  readonly stackMode?:
    | 'accumulate'
    | 'accumulate-relative'
    | 'overlap'
    | boolean;
  /** Distance between the bars of different series, in px. */
  readonly seriesBarDistance?: number;
  /**
   * Moves all bars of the layer along the label axis, in px: to the right
   * for vertical bars, down for horizontal bars (negative values move them
   * the other way). Two stacked bar layers with opposite offsets draw
   * grouped stacks.
   */
  readonly offset?: number;
  /** One series per value of a flat series (1.x `distributeSeries`). */
  readonly distributeSeries?: boolean;
  /**
   * Draws the series in reverse order (1.x `reverseData`). Can't be
   * combined with `series`.
   */
  readonly reverseData?: boolean;
  /**
   * Replaces the classes of what the layer draws: `series` (`ct-series`)
   * and `bar` (`ct-bar`).
   */
  readonly classNames?: { readonly series?: string; readonly bar?: string };
}

function rawSeries(series: PreparedSeries): Series | SeriesObject {
  return {
    name: series.name,
    className: series.className,
    meta: series.meta,
    data: series.values
  } as SeriesObject;
}

/** Overlapping bars share a base instead of accumulating their values. */
export function stacksBars({ stackBars, stackMode }: BarLayerOptions) {
  return stackBars && stackMode !== 'overlap' && stackMode !== true;
}

/**
 * Creates a layer that draws series as bars, in the markup of the 1.x bar
 * chart (`g.ct-series` with a `line.ct-bar` per value). The label axis is
 * X (Y with `horizontalBars`), the value axis the other one; both come
 * from {@link cartesianAxes}.
 *
 * Keep the base on the value axis, for example with `referenceValue: 10`
 * for `barBase: 10`. On a step axis bars sit in the middle of each step.
 *
 * @example
 * ```ts
 * import {
 *   autoScaleAxis,
 *   axisGrid,
 *   axisLabels,
 *   bar,
 *   cartesianAxes,
 *   chart,
 *   stepAxis
 * } from 'chartist';
 *
 * const quarters = ['Q1', 'Q2', 'Q3', 'Q4'];
 *
 * chart('#chart', {
 *   data: {
 *     labels: quarters,
 *     series: [
 *       [800, 1200, 1400, 1300],
 *       [200, 400, 500, 300]
 *     ]
 *   },
 *   axes: cartesianAxes([
 *     { id: 'quarter', side: 'bottom', type: stepAxis(), ticks: quarters },
 *     { id: 'sales', side: 'left', type: autoScaleAxis(), low: 0 }
 *   ]),
 *   layers: [axisGrid(), bar({ seriesBarDistance: 12 }), axisLabels()],
 *   className: 'ct-chart-bar'
 * });
 * ```
 */
export function bar(options: BarLayerOptions = {}): Layer {
  const classNames = {
    series: 'ct-series',
    bar: 'ct-bar',
    ...options.classNames
  };
  const horizontal = Boolean(options.horizontalBars);
  const seriesBarDistance = options.seriesBarDistance ?? 15;
  const offset = options.offset ?? 0;
  const relative = options.stackMode === 'accumulate-relative';
  const stacks = stacksBars(options);
  const base = stacks ? 0 : (options.barBase ?? 0);
  return {
    type: 'bar',
    coordinates: ['cartesian'],
    axes: { x: options.x, y: options.y },
    series: options.series,
    extent({ normalized, axes }) {
      const id = horizontal ? axes.x : axes.y;
      const extent =
        stacks && id !== undefined
          ? stackedExtent(normalized.series, horizontal ? 'x' : 'y', relative)
          : undefined;
      return id !== undefined && extent ? { [id]: extent } : {};
    },
    compose({ data, area, axes, normalized, seriesIndexes }) {
      const valueAxis = horizontal ? axes.x : axes.y;
      const labelAxis = horizontal ? axes.y : axes.x;
      if (!valueAxis || !labelAxis || !normalized) {
        throw new Error('Layer "bar" needs an x and a y axis');
      }
      const series = normalized.series as NormalizedSeries[];
      // As 1.x: a flat (distributed) series iterates its values as series.
      const raw: unknown[] = data.flat
        ? [...data.series[0].values]
        : data.series.map(rawSeries);
      const order = raw.map((_, i) => i);
      if (options.reverseData) {
        order.reverse();
      }

      const valuePoint = (position: number) =>
        horizontal ? area.x1 + position : area.y1 - position;
      const clipX = (x: number) => Math.min(Math.max(x, area.x1), area.x2);
      const clipY = (y: number) => Math.min(Math.max(y, area.y2), area.y1);
      const basePoint = valuePoint(valueAxis.project(base));
      const posStack: number[] = [];
      const negStack: number[] = [];

      if (seriesIndexes && options.reverseData) {
        throw new Error(
          'Layer "bar": a series selection can\'t be combined with reverseData'
        );
      }

      return order.map((dataIndex, localIndex) => {
        // The chart-wide index, for classes, keys and contexts.
        const seriesIndex = seriesIndexes?.[dataIndex] ?? localIndex;
        const current = raw[dataIndex] as Series | SeriesObject;
        // Bar offsets count within the layer, as 1.x counts within a chart.
        const biPol = localIndex - (raw.length - 1) / 2;
        const values = series[localIndex];
        const periods = options.distributeSeries
          ? options.stackBars
            ? 1
            : series.length
          : values.length;
        const periodHalfLength = labelAxis.length / periods / 2;

        const seriesName = safeHasProperty(current, 'name') && current.name;
        const seriesClassName =
          safeHasProperty(current, 'className') && current.className;
        const seriesMeta = safeHasProperty(current, 'meta')
          ? current.meta
          : undefined;
        const bars: SceneNode[] = [];

        values.forEach((value, valueIndex) => {
          if (value === undefined) {
            return;
          }
          const valueX = safeHasProperty(value, 'x') && value.x;
          const valueY = safeHasProperty(value, 'y') && value.y;
          const labelIndex = options.distributeSeries
            ? options.stackBars
              ? 0
              : localIndex
            : valueIndex;
          const amount = horizontal ? valueX : valueY;
          const label = labelAxis.project(
            (horizontal ? valueY : valueX) || 0,
            labelIndex,
            values
          );
          let center = horizontal ? area.y1 - label : area.x1 + label;

          if (labelAxis.kind === 'step') {
            if (!labelAxis.stretch) {
              center += periodHalfLength * (horizontal ? -1 : 1);
            }
            if (!options.stackBars && !options.distributeSeries) {
              center += biPol * seriesBarDistance * (horizontal ? -1 : 1);
            }
          }
          center += offset;

          let start = basePoint;
          let end = valuePoint(
            valueAxis.project(amount || 0, valueIndex, values)
          );
          if (stacks) {
            // By the value along the value axis only: the other one is
            // missing or a position (#1469).
            const stack = relative && Number(amount) < 0 ? negStack : posStack;
            start = stack[valueIndex] || basePoint;
            end = start - (basePoint - end);
            stack[valueIndex] = end;
          }

          const positions = {
            x1: clipX(horizontal ? start : center),
            x2: clipX(horizontal ? end : center),
            y1: clipY(horizontal ? center : start),
            y2: clipY(horizontal ? center : end)
          };

          // reverseData reverses the values; their meta follows (#1534).
          const meta = getMetaData(
            current,
            options.reverseData ? values.length - 1 - valueIndex : valueIndex
          );
          bars.push(
            node(
              'line',
              {
                ...positions,
                'ct:value': [valueX, valueY].filter(isNumeric).join(','),
                'ct:meta': serialize(meta) as string | undefined
              },
              classNames.bar,
              {
                role: 'bar',
                ctx: {
                  series: current,
                  seriesIndex,
                  valueIndex,
                  value,
                  meta,
                  horizontal,
                  stacked: Boolean(stacks),
                  ...positions
                }
              }
            )
          );
        });

        const group = node(
          'g',
          {
            'ct:series-name': seriesName || undefined,
            'ct:meta': seriesMeta
              ? (serialize(seriesMeta) as string)
              : undefined
          },
          `${classNames.series} ${
            seriesClassName ||
            `${classNames.series}-${alphaNumerate(seriesIndex)}`
          }`,
          {
            role: 'series',
            ctx: { series: current, seriesIndex, meta: seriesMeta }
          }
        );
        return withFields(group, { children: bars });
      });
    }
  };
}
