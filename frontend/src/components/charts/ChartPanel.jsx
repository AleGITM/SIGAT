export default function ChartPanel({ title, description, panelClass, descriptionClass, chartClass, controls, chart, children }) {
  return <section className={panelClass}>
    <h2>{title}</h2>
    {description && <p className={descriptionClass}>{description}</p>}
    {controls && <div className="investment-chart-controls">{controls}</div>}
    {chart && <div className={chartClass}>{chart}</div>}
    {children}
  </section>;
}
