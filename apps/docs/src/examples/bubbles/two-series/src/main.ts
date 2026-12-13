import 'chartist/styles.css';
import '@chartist-js/essentials/styles.css';
import { autoScaleAxis, lineChart } from 'chartist';
import { bubbles, legend } from '@chartist-js/essentials';

// Each value is a shop: months open, monthly sales (thousands) and, as
// the size, its customers per day.
const shop = (months: number, sales: number, customers: number) => ({
  value: { x: months, y: sales },
  meta: { size: customers }
});

lineChart(
  '#chart',
  {
    series: [
      {
        name: 'Bakeries',
        data: [shop(6, 22, 140), shop(18, 35, 310), shop(30, 41, 220)]
      },
      {
        name: 'Cafes',
        data: [shop(4, 18, 90), shop(12, 27, 180), shop(26, 52, 420)]
      }
    ]
  },
  {
    low: 0,
    axisX: { type: autoScaleAxis() },
    showLine: false,
    showPoint: false,
    // Both series share one size scale: 420 customers is the largest
    // bubble, whichever series it is in.
    layers: { above: [bubbles({ maxRadius: 30 }), legend()] }
  }
);
