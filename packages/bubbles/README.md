# @chartist-js/bubbles

A bubble chart layer for [Chartist](https://chartist.dev): each value is a circle at its `{ x, y }` position, sized by a third value, so a chart shows three numbers per value.

## Install

```sh
npm install @chartist-js/bubbles
```

```ts
import { lineChart } from 'chartist';
import { bubbles } from '@chartist-js/bubbles';
import 'chartist/styles.css';
import '@chartist-js/bubbles/styles.css';

// A value is { value: { x, y }, meta: { size } }.
const city = (x: number, y: number, size: number) => ({
  value: { x, y },
  meta: { size }
});

lineChart(
  '#chart',
  { series: [[city(1, 5, 120), city(2, 8, 40), city(4, 3, 300)]] },
  { showLine: false, showPoint: false, layers: { above: [bubbles()] } }
);
```

## Sizes

By default the size is the value's `meta` when that is a number, or its `meta.size`. To read it another way, pass `size`:

```ts
bubbles({ size: ({ meta }) => (meta as { population: number }).population });
```

Values without a size, or with a size of 0 or less, are left out.

The bubble's **area**, not its radius, follows the size. The smallest size gets `minRadius` (default 4 px), the largest `maxRadius` (default 24 px), and the areas between grow in proportion to the size. Sizes are compared across all drawn series. Larger bubbles are drawn first, so smaller ones stay visible.

## Options

| Option       | What it does                                                      |
| ------------ | ----------------------------------------------------------------- |
| `size`       | Returns a value's size; default: numeric `meta`, else `meta.size` |
| `minRadius`  | Radius in px of the smallest bubble; default 4                    |
| `maxRadius`  | Radius in px of the largest bubble; default 24                    |
| `series`     | The series to draw, by name or index; default: all                |
| `x`, `y`     | The ids of the axes to draw on; default: the first of each        |
| `classNames` | Replaces the class of the circle (`bubble`, default `ct-bubble`)  |

## Styling

Each circle has the class `ct-bubble` and sits in its series' group, so it takes the series' color. `--ct-bubble-opacity` (default 0.6) and `--ct-bubble-stroke-width` (default 1px) change the look.

In listeners and plugins, find the circles by the role `bubble`. Its context has the series and value index, the value's `x` and `y`, its `meta`, its `size` and the `radius` in px.

## License

MIT or WTFPL, like Chartist.
