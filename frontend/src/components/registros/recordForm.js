import { locationCoordinates, proposedLocation } from "../../services/recordLocation.js";
import { firstInvestmentYear, lastInvestmentYear } from "../../config/investmentYears.js";

const validDate = (value) => {
  if (!/^(?!0000)[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

export const financialDateRange = (year) => ({ min: `${year}-01-01`, max: `${year}-12-31` });

function financialDateError(value, year, original, field) {
  if (!value) {
    if (original?.[field]) return "No puedes eliminar una fecha financiera registrada.";
    if (original) return "";
    return field === "fechaAsignacion" ? "Ingresa la fecha de asignación." : "Ingresa la fecha presupuestaria.";
  }
  if (!validDate(value)) return "Ingresa una fecha válida.";
  return Number(value.slice(0, 4)) === year ? "" : `La fecha debe corresponder al año de inversión ${year}.`;
}

export const unavailableZoneDecision = "Selecciona una zona compatible con la comuna o elige «Sin zona asignada» para retirar la asignación.";

const validAmount = (value) => String(value).trim() !== "" && Number.isSafeInteger(Number(value)) && Number(value) >= 0;

export function validateRecordDraft(draft, { resource, original, reason, subareas, zoneUnavailable, form }) {
  const errors = {};
  for (const input of form.elements) {
    if (!input.name || !input.willValidate || input.validity.valid) continue;
    errors[input.name] = input.validity.valueMissing ? "Campo obligatorio." : input.validationMessage;
  }
  if (!draft.nombre.trim()) errors.nombre = "Ingresa un nombre.";
  if (!draft.comunaId) errors.comunaId = "Selecciona una comuna.";
  if (!subareas.some((entry) => entry.id === draft.subareaId)) errors.subareaId = "Selecciona una subárea disponible para esta área.";
  if (zoneUnavailable) errors.zona_id = unavailableZoneDecision;
  const year = Number(draft.anio);
  if (!Number.isInteger(year) || year > lastInvestmentYear || (year < firstInvestmentYear && year !== Number(original?.anio))) {
    errors.anio = `El año debe estar entre ${firstInvestmentYear} y ${lastInvestmentYear}.`;
  }
  const dateField = resource ? "fechaAsignacion" : "fechaPresupuestaria";
  const dateError = financialDateError(draft[dateField], year, original, dateField);
  if (dateError) errors[dateField] = dateError;
  if (!resource && !original) {
    draft.financiamiento?.nuevos.forEach((item, index) => {
      const issue = financialDateError(item.fechaAsignacion, year, null, "fechaAsignacion");
      if (issue) errors[`recurso-fecha-${index}`] = issue;
    });
  }
  const amount = resource ? "monto_asignado" : "presupuesto";
  if (!validAmount(draft[amount])) errors[amount] = "Ingresa un monto entero en CLP entre 0 y 9.007.199.254.740.991.";
  if (!resource) {
    for (const key of ["fechaInicio", "fechaTermino"]) {
      if (draft[key] && !validDate(draft[key])) errors[key] = "Ingresa una fecha válida de cuatro dígitos de año.";
    }
    if (!errors.fechaInicio && !errors.fechaTermino && draft.fechaInicio && draft.fechaTermino && draft.fechaTermino < draft.fechaInicio) {
      errors.fechaTermino = "Debe ser igual o posterior a la fecha de inicio.";
    }
  }
  if (draft.cambiarUbicacion) {
    if (!locationCoordinates(draft)) errors.latitud ||= "Ingresa coordenadas dentro del rango WGS 84.";
    else {
      try { proposedLocation(draft); }
      catch (error) { errors.fuenteUbicacion = error.message; }
    }
  }
  if (original && !reason.trim()) errors.justificacion = "Justifica la modificación.";
  return errors;
}

export function serverFieldErrors(failure) {
  return Object.fromEntries((Array.isArray(failure.details) ? failure.details : [])
    .filter(({ field, issue }) => typeof field === "string" && typeof issue === "string")
    .map(({ field, issue }) => [field, issue]));
}
