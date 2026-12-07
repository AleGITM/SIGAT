export const money = new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 });
export const number = new Intl.NumberFormat("es-CL");
export const surface = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 1 });

const dateOnly = new Intl.DateTimeFormat("es-CL", { dateStyle: "short", timeZone: "UTC" });
const localDate = new Intl.DateTimeFormat("es-CL", { dateStyle: "short", timeZone: "America/Santiago" });

export const calendarDate = (value) => value ? dateOnly.format(new Date(value)) : "Sin informar";
export const registeredDate = (value) => value ? localDate.format(new Date(value)) : "Sin informar";
