import { firstInvestmentYear, lastInvestmentYear } from "../config/investmentYears.js";

export const months = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
export const quarters = ["T1 · Ene–Mar", "T2 · Abr–Jun", "T3 · Jul–Sep", "T4 · Oct–Dic"];
export const subdivisions = {
  mensual: { key: "mes", label: "Mes", options: months },
  trimestral: { key: "trimestre", label: "Trimestre", options: quarters },
  semestral: { key: "semestre", label: "Semestre", options: ["S1 · Ene–Jun", "S2 · Jul–Dic"] },
};
export const periodKeys = ["periodicidad", ...Object.values(subdivisions).map(({ key }) => key)];

export function readPeriod(params, allowAll = false) {
  const value = params.get("anio");
  const anio = /^\d{4}$/.test(value) && Number(value) >= 1900 && Number(value) <= lastInvestmentYear
    ? value : String(firstInvestmentYear);
  const periodicidad = params.get("periodicidad");
  const index = (key, max) => {
    const n = Number(params.get(key));
    return String(Number.isInteger(n) && n >= 1 && n <= max ? n : 1);
  };
  if (Object.hasOwn(subdivisions, periodicidad)) {
    const { key, options } = subdivisions[periodicidad];
    return { anio, periodicidad, [key]: index(key, options.length) };
  }
  return { anio: allowAll && value === "todos" ? "" : anio };
}

export function periodLabel({ periodicidad, mes, trimestre, semestre, anio }, year = anio) {
  if (periodicidad === "mensual") return months[Number(mes) - 1] + " de " + year;
  if (periodicidad === "semestral") return "S" + semestre + " de " + year;
  if (periodicidad === "trimestral") return "T" + trimestre + " de " + year;
  return year ? String(year) : "Todos los años";
}

export const financialDate = (row) => row.fechaAsignacion ?? row.fechaPresupuestaria;
export const isSubannual = ({ periodicidad }) => Object.hasOwn(subdivisions, periodicidad);

// La fecha es DATE en PostgreSQL. Leer el mes ISO evita desplazarlo por la zona horaria.
export function inPeriod(row, filters) {
  if (!isSubannual(filters)) return true;
  const month = Number(financialDate(row)?.slice(5, 7));
  const { key, options } = subdivisions[filters.periodicidad];
  return Math.ceil(month / (12 / options.length)) === Number(filters[key]);
}
