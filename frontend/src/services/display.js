import { comunasDemo } from "../data/demoData.js";

export const money = new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 });
export const communeName = (id) => comunasDemo.find((comuna) => comuna.id === id)?.nombre ?? "Ámbito regional";
export const municipalityName = (id) => comunasDemo.find((comuna) => comuna.id === id)?.municipalidad ?? "Sin municipalidad asignada";
