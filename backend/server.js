const { loadConfig } = require("./config/env");
const { createPool } = require("./config/database");
const { createApp } = require("./app");

async function start() {
  const config = loadConfig();
  const pool = createPool(config.database);
  const authPool = config.identity ? createPool({ ...config.database, ...config.identity }) : null;
  const geoPool = createPool({ ...config.database, max: 2, application_name: "sigat_territorio" });
  const geoCancellationPool = createPool({ ...config.database, max: 2, connectionTimeoutMillis: 750,
    application_name: "sigat_territorio_cancelacion" });
  const app = createApp({ config, pool, authPool, geoPool, geoCancellationPool });
  const server = app.listen(config.port, config.host);
  let stopping = false;

  async function shutdown() {
    if (stopping) return;
    stopping = true;
    const deadline = setTimeout(() => {
      console.error("El cierre excedió el tiempo previsto");
      process.exit(1);
    }, 10000);
    deadline.unref();
    try {
      if (server.listening) {
        await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
      }
    } catch (error) {
      console.error("Error al cerrar HTTP:", error.code || error.name);
      process.exitCode = 1;
    } finally {
      try {
        await Promise.all([pool.end(), authPool?.end(), geoPool.end(), geoCancellationPool.end()]);
      } catch (error) {
        console.error("Error al cerrar PostgreSQL:", error.code || error.name);
        process.exitCode = 1;
      } finally {
        clearTimeout(deadline);
      }
    }
  }

  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
  server.once("error", (error) => {
    console.error("Error al iniciar HTTP:", error.code || error.name);
    process.exitCode = 1;
    void shutdown();
  });
  server.once("listening", () => console.log(`Servidor SIGAT iniciado en ${config.host}:${server.address().port}`));
}

start().catch((error) => {
  console.error("No se pudo iniciar SIGAT:", error.message);
  process.exitCode = 1;
});
