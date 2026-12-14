import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdir, mkdtemp, realpath, rm, stat } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import react from "@vitejs/plugin-react";
import { createServer } from "vite";

const frontend = fileURLToPath(new URL("../../", import.meta.url));
const database = fileURLToPath(new URL("../../../database/", import.meta.url));
const require = createRequire(new URL("../../../backend/app.js", import.meta.url));
const run = promisify(execFile);
const host = "127.0.0.1";

export const records = {
  local: "Mejoramiento de plaza",
  outside: "Conectividad de barrio",
  workflow: "Flujo de solicitudes en navegador",
  contract: "Registro de prueba para el contrato comunal",
};

export function assertNoExternalTarget(env) {
  assert.ok(!Object.hasOwn(env, "SIGAT_BROWSER_URL"),
    "Elimina SIGAT_BROWSER_URL: la suite solo admite su propio entorno aislado.");
}

export function assertIsolatedDatabase(actual, expected) {
  assert.deepEqual(actual, { database: expected.database, cluster: expected.cluster, socket: true },
    "La conexión no pertenece a la base y al clúster efímeros de la suite.");
}

export async function startBrowserEnvironment(t, { seedZones = true } = {}) {
  assertNoExternalTarget(process.env);
  assert.notEqual(process.platform, "win32", "La suite requiere un socket Unix privado de PostgreSQL.");
  const { createApp } = require("./app");
  const { createPool } = require("./config/database");
  const { Client } = require("pg");
  const { hash } = require("bcrypt");
  const root = await mkdtemp(join(tmpdir(), "sigat-browser-"));
  let shortRoot = root;
  const dataDir = join(root, "pg");
  const marker = `sigat_browser_${randomBytes(8).toString("hex")}`;
  const dbName = "sigat_pruebas_reportes";
  const bootstrapUser = "sigat_browser_bootstrap";
  let server, vite, pool, authPool, postgres, postgresClosed;
  t.after(async () => {
    try {
      if (vite) await vite.close();
      if (server?.listening) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    } finally {
      try {
        await Promise.all([pool?.end(), authPool?.end()]);
      } finally {
        if (postgres?.pid && postgres.exitCode === null && postgres.signalCode === null) postgres.kill("SIGINT");
        await postgresClosed;
        if (shortRoot !== root) await rm(shortRoot, { recursive: true, force: true });
        await rm(root, { recursive: true, force: true, maxRetries: 3 });
      }
    }
  });

  // Usa una ruta corta cuando TMPDIR supera el límite de longitud de los sockets Unix.
  if (Buffer.byteLength(join(root, "s", ".s.PGSQL.5432")) >= 100) shortRoot = await mkdtemp("/tmp/sigat-browser-socket-");
  const socket = join(shortRoot, "s");
  const endpoint = { host: socket, port: 5432, connectionTimeoutMillis: 1500, ssl: false };
  await mkdir(socket, { mode: 0o700 });
  assert.equal((await stat(socket)).mode & 0o777, 0o700);
  // psql y el migrador reciben exclusivamente las coordenadas del clúster de esta ejecución.
  const pgEnvironment = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("PG")));
  Object.assign(pgEnvironment, { PGHOST: socket, PGPORT: String(endpoint.port), PGUSER: bootstrapUser, PGCONNECT_TIMEOUT: "2" });
  const exec = (command, args) => run(command, args, { env: pgEnvironment, timeout: 60_000 });
  await exec("initdb", ["-D", dataDir, "-U", bootstrapUser, "--auth=trust", "--no-locale", "--encoding=UTF8"]);
  postgres = spawn("postgres", ["-D", dataDir, "-h", "", "-k", socket, "-p", String(endpoint.port),
    "-c", "unix_socket_permissions=0700", "-c", `cluster_name=${marker}`],
  { env: pgEnvironment, stdio: ["ignore", "ignore", "pipe"] });
  let startupError;
  let output = "";
  postgres.stderr.on("data", (chunk) => { output = (output + chunk).slice(-4000); });
  postgres.on("error", (error) => { startupError = error; });
  postgresClosed = new Promise((resolve) => postgres.once("close", resolve));
  for (let attempt = 0; ; attempt++) {
    if (startupError) throw startupError;
    assert.equal(postgres.exitCode, null, output);
    try { await exec("pg_isready", ["-q", "-d", "postgres"]); break; }
    catch (error) {
      if (![1, 2].includes(error.code) || attempt === 49) throw error;
      await pause(100);
    }
  }

  const connectionCheck = `SELECT current_database() AS database, current_setting('cluster_name') AS cluster,
    inet_server_addr() IS NULL AS socket`;
  async function withBootstrap(name, operation) {
    const client = new Client({ ...endpoint, database: name, user: bootstrapUser });
    await client.connect();
    try {
      assertIsolatedDatabase((await client.query(connectionCheck)).rows[0], { database: name, cluster: marker });
      const { rows: [config] } = await client.query(`SELECT current_setting('data_directory') AS data,
        current_setting('listen_addresses') AS tcp, current_setting('unix_socket_directories') AS socket`);
      assert.equal(await realpath(config.data), await realpath(dataDir));
      assert.equal(await realpath(config.socket), await realpath(socket));
      assert.equal(config.tcp, "");
      return await operation(client);
    } finally {
      await client.end();
    }
  }

  await withBootstrap("postgres", (client) => client.query(`CREATE DATABASE ${dbName}`));
  await withBootstrap(dbName, async (client) => {
    await exec("psql", ["-X", "-w", "-q", "-d", dbName, "-f", join(database, "scripts/bootstrap.sql")]);
    await exec("python3", [join(database, "scripts/migrar.py"), dbName]);
    const { rows: [{ count }] } = await client.query("SELECT count(*)::int FROM sigat.zonas_referencia");
    assert.equal(count, 0, "Las migraciones dejan vacío el catálogo de zonas");
    await exec("psql", ["-X", "-w", "-q", "-d", dbName, "-v", `sigat_sin_zonas=${!seedZones}`, "-f", join(database, "fixtures/pruebas.sql")]);
  });

  const destinationZoneId = seedZones ? await withBootstrap(dbName, async (client) => {
    const { rows: [zone] } = await client.query(`
      INSERT INTO sigat.zonas_referencia(tipo,nombre,comuna_cut,geom,fuente_id)
      SELECT 'geografica',z.nombre,'06101',l.geom,z.fuente_id
      FROM sigat.zonas_referencia z CROSS JOIN sigat.limites_comunales l
      WHERE z.id=2 AND l.comuna_cut='06101'
      RETURNING id
    `);
    return Number(zone.id);
  }) : null;

  const password = randomBytes(24).toString("hex");
  const authLogin = "sigat_pruebas_auth";
  await withBootstrap(dbName, async (client) => {
    await client.query(`CREATE ROLE ${authLogin} LOGIN; GRANT sigat_auth TO ${authLogin} WITH INHERIT TRUE, SET FALSE`);
    await client.query("UPDATE sigat.usuarios SET password_hash=$1 WHERE email LIKE '%@fixtures.invalid'", [await hash(password, 12)]);
  });
  const poolConfig = { ...endpoint, database: dbName, query_timeout: 5000, max: 4 };
  pool = createPool({ ...poolConfig, user: "sigat_app" });
  authPool = createPool({ ...poolConfig, user: authLogin });
  for (const connection of [pool, authPool]) {
    assertIsolatedDatabase((await connection.query(connectionCheck)).rows[0], { database: dbName, cluster: marker });
  }

  const config = { origins: [], jwtSecret: randomBytes(32).toString("hex"), jwtTtl: 3600, secureCookies: false };
  server = createApp({ config, pool, authPool }).listen(0, host);
  await once(server, "listening");
  const apiOrigin = `http://${host}:${server.address().port}`;
  const login = await fetch(`${apiOrigin}/api/auth/login`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "admin@fixtures.invalid", password }),
  });
  assert.equal(login.status, 200, "El administrador sintético debe iniciar sesión.");
  const cookie = login.headers.get("set-cookie").split(";")[0];
  for (const [nombre, comunaId] of [[records.local, "06301"], [records.outside, "06101"], [records.workflow, "06301"], [records.contract, "06301"]]) {
    const response = await fetch(`${apiOrigin}/api/recursos`, {
      method: "POST",
      headers: { cookie, "Content-Type": "application/json", "Idempotency-Key": randomUUID() },
      body: JSON.stringify({ nombre, comunaId, descripcion: "", categoria_id: 2, subareaId: "espacios-plazas",
        ...(seedZones && { zona_id: 1 }), anio: 2027, fechaAsignacion: "2027-01-15", prioridad: "Media", monto_asignado: 1000 }),
    });
    assert.equal(response.status, 201, `El recurso sintético debe crearse: ${nombre}`);
  }
  const logout = await fetch(`${apiOrigin}/api/auth/logout`, { method: "POST", headers: { cookie } });
  assert.equal(logout.status, 200);

  vite = await createServer({
    configFile: false, root: frontend, envDir: root, cacheDir: join(root, "vite"), plugins: [react()],
    server: { host, port: 0, strictPort: true, hmr: false, proxy: { "/api": apiOrigin } },
  });
  await vite.listen();
  const origin = new URL(`http://${host}:${vite.httpServer.address().port}`);
  config.origins.push(origin.origin);
  async function shortenSession(token, seconds) {
    const jwt = require("jsonwebtoken");
    const claims = jwt.verify(token, config.jwtSecret, { algorithms: ["HS256"], issuer: "sigat-api", audience: "sigat" });
    const exp = Math.floor(Date.now() / 1000) + seconds;
    await withBootstrap(dbName, (client) => client.query("UPDATE sigat.sesiones SET expira_en=to_timestamp($1) WHERE id=$2", [exp, claims.jti]));
    return jwt.sign({ ...claims, exp }, config.jwtSecret, { algorithm: "HS256" });
  }
  async function seedVerifiedResources(resources) {
    await withBootstrap(dbName, async (client) => {
      for (const { nombre, monto, zona, comunaId = "06301", areaId = 2, subareaId = "espacios-plazas", coordinates = [-70.984, -34.582] } of resources) {
        await client.query(`INSERT INTO sigat.recursos(nombre,comuna_cut,area_id,subarea_slug,zona_id,anio,prioridad,monto_asignado,fecha_asignacion,
          ubicacion_geom,ubicacion_fuente_id,ubicacion_verificada_en,creado_por,actualizado_por)
          SELECT $1,$2,$8,$7,$3,2098,'Media',$4,DATE '2098-01-15',
            public.ST_SetSRID(public.ST_MakePoint($5,$6),4326),f.id,now(),u.id,u.id
          FROM sigat.fuentes f CROSS JOIN sigat.usuarios u
          WHERE f.conjunto='fixture' AND u.email='admin@fixtures.invalid'`, [nombre, comunaId, zona, monto, ...coordinates, subareaId, areaId]);
      }
    });
  }
  async function swapResourceLocations(first, second) {
    await withBootstrap(dbName, async (client) => {
      const { rowCount } = await client.query(`UPDATE sigat.recursos r SET ubicacion_geom=otro.ubicacion_geom
        FROM sigat.recursos otro WHERE r.nombre IN ($1,$2) AND otro.nombre IN ($1,$2)
        AND r.nombre<>otro.nombre AND r.anio=2098 AND otro.anio=2098`, [first, second]);
      assert.equal(rowCount, 2);
    });
  }
  async function setZoneActive(id, active) {
    await withBootstrap(dbName, (client) =>
      client.query("UPDATE sigat.zonas_referencia SET activa=$2 WHERE id=$1", [id, active]));
  }
  async function seedSpatialProjects(projects) {
    await withBootstrap(dbName, async (client) => {
      for (const { name, budget, point, resources, state = "En ejecución" } of projects) {
        await client.query(`
          WITH project AS (
            INSERT INTO sigat.proyectos(nombre,comuna_cut,area_id,subarea_slug,anio,prioridad,presupuesto,fecha_presupuestaria,
              estado,ubicacion_geom,ubicacion_fuente_id,ubicacion_verificada_en,creado_por,actualizado_por)
            SELECT $1,'06301',2,'espacios-plazas',2098,'Media',$2,DATE '2098-01-15',$6,
              public.ST_SetSRID(public.ST_MakePoint($3,$4),4326),f.id,now(),u.id,u.id
            FROM sigat.fuentes f CROSS JOIN sigat.usuarios u
            WHERE f.conjunto='fixture' AND u.email='admin@fixtures.invalid'
            RETURNING *
          )
          INSERT INTO sigat.proyecto_recursos(proyecto_id,recurso_id,comuna_cut,area_id,anio,creado_por)
          SELECT p.id,r.id,p.comuna_cut,p.area_id,p.anio,p.creado_por
          FROM project p CROSS JOIN sigat.recursos r WHERE r.nombre=ANY($5)`,
        [name, budget, ...point, resources, state]);
      }
    });
  }
  async function officialBounds(kind) {
    return withBootstrap(dbName, async (client) => {
      const sql = kind === "district"
        ? "SELECT geom FROM sigat.distritos_censales WHERE anio_censal=2024 AND codigo='630101'"
        : "SELECT geom FROM sigat.comunas_geoespaciales WHERE cut='06301'";
      const { rows: [bounds] } = await client.query(`SELECT public.ST_XMin(g.geom) AS west,
        public.ST_YMin(g.geom) AS south, public.ST_YMax(g.geom) AS north FROM (${sql}) g`);
      return bounds;
    });
  }
  return { origin, password, shortenSession, seedVerifiedResources, seedSpatialProjects, swapResourceLocations, setZoneActive, destinationZoneId, officialBounds };
}
