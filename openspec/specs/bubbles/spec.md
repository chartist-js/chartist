# bubbles Specification

## Purpose

Defines `bubbles()` in `@chartist-js/essentials`: a layer that draws each `{ x, y }` value as a circle sized by a third value, so a chart shows three numbers per value, with the area of the circle in proportion to the size (#1295).

## Requirements

### Requirement: Bubbles layer

`bubbles(options)` SHALL return a layer for cartesian charts that draws, for each listed series, a `g` with the role `series` and the classes `ct-series` and the series' own `className`, or, when it has none, its letter class (`ct-series-a`, `ct-series-b`, …) as the line and bar layers do, holding one SVG `circle` with the class `ct-bubble` per value that has a position and a size. The circle's center SHALL be the value's position on the layer's X and Y axes, in px in the SVG. The `classNames` option SHALL replace `series` (`ct-series`, which the letter class is built on) and `bubble`. Each circle SHALL have the role `bubble`, declared for TypeScript in the essentials package, and a context with the series' index across layers, the value's index in its series, the value's `x` and `y`, its `meta`, its `size` and the circle's `radius` in px; its key SHALL follow the scene's keys for series nodes. The `series` option SHALL select series by index or name, which keep their chart-wide index, and `x` and `y` SHALL choose the axes, by default the first X and Y axis. The layer SHALL throw an error naming the layer when the chart has no X or no Y axis.

#### Scenario: A circle per value

- **WHEN** a chart's series holds `{ value: { x: 1, y: 2 }, meta: { size: 10 } }` and `{ value: { x: 3, y: 4 }, meta: { size: 20 } }` and its layers hold `bubbles()`
- **THEN** the scene has two `circle.ct-bubble` nodes with the role `bubble`, centered at the values' positions on the axes

#### Scenario: A selected series

- **WHEN** a chart has two series and `bubbles({ series: [1] })`
- **THEN** the scene has the circles of the second series only, and their context has `seriesIndex` 1

#### Scenario: Another class

- **WHEN** `bubbles({ classNames: { bubble: 'dot' } })` draws a value
- **THEN** its circle has the class `dot` and not `ct-bubble`

#### Scenario: A series' own class

- **WHEN** a chart has a series with `className: 'mine'` and a series without one
- **THEN** the first series' group has the classes `ct-series` and `mine`, the second's `ct-series` and `ct-series-b`, and the group's context has the series' name and class name

#### Scenario: Another series class

- **WHEN** `bubbles({ classNames: { series: 'group' } })` draws a series with `className: 'mine'` and a second series without one
- **THEN** the groups have the classes `group mine` and `group group-b`

### Requirement: Where a size comes from

A value's size SHALL be its `meta` when that is a number, else the `size` of its `meta` when that is an object with a numeric `size`. A `size` option, a function that gets the value's position, its `meta`, its series index and its value index, SHALL replace that. A value whose size isn't a finite number above 0, and a value without a position, SHALL be left out. A chart with no sizes SHALL draw nothing.

#### Scenario: Meta size

- **WHEN** values have `meta: { size: 7 }`, `meta: 9`, no meta, `meta: { size: 0 }`, `meta: { size: -5 }`, `meta: { size: NaN }`, `meta: 'big'` and a hole
- **THEN** circles are drawn for the sizes 7 and 9 only

#### Scenario: Own size

- **WHEN** `bubbles({ size: ({ meta, value }) => meta.population + value.y })` draws a value with `meta: { population: 900 }` at `y` 2
- **THEN** its context has `size` 902

### Requirement: Area in proportion to size

The area of a circle SHALL be in proportion to its size. The largest size among all the drawn series SHALL get the radius `maxRadius` (24 px by default), and a size `s` the radius `maxRadius * sqrt(s / largest)`, so a bubble of twice the size has twice the area. `minRadius` (0 by default) SHALL be a floor: a bubble whose radius would be below it SHALL get `minRadius` and no longer follow its size. Sizes SHALL be compared across all drawn series, so one size has one radius whichever series it is in. When all sizes are equal, every circle SHALL have `maxRadius`. The layer SHALL throw an error naming the layer when `maxRadius` isn't a finite number above 0, or `minRadius` isn't a finite number from 0 to `maxRadius`.

#### Scenario: Twice the size

- **WHEN** values have the sizes 10, 20 and 40 and `maxRadius` is 20
- **THEN** the circle of size 40 has radius 20, and the areas of the circles of size 10, 20 and 40 are in the ratio 1 : 2 : 4

#### Scenario: Compared across series

- **WHEN** one series has a value of size 10 and another a value of size 40, with `maxRadius` 20
- **THEN** the second circle has radius 20, and its area is four times the first one's

#### Scenario: A floor

- **WHEN** values have the sizes 1 and 1000, `maxRadius` is 20 and `minRadius` is 4
- **THEN** the circle of size 1000 has radius 20 and the circle of size 1 has radius 4

#### Scenario: No floor by default

- **WHEN** values have the sizes 1 and 10000 and `maxRadius` is the default
- **THEN** the circle of size 1 has the radius `24 * sqrt(1 / 10000)`, about 0.24 px

#### Scenario: Equal sizes

- **WHEN** all sizes are 5 and `maxRadius` is 18
- **THEN** every circle has radius 18

#### Scenario: Radii that make no sense

- **WHEN** `bubbles({ minRadius: -1 })`, `bubbles({ maxRadius: 0 })` or `bubbles({ minRadius: 10, maxRadius: 5 })` is created
- **THEN** it throws an error that names the layer `bubbles`

### Requirement: Drawing order

Within a series, the circles SHALL be drawn from the largest size to the smallest, so smaller bubbles stay visible on top of larger ones. Series SHALL be drawn in their order, so the sorting happens only within a series and a larger bubble of a later series MAY cover a smaller bubble of an earlier series. The documentation SHALL say so.

#### Scenario: Within a series

- **WHEN** a series has values of size 5, 50 and 20
- **THEN** the circles are in the scene in the order 50, 20, 5

#### Scenario: Across series

- **WHEN** one series has sizes 5 and 30, and a following series has sizes 100 and 10
- **THEN** the circles are in the scene in the order 30, 5 (first series), then 100, 10 (second series)

### Requirement: Bubble styles

`@chartist-js/essentials/styles.css` SHALL style `.ct-bubble` with a fill and stroke of `--ct-color`, falling back to `currentColor`, so a bubble takes its series' color; a fill opacity of `--ct-bubble-opacity` (0.6 by default); and a stroke width of `--ct-bubble-stroke-width` (1px by default).

#### Scenario: Series colors

- **WHEN** `applyStyles()` gets both stylesheets for a line chart with two series and `bubbles()`
- **THEN** the bubbles of the first series have the fill of the first series' color and a fill opacity of 0.6, and the bubbles of the second series have another fill

### Requirement: Bubbles outside the browser

Bubbles SHALL be drawn by `toScene()` like the other layers, as they are part of the chart's scene.

#### Scenario: A scene

- **WHEN** `toScene()` gets a line chart config with `bubbles()` and sized values
- **THEN** the scene has one node with the role `bubble` per sized value

### Requirement: Accessible names

The circles SHALL have no accessible name of their own. The documentation SHALL say so, point to the accessibility guide for a text alternative and a table of the values, and show `tooltips({ roles: ['bubble'] })` for tooltips that keyboard users reach.

#### Scenario: The guide

- **WHEN** a reader opens the bubbles page
- **THEN** it has an "Accessibility" section that says the circles have no accessible name and shows the tooltips role

### Requirement: Bubbles documentation

The essentials docs SHALL have a "Bubbles" page, listed in the overview and after the legend, with two live examples: bubbles of one series on a scale axis (`bubbles/cities`) and bubbles of two series with a legend (`bubbles/two-series`). The page SHALL explain where the size comes from, that the area follows the size, `minRadius`, the drawing order within a series, the styling custom properties and the role. The package README SHALL have a "Bubbles" section.

#### Scenario: The page

- **WHEN** a reader opens `/packages/essentials/bubbles/`
- **THEN** it shows both live examples, and the sidebar lists it after "Legend" and before "Log axis"
