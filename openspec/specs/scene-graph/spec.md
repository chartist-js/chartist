# scene-graph Specification

## Purpose

Defines the renderer-independent scene that charts produce, the Chartist virtual DOM, so that plugins and renderers work on one shared structure instead of live DOM.

## Requirements

### Requirement: Scene is a tree of plain nodes

A chart's scene SHALL be a tree of nodes. Each node has an SVG element name, attributes, class names, children and optional text. Scenes SHALL be creatable and inspectable without a DOM or browser environment.

#### Scenario: Scene in Node.js

- **WHEN** a chart's scene is built in Node.js without any DOM implementation
- **THEN** the scene is built without errors and contains the same nodes as in a browser for the same size

### Requirement: Immutable nodes with a builder API

Scene nodes SHALL be immutable. They SHALL offer a chainable builder API with the 1.x `Svg` method names for setting attributes, adding and removing classes, appending, removing and replacing children, setting text and clearing children. Every builder call SHALL return a new node and leave the original unchanged. Nodes SHALL NOT offer `parent()` or `root()` navigation.

#### Scenario: Customizing a point in compose

- **WHEN** a compose listener returns `node.addClass('highlight').attr({ r: 8 })` for a point node
- **THEN** the rendered point element has the class `highlight` and `r="8"`, and the node the listener received is unchanged

#### Scenario: Replacing a node

- **WHEN** a compose listener returns a newly created `circle` node for a point node
- **THEN** the output contains the circle at that position in the tree and not the original point

#### Scenario: Dropping a node

- **WHEN** a compose listener returns `null` for a grid line node
- **THEN** the output does not contain that grid line

### Requirement: Scene tree functions

The library SHALL provide functions to create nodes, to find nodes by role and data context, and to map a scene into a new scene. Mapping SHALL reuse unchanged subtrees.

#### Scenario: Mapping keeps unchanged subtrees

- **WHEN** a `scene` listener maps the scene and changes only the bar nodes of series 0
- **THEN** the returned scene shares every subtree that contains no changed node with the original scene

### Requirement: Semantic roles and data context

Every node created by a chart layer or axis SHALL carry its role (e.g. `point`, `line`, `area`, `bar`, `slice`, `grid`, `label`, `series`) and its data context. Neither SHALL appear in the output unless explicitly rendered as attributes. Each built-in role SHALL have a defined context type, and series-level nodes of every chart type, pies included, SHALL carry their series index (and values their value index).

#### Scenario: Querying nodes by role

- **WHEN** a `scene` listener queries the scene for nodes with role `bar` in series 0
- **THEN** it receives exactly the bar nodes of the first series

#### Scenario: Querying pie slices by series

- **WHEN** a `scene` listener queries a pie chart's scene for nodes in series 2
- **THEN** it receives the third slice and its label

### Requirement: 1.x-equivalent output structure

For the 1.x chart types, the rendered output SHALL keep the 1.x element structure, class names and `ct:` attributes (e.g. `ct:value`, `ct:meta`). CSS and selectors written for 1.x then keep working.

#### Scenario: Series group classes

- **WHEN** a `lineChart` with two series is rendered
- **THEN** the output contains `g.ct-series.ct-series-a` and `g.ct-series.ct-series-b` groups with `path.ct-line` and `line.ct-point` elements as in 1.x

### Requirement: Stable node identity

Nodes created for data elements SHALL have a key derived from layer, series and value index. That key stays the same across re-renders with the same data shape.

#### Scenario: Re-render keeps keys

- **WHEN** a chart is updated with new values but the same number of series and values
- **THEN** each data node has the same key as the corresponding node before the update

### Requirement: Role-discriminated node types

The scene node type SHALL be discriminated by role: checking a node's role against a built-in role SHALL narrow its context and attributes to that role's types, and querying by a built-in role SHALL return nodes of that role's type. Builder methods SHALL preserve the node's type. Plugins SHALL be able to declare additional roles with their context types.

#### Scenario: Narrowing a point

- **WHEN** a compose listener checks `node.role === 'point'`
- **THEN** `node.ctx.x`, `node.ctx.y` and `node.ctx.valueIndex` type-check as numbers without a cast

#### Scenario: A wrong field

- **WHEN** code reads `ctx.path` on a node narrowed to role `point`
- **THEN** it does not type-check

### Requirement: Band role

The band layer SHALL give its nodes the built-in role `band` (a band's filled path), with a defined context type: the edges it was drawn from and its path. Checking a node's role against it SHALL narrow its context and attributes like the other built-in roles, and `compose` listeners SHALL receive these nodes and be able to change or drop them.

#### Scenario: Dropping a band

- **WHEN** a `compose` listener returns `null` for nodes with role `band`
- **THEN** the output has no band paths, and the rest of the chart is unchanged

### Requirement: Bar direction and stacking in the bar context

The context of a `bar` node SHALL say whether the bar is horizontal (`horizontal`, true when the bar layer draws `horizontalBars`) and whether it's a segment of a stack (`stacked`, true when the bar layer stacks with `accumulate` or `accumulate-relative`; false for `overlap`, which draws every bar from zero). The output SHALL NOT change. On a step axis it SHALL also give the center of the bar's group along that axis in px (`stepCenter`), without `seriesBarDistance` and `offset`.

#### Scenario: A horizontal stacked bar chart

- **WHEN** a `compose` listener receives the bars of `barChart(container, data, { horizontalBars: true, stackBars: true })`
- **THEN** every bar's context has `horizontal: true` and `stacked: true`

#### Scenario: Overlapping bars

- **WHEN** a bar chart has `stackBars: true` and `stackMode: 'overlap'`
- **THEN** every bar's context has `stacked: false`

#### Scenario: Unchanged output

- **WHEN** a bar chart is rendered before and after these fields existed
- **THEN** both outputs are identical
