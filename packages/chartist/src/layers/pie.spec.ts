import { estimateText, type MeasureStyle } from '../render/measure';
import { chart } from '../chart/chart';
import { createPhaseEmitter } from '../pipeline/emitter';
import { runPipeline } from '../pipeline/phases';
import { findAll } from '../scene/tree';
import {
  determineAnchorPosition,
  moveLabel,
  pie,
  type PieLayerOptions
} from './pie';

function scene(
  series: unknown[],
  options: PieLayerOptions = {},
  labels?: string[],
  measureStyle?: MeasureStyle
) {
  return runPipeline(
    createPhaseEmitter(),
    {
      data: { labels, series },
      coordinates: 'polar',
      padding: 0,
      layers: [pie(options)]
    },
    { width: 200, height: 200, measureText: estimateText, measureStyle }
  ).scene;
}

describe('layers/pie', () => {
  describe('series classes on labels', () => {
    it.each([false, true])(
      'keeps the series index when zero slices are skipped (donut: %s)',
      donut => {
        const labels = findAll(
          scene([0, 6, 7], { donut, ignoreEmptyValues: true }),
          { role: 'label' }
        );
        expect(labels.map(label => label.classes)).toEqual([
          ['ct-label', 'ct-series-b'],
          ['ct-label', 'ct-series-c']
        ]);
      }
    );

    it('uses each series custom class on its label', () => {
      const labels = findAll(
        scene([
          { value: 2, className: 'apples highlighted' },
          { value: 3, className: 'pears' }
        ]),
        { role: 'label' }
      );
      expect(labels.map(label => label.classes)).toEqual([
        ['ct-label', 'apples', 'highlighted'],
        ['ct-label', 'pears']
      ]);
    });

    it('does not add an undefined class when the label class is unset', () => {
      const [label] = findAll(
        scene([2], { classNames: { label: undefined } }),
        { role: 'label' }
      );
      expect(label.classes).toEqual(['ct-series-a']);
    });

    it('uses the overridden label and series classes', () => {
      const labels = findAll(
        scene([2, 3], {
          classNames: { label: 'caption', series: 'dataset' }
        }),
        { role: 'label' }
      );
      expect(labels.map(label => label.classes)).toEqual([
        ['caption', 'dataset-a'],
        ['caption', 'dataset-b']
      ]);
    });
  });

  it('uses the configured donut track class', () => {
    const track = findAll(
      scene([], {
        donut: true,
        donutTrack: true,
        classNames: { donutTrack: 'custom-track' }
      })
    ).find(node => node.name === 'circle');
    expect(track?.classes).toEqual(['custom-track']);
  });

  it('leaves track width to CSS unless donutWidth is given', () => {
    const track = (options: PieLayerOptions) =>
      findAll(
        scene(
          [],
          { donut: true, donutTrack: true, ...options },
          undefined,
          () => '20px'
        )
      ).find(node => node.name === 'circle')!;
    expect(track({}).attrs).toMatchObject({ r: 90 });
    expect(track({}).attrs['stroke-width']).toBeUndefined();
    expect(track({ donutWidth: 40 }).attrs).toMatchObject({
      r: 80,
      'stroke-width': 40
    });
  });

  it('keeps the track behind slices when an empty donut receives data', () => {
    const container = document.createElement('div');
    const handle = chart(container, {
      data: { series: [] },
      coordinates: 'polar',
      width: 200,
      height: 200,
      layers: [pie({ donut: true, donutTrack: true })]
    });
    try {
      expect(container.querySelectorAll('.ct-donut-track')).toHaveLength(1);
      expect(container.querySelector('.ct-slice-donut')).toBeNull();

      handle.update({ data: { series: [3, 2] } });

      const track = container.querySelector('.ct-donut-track')!;
      const slices = container.querySelectorAll('.ct-slice-donut');
      expect(container.querySelectorAll('.ct-donut-track')).toHaveLength(1);
      expect(slices).toHaveLength(2);
      slices.forEach(slice => {
        expect(
          track.compareDocumentPosition(slice) &
            Node.DOCUMENT_POSITION_FOLLOWING
        ).toBeTruthy();
      });
    } finally {
      handle.destroy();
    }
  });

  it('draws in polar coordinates only', () => {
    expect(() =>
      runPipeline(
        createPhaseEmitter(),
        { data: { series: [1] }, layers: [pie()] },
        { width: 100, height: 100, measureText: estimateText }
      )
    ).toThrow('Layer "pie" does not support cartesian coordinates');
  });

  it('slices carry the 1.x draw data', () => {
    const [first] = findAll(scene([1, 3]), { role: 'slice' });
    expect(first.ctx).toMatchObject({
      value: 1,
      totalDataSum: 4,
      index: 0,
      startAngle: 0,
      endAngle: 90,
      radius: 100
    });
    expect(first.ctx?.center).toEqual({ x: 100, y: 100 });
  });

  describe('the start angle', () => {
    const paths = (series: number[], options: PieLayerOptions) =>
      findAll(scene(series, options), { role: 'slice' }).map(
        slice => slice.attrs.d
      );

    it('draws every slice from a negative angle', () => {
      expect(paths([1, 1, 1, 1], { startAngle: -90 })).toEqual([
        'M100,0A100,100,0,0,0,0,100L100,100Z',
        'M200,100A100,100,0,0,0,99.651,0.001L100,100Z',
        'M100,200A100,100,0,0,0,199.999,99.651L100,100Z',
        'M0,100A100,100,0,0,0,100.349,199.999L100,100Z'
      ]);
    });

    it.each([-90, -200, -400])(
      'draws %s° like the same angle a turn or two later',
      startAngle => {
        for (const donut of [false, true]) {
          expect(paths([3, 1, 2], { donut, startAngle, total: 9 })).toEqual(
            paths([3, 1, 2], { donut, startAngle: startAngle + 720, total: 9 })
          );
        }
      }
    );

    it.each([-90, 0, 90, 270])('draws no slices for zeros from %s°', angle => {
      const slices = findAll(scene([0, 0], { startAngle: angle }), {
        role: 'slice'
      });
      expect(slices).toHaveLength(2);
      for (const { attrs, ctx } of slices) {
        expect(ctx).toMatchObject({ startAngle: angle, endAngle: angle });
        const [, from, to] = /^M(.+?)A100,100,0,0,0,(.+?)L/.exec(
          String(attrs.d)
        )!;
        expect(to).toBe(from);
      }
    });
  });

  it('donut widths in px and percent shrink the radius by half the width', () => {
    expect(
      findAll(scene([1], { donut: true, donutWidth: 20 }), { role: 'slice' })[0]
        .ctx?.radius
    ).toBe(90);
    expect(
      findAll(scene([1], { donut: true, donutWidth: '50%' }), {
        role: 'slice'
      })[0].ctx?.radius
    ).toBe(75);
    expect(
      findAll(scene([1], { donut: true, donutWidth: 20 }), { role: 'slice' })[0]
        .attrs.style
    ).toBe('stroke-width: 20px');
  });

  describe('a slice that fills the circle (#1302)', () => {
    /**
     * The centre of each arc of a path, as a renderer finds it from the
     * arc's endpoints (the SVG endpoint-to-centre conversion, rx = ry).
     */
    function arcCentres(d: string) {
      const numbers = '(-?[\\d.]+)';
      const start = d.match(new RegExp(`^M${numbers},${numbers}`))!;
      let x = Number(start[1]);
      let y = Number(start[2]);
      const arcs = d.matchAll(
        new RegExp(
          `A${numbers},${numbers},0,([01]),([01]),${numbers},${numbers}`,
          'g'
        )
      );
      return Array.from(arcs, ([, r, , large, sweep, ex, ey]) => {
        const [x2, y2] = [Number(ex), Number(ey)];
        const half = Math.hypot(x2 - x, y2 - y) / 2;
        const h = Math.sqrt(Math.max(0, Number(r) ** 2 - half ** 2));
        const sign = large === sweep ? -1 : 1;
        const centre = {
          x: (x + x2) / 2 + (sign * h * -(y2 - y)) / (2 * half),
          y: (y + y2) / 2 + (sign * h * (x2 - x)) / (2 * half)
        };
        [x, y] = [x2, y2];
        return centre;
      });
    }

    it.each([34, 120, 150])(
      'is drawn around the centre from %s°',
      startAngle => {
        for (const donut of [false, true]) {
          const [slice] = findAll(scene([5], { donut, startAngle }), {
            role: 'slice'
          });
          const centres = arcCentres(String(slice.attrs.d));
          expect(centres).toHaveLength(2);
          for (const centre of centres) {
            expect(Math.abs(centre.x - 100)).toBeLessThan(0.01);
            expect(Math.abs(centre.y - 100)).toBeLessThan(0.01);
          }
        }
      }
    );

    it('starts at the start angle, and a pie closes at the centre', () => {
      const [, slice] = findAll(scene([0, 5, 0], { startAngle: 90 }), {
        role: 'slice'
      });
      expect(slice.attrs.d).toBe(
        'M200,100A100,100,0,0,0,0,100A100,100,0,0,0,200,100L100,100Z'
      );
    });

    it('a value above the total fills the circle too', () => {
      const [slice] = findAll(scene([150], { donut: true, total: 100 }), {
        role: 'slice'
      });
      expect(slice.attrs.d).toBe(
        'M100,30A70,70,0,0,0,100,170A70,70,0,0,0,100,30'
      );
    });
  });

  it('leaves the donut width to CSS unless donutWidth is given', () => {
    const [slice] = findAll(scene([1, 2], { donut: true }), { role: 'slice' });
    expect(slice.attrs.style).toBeUndefined();
    // Laid out for the stylesheet's default width of 60px.
    expect(slice.ctx?.radius).toBe(70);
    expect(
      findAll(scene([1, 2], { donut: true, donutWidth: 60 }), {
        role: 'slice'
      })[0].attrs.style
    ).toBe('stroke-width: 60px');
  });

  describe('lays out a donut for the stylesheet width (#1493)', () => {
    const slice = (options: PieLayerOptions, measureStyle?: MeasureStyle) =>
      findAll(scene([1, 2], options, undefined, measureStyle), {
        role: 'slice'
      })[0];

    it('reads the stroke width of a donut slice', () => {
      const measureStyle = vi.fn(() => '20px');
      const ring = slice({ donut: true }, measureStyle);
      expect(measureStyle).toHaveBeenCalledWith('stroke-width', {
        classes: ['ct-slice-donut']
      });
      expect(ring.ctx?.radius).toBe(90);
      // Still drawn by CSS.
      expect(ring.attrs.style).toBeUndefined();
    });

    it('puts outside labels on the outer edge of the measured ring', () => {
      const [label] = findAll(
        scene(
          [1, 1],
          { donut: true, labelPosition: 'outside' },
          undefined,
          () => '20px'
        ),
        { role: 'label' }
      );
      expect(Math.hypot(label.ctx!.x - 100, label.ctx!.y - 100)).toBeCloseTo(
        100
      );
    });

    it('reads the slice class from classNames', () => {
      const measureStyle = vi.fn(() => '20px');
      slice(
        { donut: true, classNames: { sliceDonut: 'ring wide' } },
        measureStyle
      );
      expect(measureStyle).toHaveBeenCalledWith('stroke-width', {
        classes: ['ring', 'wide']
      });
    });

    it('uses donutWidth when set, and 60px for values not in px', () => {
      const measureStyle = vi.fn(() => '20px');
      expect(
        slice({ donut: true, donutWidth: 40 }, measureStyle).ctx?.radius
      ).toBe(80);
      expect(measureStyle).not.toHaveBeenCalled();
      for (const value of [
        'var(--ct-donut-width, 60px)',
        '10%',
        '',
        undefined
      ]) {
        expect(slice({ donut: true }, () => value).ctx?.radius).toBe(70);
      }
    });

    it("doesn't measure for a pie", () => {
      const measureStyle = vi.fn(() => '20px');
      expect(slice({}, measureStyle).ctx?.radius).toBe(100);
      expect(measureStyle).not.toHaveBeenCalled();
    });
  });

  describe('donut labels follow labelPosition', () => {
    // Donut ring in the middle at 70 (100 minus half the 60px width); the
    // first slice's label is at 30 degrees.
    const firstLabel = (options: PieLayerOptions) => {
      const [label] = findAll(scene([1, 2, 3], { donut: true, ...options }), {
        role: 'label'
      });
      return [label.attrs.dx, label.attrs.dy] as number[];
    };
    const at = (radius: number) => [
      100 + radius * Math.sin(Math.PI / 6),
      100 - radius * Math.cos(Math.PI / 6)
    ];

    it('inside (the default) puts them on the middle of the ring', () => {
      expect(firstLabel({})).toEqual(at(70).map(v => expect.closeTo(v)));
      expect(firstLabel({ labelPosition: 'inside' })).toEqual(
        at(70).map(v => expect.closeTo(v))
      );
    });

    it('outside puts them on the outer edge of the ring', () => {
      expect(firstLabel({ labelPosition: 'outside' })).toEqual(
        at(100).map(v => expect.closeTo(v))
      );
      expect(firstLabel({ labelPosition: 'outside', donutWidth: 20 })).toEqual(
        at(100).map(v => expect.closeTo(v))
      );
    });

    it('center puts them in the middle, moved by labelOffset', () => {
      expect(firstLabel({ labelPosition: 'center' })).toEqual([100, 100]);
      expect(firstLabel({ labelPosition: 'center', labelOffset: 10 })).toEqual(
        at(10).map(v => expect.closeTo(v))
      );
    });
  });

  describe('preventOverlappingLabelOffset', () => {
    // Two labels 100px apart on one line: they overlap for texts longer
    // than 100 / 12 characters.
    const positions = (labels?: string[], options: PieLayerOptions = {}) =>
      findAll(
        scene(
          [1, 1],
          { preventOverlappingLabelOffset: 12, ...options },
          labels
        ),
        { role: 'label' }
      ).map(label => [label.attrs.dx, label.attrs.dy]);
    const apart = positions(['1', '1']);

    it('measures the drawn text when there are no labels', () => {
      expect(positions()).toEqual(apart);
      // The length of "undefined" would move the second label.
      expect(positions(['undefined', 'undefined'])).not.toEqual(apart);
    });

    it('measures the formatted text, not the label entry', () => {
      expect(
        positions(['A long label', 'A long label'], {
          labelInterpolationFnc: value => String(value)[0]
        })
      ).toEqual(apart);
    });
  });

  it('a single value puts its label in the center', () => {
    const [label] = findAll(scene([5]), { role: 'label' });
    expect([label.attrs.dx, label.attrs.dy]).toEqual([100, 100]);
  });

  describe('line breaks in labels', () => {
    const labelsOf = (labels: string[], options: PieLayerOptions = {}) =>
      findAll(scene([60, 40], options, labels), { role: 'label' });

    it('draws each line as a tspan, centered on the anchor', () => {
      const oneLine = labelsOf(['Apples', 'Pears']);
      const twoLines = labelsOf(['Apples\n60%', 'Pears\n40%']);
      twoLines.forEach((label, index) => {
        const { dx: x, dy: y } = oneLine[index].attrs;
        expect(label.name).toBe('text');
        expect(label.classes).toEqual([
          'ct-label',
          `ct-series-${index ? 'b' : 'a'}`
        ]);
        expect(label.attrs).toEqual({
          x,
          y,
          'text-anchor': oneLine[index].attrs['text-anchor']
        });
        expect(label.content).toBeUndefined();
        expect(
          label.children.map(span => [span.name, span.attrs, span.content])
        ).toEqual([
          ['tspan', { x, dy: '-0.6em' }, index ? 'Pears' : 'Apples'],
          ['tspan', { x, dy: '1.2em' }, index ? '40%' : '60%']
        ]);
      });
      expect(twoLines[0].ctx).toMatchObject({
        kind: 'pie',
        text: 'Apples\n60%',
        x: oneLine[0].ctx.x,
        y: oneLine[0].ctx.y
      });
    });

    it('moves a longer block up by half its height', () => {
      const [label] = labelsOf(['A\nB\nC', 'D']);
      expect(label.children.map(span => span.attrs.dy)).toEqual([
        '-1.2em',
        '1.2em',
        '1.2em'
      ]);
    });

    it('splits the text labelInterpolationFnc returns', () => {
      const [label] = labelsOf(['Apples', 'Pears'], {
        labelInterpolationFnc: (value, index) => `${value}\n${index}`
      });
      expect(label.children.map(span => span.content)).toEqual(['Apples', '0']);
    });

    it('keeps a label without a line break a text without tspans', () => {
      const [label] = labelsOf(['Apples', 'Pears']);
      expect(label.children).toEqual([]);
      expect(label.content).toBe('Apples');
      expect(Object.keys(label.attrs)).toEqual(['dx', 'dy', 'text-anchor']);
    });
  });

  it('ignoreEmptyValues keeps an empty group for the zero value', () => {
    const result = scene([1, 0, 2], { ignoreEmptyValues: true });
    expect(findAll(result, { role: 'slice' })).toHaveLength(2);
    expect(result.children).toHaveLength(4);
    expect(result.children[1].children).toHaveLength(0);
  });

  it('label anchors follow the side and direction', () => {
    const center = { x: 0, y: 0 };
    expect(determineAnchorPosition(center, { x: 1, y: 0 }, 'explode')).toBe(
      'start'
    );
    expect(determineAnchorPosition(center, { x: -1, y: 0 }, 'explode')).toBe(
      'end'
    );
    expect(determineAnchorPosition(center, { x: 1, y: 0 }, 'neutral')).toBe(
      'middle'
    );
  });

  it('moveLabel shifts overlapping labels up and left', () => {
    const label = { x: 10, y: 10 };
    moveLabel(label, { x: 10, y: 10 }, 5, 2);
    expect(label).toEqual({ x: 5, y: 5 });
  });
});
