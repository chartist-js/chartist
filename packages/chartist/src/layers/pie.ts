/**
 * Pie layer: slices and labels in polar coordinates, drawn like 1.x
 * `PieChart` (geometry, classes, labels and `ct:` attributes).
 */
import { serialize } from '../core/data/serialize';
import { normalizeData } from '../core/data/normalize';
import { alphaNumerate, quantity } from '../core/lang';
import { polarToCartesian } from '../core/math';
import type { Data, Label } from '../core/types';
import type { Layer } from '../pipeline/types';
import type { MeasureStyle } from '../render/measure';
import type { PieLabelContext } from '../scene/roles';
import { labelTransformOf } from './label';
import { node, withFields, type SceneNode } from '../scene/node';
import { SvgPath } from '../svg/SvgPath';
import { sum } from '../utils/functional';
import { isFalseyButZero, safeHasProperty } from '../utils/utils';

/** Which way pie labels anchor, relative to the center. */
export type LabelDirection = 'implode' | 'neutral' | 'explode';
/** The `text-anchor` of a pie label. */
export type AnchorPosition = 'start' | 'middle' | 'end';

interface Dot {
  x: number;
  y: number;
}

/**
 * The options of the {@link pie} layer. Without them, it draws a filled
 * pie from the top, with a label halfway out on each slice.
 */
export interface PieLayerOptions {
  /** Where the first slice starts, in degrees clockwise from the top. */
  readonly startAngle?: number;
  /** Fixed total; slices are relative to it (gauges). Defaults to the sum. */
  readonly total?: number;
  /** Draws a donut: rings instead of filled slices. */
  readonly donut?: boolean;
  /**
   * Draws a background ring behind the slices, including for empty donuts.
   * Only applies with `donut: true`.
   */
  readonly donutTrack?: boolean;
  /**
   * Donut ring width in px, or a share of the radius (`'25%'`). Without
   * it, the stylesheet sets the width (`--ct-donut-width`, 60px by
   * default), and in the browser the ring is laid out for the width the
   * stylesheet gives a slice. Without a DOM (`toScene()`,
   * `renderToString()`), it's laid out for 60 px, so set `donutWidth`
   * there if the page's CSS draws another width.
   */
  readonly donutWidth?: number | string;
  /** Draws a label for each slice; on by default. */
  readonly showLabel?: boolean;
  /**
   * Moves the labels away from the center (positive) or toward it
   * (negative), in px.
   */
  readonly labelOffset?: number;
  /**
   * Where labels go: `inside` (the default: halfway out on a pie, on the
   * middle of a donut's ring), `outside` (at the outer edge) or `center`
   * (in the middle; move them with `labelOffset`).
   */
  readonly labelPosition?: 'inside' | 'outside' | 'center';
  /**
   * Formats a slice's label: its entry in `labels`, or else its value.
   * Wins over `labelInterpolationFnc` when both are set.
   */
  readonly labelTransform?: (
    value: Label,
    index: number
  ) => Label | null | undefined;
  /**
   * The 1.x name of `labelTransform`, which wins when both are set.
   *
   * @deprecated Use `labelTransform`. Removed in 3.0.
   */
  readonly labelInterpolationFnc?: (
    value: Label,
    index: number
  ) => Label | null | undefined;
  /**
   * Which way labels anchor: `neutral` (the default), `explode` (away from
   * the center, for labels outside the pie) or `implode` (toward it).
   */
  readonly labelDirection?: LabelDirection;
  /** Leaves out the slices and labels of zero values. */
  readonly ignoreEmptyValues?: boolean;
  /**
   * Shifts labels that would overlap another one by this many px, up and
   * left, judging the overlap by the length of the drawn label text.
   */
  readonly preventOverlappingLabelOffset?: number;
  /**
   * Replaces the classes of what the layer draws: `series` (`ct-series`),
   * `slicePie` (`ct-slice-pie`), `sliceDonut` (`ct-slice-donut`),
   * `donutTrack` (`ct-donut-track`) and `label` (`ct-label`).
   */
  readonly classNames?: {
    /** The class of each slice's series group. */
    readonly series?: string;
    /** The class of a filled pie slice. */
    readonly slicePie?: string;
    /** The class of a donut slice. */
    readonly sliceDonut?: string;
    /** The class of the background donut ring. */
    readonly donutTrack?: string;
    /** The class of a slice label, followed by its series class. */
    readonly label?: string;
  };
}

/** The 1.x label anchor: `start`, `middle` or `end` by side and direction. */
export function determineAnchorPosition(
  center: Dot,
  label: Dot,
  direction: LabelDirection
): AnchorPosition {
  const toTheRight = label.x > center.x;
  if (
    (toTheRight && direction === 'explode') ||
    (!toTheRight && direction === 'implode')
  ) {
    return 'start';
  } else if (
    (toTheRight && direction === 'implode') ||
    (!toTheRight && direction === 'explode')
  ) {
    return 'end';
  }
  return 'middle';
}

/** Moves a label up and left until it no longer overlaps another one (1.x). */
export function moveLabel(
  labelPos: Dot,
  existingLabelPos: Dot,
  textOffset: number,
  length: number
) {
  if (
    labelPos.y > existingLabelPos.y - textOffset &&
    labelPos.y < existingLabelPos.y + textOffset &&
    labelPos.x > existingLabelPos.x - length * textOffset &&
    labelPos.x < existingLabelPos.x + length * textOffset
  ) {
    labelPos.y -= textOffset;
    labelPos.x -= textOffset;
    moveLabel(labelPos, existingLabelPos, textOffset, length);
  }
}

/**
 * The stroke width of a donut slice in px, as the renderer reads it from
 * the stylesheet. Only px values count: anything else (an unresolved
 * `var()`, a percentage) is left to the default.
 */
function cssWidth(
  measureStyle: MeasureStyle | undefined,
  sliceClass: string
): number | undefined {
  const width = measureStyle?.('stroke-width', {
    classes: sliceClass.split(' ')
  });
  return width && /^[\d.]+px$/.test(width) ? parseFloat(width) : undefined;
}

const CLASS_NAMES = {
  series: 'ct-series',
  slicePie: 'ct-slice-pie',
  sliceDonut: 'ct-slice-donut',
  donutTrack: 'ct-donut-track',
  label: 'ct-label'
};

/** The line height of a pie label with line breaks, in `em`. */
const LINE_HEIGHT = 1.2;

/**
 * A pie label's `text` at its anchor. One line is placed with `dx`/`dy`,
 * as in 1.x. A label with line breaks gets one `tspan` per line, one line
 * height apart, the block centered on the anchor (see #546).
 */
function labelText(
  text: string,
  position: Dot,
  anchor: AnchorPosition,
  className: string,
  ctx: PieLabelContext
): SceneNode {
  const lines = text.split('\n');
  const meta = { role: 'label', ctx } as const;
  if (lines.length === 1) {
    return node(
      'text',
      { dx: position.x, dy: position.y, 'text-anchor': anchor },
      className,
      meta
    ).text(text);
  }
  // The `text` holds the anchor in `x`/`y`: a `dx`/`dy` on it would add
  // to the first line's own `x` and replace its `dy`.
  const shift = Math.round(-(lines.length - 1) * LINE_HEIGHT * 50) / 100;
  return withFields(
    node(
      'text',
      { x: position.x, y: position.y, 'text-anchor': anchor },
      className,
      meta
    ),
    {
      children: lines.map((line, index) =>
        node('tspan', {
          x: position.x,
          dy: `${index ? LINE_HEIGHT : shift}em`
        }).text(line)
      )
    }
  );
}

/**
 * Creates a layer that draws a flat series as pie or donut slices with
 * labels, in the markup of the 1.x pie chart (a `g.ct-series` per slice,
 * then a group of `text.ct-label`). It draws in polar coordinates, so the
 * chart needs `coordinates: 'polar'` and no axes. With several series, it
 * draws one slice per series, from each series' first value.
 *
 * @example
 * ```ts
 * import { chart, pie } from 'chartist';
 *
 * chart('#chart', {
 *   data: {
 *     labels: ['Rent', 'Food', 'Fun'],
 *     series: [50, 30, 20]
 *   },
 *   coordinates: 'polar',
 *   layers: [pie({ donut: true, donutWidth: 30 })],
 *   className: 'ct-chart-donut'
 * });
 * ```
 */
export function pie(options: PieLayerOptions = {}): Layer {
  const classNames = { ...CLASS_NAMES, ...options.classNames };
  const transform = labelTransformOf(options);
  return {
    type: 'pie',
    chartType: options.donut ? 'donut' : 'pie',
    coordinates: ['polar'],
    compose({ data, area, measureStyle }) {
      // Values or `{ value, name, className, meta }` objects, as in 1.x.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const raw: any[] = data.flat
        ? [...data.series[0].values]
        : data.series.map(series => ({
            name: series.name,
            className: series.className,
            meta: series.meta,
            value: series.values[0]
          }));
      const normalized = normalizeData({
        labels: data.labels as Label[],
        series: raw
      } as Data);
      const values = normalized.series as number[];
      const labels = normalized.labels;
      const labelPositions: Dot[] = [];
      let startAngle = options.startAngle ?? 0;
      const minAngle = Math.min(0, startAngle);

      let radius = Math.min(area.width / 2, area.height / 2);
      const totalDataSum = options.total || values.reduce(sum, 0);
      // Without `donutWidth`, CSS draws the ring (`--ct-donut-width`), and
      // the layout fits the width the renderer reads from it; 60px, the
      // stylesheet's default, when it can't (see #1474, #1493).
      const donutWidth = quantity(
        options.donutWidth ??
          (options.donut
            ? cssWidth(measureStyle, classNames.sliceDonut)
            : undefined) ??
          60
      );
      if (donutWidth.unit === '%') {
        donutWidth.value *= radius / 100;
      }
      radius -= options.donut ? donutWidth.value / 2 : 0;

      // `radius` is the middle of a donut's ring, and a pie's edge. Unlike
      // 1.x, donut labels follow `labelPosition` too (see #478).
      let labelRadius: number;
      if (options.labelPosition === 'center') {
        labelRadius = 0;
      } else if (options.labelPosition === 'outside') {
        labelRadius = options.donut ? radius + donutWidth.value / 2 : radius;
      } else {
        labelRadius = options.donut ? radius : radius / 2;
      }
      if (options.labelOffset) {
        labelRadius += options.labelOffset;
      }

      const center = {
        x: area.x1 + area.width / 2,
        y: area.y2 + area.height / 2
      };
      // Slices overlap the one before by 0.2°, if there are several to see.
      const overlap =
        raw.filter(val =>
          safeHasProperty(val, 'value') ? val.value !== 0 : val !== 0
        ).length > 1
          ? 0.2
          : 0;

      const groups: SceneNode[] = [];
      const labelNodes: SceneNode[] = [];

      if (options.donut && options.donutTrack && radius > 0) {
        groups.push(
          node(
            'circle',
            {
              cx: center.x,
              cy: center.y,
              r: radius,
              fill: 'none',
              ...(options.donutWidth !== undefined
                ? { 'stroke-width': donutWidth.value }
                : {}),
              'aria-hidden': 'true',
              'pointer-events': 'none'
            },
            classNames.donutTrack
          )
        );
      }

      raw.forEach((series, index) => {
        if (values[index] === 0 && options.ignoreEmptyValues) {
          // 1.x creates the group anyway and leaves it empty.
          groups.push(node('g'));
          return;
        }
        const seriesName = safeHasProperty(series, 'name') && series.name;
        const seriesClassName =
          safeHasProperty(series, 'className') && series.className;
        const seriesClass =
          seriesClassName || `${classNames.series}-${alphaNumerate(index)}`;
        const groupClass = [classNames.series, seriesClass]
          .filter(Boolean)
          .join(' ');
        const labelClass = [classNames.label, seriesClass]
          .filter(Boolean)
          .join(' ');
        const seriesMeta = safeHasProperty(series, 'meta')
          ? series.meta
          : undefined;

        let endAngle =
          startAngle +
          (totalDataSum > 0 ? (values[index] / totalDataSum) * 360 : 0);
        const overlappingStartAngle = Math.max(
          minAngle,
          startAngle - (index && overlap)
        );
        // A slice that fills the circle itself (one value, or one at least
        // the total), not one that only reaches round with the overlap.
        const fullCircle = endAngle - startAngle >= 359.99;
        if (endAngle - overlappingStartAngle >= 359.99) {
          endAngle = overlappingStartAngle + 359.99;
        }
        const start = polarToCartesian(
          center.x,
          center.y,
          radius,
          overlappingStartAngle
        );
        const path = new SvgPath(!options.donut);
        if (fullCircle) {
          // Two half circles through opposite points: their midpoint is the
          // centre, so rounding the coordinates can't move the ring, as it
          // does with one arc between points 0.01° apart (#1302).
          const opposite = polarToCartesian(
            center.x,
            center.y,
            radius,
            overlappingStartAngle + 180
          );
          path
            .move(start.x, start.y)
            .arc(radius, radius, 0, 0, 0, opposite.x, opposite.y);
        } else {
          const end = polarToCartesian(center.x, center.y, radius, endAngle);
          path.move(end.x, end.y);
        }
        path.arc(
          radius,
          radius,
          0,
          Number(!fullCircle && endAngle - startAngle > 180),
          0,
          start.x,
          start.y
        );
        if (!options.donut) {
          path.line(center.x, center.y);
        }

        const slice = node(
          'path',
          {
            d: path.stringify(),
            'ct:value': values[index],
            'ct:meta': serialize(seriesMeta) as string | undefined,
            style:
              options.donut && options.donutWidth !== undefined
                ? `stroke-width: ${donutWidth.value}px`
                : undefined
          },
          options.donut ? classNames.sliceDonut : classNames.slicePie,
          {
            role: 'slice',
            ctx: {
              value: values[index],
              totalDataSum,
              index,
              seriesIndex: index,
              valueIndex: 0,
              meta: seriesMeta,
              series,
              path: path.clone(),
              center,
              radius,
              startAngle,
              endAngle
            }
          }
        );
        groups.push(
          withFields(
            node(
              'g',
              { 'ct:series-name': seriesName || undefined },
              groupClass,
              {
                role: 'series',
                ctx: { seriesIndex: index, series, meta: seriesMeta }
              }
            ),
            { children: [slice] }
          )
        );

        if (options.showLabel ?? true) {
          const labelPosition =
            raw.length === 1
              ? { x: center.x, y: center.y }
              : polarToCartesian(
                  center.x,
                  center.y,
                  labelRadius,
                  startAngle + (endAngle - startAngle) / 2
                );
          const rawValue =
            labels && !isFalseyButZero(labels[index])
              ? labels[index]
              : values[index];
          const interpolated = transform(rawValue, index);
          if (interpolated || interpolated === 0) {
            const text = String(interpolated);
            if (options.preventOverlappingLabelOffset) {
              // The drawn text, not the label entry, which may be missing
              // or formatted differently (see #1485).
              const length = text.length;
              labelPositions.forEach(item =>
                moveLabel(
                  labelPosition,
                  item,
                  options.preventOverlappingLabelOffset!,
                  length
                )
              );
              labelPositions.push(labelPosition);
            }
            labelNodes.push(
              labelText(
                text,
                labelPosition,
                determineAnchorPosition(
                  center,
                  labelPosition,
                  options.labelDirection ?? 'neutral'
                ),
                labelClass,
                {
                  kind: 'pie',
                  index,
                  seriesIndex: index,
                  valueIndex: 0,
                  text,
                  series,
                  meta: seriesMeta,
                  x: labelPosition.x,
                  y: labelPosition.y
                }
              )
            );
          }
        }
        startAngle = endAngle;
      });

      return (options.showLabel ?? true)
        ? [...groups, withFields(node('g'), { children: labelNodes })]
        : groups;
    }
  };
}
