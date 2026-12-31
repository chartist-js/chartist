import { estimateText } from '../render/measure';
import { createPhaseEmitter, type PhaseEmitter } from '../pipeline/emitter';
import { runPipeline } from '../pipeline/phases';
import type { Layer } from '../pipeline/types';
import { cartesianAxes } from '../scales/cartesian';
import { autoScaleAxis, fixedScaleAxis, stepAxis } from '../scales/factories';
import type { SceneNode } from '../scene/node';
import { findAll } from '../scene/tree';
import { cardinal } from '../interpolation/cardinal';
import { none } from '../interpolation/none';
import { simple } from '../interpolation/simple';
import { step } from '../interpolation/step';
import { band } from './band';
import { bar } from './bar';
import { line } from './line';

const LABELS = ['a', 'b', 'c', 'd', 'e'];

function run(
  series: unknown[],
  layers: Layer[],
  setup: (emitter: PhaseEmitter) => void = () => undefined
) {
  const emitter = createPhaseEmitter();
  setup(emitter);
  return runPipeline(
    emitter,
    {
      data: { labels: LABELS, series },
      axes: cartesianAxes({
        x: { type: stepAxis(), ticks: LABELS },
        y: { type: autoScaleAxis() }
      }),
      layers
    },
    { width: 400, height: 200, measureText: estimateText }
  );
}

const bands = (scene: SceneNode) => findAll(scene, { role: 'band' });

/** The points of a path, rounded, without its commands' control points. */
function points(scene: SceneNode) {
  return bands(scene).map(piece =>
    piece.ctx.path.pathElements.map(e => [
      e.command,
      Math.round(e.x * 100) / 100,
      Math.round(e.y * 100) / 100
    ])
  );
}

describe('layers/band', () => {
  it('needs low and high, or series', () => {
    expect(() => band({ low: 10 })).toThrow(
      'Layer "band": the band needs low and high, or series'
    );
    expect(() => band({})).toThrow('the band needs low and high, or series');
    expect(() => band({ series: ['a'], low: 1 })).toThrow(
      "series can't be combined with low and high"
    );
  });

  it('needs both axes', () => {
    expect(() =>
      runPipeline(
        createPhaseEmitter(),
        { data: { series: [[1]] }, layers: [band({ low: 1, high: 2 })] },
        { width: 100, height: 100, measureText: estimateText }
      )
    ).toThrow('Layer "band" needs an x and a y axis');
  });

  it('draws one path between two series in a band group', () => {
    const { scene } = run(
      [
        { name: 'p10', data: [1, 2, 3, 2, 1] },
        { name: 'p90', data: [4, 6, 7, 5, 4] }
      ],
      [band({ low: 'p10', high: 'p90' })]
    );
    const [group] = scene.children;
    expect(group.name).toBe('g');
    expect(group.classes).toEqual(['ct-band']);
    expect(group.role).toBeUndefined();
    const [piece] = bands(scene);
    expect(bands(scene)).toHaveLength(1);
    expect(piece.name).toBe('path');
    expect(piece.classes).toEqual(['ct-band-area']);
    expect(piece.ctx).toMatchObject({
      low: { seriesIndex: 0 },
      high: { seriesIndex: 1 }
    });
    expect(piece.attrs.d).toMatch(/Z$/);
  });

  it('follows the high series with its upper edge, as the line does', () => {
    const series = [
      { name: 'lo', data: [1, 2, 3, 2, 1] },
      { name: 'hi', data: [4, 6, 7, 5, 4] }
    ];
    const { scene } = run(series, [
      band({ low: 'lo', high: 'hi' }),
      line({ series: ['hi'] })
    ]);
    const [lineNode] = findAll(scene, { role: 'line' });
    const [piece] = bands(scene);
    expect(String(piece.attrs.d).startsWith(String(lineNode.attrs.d))).toBe(
      true
    );
    // Then back along the low series to the start.
    const elements = piece.ctx.path.pathElements;
    const lowLine = findAll(run(series, [line({ series: ['lo'] })]).scene, {
      role: 'line'
    })[0].ctx.path.pathElements;
    expect([elements[5].x, elements[5].y]).toEqual([
      lowLine[4].x,
      lowLine[4].y
    ]);
    expect([elements[9].x, elements[9].y]).toEqual([
      lowLine[0].x,
      lowLine[0].y
    ]);
  });

  it.each([
    ['none', none()],
    ['simple', simple()],
    ['cardinal', cardinal()],
    ['step', step()]
  ])('shares the %s interpolation with the line layer', (_name, lineSmooth) => {
    const series = [
      { name: 'lo', data: [1, 2, 3, 2, 1] },
      { name: 'hi', data: [4, 6, 7, 5, 4] }
    ];
    const { scene } = run(series, [
      band({ low: 'lo', high: 'hi', lineSmooth }),
      line({ series: ['hi'], lineSmooth })
    ]);
    const [lineNode] = findAll(scene, { role: 'line' });
    const [piece] = bands(scene);
    expect(String(piece.attrs.d).startsWith(String(lineNode.attrs.d))).toBe(
      true
    );
  });

  it('covers the minimum to the maximum of a group', () => {
    const series = [
      { name: 'a', data: [1, 5, 3] },
      { name: 'b', data: [4, 2, 6] },
      { name: 'c', data: [2, 3, 1] },
      { name: 'other', data: [10, 10, 10] }
    ];
    const state = run(series, [
      band({ series: ['a', 'b', 'c'], lineSmooth: false })
    ]);
    const { area } = state.layout;
    const y = (v: number) => area.y1 - state.axes.y!.project(v);
    const [piece] = bands(state.scene);
    expect(piece.ctx.series).toEqual([0, 1, 2]);
    expect(piece.ctx.low).toBeUndefined();
    const ys = piece.ctx.path.pathElements.map(e => e.y);
    expect(ys).toEqual([y(4), y(5), y(6), y(1), y(2), y(1)]);
  });

  it('fills the area width between constant edges and widens the axis', () => {
    const state = run([[45, 50, 55]], [band({ low: 40, high: 60 })]);
    const { area } = state.layout;
    const axis = state.axes.y!;
    expect(axis.range!.min).toBeLessThanOrEqual(40);
    expect(axis.range!.max).toBeGreaterThanOrEqual(60);
    const [piece] = bands(state.scene);
    expect(piece.ctx).toMatchObject({
      low: { value: 40 },
      high: { value: 60 }
    });
    const high = area.y1 - axis.project(60);
    const low = area.y1 - axis.project(40);
    expect(points(state.scene)[0]).toEqual(
      [
        ['M', area.x1, high],
        ['L', area.x2, high],
        ['L', area.x2, low],
        ['L', area.x1, low]
      ].map(([c, x, yy]) => [
        c,
        Math.round((x as number) * 100) / 100,
        Math.round((yy as number) * 100) / 100
      ])
    );
    expect(piece.attrs.d).toMatch(/Z$/);
  });

  it('draws constant edges outside a fixed axis range at its end', () => {
    const state = runPipeline(
      createPhaseEmitter(),
      {
        data: { labels: LABELS, series: [[1, 2]] },
        axes: cartesianAxes({
          x: { type: stepAxis(), ticks: LABELS },
          y: { type: autoScaleAxis(), low: 0, high: 10 }
        }),
        layers: [band({ low: 5, high: 20 })]
      },
      { width: 400, height: 200, measureText: estimateText }
    );
    expect(state.axes.y!.range!.max).toBe(10);
    const ys = bands(state.scene)[0].ctx.path.pathElements.map(e => e.y);
    expect(Math.min(...ys)).toBe(state.layout.area.y2);
  });

  it('breaks at a hole in an edge', () => {
    const { scene } = run(
      [
        { name: 'lo', data: [1, 1, 1, 1, 1, 1, 1] },
        { name: 'hi', data: [3, 4, 3, null, 4, 3, 4] }
      ],
      [band({ low: 'lo', high: 'hi' })]
    );
    const pieces = bands(scene);
    expect(pieces).toHaveLength(2);
    // Three values each way before the hole, three after it.
    expect(pieces.map(p => p.ctx.path.pathElements.length)).toEqual([6, 6]);
  });

  it('breaks where no series of a group has a value', () => {
    const { scene } = run(
      [
        [1, 2, null, 4, 5],
        [2, null, null, 3, 6]
      ],
      [band({ series: [0, 1] })]
    );
    expect(bands(scene)).toHaveLength(2);
  });

  it('mixes a constant and a series edge', () => {
    const series = [{ name: 'forecast', data: [3, 5, 4] }];
    const state = run(series, [
      band({ low: 0, high: 'forecast', lineSmooth: false })
    ]);
    const { area } = state.layout;
    const y = (v: number) => area.y1 - state.axes.y!.project(v);
    const [piece] = bands(state.scene);
    expect(piece.ctx).toMatchObject({
      low: { value: 0 },
      high: { seriesIndex: 0 }
    });
    const elements = piece.ctx.path.pathElements;
    expect(elements.map(e => e.y)).toEqual([
      y(3),
      y(5),
      y(4),
      y(0),
      y(0),
      y(0)
    ]);
    // The constant edge runs at the X of the series' values.
    expect(elements.slice(3).map(e => e.x)).toEqual(
      elements
        .slice(0, 3)
        .map(e => e.x)
        .reverse()
    );
    expect(state.axes.y!.range!.min).toBeLessThanOrEqual(0);
  });

  it('draws edges given as values like the same values as series', () => {
    const low = [2, 3, null, 2, 4];
    const high = [6, 8, null, 7, 9];
    const fromSeries = run(
      [
        { name: 'low', data: low },
        { name: 'high', data: high }
      ],
      [band({ low: 'low', high: 'high' })]
    );
    const fromValues = run([[]], [band({ low, high })]);
    expect(points(fromValues.scene)).toEqual(points(fromSeries.scene));
    expect(bands(fromValues.scene)).toHaveLength(2);
    expect(fromValues.axes.y!.range).toEqual(fromSeries.axes.y!.range);
    expect(bands(fromValues.scene)[0].ctx.low).toEqual({
      values: [2, 3, undefined, 2, 4]
    });
  });

  it('draws no series and widens the axis for its own values', () => {
    const layer = band({ low: [1, 2], high: 20 });
    expect(layer.series).toEqual([]);
    const { axes, scene } = run([[5, 6, 7, 8, 9]], [layer, line()]);
    expect(axes.y!.range!.min).toBeLessThanOrEqual(1);
    expect(axes.y!.range!.max).toBeGreaterThanOrEqual(20);
    expect(bands(scene)).toHaveLength(1);
  });

  it('marks values against its own values', () => {
    const { scene } = run(
      [[1, 5, 9]],
      [band({ low: [0, 6, 8], high: [2, 7, 10], mark: true }), line()]
    );
    const marks = findAll(scene, { role: 'point' }).map(point =>
      point.classes.find(c => c.endsWith('-band'))
    );
    expect(marks).toEqual(['ct-in-band', 'ct-out-band', 'ct-in-band']);
  });

  it('takes { x, y } values on a scale X axis', () => {
    const result = runPipeline(
      createPhaseEmitter(),
      {
        data: {
          series: [
            [
              { x: 0, y: 1 },
              { x: 10, y: 3 }
            ]
          ]
        },
        axes: cartesianAxes({
          x: { type: autoScaleAxis() },
          y: { type: autoScaleAxis() }
        }),
        layers: [
          band({
            low: [
              { x: 0, y: 0 },
              { x: 10, y: 1 }
            ],
            high: [
              { x: 0, y: 2 },
              { x: 10, y: 4 }
            ],
            lineSmooth: false
          }),
          line()
        ]
      },
      { width: 400, height: 200, measureText: estimateText }
    );
    const [piece] = bands(result.scene);
    const xs = piece.ctx.path.pathElements.map(e => e.x);
    expect(Math.min(...xs)).toBeCloseTo(result.layout.area.x1);
    expect(Math.max(...xs)).toBeCloseTo(result.layout.area.x2);
  });

  it('takes a series edge by index', () => {
    const { scene } = run(
      [
        [9, 9, 9],
        [1, 2, 3],
        [4, 5, 6]
      ],
      [band({ low: { series: 1 }, high: { series: 2 } })]
    );
    expect(bands(scene)[0].ctx).toMatchObject({
      low: { seriesIndex: 1 },
      high: { seriesIndex: 2 }
    });
  });

  it('lines up with bars with align: center', () => {
    const series = [
      [1, 2, 3, 2, 1],
      [4, 5, 6, 5, 4]
    ];
    const edges = { low: { series: 0 }, high: { series: 1 } };
    const plain = run(series, [band(edges)]);
    const [start] = bands(plain.scene);
    const [center] = bands(
      run(series, [band({ ...edges, align: 'center' })]).scene
    );
    const step = plain.axes.x!.step!;
    expect(
      center.ctx.path.pathElements[0].x - start.ctx.path.pathElements[0].x
    ).toBeCloseTo(step / 2);
    const [lineNode] = findAll(
      run(series, [
        band({ ...edges, align: 'center' }),
        line({ series: [1], align: 'center' })
      ]).scene,
      { role: 'line' }
    );
    expect(String(center.attrs.d).startsWith(String(lineNode.attrs.d))).toBe(
      true
    );
  });

  it('throws for an unknown series', () => {
    expect(() => run([[1, 2]], [band({ low: 'nope', high: 1 })])).toThrow(
      'Chartist: unknown series "nope" in layer "band"'
    );
  });

  it('keeps the series it uses visible to other layers', () => {
    const { scene } = run(
      [
        { name: 'lo', data: [1, 2] },
        { name: 'hi', data: [3, 4] }
      ],
      [band({ low: 'lo', high: 'hi' }), line()]
    );
    expect(findAll(scene, { role: 'line' })).toHaveLength(2);
  });

  it('adds className to its group and takes class names', () => {
    const { scene } = run(
      [[1, 2]],
      [
        band({
          low: 0,
          high: 1,
          className: 'ct-series-c',
          classNames: { band: 'my-band', area: 'my-area' }
        })
      ]
    );
    expect(scene.children[0].classes).toEqual(['my-band', 'ct-series-c']);
    expect(bands(scene)[0].classes).toEqual(['my-area']);
  });

  it('keeps the chart a line chart', () => {
    const layer = band({ low: 0, high: 1 });
    expect(layer.chartType).toBeUndefined();
    expect(layer.coordinates).toEqual(['cartesian']);
    expect(layer.series).toEqual([]);
  });

  describe('axis', () => {
    /** The left, right, top and bottom of each band, in px. */
    const boxes = (scene: SceneNode) =>
      bands(scene).map(({ ctx }) => {
        const xs = ctx.path.pathElements.map(e => e.x);
        const ys = ctx.path.pathElements.map(e => e.y);
        return [
          Math.min(...xs),
          Math.max(...xs),
          Math.min(...ys),
          Math.max(...ys)
        ];
      });

    /** An XY chart with a scale X axis. */
    const runXY = (layers: Layer[], x: object = {}) =>
      runPipeline(
        createPhaseEmitter(),
        {
          data: {
            series: [
              [
                { x: 0, y: 1 },
                { x: 4, y: 3 },
                { x: 10, y: 2 }
              ]
            ]
          },
          axes: cartesianAxes({
            x: { type: fixedScaleAxis(), ...x },
            y: { type: autoScaleAxis() }
          }),
          layers
        },
        { width: 400, height: 200, measureText: estimateText }
      );

    it('shades steps of a step X axis over the full height', () => {
      const state = run(
        [[1, 2, 3, 4, 5]],
        [band({ axis: 'x', low: 1, high: 3 }), line()]
      );
      const { area } = state.layout;
      const step = state.axes.x!.step!;
      expect(boxes(state.scene)).toEqual([
        [area.x1 + step, area.x1 + 3 * step, area.y2, area.y1]
      ]);
      const [piece] = bands(state.scene);
      expect(piece.attrs.d).toMatch(/Z$/);
      expect(piece.ctx).toMatchObject({
        low: { value: 1 },
        high: { value: 3 },
        axis: { dimension: 'x' }
      });
    });

    it("leaves the Y axis's range alone", () => {
      const series = [[100, 200, 300, 250, 150]];
      const plain = run(series, [line()]);
      const banded = run(series, [
        band({ axis: 'x', low: 0, high: 1 }),
        line()
      ]);
      expect(banded.axes.y!.range).toEqual(plain.axes.y!.range);
    });

    it('ends at the chart area on a step axis', () => {
      const state = run([[1, 2]], [band({ axis: 'x', low: -2, high: 99 })]);
      const { area } = state.layout;
      expect(boxes(state.scene)).toEqual([
        [area.x1, area.x2, area.y2, area.y1]
      ]);
    });

    it('shades a range of a scale X axis and widens it', () => {
      const state = runXY([band({ axis: 'x', low: 5, high: 20 }), line()]);
      const { area } = state.layout;
      const axis = state.axes.x!;
      expect(axis.range).toEqual({ min: 0, max: 20 });
      expect(boxes(state.scene)).toEqual([
        [area.x1 + axis.project(5), area.x2, area.y2, area.y1]
      ]);
    });

    it("stops at a scale axis's own low and high", () => {
      const state = runXY([band({ axis: 'x', low: -5, high: 5 })], {
        low: 0,
        high: 10
      });
      const { area } = state.layout;
      expect(state.axes.x!.range).toEqual({ min: 0, max: 10 });
      expect(boxes(state.scene)).toEqual([
        [area.x1, area.x1 + state.axes.x!.project(5), area.y2, area.y1]
      ]);
    });

    it('draws on a Y axis as without axis', () => {
      const series = [[45, 50, 55]];
      expect(
        points(run(series, [band({ axis: 'y', low: 40, high: 60 })]).scene)
      ).toEqual(points(run(series, [band({ low: 40, high: 60 })]).scene));
    });

    it('needs constant edges and a known axis', () => {
      const message = 'Layer "band": axis needs a constant low and high';
      expect(() => band({ axis: 'x', low: 'a', high: 2 })).toThrow(message);
      expect(() => band({ axis: 'x', low: 1, high: [2, 3] })).toThrow(message);
      expect(() => band({ axis: 'x', series: ['a'] })).toThrow(message);
      expect(() =>
        run([[1, 2]], [band({ axis: 'nope', low: 1, high: 2 })])
      ).toThrow('Chartist: unknown axis "nope" in layer "band"');
    });

    const marksOf = (scene: SceneNode, role: 'point' | 'bar') =>
      findAll(scene, { role }).map(n => n.classes.includes('ct-in-band'));

    it('marks points and bars by their place on a step axis', () => {
      const series = [
        [9, 9, 9, 9, 9],
        [1, 1, 1, 1, 1]
      ];
      const weekend = band({ axis: 'x', low: 1, high: 3, mark: true });
      // Points sit at 0, 1, 2 …, on the edges too; bars between them.
      const atStart = [false, true, true, true, false];
      const atCenter = [false, true, true, false, false];
      expect(marksOf(run(series, [weekend, line()]).scene, 'point')).toEqual([
        ...atStart,
        ...atStart
      ]);
      expect(
        marksOf(
          run(series, [weekend, line({ align: 'center' })]).scene,
          'point'
        )
      ).toEqual([...atCenter, ...atCenter]);
      expect(marksOf(run(series, [weekend, bar()]).scene, 'bar')).toEqual([
        ...atCenter,
        ...atCenter
      ]);
    });

    it('marks grouped bars by their step when a group is wider than it', () => {
      const series = Array.from({ length: 4 }, () => [1, 1, 1, 1, 1]);
      const weekend = band({ axis: 'x', low: 1, high: 3, mark: true });
      const { scene, axes } = run(series, [
        weekend,
        bar({ seriesBarDistance: 40 })
      ]);
      expect(axes.x!.step!).toBeLessThan(3 * 40);
      const steps = [false, true, true, false, false];
      expect(marksOf(scene, 'bar')).toEqual(series.flatMap(() => steps));
    });

    it.each([
      ['flat', [30, 50, 70]],
      ['nested', [[30], [50], [70]]]
    ])('marks distributed bars of %s data by their step', (_name, series) => {
      const { scene } = runPipeline(
        createPhaseEmitter(),
        {
          data: { labels: ['a', 'b', 'c'], series },
          axes: cartesianAxes({
            x: { type: stepAxis(), ticks: ['a', 'b', 'c'] },
            y: { type: autoScaleAxis() },
            normalize: { multi: 'y', distributed: true }
          }),
          layers: [
            band({ axis: 'x', low: 1, high: 2, mark: true }),
            bar({ distributeSeries: true })
          ]
        },
        { width: 400, height: 200, measureText: estimateText }
      );
      expect(marksOf(scene, 'bar')).toEqual([false, true, false]);
    });

    it('marks bars drawn on another step axis by their place', () => {
      const { scene } = runPipeline(
        createPhaseEmitter(),
        {
          data: { labels: ['a', 'b', 'c', 'd'], series: [[1, 2, 3, 4]] },
          axes: cartesianAxes([
            { id: 'month', side: 'bottom', type: stepAxis() },
            { id: 'half', side: 'top', type: stepAxis(), ticks: ['1', '2'] },
            { id: 'y', side: 'left', type: autoScaleAxis() }
          ]),
          layers: [
            band({ axis: 'half', low: 1, high: 2, mark: true }),
            bar({ x: 'month' })
          ]
        },
        { width: 400, height: 200, measureText: estimateText }
      );
      expect(marksOf(scene, 'bar')).toEqual([false, false, true, true]);
    });

    it('marks points by their value on a scale axis', () => {
      const { scene } = runXY([
        band({ axis: 'x', low: 4, high: 6, mark: true }),
        line()
      ]);
      expect(marksOf(scene, 'point')).toEqual([false, true, false]);
    });

    it('shades and marks rows and values of horizontal bars', () => {
      const horizontal = (layer: Layer) =>
        runPipeline(
          createPhaseEmitter(),
          {
            data: { labels: ['a', 'b', 'c'], series: [[30, 50, 70]] },
            axes: cartesianAxes({
              x: { type: autoScaleAxis() },
              y: { type: stepAxis(), ticks: ['a', 'b', 'c'] },
              normalize: { multi: 'x' }
            }),
            layers: [layer, bar({ horizontalBars: true })]
          },
          { width: 400, height: 200, measureText: estimateText }
        );
      const values = horizontal(
        band({ axis: 'x', low: 40, high: 60, mark: true })
      );
      const { area } = values.layout;
      const { project } = values.axes.x!;
      expect(boxes(values.scene)).toEqual([
        [area.x1 + project(40), area.x1 + project(60), area.y2, area.y1]
      ]);
      expect(marksOf(values.scene, 'bar')).toEqual([false, true, false]);

      // Without axis, values aren't taken for rows.
      const [[, , top, bottom]] = boxes(
        horizontal(band({ low: 0, high: 50, mark: true })).scene
      );
      expect(top).toBe(bottom);

      const rows = horizontal(band({ axis: 'y', low: 0, high: 1, mark: true }));
      const step = rows.axes.y!.step!;
      expect(boxes(rows.scene)).toEqual([
        [area.x1, area.x2, area.y1 - step, area.y1]
      ]);
      expect(marksOf(rows.scene, 'bar')).toEqual([true, false, false]);
    });
  });

  describe('mark', () => {
    const classesOf = (scene: SceneNode, role: 'point' | 'bar') =>
      findAll(scene, { role }).map(n =>
        n.classes.filter(c => c.endsWith('-band'))
      );

    it('has no refine without mark', () => {
      expect('refine' in band({ low: 40, high: 60 })).toBe(false);
      expect(band({ low: 40, high: 60, mark: true }).refine).toBeTypeOf(
        'function'
      );
    });

    it.each([
      ['before', true],
      ['after', false]
    ])('marks points with the band listed %s the line', (_name, first) => {
      const marking = band({ low: 40, high: 60, mark: true });
      const layers = first ? [marking, line()] : [line(), marking];
      const { scene } = run([[30, 50, 70, 40, 60]], layers);
      expect(classesOf(scene, 'point')).toEqual([
        ['ct-out-band'],
        ['ct-in-band'],
        ['ct-out-band'],
        ['ct-in-band'],
        ['ct-in-band']
      ]);
    });

    it('marks bars, and horizontal bars by their value', () => {
      for (const horizontalBars of [false, true]) {
        const step = { type: stepAxis(), ticks: ['a', 'b', 'c'] };
        const auto = { type: autoScaleAxis() };
        const { scene } = runPipeline(
          createPhaseEmitter(),
          {
            data: { labels: ['a', 'b', 'c'], series: [[30, 50, 70]] },
            axes: cartesianAxes({
              x: horizontalBars ? auto : step,
              y: horizontalBars ? step : auto,
              normalize: {
                multi: horizontalBars ? 'x' : 'y',
                distributed: true
              }
            }),
            layers: [
              bar({ horizontalBars }),
              band({ low: 40, high: 60, mark: true })
            ]
          },
          { width: 400, height: 200, measureText: estimateText }
        );
        expect(classesOf(scene, 'bar')).toEqual([
          ['ct-out-band'],
          ['ct-in-band'],
          ['ct-out-band']
        ]);
      }
    });

    it('marks by the edges at each value index', () => {
      const { scene } = run(
        [
          { name: 'lo', data: [0, 5, 0] },
          { name: 'hi', data: [2, 6, 2] },
          { name: 'values', data: [1, 1, 3] }
        ],
        [
          band({ low: 'lo', high: 'hi', mark: true }),
          line({ series: ['values'] })
        ]
      );
      expect(classesOf(scene, 'point')).toEqual([
        ['ct-in-band'],
        ['ct-out-band'],
        ['ct-out-band']
      ]);
    });

    it('leaves nodes at a hole of the band alone', () => {
      const { scene } = run(
        [
          { name: 'lo', data: [0, null, 0] },
          { name: 'values', data: [1, 1, 1] }
        ],
        [band({ low: 'lo', high: 2, mark: true }), line({ series: [1] })]
      );
      expect(classesOf(scene, 'point')).toEqual([
        ['ct-in-band'],
        [],
        ['ct-in-band']
      ]);
    });

    it('marks nothing without mark', () => {
      const { scene } = run(
        [[30, 50, 70]],
        [band({ low: 40, high: 60 }), line()]
      );
      expect(classesOf(scene, 'point')).toEqual([[], [], []]);
    });

    it('takes class names for the marks', () => {
      const { scene } = run(
        [[30, 50]],
        [
          band({
            low: 40,
            high: 60,
            mark: true,
            classNames: { inBand: 'in', outBand: 'out' }
          }),
          line()
        ]
      );
      expect(findAll(scene, { role: 'point' }).map(p => p.classes)).toEqual([
        ['ct-point', 'out'],
        ['ct-point', 'in']
      ]);
    });

    it('marks before compose listeners see the nodes', () => {
      const seen: string[][] = [];
      const { scene } = run(
        [[30, 50, 70]],
        [band({ low: 40, high: 60, mark: true }), line()],
        emitter =>
          emitter.on('compose', (current: SceneNode) => {
            if (current.role !== 'point') {
              return undefined;
            }
            seen.push(current.classes.filter(c => c.endsWith('-band')));
            // A listener still has the last word.
            return current.ctx.valueIndex === 2 ? null : undefined;
          })
      );
      expect(seen).toEqual([['ct-out-band'], ['ct-in-band'], ['ct-out-band']]);
      expect(findAll(scene, { role: 'point' })).toHaveLength(2);
    });
  });
});
