export const money = new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 });
export const number = new Intl.NumberFormat("es-CL");
export const surface = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 1 });

const dateParts = { day: "2-digit", month: "2-digit", year: "numeric" };
const dateOnly = new Intl.DateTimeFormat("es-CL", { ...dateParts, timeZone: "UTC" });
const localDate = new Intl.DateTimeFormat("es-CL", { ...dateParts, timeZone: "America/Santiago" });

export const calendarDate = (value) => value ? dateOnly.format(new Date(value)) : "Sin informar";
export const registeredDate = (value) => value ? localDate.format(new Date(value)) : "Sin informar";
