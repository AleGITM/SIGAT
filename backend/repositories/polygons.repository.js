const { HttpError } = require("../middleware/http");
const { mapError } = require("./investments.repository");

function createPolygonsRepository(pool) {
  async function query(sql, params) {
    try { return (await pool.query(sql, params)).rows.map(({ data }) => data); }
    catch (error) {
      if (error.code === "22023" || error.code === "23514") {
        throw new HttpError(422, "INVALID_POLYGON", "Revisa la geometría y las propiedades del polígono");
      }
      throw mapError(error);
    }
  }
  return {
    list: (session, ids) => query("SELECT f AS data FROM sigat_api.leer_poligonos_personalizados($1,$2) f", [session, ids]),
    save: async (session, id, version, fields) => (await query(
      "SELECT sigat_api.guardar_poligono_personalizado($1,$2,$3,$4) AS data",
      [session, id, version, fields],
    ))[0],
    remove: (session, id, version) => query(
      "SELECT sigat_api.eliminar_poligono_personalizado($1,$2,$3) AS data", [session, id, version],
    ),
  };
}

module.exports = { createPolygonsRepository };
