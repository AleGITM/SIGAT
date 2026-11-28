class HttpError extends Error {
  constructor(status, code, message, details) {
    super(message);
    Object.assign(this, { status, code, details });
  }
}

function send(res, data, status = 200) {
  return res.status(status).json({ status: "OK", data });
}

function notFound(req, res, next) {
  next(new HttpError(404, "NOT_FOUND", "Ruta no encontrada"));
}

function handleError(error, req, res, next) {
  if (res.headersSent) return next(error);
  if (error.type === "entity.parse.failed") {
    error = new HttpError(400, "INVALID_JSON", "El cuerpo JSON es inválido");
  } else if (error.type === "entity.too.large") {
    error = new HttpError(413, "BODY_TOO_LARGE", "El cuerpo excede el tamaño permitido");
  } else if (["encoding.unsupported", "charset.unsupported"].includes(error.type)) {
    error = new HttpError(415, "UNSUPPORTED_BODY", "Codificación del cuerpo no admitida");
  } else if (error instanceof URIError && error.status === 400) {
    error = new HttpError(400, "INVALID_URL", "La URL contiene una codificación inválida");
  } else if (!(error instanceof HttpError)) {
    console.error("Error HTTP inesperado:", error.code || error.name);
    error = new HttpError(500, "INTERNAL_ERROR", "Error interno del servidor");
  }
  if (error.status === 401) res.set("WWW-Authenticate", "Bearer");
  return res.status(error.status).json({
    status: "ERROR", code: error.code, message: error.message,
    ...(error.details ? { details: error.details } : {}),
  });
}

module.exports = { HttpError, send, notFound, handleError };
