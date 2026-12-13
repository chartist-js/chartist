import 'chartist/styles.css';
import '@chartist-js/essentials/styles.css';
import { autoScaleAxis, lineChart } from 'chartist';
import { bubbles } from '@chartist-js/essentials';

// A city by its population (millions) and its average rent, the bubble's
// size: how many visitors it gets a year (millions).
const city = (people: number, rent: number, visitors: number) => ({
  value: { x: people, y: rent },
  meta: { size: visitors }
});

lineChart(
  '#chart',
  {
    series: [
      [
        city(2.1, 1450, 30),
        city(3.6, 1900, 12),
        city(8.8, 2600, 20),
        city(0.7, 1100, 2),
        city(4.2, 1750, 45)
      ]
    ]
  },
  {
    low: 0,
    // Bubbles sit by their real X: a scale axis, and no line or points.
    axisX: { type: autoScaleAxis() },
    showLine: false,
    showPoint: false,
    layers: { above: [bubbles({ maxRadius: 28 })] }
  }
);
