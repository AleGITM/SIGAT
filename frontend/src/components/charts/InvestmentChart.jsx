import { Chart as ChartJS, ArcElement, BarController, BarElement, BubbleController, CategoryScale, DoughnutController,
  Filler, Legend, LineController, LineElement, LinearScale, PointElement, RadarController, RadialLinearScale,
  ScatterController, Tooltip } from "chart.js";
import { Chart } from "react-chartjs-2";
import useReducedMotion from "../../hooks/useReducedMotion";
import { buildInvestmentChart, effectiveChart } from "./investmentCharts";

ChartJS.register(ArcElement, BarController, BarElement, BubbleController, CategoryScale, DoughnutController, Filler,
  Legend, LineController, LineElement, LinearScale, PointElement, RadarController, RadialLinearScale, ScatterController, Tooltip);

export function ChartTypeSelect({ model, selected, onChange, label = "Gráfico" }) {
  const { mode, choices } = effectiveChart(model, selected);
  if (choices.length < 2) return null;
  return <label className="investment-chart-type">{label}<select value={mode} onChange={(event) => onChange(event.target.value)}>
    {choices.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
  </select></label>;
}

export default function InvestmentChart({ model, selected, label }) {
  const reduced = useReducedMotion();
  const { mode } = effectiveChart(model, selected);
  if (!mode) return null;
  const config = buildInvestmentChart(model, mode, reduced);
  return <Chart key={mode} {...config} role="img" aria-label={label} data-chart-mode={mode} />;
}
