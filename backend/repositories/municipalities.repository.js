const catalogColumns = 'id, nombre, municipalidad, aliases::text[] AS aliases, provincia, "provinciaId", "regionId", edificio, fotografia';

function normalizeSearch(value) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es-CL").trim();
}

function createMunicipalitiesRepository(pool) {
  return {
    async list({ buscar, provincia }) {
      const { rows } = await pool.query(`
        SELECT ${catalogColumns}
        FROM sigat_api.municipalidades
        WHERE ($1::text IS NULL OR provincia = $1)
        ORDER BY id
      `, [provincia ?? null]);
      if (!buscar) return rows;

      const term = normalizeSearch(buscar);
      return rows.filter(({ id, nombre, municipalidad, aliases }) =>
        normalizeSearch([nombre, municipalidad, id, ...(aliases ?? [])].join(" ")).includes(term)
      );
    },
    async findByCut(cut) {
      const { rows } = await pool.query(`
        SELECT ${catalogColumns}, direccion, telefono, correo, "sitioWeb"
        FROM sigat_api.municipalidades
        WHERE id = $1
      `, [cut]);
      return rows[0] ?? null;
    },
  };
}

module.exports = { createMunicipalitiesRepository };
