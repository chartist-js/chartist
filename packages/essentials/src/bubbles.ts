/**
 * Bubbles layer: each value is a circle at its `{ x, y }` position, sized
 * by a third value, so a chart shows three numbers per value.
 */
import { alphaNumerate, node, type Layer } from 'chartist';

/** What `size` gets for each value, to read its size from. */
export interface BubbleItem {
  /** The value's position: its `x` and `y` in the axes' values. */
  readonly value: { readonly x: number; readonly y: number };
  /** The value's `meta`, if it has one: `{ value: { x, y }, meta }`. */
  readonly meta: unknown;
  /** The series' index in the chart's data, across layers. */
  readonly seriesIndex: number;
  /** The value's index in its series, from 0. */
  readonly valueIndex: number;
}

/** Replaces the classes of what the layer draws. */
export interface BubbleClassNames {
  /**
   * The group of a series; default: `ct-series`. A series' own class, or
   * else its letter class (`ct-series-a`, built on this class), follows it.
   */
  readonly series?: string;
  /** The circle of a value; default: `ct-bubble`. */
  readonly bubble?: string;
}

/**
 * The options of the {@link bubbles} layer: where the sizes come from and
 * how large the bubbles get.
 */
export interface BubblesOptions {
  /** Series to draw, by name or index; default: all of them. */
  readonly series?: readonly (number | string)[];
  /** The id of the X axis; default: the first X axis. */
  readonly x?: string;
  /** The id of the Y axis; default: the first Y axis. */
  readonly y?: string;
  /**
   * Returns the size of a value, a number above 0. Values without a size
   * (`undefined`, not a number, or 0 or less) are left out. Default: the
   * value's `meta` when it is a number, else its `meta.size`.
   */
  readonly size?: (item: BubbleItem) => number | undefined;
  /**
   * The radius in px of the bubble with the largest size; the others get
   * the radius that gives them an area in proportion to their size.
   * Default: 24.
   */
  readonly maxRadius?: number;
  /**
   * The smallest radius in px a bubble gets, so tiny ones stay visible.
   * A bubble that would be smaller is raised to it and no longer follows
   * its size. Default: 0, which keeps every area in proportion.
   */
  readonly minRadius?: number;
  /** Replaces the classes of what the layer draws. */
  readonly classNames?: BubbleClassNames;
}

const CLASS_NAMES = {
  series: 'ct-series',
  bubble: 'ct-bubble'
};

/** The default size: a numeric meta, else a numeric `meta.size`. */
function metaSize(meta: unknown): number | undefined {
  if (typeof meta === 'number') {
    return meta;
  }
  if (typeof meta === 'object' && meta !== null && 'size' in meta) {
    return typeof meta.size === 'number' ? meta.size : undefined;
  }
  return undefined;
}

/** The `meta` of a value as given: `{ value, meta }`. */
function metaOf(given: unknown): unknown {
  return typeof given === 'object' && given !== null && 'meta' in given
    ? given.meta
    : undefined;
}

interface Candidate {
  readonly valueIndex: number;
  readonly value: { readonly x: number; readonly y: number };
  readonly meta: unknown;
  readonly size: number;
  readonly cx: number;
  readonly cy: number;
}

/**
 * Creates a layer that draws each value as a circle (`circle.ct-bubble`)
 * in a series group (`g.ct-series.ct-series-a`, or the series' own class
 * instead of the letter class) at its `{ x, y }` position, sized by a third value, so a chart shows
 * three numbers per value. Give each value its size in `meta`, as
 * `{ value: { x, y }, meta: { size } }`, or read it your own way with
 * `size`.
 *
 * The bubble's area, not its radius, is in proportion to the size, as
 * readers judge bubbles by area: twice the size covers twice the area.
 * The largest size gets `maxRadius`, and `minRadius` is a floor for the
 * tiny ones. Sizes are compared across all the drawn series. Within a
 * series, larger bubbles are drawn first, so the smaller ones stay
 * visible on top of them; series are drawn in their order, so a large
 * bubble of a later series can cover a small one of an earlier series.
 * The circles have no accessible name of their own.
 *
 * @example
 * ```ts
 * import { autoScaleAxis, lineChart } from 'chartist';
 * import { bubbles } from '@chartist-js/essentials';
 * import 'chartist/styles.css';
 * import '@chartist-js/essentials/styles.css';
 *
 * const city = (x: number, y: number, size: number) => ({
 *   value: { x, y },
 *   meta: { size }
 * });
 *
 * lineChart(
 *   '#chart',
 *   { series: [[city(1, 5, 120), city(2, 8, 40), city(4, 3, 300)]] },
 *   {
 *     showLine: false,
 *     showPoint: false,
 *     axisX: { type: autoScaleAxis() },
 *     layers: { above: [bubbles()] }
 *   }
 * );
 * ```
 */
export function bubbles(options: BubblesOptions = {}): Layer {
  const { minRadius = 0, maxRadius = 24 } = options;
  if (
    !Number.isFinite(minRadius) ||
    !Number.isFinite(maxRadius) ||
    minRadius < 0 ||
    maxRadius <= 0 ||
    minRadius > maxRadius
  ) {
    throw new Error(
      'Layer "bubbles" needs a maxRadius above 0 and a minRadius from 0 to maxRadius'
    );
  }
  const readSize = options.size ?? ((item: BubbleItem) => metaSize(item.meta));
  const seriesClass = options.classNames?.series ?? CLASS_NAMES.series;
  const bubbleClass = options.classNames?.bubble ?? CLASS_NAMES.bubble;

  return {
    type: 'bubbles',
    coordinates: ['cartesian'],
    axes: { x: options.x, y: options.y },
    series: options.series,
    compose({ area, axes, data, normalized, seriesIndexes }) {
      const { x, y } = axes;
      if (!x || !y || !normalized) {
        throw new Error('Layer "bubbles" needs an x and a y axis');
      }

      // First pass: every value with a position and a size, per series.
      const bySeries = normalized.series.map((values, local) => {
        const seriesIndex = seriesIndexes?.[local] ?? local;
        const series = data.series[local];
        const given = series?.values ?? [];
        const found: Candidate[] = [];
        values.forEach((value, valueIndex) => {
          if (
            !value ||
            typeof value !== 'object' ||
            !('x' in value) ||
            !('y' in value) ||
            typeof value.x !== 'number' ||
            typeof value.y !== 'number'
          ) {
            return;
          }
          const position = { x: value.x, y: value.y };
          const meta = metaOf(given[valueIndex]);
          const size = readSize({
            value: position,
            meta,
            seriesIndex,
            valueIndex
          });
          if (typeof size !== 'number' || !Number.isFinite(size) || size <= 0) {
            return;
          }
          found.push({
            valueIndex,
            value: position,
            meta,
            size,
            cx: area.x1 + x.project(value, valueIndex, values),
            cy: area.y1 - y.project(value, valueIndex, values)
          });
        });
        return { seriesIndex, series, found };
      });

      // The sizes are compared across all drawn series, so one size is one
      // radius whichever series it is in.
      const largest = Math.max(
        ...bySeries.flatMap(({ found }) => found.map(({ size }) => size))
      );
      // Area is in proportion to the size, so the radius to its square root.
      const radiusOf = (size: number) =>
        Math.max(minRadius, maxRadius * Math.sqrt(size / largest));

      return bySeries.map(({ seriesIndex, series, found }) => {
        // The series' own class wins over its letter class, as on the
        // line and bar layers, so a series has one color across layers.
        let group = node(
          'g',
          {},
          `${seriesClass} ${
            series?.className || `${seriesClass}-${alphaNumerate(seriesIndex)}`
          }`,
          {
            role: 'series',
            ctx: {
              series: {
                name: series?.name,
                className: series?.className,
                meta: series?.meta,
                data: series?.values ?? []
              },
              seriesIndex,
              meta: series?.meta
            }
          }
        );
        // Within the series, larger bubbles first, so smaller ones stay
        // visible on top of them.
        [...found]
          .sort((a, b) => b.size - a.size)
          .forEach(({ valueIndex, value, meta, size, cx, cy }) => {
            const radius = radiusOf(size);
            group = group.append(
              node('circle', { cx, cy, r: radius }, bubbleClass, {
                role: 'bubble',
                ctx: { seriesIndex, valueIndex, value, meta, size, radius }
              })
            );
          });
        return group;
      });
    }
  };
}
