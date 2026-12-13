import { autoScaleAxis, findAll, type AxisDefinition } from 'chartist';
import { run as runChart } from '../test/run.ts';
import { bubbles, type BubblesOptions } from './bubbles.ts';

const axes: AxisDefinition[] = [
  { id: 'x', side: 'bottom', type: autoScaleAxis() },
  { id: 'y', side: 'left', type: autoScaleAxis() }
];

const point = (x: number, y: number, size?: number) => ({
  value: { x, y },
  ...(size !== undefined && { meta: { size } })
});

function draw(series: unknown[], options: BubblesOptions = {}) {
  const result = runChart([bubbles(options)], axes, { series });
  return { ...result, nodes: findAll(result.scene, { role: 'bubble' }) };
}

const area = (radius: number) => Math.PI * radius ** 2;

describe('bubbles', () => {
  it('draws a circle per value at its position', () => {
    const {
      nodes,
      axes: created,
      layout
    } = draw([[point(1, 2, 10), point(3, 4, 20)]]);
    expect(nodes).toHaveLength(2);
    for (const bubble of nodes) {
      expect(bubble.name).toBe('circle');
      expect(bubble.classes).toEqual(['ct-bubble']);
      const { value } = bubble.ctx;
      expect(bubble.attrs.cx).toBeCloseTo(
        layout.area.x1 + created.x!.project(value)
      );
      expect(bubble.attrs.cy).toBeCloseTo(
        layout.area.y1 - created.y!.project(value)
      );
    }
  });

  it('gives the largest size the max radius', () => {
    const { nodes } = draw([[point(1, 1, 5), point(2, 2, 50)]], {
      maxRadius: 30
    });
    const radius = (size: number) =>
      nodes.find(bubble => bubble.ctx.size === size)!.attrs.r;
    expect(radius(50)).toBeCloseTo(30);
    expect(radius(5)).toBeLessThan(30);
  });

  it('keeps the area in proportion to the size', () => {
    const { nodes } = draw(
      [[point(1, 1, 10), point(2, 2, 20), point(3, 3, 40)]],
      {
        maxRadius: 20
      }
    );
    const areaOf = (size: number) =>
      area(nodes.find(bubble => bubble.ctx.size === size)!.attrs.r);
    // Twice the size, twice the area; four times the size, four times.
    expect(areaOf(20) / areaOf(10)).toBeCloseTo(2);
    expect(areaOf(40) / areaOf(10)).toBeCloseTo(4);
    expect(areaOf(40) / areaOf(20)).toBeCloseTo(2);
  });

  it('raises bubbles that would be smaller than the min radius', () => {
    const { nodes } = draw([[point(1, 1, 1), point(2, 2, 1000)]], {
      maxRadius: 20,
      minRadius: 4
    });
    const radius = (size: number) =>
      nodes.find(bubble => bubble.ctx.size === size)!.attrs.r;
    // sqrt(1 / 1000) * 20 is about 0.63 px: the floor applies.
    expect(radius(1)).toBe(4);
    expect(radius(1000)).toBeCloseTo(20);
  });

  it('has no floor by default', () => {
    const { nodes } = draw([[point(1, 1, 1), point(2, 2, 10000)]]);
    const small = nodes.find(bubble => bubble.ctx.size === 1)!;
    expect(small.attrs.r).toBeCloseTo(0.24);
    expect(small.ctx.radius).toBe(small.attrs.r);
  });

  it('draws larger bubbles first within a series', () => {
    const { nodes } = draw([
      [point(1, 1, 5), point(2, 2, 50), point(3, 3, 20)]
    ]);
    expect(nodes.map(bubble => bubble.ctx.size)).toEqual([50, 20, 5]);
  });

  it('sorts each series on its own, in series order', () => {
    const { nodes } = draw([
      [point(1, 1, 5), point(2, 2, 30)],
      [point(3, 3, 100), point(4, 4, 10)]
    ]);
    // The second series' large bubble comes after the first series' small
    // one: sizes are only sorted inside a series.
    expect(
      nodes.map(bubble => [bubble.ctx.seriesIndex, bubble.ctx.size])
    ).toEqual([
      [0, 30],
      [0, 5],
      [1, 100],
      [1, 10]
    ]);
  });

  it('compares sizes across series', () => {
    const { nodes } = draw([[point(1, 1, 10)], [point(2, 2, 40)]], {
      maxRadius: 20
    });
    const [first, second] = [0, 1].map(index =>
      nodes.find(bubble => bubble.ctx.seriesIndex === index)!
    );
    expect(second.attrs.r).toBeCloseTo(20);
    expect(area(second.attrs.r) / area(first.attrs.r)).toBeCloseTo(4);
  });

  it('draws the series option with its chart-wide index', () => {
    const result = runChart([bubbles({ series: [1] })], axes, {
      series: [[point(1, 1, 1)], [point(2, 2, 2)]]
    });
    const nodes = findAll(result.scene, { role: 'bubble' });
    expect(nodes).toHaveLength(1);
    expect(nodes[0].ctx.seriesIndex).toBe(1);
  });

  it('leaves out values without a usable size', () => {
    const { nodes } = draw([
      [
        point(1, 1, 10),
        point(2, 2),
        point(3, 3, 0),
        point(4, 4, -5),
        point(5, 5, Number.NaN),
        { value: { x: 6, y: 6 }, meta: 'big' },
        null
      ]
    ]);
    expect(nodes.map(bubble => bubble.ctx.size)).toEqual([10]);
  });

  it('reads a numeric meta as the size', () => {
    const { nodes } = draw([[{ value: { x: 1, y: 1 }, meta: 7 }]]);
    expect(nodes.map(bubble => bubble.ctx.size)).toEqual([7]);
  });

  it('reads the size with the size option', () => {
    const { nodes } = draw(
      [[{ value: { x: 1, y: 2 }, meta: { population: 900 } }]],
      {
        size: ({ meta, value }) =>
          (meta as { population: number }).population + value.y
      }
    );
    expect(nodes.map(bubble => bubble.ctx.size)).toEqual([902]);
  });

  it('draws the max radius when all sizes are equal', () => {
    const { nodes } = draw([[point(1, 1, 5), point(2, 2, 5)]], {
      maxRadius: 18
    });
    expect(nodes.map(bubble => bubble.attrs.r)).toEqual([18, 18]);
  });

  it('draws nothing without sizes', () => {
    expect(draw([[point(1, 1), point(2, 2)]]).nodes).toEqual([]);
  });

  it('replaces the class with classNames', () => {
    const { nodes } = draw([[point(1, 1, 3)]], {
      classNames: { bubble: 'dot' }
    });
    expect(nodes[0].classes).toEqual(['dot']);
  });

  it('groups each series with its letter class by default', () => {
    const result = runChart([bubbles()], axes, {
      series: [[point(1, 1, 1)], [point(2, 2, 2)]]
    });
    const groups = findAll(result.scene, { role: 'series' });
    expect(groups.map(group => group.classes)).toEqual([
      ['ct-series', 'ct-series-a'],
      ['ct-series', 'ct-series-b']
    ]);
    expect(groups.map(group => group.ctx.seriesIndex)).toEqual([0, 1]);
  });

  it("uses a series' own class instead of its letter class", () => {
    const result = runChart([bubbles()], axes, {
      series: [
        { name: 'Mine', className: 'mine', data: [point(1, 1, 1)] },
        { name: 'Plain', data: [point(2, 2, 2)] }
      ]
    });
    const groups = findAll(result.scene, { role: 'series' });
    expect(groups.map(group => group.classes)).toEqual([
      ['ct-series', 'mine'],
      ['ct-series', 'ct-series-b']
    ]);
    expect(groups[0].ctx.series).toMatchObject({
      name: 'Mine',
      className: 'mine'
    });
  });

  it('replaces the series class with classNames.series', () => {
    const result = runChart(
      [bubbles({ classNames: { series: 'group' } })],
      axes,
      {
        series: [
          { className: 'mine', data: [point(1, 1, 1)] },
          [point(2, 2, 2)]
        ]
      }
    );
    const groups = findAll(result.scene, { role: 'series' });
    expect(groups.map(group => group.classes)).toEqual([
      ['group', 'mine'],
      ['group', 'group-b']
    ]);
  });

  it('rejects radii that make no sense', () => {
    expect(() => bubbles({ minRadius: -1 })).toThrow(/minRadius/);
    expect(() => bubbles({ maxRadius: 0 })).toThrow(/maxRadius/);
    expect(() => bubbles({ minRadius: 10, maxRadius: 5 })).toThrow(/minRadius/);
    expect(() => bubbles({ maxRadius: Number.NaN })).toThrow(/maxRadius/);
  });
});
