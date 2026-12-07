const { HttpError } = require("../middleware/http");
const { isCut } = require("../config/permissions");

const required = (check) => ({ check, required: true });
const optional = (check) => ({ check, required: false });
const text = (max) => (value) => typeof value === "string" && value.trim().length > 0 && value.length <= max;
const oneOf = (...values) => (value) => values.includes(value);
const integer = (min, max = Number.MAX_SAFE_INTEGER) =>
  (value) => Number.isSafeInteger(value) && value >= min && value <= max;
const numeric = (check) => (value) => typeof value === "string" && /^\d+$/.test(value) && check(Number(value));

function fields(source, schema, part) {
  if (!source || typeof source !== "object" || Array.isArray(source)) {
    throw new HttpError(400, "VALIDATION_ERROR", `${part} debe ser un objeto`);
  }
  const errors = [];
  for (const key of Object.keys(source)) {
    if (!Object.hasOwn(schema, key)) errors.push({ field: key, issue: "Campo no admitido" });
  }
  for (const [key, rule] of Object.entries(schema)) {
    if (!Object.hasOwn(source, key)) {
      if (rule.required) errors.push({ field: key, issue: "Campo obligatorio" });
    } else if (!rule.check(source[key])) {
      errors.push({ field: key, issue: "Valor inválido" });
    }
  }
  if (errors.length) throw new HttpError(400, "VALIDATION_ERROR", `${part} inválidos`, errors);
  return { ...source };
}

function validate({ params = {}, query = {}, body } = {}) {
  return (req, res, next) => {
    if (body && !req.is("application/json")) {
      throw new HttpError(415, "UNSUPPORTED_BODY", "Se requiere application/json");
    }
    req.input = { params: fields(req.params, params, "Parámetros"), query: fields(req.query, query, "Filtros") };
    if (body) req.input.body = fields(req.body, body, "Datos");
    next();
  };
}

module.exports = { fields, validate, required, optional, text, integer, numeric, oneOf, isCut };
