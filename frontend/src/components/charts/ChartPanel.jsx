import { Chart as ChartJS, CategoryScale, LinearScale, BarElement, ArcElement, LineElement, PointElement, Tooltip, Legend } from "chart.js";

ChartJS.register(CategoryScale, LinearScale, BarElement, ArcElement, LineElement, PointElement, Tooltip, Legend);

export default function ChartPanel({ title, description, panelClass, descriptionClass, chartClass, chart, children }) {
  return <section className={panelClass}>
    <h2>{title}</h2>
    <p className={descriptionClass}>{description}</p>
    <div className={chartClass}>{chart}</div>
    {children}
  </section>;
}
