const { Pool } = require("pg");

function createPool(config) {
  const pool = new Pool(config);
  pool.on("error", (error) => console.error("Error en conexión PostgreSQL inactiva:", error.code || error.name));
  return pool;
}

module.exports = { createPool };
