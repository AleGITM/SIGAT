import { firstInvestmentYear } from "../../config/investmentYears";
import { months, quarters } from "../../services/periods";

export default function PeriodFilters({ filters, years, setFilters, allowAll = false }) {
  const { anio, periodicidad = "anual", mes, trimestre } = filters;
  const options = [...new Set([firstInvestmentYear, Number(anio), ...years.map(Number)])].filter(Boolean).sort((a, b) => b - a);
  const monthly = periodicidad === "mensual";
  const key = monthly ? "mes" : "trimestre";
  function changePeriod(value) {
    setFilters({
      periodicidad: value === "anual" ? null : value,
      anio: anio || String(firstInvestmentYear),
      mes: value === "mensual" ? "1" : null,
      trimestre: value === "trimestral" ? "1" : null,
    });
  }
  return <>
    <label>Periodicidad<select name="periodicidad" value={periodicidad} onChange={(e) => changePeriod(e.target.value)}>
      <option value="anual">Anual</option><option value="trimestral">Trimestral</option><option value="mensual">Mensual</option>
    </select></label>
    <label>Año<select name="anio" value={anio} onChange={(e) => setFilters({ anio: e.target.value || "todos" })}>
      {allowAll && periodicidad === "anual" && <option value="">Todos los años</option>}
      {options.map((year) => <option key={year}>{year}</option>)}
    </select></label>
    {periodicidad !== "anual" && <label>{monthly ? "Mes" : "Trimestre"}
      <select name={key} value={monthly ? mes : trimestre} onChange={(e) => setFilters({ [key]: e.target.value })}>
        {(monthly ? months : quarters).map((label, i) => <option key={label} value={i + 1}>{label}</option>)}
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
