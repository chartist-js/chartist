import 'chartist/styles.css';
import { band, barChart } from 'chartist';

// Visits per day. Saturday and Sunday are the steps from 5 to 7.
barChart(
  '#chart',
  {
    labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    series: [[320, 410, 390, 450, 380, 140, 120]]
  },
  { layers: { below: [band({ axis: 'x', low: 5, high: 7 })] } }
);
