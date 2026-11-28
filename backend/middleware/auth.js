const { HttpError } = require("./http");
const { hasPermission, isCut, ROLES } = require("../config/permissions");

const forbidden = () => new HttpError(403, "FORBIDDEN", "No tienes permiso para esta operación");

function authenticate(auth) {
  return async (req, res, next) => {
    const match = /^Bearer ([^\s]+)$/i.exec(req.get("Authorization") ?? "");
    if (!match) throw new HttpError(401, "AUTH_REQUIRED", "Se requiere un token Bearer");
    req.user = await auth.getIdentity(auth.verifyToken(match[1]));
    next();
  };
}

function authorize({ permission, roles } = {}) {
  return (req, res, next) => {
    if (!req.user) return next(new HttpError(401, "AUTH_REQUIRED", "Se requiere autenticación"));
    if ((roles && !roles.includes(req.user.role)) || (permission && !hasPermission(req.user.role, permission))) {
      return next(forbidden());
    }
    next();
  };
}

function municipalScope({ loadOriginal, destination } = {}) {
  return async (req, res, next) => {
    if (!req.user) throw new HttpError(401, "AUTH_REQUIRED", "Se requiere autenticación");
    if (req.user.role !== ROLES.FUNCIONARIO) return next();
    const assigned = req.user.comunaId;
    const target = destination?.(req);
    if (!isCut(assigned) || (target !== undefined && target !== assigned)) throw forbidden();
    if (loadOriginal) {
      const original = await loadOriginal(req);
      if (!original) throw new HttpError(404, "RECORD_NOT_FOUND", "Registro no encontrado");
      if (original.comunaId !== assigned) throw forbidden();
      req.originalRecord = original;
    } else if (target === undefined) {
      throw forbidden();
    }
    next();
  };
}

module.exports = { authenticate, authorize, municipalScope };
