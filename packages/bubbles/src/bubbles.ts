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
  /** The radius in px of the smallest bubble; default: 4. */
  readonly minRadius?: number;
  /** The radius in px of the largest bubble; default: 24. */
  readonly maxRadius?: number;
  /** Replaces the classes of what the layer draws. */
  readonly classNames?: BubbleClassNames;
}

/**
 * The context of a `bubble` node: one value of a bubbles layer, its size
 * and the radius it is drawn with.
 */
export interface BubbleContext {
  /** The series' index in the chart's data, across layers. */
  readonly seriesIndex: number;
  /** The value's index in its series, from 0. */
  readonly valueIndex: number;
  /** The value's position in the axes' values. */
  readonly value: { readonly x: number; readonly y: number };
  /** The value's `meta`, if it has one. */
  readonly meta: unknown;
  /** The size the radius stands for. */
  readonly size: number;
  /** The bubble's radius in px. */
  readonly radius: number;
}

declare module 'chartist' {
  interface NodeRoles {
    /** A value of a `bubbles()` layer: a `circle` (class `ct-bubble`). */
    bubble: {
      ctx: BubbleContext;
      attrs: { readonly cx: number; readonly cy: number; readonly r: number };
    };
  }
}

const DEFAULT_CLASS = 'ct-bubble';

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
 * at its `{ x, y }` position, sized by a third value, so a chart shows
 * three numbers per value. Give each value its size in `meta`, as
 * `{ value: { x, y }, meta: { size } }`, or read it your own way with
 * `size`.
 *
 * The bubble's area, not its radius, follows the size, as readers judge
 * bubbles by area. The smallest size gets `minRadius`, the largest
 * `maxRadius`, and the areas between grow in proportion to the size.
 * Larger bubbles are drawn first, so the small ones aren't hidden behind
 * them.
 *
 * @example
 * ```ts
 * import { lineChart } from 'chartist';
 * import { bubbles } from '@chartist-js/bubbles';
 * import 'chartist/styles.css';
 * import '@chartist-js/bubbles/styles.css';
 *
 * const city = (x: number, y: number, size: number) => ({
 *   value: { x, y },
 *   meta: { size }
 * });
 *
 * lineChart(
 *   '#chart',
 *   { series: [[city(1, 5, 120), city(2, 8, 40), city(4, 3, 300)]] },
 *   { showLine: false, showPoint: false, layers: { above: [bubbles()] } }
 * );
 * ```
 */
export function bubbles(options: BubblesOptions = {}): Layer {
  const { minRadius = 4, maxRadius = 24 } = options;
  if (
    !Number.isFinite(minRadius) ||
    !Number.isFinite(maxRadius) ||
    minRadius < 0 ||
    maxRadius < minRadius
  ) {
    throw new Error(
      'Layer "bubbles" needs minRadius and maxRadius, from 0, with minRadius at most maxRadius'
    );
  }
  const readSize = options.size ?? ((item: BubbleItem) => metaSize(item.meta));
  const bubbleClass = options.classNames?.bubble ?? DEFAULT_CLASS;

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
        const given = data.series[local]?.values ?? [];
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
        return { seriesIndex, found };
      });

      // The sizes are compared across all drawn series, so one size is one
      // radius whichever series it is in.
      const sizes = bySeries.flatMap(({ found }) =>
        found.map(({ size }) => size)
      );
      const smallest = Math.min(...sizes);
      const largest = Math.max(...sizes);
      const min2 = minRadius * minRadius;
      const max2 = maxRadius * maxRadius;
      // Area is linear in the size: radius² runs from min² to max².
      const radiusOf = (size: number) =>
        largest === smallest
          ? maxRadius
          : Math.sqrt(
              min2 + ((size - smallest) / (largest - smallest)) * (max2 - min2)
            );

      return bySeries.map(({ seriesIndex, found }) => {
        let group = node(
          'g',
          {},
          `ct-series ct-series-${alphaNumerate(seriesIndex)}`
        );
        // Larger bubbles first, so the smaller ones stay visible on top.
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
