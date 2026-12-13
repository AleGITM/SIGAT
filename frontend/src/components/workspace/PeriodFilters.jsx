import { firstInvestmentYear } from "../../config/investmentYears";
import { periodKeys, subdivisions } from "../../services/periods";

export default function PeriodFilters({ filters, years, setFilters, allowAll = false }) {
  const { anio, periodicidad = "anual" } = filters;
  const options = [...new Set([firstInvestmentYear, Number(anio), ...years.map(Number)])].filter(Boolean).sort((a, b) => b - a);
  const part = subdivisions[periodicidad];
  function changePeriod(value) {
    const changes = Object.fromEntries(periodKeys.map((key) => [key, null]));
    if (value !== "anual") {
      changes.periodicidad = value;
      changes[subdivisions[value].key] = "1";
    }
    setFilters({ ...changes, anio: anio || String(firstInvestmentYear) });
  }
  return <>
    <label>Periodicidad<select name="periodicidad" value={periodicidad} onChange={(e) => changePeriod(e.target.value)}>
      <option value="anual">Anual</option><option value="semestral">Semestral</option><option value="trimestral">Trimestral</option><option value="mensual">Mensual</option>
    </select></label>
    <label>Año<select name="anio" value={anio} onChange={(e) => setFilters({ anio: e.target.value || "todos" })}>
      {allowAll && periodicidad === "anual" && <option value="">Todos los años</option>}
      {options.map((year) => <option key={year}>{year}</option>)}
    </select></label>
    {part && <label>{part.label}
      <select name={part.key} value={filters[part.key]} onChange={(e) => setFilters({ [part.key]: e.target.value })}>
        {part.options.map((label, i) => <option key={label} value={i + 1}>{label}</option>)}
      </select>
    </label>}
  </>;
}

export function MissingDates({ count, year }) {
  if (!count) return null;
  return <p className="ws-note" role="status">
    {year && <strong>{year} · </strong>}
    {count === 1 ? "Se excluyó 1 registro" : `Se excluyeron ${count} registros`} sin fecha financiera. Consulta el año completo para incluir {count === 1 ? "ese registro" : "esos registros"}.
  </p>;
}
