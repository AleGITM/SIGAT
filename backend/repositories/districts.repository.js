const columns = 'codigo, "comunaId", comuna, provincia, numero, nombre, tipo, poblacion, viviendas, area, "anioCensal", fuente, "fuenteNombre"';
const geometryColumn = ", geometry";

const searchKey = (value) => value.trim().normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const districtCode = (value) => value.replace(/^0(?=\d{6}$)/, "");

function createDistrictsRepository(pool) {
  return {
    async list({ anio = "2024", comuna, tipo, buscar, geometria }) {
      const { rows } = await pool.query(`
        SELECT ${columns}${geometria === "true" ? geometryColumn : ""}
        FROM sigat_api.distritos_censales_ediciones
        WHERE "anioCensal" = $1 AND ($2::text IS NULL OR "comunaId" = $2)
          AND ($3::text IS NULL OR tipo = $3)
        ORDER BY "comunaId", numero
      `, [anio, comuna ?? null, tipo ?? null]);
      if (!buscar) return rows;
      const term = searchKey(buscar);
      return rows.filter(({ codigo, nombre, numero, comunaId }) =>
        searchKey(`${nombre} ${codigo} ${codigo.padStart(7, "0")} ${numero} ${comunaId}`).includes(term)
      );
    },
    async find(codigo, anio = "2024") {
      const { rows } = await pool.query(`
        SELECT ${columns}${geometryColumn}
        FROM sigat_api.distritos_censales_ediciones
        WHERE "anioCensal" = $1 AND codigo = $2
      `, [anio, districtCode(codigo)]);
      return rows[0] ?? null;
    },
  };
}

module.exports = { createDistrictsRepository };
