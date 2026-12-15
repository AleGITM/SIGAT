const { HttpError } = require("./http");

function createLoginLimit({ now = Date.now, windowMs = 15 * 60 * 1000, byAccount = 10, byAddress = 50, capacity = 20_000,
  code = "LOGIN_LIMIT", message = "Demasiados intentos de inicio de sesión. Intenta más tarde.",
} = {}) {
  const attempts = new Map();
  let nextSweep = 0;
  return (req, res, next) => {
    res.set("Cache-Control", "no-store");
    const time = now();
    if (time >= nextSweep) {
      for (const [key, entry] of attempts) if (entry.until <= time) attempts.delete(key);
      nextSweep = time + Math.min(windowMs, 60_000);
    }

    const keys = [
      [`address:${req.ip}`, byAddress],
      [`account:${req.input.body.email.trim().toLowerCase()}`, byAccount],
    ];
    const counters = keys.map(([key, limit]) => {
      const prior = attempts.get(key);
      const entry = prior?.until > time ? prior : { count: 0, until: time + windowMs };
      return { key, limit, entry };
    });
    const blocked = counters.filter(({ entry, limit }) => entry.count >= limit);
    const newKeys = counters.filter(({ key }) => !attempts.has(key)).length;
    if (blocked.length || attempts.size + newKeys > capacity) {
      const waitUntil = blocked.length ? Math.max(...blocked.map(({ entry }) => entry.until)) : nextSweep;
      res.set("Retry-After", String(Math.max(1, Math.ceil((waitUntil - time) / 1000))));
      return next(new HttpError(429, code, message));
    }
    for (const { key, entry } of counters) attempts.set(key, { ...entry, count: entry.count + 1 });
    // Solo los intentos fallidos consumen el cupo. Se cuentan al llegar para
    // frenar intentos simultáneos, y un inicio de sesión exitoso devuelve el suyo.
    res.once?.("finish", () => {
      if (res.statusCode >= 400) return;
      for (const { key, entry } of counters) {
        const current = attempts.get(key);
        if (current?.until === entry.until && current.count > 0) attempts.set(key, { ...current, count: current.count - 1 });
      }
    });
    next();
  };
}

module.exports = { createLoginLimit };
