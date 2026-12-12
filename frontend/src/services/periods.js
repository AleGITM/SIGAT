import { firstInvestmentYear, lastInvestmentYear } from "../config/investmentYears.js";

export const months = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
export const quarters = ["T1 · Ene–Mar", "T2 · Abr–Jun", "T3 · Jul–Sep", "T4 · Oct–Dic"];
export const periodKeys = ["periodicidad", "mes", "trimestre"];

export function readPeriod(params, allowAll = false) {
  const value = params.get("anio");
  const anio = /^\d{4}$/.test(value) && Number(value) >= 1900 && Number(value) <= lastInvestmentYear
    ? value : String(firstInvestmentYear);
  const periodicidad = params.get("periodicidad");
  const index = (key, max) => {
    const n = Number(params.get(key));
    return String(Number.isInteger(n) && n >= 1 && n <= max ? n : 1);
  };
  if (periodicidad === "mensual") return { anio, periodicidad, mes: index("mes", 12) };
  if (periodicidad === "trimestral") return { anio, periodicidad, trimestre: index("trimestre", 4) };
  return { anio: allowAll && value === "todos" ? "" : anio };
}

export function periodLabel({ periodicidad, mes, trimestre, anio }, year = anio) {
  if (periodicidad === "mensual") return months[Number(mes) - 1] + " de " + year;
  if (periodicidad === "trimestral") return "T" + trimestre + " de " + year;
  return year ? String(year) : "Todos los años";
}

export const financialDate = (row) => row.fechaAsignacion ?? row.fechaPresupuestaria;
export const isSubannual = ({ periodicidad }) => periodicidad === "mensual" || periodicidad === "trimestral";

// La fecha es DATE en PostgreSQL. Leer el mes ISO evita desplazarlo por la zona horaria.
export function inPeriod(row, filters) {
  if (!isSubannual(filters)) return true;
  const month = Number(financialDate(row)?.slice(5, 7));
  return filters.periodicidad === "mensual" ? month === Number(filters.mes) : Math.ceil(month / 3) === Number(filters.trimestre);
}
