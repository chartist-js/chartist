import {
  autoScaleAxis,
  findAll,
  type AxisDefinition,
  type Layer
} from 'chartist';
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

function draw(
  series: unknown[],
  options: BubblesOptions = {},
  layers: Layer[] = []
) {
  const result = runChart([...layers, bubbles(options)], axes, { series });
  return { ...result, nodes: findAll(result.scene, { role: 'bubble' }) };
}

describe('bubbles', () => {
  it('draws a circle per value at its position', () => {
    const {
      nodes,
      axes: created,
      layout
    } = draw([[point(1, 2, 10), point(3, 4, 20)]]);
    expect(nodes).toHaveLength(2);
    const { area } = layout;
    for (const bubble of nodes) {
      expect(bubble.name).toBe('circle');
      expect(bubble.classes).toEqual(['ct-bubble']);
      const { value } = bubble.ctx;
      expect(bubble.attrs.cx).toBeCloseTo(area.x1 + created.x!.project(value));
      expect(bubble.attrs.cy).toBeCloseTo(area.y1 - created.y!.project(value));
    }
  });

  it('gives the smallest size the min radius and the largest the max', () => {
    const { nodes } = draw(
      [[point(1, 1, 5), point(2, 2, 50), point(3, 3, 20)]],
      { minRadius: 3, maxRadius: 30 }
    );
    const radius = (size: number) =>
      nodes.find(node => node.ctx.size === size)!.attrs.r;
    expect(radius(5)).toBeCloseTo(3);
    expect(radius(50)).toBeCloseTo(30);
    expect(radius(20)).toBeGreaterThan(3);
    expect(radius(20)).toBeLessThan(30);
  });

  it('makes the area, not the radius, follow the size', () => {
    // Area is linear in the size between the smallest and the largest.
    const { nodes } = draw(
      [[point(1, 1, 10), point(2, 2, 20), point(3, 3, 40)]],
      {
        minRadius: 5,
        maxRadius: 20
      }
    );
    const area = (size: number) =>
      Math.PI * nodes.find(node => node.ctx.size === size)!.attrs.r ** 2;
    expect((area(40) - area(10)) / (area(20) - area(10))).toBeCloseTo(3);
  });

  it('draws larger bubbles first, so smaller ones stay on top', () => {
    const { nodes } = draw([
      [point(1, 1, 5), point(2, 2, 50), point(3, 3, 20)]
    ]);
    expect(nodes.map(node => node.ctx.size)).toEqual([50, 20, 5]);
  });

  it('compares sizes across series', () => {
    const { nodes } = draw([[point(1, 1, 10)], [point(2, 2, 100)]], {
      minRadius: 2,
      maxRadius: 20
    });
    const [first, second] = [0, 1].map(index =>
      nodes.find(node => node.ctx.seriesIndex === index)!
    );
    expect(first.attrs.r).toBeCloseTo(2);
    expect(second.attrs.r).toBeCloseTo(20);
  });

  it('groups each series with its class, by its chart-wide index', () => {
    const result = runChart([bubbles({ series: [1] })], axes, {
      series: [[point(1, 1, 1)], [point(2, 2, 2)]]
    });
    const bubble = findAll(result.scene, { role: 'bubble' });
    expect(bubble).toHaveLength(1);
    expect(bubble[0].ctx.seriesIndex).toBe(1);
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
    expect(nodes.map(node => node.ctx.size)).toEqual([10]);
  });

  it('reads a numeric meta as the size', () => {
    const { nodes } = draw([[{ value: { x: 1, y: 1 }, meta: 7 }]]);
    expect(nodes.map(node => node.ctx.size)).toEqual([7]);
  });

  it('reads the size with the size option', () => {
    const { nodes } = draw(
      [[{ value: { x: 1, y: 2 }, meta: { population: 900 } }]],
      {
        size: ({ meta, value }) =>
          (meta as { population: number }).population + value.y
      }
    );
    expect(nodes.map(node => node.ctx.size)).toEqual([902]);
  });

  it('draws the largest radius when all sizes are equal', () => {
    const { nodes } = draw([[point(1, 1, 5), point(2, 2, 5)]], {
      maxRadius: 18
    });
    expect(nodes.map(node => node.attrs.r)).toEqual([18, 18]);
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

  it('rejects radii that make no sense', () => {
    expect(() => bubbles({ minRadius: -1 })).toThrow(/minRadius/);
    expect(() => bubbles({ minRadius: 10, maxRadius: 5 })).toThrow(/maxRadius/);
    expect(() => bubbles({ maxRadius: Number.NaN })).toThrow(/maxRadius/);
  });
});
