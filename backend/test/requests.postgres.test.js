const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const jwt = require("jsonwebtoken");
const { once } = require("node:events");
const { createApp } = require("../app");
const { loadConfig } = require("../config/env");
const { createPool } = require("../config/database");

test("solicitudes y lecturas sobreviven al reinicio de Express con PostgreSQL", {
  skip: process.env.SIGAT_REQUESTS_POSTGRES !== "1",
}, async (t) => {
  const config = { ...loadConfig(), secureCookies: true };
  assert.match(config.database.database, /^sigat_pruebas_[a-z0-9_]+$/);
  assert.ok(path.isAbsolute(config.database.host), "Se requiere un socket PostgreSQL local");
  assert.equal(config.database.user, "sigat_app");
  assert.match(config.identity.user, /^sigat_pruebas_[a-z0-9_]+$/);
  assert.ok(process.env.SIGAT_FIXTURE_PASSWORD);

  let server, pool, authPool, base;
  async function stop() {
    if (server?.listening) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await Promise.all([pool?.end(), authPool?.end()]);
    server = pool = authPool = null;
  }
  t.after(stop);
  async function start() {
    pool = createPool(config.database);
    authPool = createPool({ ...config.database, ...config.identity });
    const { rows: [identity] } = await pool.query("SELECT current_database() AS db, inet_server_addr() IS NULL AS socket");
    assert.deepEqual(identity, { db: config.database.database, socket: true });
    server = createApp({ config, pool, authPool }).listen(0, "127.0.0.1");
    await once(server, "listening");
    base = `http://127.0.0.1:${server.address().port}/api`;
  }
  await start();
  async function call(endpoint, { cookie, method = "GET", body, status = 200, headers = {} } = {}) {
    const response = await fetch(base + endpoint, {
      method,
      headers: { ...(cookie && { cookie }), ...(body && { "Content-Type": "application/json" }), ...headers },
      ...(body && { body: JSON.stringify(body) }),
    });
    const result = await response.json();
    if (status !== null) assert.equal(response.status, status, `${method} ${endpoint}: ${JSON.stringify(result)}`);
    return { data: result.data, response, code: result.code, details: result.details };
  }
  async function login(account) {
    const { data, response } = await call("/auth/login", { method: "POST", headers: { "X-SIGAT-Session": "cookie" }, body: {
      email: `${account}@fixtures.invalid`, password: process.env.SIGAT_FIXTURE_PASSWORD,
    } });
    const cookie = response.headers.get("set-cookie");
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /Secure/);
    assert.match(cookie, /SameSite=Strict/);
    assert.equal(data.token, undefined);
    assert.ok(data.expiresAt > data.serverTime);
    const session = await call("/auth/session", { cookie: cookie.split(";")[0] });
    assert.equal(session.data.expiresAt, data.expiresAt);
    assert.ok(session.data.serverTime >= data.serverTime);
    return cookie.split(";")[0];
  }
  const { data: portfolio } = await call("/inversiones");
  const { rows: areas } = await pool.query("SELECT * FROM sigat_api.areas ORDER BY orden");
  assert.deepEqual(portfolio.areas.map(({ subareas, ...area }) => {
    assert.ok(subareas.length > 0);
    return { ...area, id: String(area.id) };
  }), areas);
  assert.equal(areas.length, 8);
  assert.equal(areas.at(-1).icono, "Leaf");
  assert.equal(areas.at(-1).color, "#0D9488");
  assert.match(areas.at(-1).descripcion, /saneamiento comunal/);
  const admin = await login("admin");
  const staff = await login("funcionario");
  const reader = await login("consultor");
  const claims = jwt.decode(admin.split("=")[1]);
  const expired = jwt.sign({ ...claims, exp: Math.floor(Date.now() / 1000) - 1 }, config.jwtSecret, { algorithm: "HS256" });
  await call("/auth/session", { cookie: `sigat_session=${expired}`, status: 401 });
  const fields = { nombre: "Recurso para solicitudes", descripcion: "", comunaId: "06301", categoria_id: 1,
    subareaId: "infra-equipamiento", anio: 2027, prioridad: "Media", monto_asignado: 150000, zona_id: 1 };
  const create = async (kind, body, cookie = staff, key = randomUUID()) => (await call(`/${kind}`, {
    cookie, method: "POST", body, status: 201, headers: { "Idempotency-Key": key },
  })).data;
  const key = randomUUID();
  await call("/recursos", { cookie: staff, method: "POST", body: { ...fields, anio: 2026 },
    headers: { "Idempotency-Key": randomUUID() }, status: 400 });
  const resourceRace = await Promise.all([create("recursos", fields, staff, key), create("recursos", fields, staff, key)]);
  assert.deepEqual(resourceRace[0], resourceRace[1]);
  const independent = await create("recursos", fields);
  assert.notEqual(independent.id, resourceRace[0].id);
  await call("/recursos", { cookie: staff, method: "POST", body: fields, status: 400 });
  const conflict = await call("/recursos", { cookie: staff, method: "POST", body: { ...fields, monto_asignado: 21 },
    headers: { "Idempotency-Key": key }, status: 409 });
  assert.equal(conflict.code, "OPERATION_KEY_CONFLICT");
  const resource = resourceRace[0];
  const elsewhere = await create("recursos", { ...fields, comunaId: "06101" }, admin);
  const submitRequest = (kind, record, campos, options = {}) => call("/solicitudes", {
    cookie: staff, method: "POST", status: 201, headers: { "Idempotency-Key": options.key ?? randomUUID() }, ...options,
    body: { tipo: campos ? "modificacion" : "cancelacion", kind, registroId: record.id, version: record.version,
      justificacion: "Prueba del flujo persistente", ...(options.origin && { revisionOrigenId: options.origin }), ...(campos && { campos }) },
  });
  const invalidYear = await submitRequest("recursos", independent, { ...fields, anio: 2026 }, { status: 422 });
  assert.equal(invalidYear.details[0].field, "anio");
  const submit = async (...args) => (await submitRequest(...args)).data;
  const requests = async (cookie) => (await call("/solicitudes", { cookie })).data;
  const row = async (kind, id) => (await call("/inversiones")).data[kind].find((item) => item.id === id);
  const review = (id, aprobada, cookie = admin, status = 200) => call(`/solicitudes/${id}/resolucion`, {
    cookie, method: "PATCH", body: { aprobada, resolucion: "Resultado de verificación" }, status,
  });
  const zoneKey = randomUUID();
  const unassignedFields = { ...fields, nombre: "Recurso sin zona", anio: 2098, zona_id: null };
  const { zona_id: _zone, ...withoutZone } = unassignedFields;
  const unassigned = await create("recursos", withoutZone, staff, zoneKey);
  assert.deepEqual(await create("recursos", unassignedFields, staff, zoneKey), unassigned);
  assert.equal((await row("recursos", unassigned.id)).zona_id, null);
  const { data: municipal } = await call("/municipalidades/06301");
  assert.equal(municipal.provincia, "Colchagua");

  const local = await create("recursos", { ...fields, nombre: "Recurso con zona comunal", anio: 2098, zona_id: 2 });
  assert.equal((await row("recursos", local.id)).zona_id, 2);
  const invalidZone = await call("/recursos", { cookie: admin, method: "POST", status: 422,
    headers: { "Idempotency-Key": randomUUID() }, body: { ...fields, comunaId: "06101", zona_id: 2 } });
  assert.equal(invalidZone.details[0].field, "zona_id");
  const invalidMove = await submitRequest("recursos", local, { ...fields, comunaId: "06101", zona_id: 2 },
    { cookie: admin, status: 422 });
  assert.equal(invalidMove.details[0].field, "zona_id");
  const noZoneEdit = await submit("recursos", unassigned, { ...withoutZone, nombre: "Recurso sin zona editado" });
  await review(noZoneEdit.id, true);
  const updated = await row("recursos", unassigned.id);
  assert.equal(updated.nombre, "Recurso sin zona editado");
  assert.equal(updated.zona_id, null);
  const noZoneCancel = await submit("recursos", updated, null);
  await review(noZoneCancel.id, true);
  assert.equal((await row("recursos", unassigned.id)).estado, "Cancelado");
  const noZoneHistory = (await requests(staff)).filter((item) => [noZoneEdit.id, noZoneCancel.id].includes(item.id));
  assert.equal(noZoneHistory.length, 2);
  assert.ok(noZoneHistory.every((item) => item.original.zona_id === null && item.aplicado.zona_id === null));
  await call(`/inversiones/recursos/${unassigned.id}`, { status: 404 });

  const zoneRemoval = await submit("recursos", local, { ...fields, nombre: "Recurso con zona comunal", anio: 2098, zona_id: null });
  await review(zoneRemoval.id, true);
  assert.equal((await row("recursos", local.id)).zona_id, null);
  const removalHistory = (await requests(staff)).find(({ id }) => id === zoneRemoval.id);
  assert.equal(removalHistory.original.zona_id, 2);
  assert.equal(removalHistory.aplicado.zona_id, null);

  const ubicacion = { tipo: "propuesta", latitud: -34.586, longitud: -70.99 };
  const proyectoUbicado = await create("proyectos", {
    nombre: "Proyecto con coordenadas declaradas", comunaId: "06301", categoria_id: 1,
    subareaId: "infra-equipamiento", anio: 2096, prioridad: "Media", presupuesto: 2000,
    estado: "En formulación", ubicacion,
  });
  assert.equal((await row("proyectos", proyectoUbicado.id)).ubicacion, null);
  const incompatible = { ...ubicacion, latitud: -34.170, longitud: -70.740 };
  const wrongCommune = await call("/recursos", {
    cookie: staff, method: "POST", status: 422, headers: { "Idempotency-Key": randomUUID() },
    body: { ...fields, ubicacion: incompatible },
  });
  assert.equal(wrongCommune.code, "INVALID_RECORD_FIELD");
  assert.equal(wrongCommune.details[0].field, "latitud");
  await call("/recursos", {
    cookie: staff, method: "POST", status: 400, headers: { "Idempotency-Key": randomUUID() },
    body: { ...fields, ubicacion: { ...ubicacion, verificada: true } },
  });
  const wrongProposal = await submitRequest("recursos", resource, {
    ...fields, ubicacion: incompatible,
  }, { status: 422 });
  assert.equal(wrongProposal.code, "INVALID_RECORD_FIELD");
  await call("/solicitudes", { status: 401 });
  assert.deepEqual(await requests(reader), []);
  await call("/usuarios", { cookie: reader, status: 403 });
  await call("/usuarios", { status: 401 });
  await call("/recursos", { cookie: reader, method: "POST", body: fields,
    headers: { "Idempotency-Key": randomUUID() }, status: 403 });
  await submit("recursos", resource, { ...fields, nombre: "No autorizado" }, { cookie: reader, status: 403 });
  await submit("recursos", resource, null, { cookie: reader, status: 403 });
  const report = (record, cookie, fields = {}, status = 201, key = randomUUID()) => call("/solicitudes", {
    cookie, method: "POST", status, headers: key ? { "Idempotency-Key": key } : {}, body: {
    kind: "recursos", registroId: record.id, version: record.version, tipo: "revision",
    justificacion: "Descripción de revisión de prueba", ...fields,
  } });
  const regionalReview = (await report(elsewhere, reader)).data;
  const reviewKey = randomUUID();
  const suggestion = { correccionSugerida: "Sugerencia de prueba" };
  const [firstReview, secondReview] = await Promise.all([report(resource, reader, suggestion, 201, reviewKey),
    report(resource, reader, suggestion, 201, reviewKey)]);
  const localReview = firstReview.data;
  assert.deepEqual(secondReview.data, localReview);
  assert.equal((await report(resource, reader, {}, 409, reviewKey)).code, "OPERATION_KEY_CONFLICT");
  assert.equal((await report(resource, reader, suggestion, 400, null)).code, "INVALID_OPERATION_KEY");
  await report(elsewhere, staff, {}, 403);
  await report(resource, reader, {}, 409);
  await report(resource, reader, { campos: { nombre: "Cambio directo" } }, 400);
  await review(localReview.id, true, reader, 403);
  await call(`/solicitudes/${localReview.id}/prioridad`, { cookie: reader, method: "PATCH", body: { prioridad: "Alta" }, status: 403 });
  const full = (await requests(admin)).find((item) => item.id === localReview.id);
  assert.equal(full.solicitante.role, "consultor");
  assert.equal(full.correccionSugerida, "Sugerencia de prueba");
  const communal = await requests(staff);
  assert.ok(!communal.some((item) => item.id === regionalReview.id));
  const redacted = communal.find((item) => item.id === localReview.id);
  assert.equal(redacted.restringida, true);
  for (const property of ["solicitante","justificacion","correccionSugerida","prioridad"]) assert.equal(redacted[property], null);
  await review(localReview.id, true);
  await review(regionalReview.id, false);
  assert.deepEqual((await report(resource, reader, suggestion, 201, reviewKey)).data, localReview);
  assert.deepEqual(await row("recursos", resource.id), resource);
  const resolvedReview = (await requests(reader)).find((item) => item.id === localReview.id);
  assert.equal(resolvedReview.aplicado, null);
  assert.equal(resolvedReview.resolucion.administrador, null);
  assert.equal(resolvedReview.resolucion.motivo, "Resultado de verificación");
  await call(`/solicitudes/${localReview.id}/lectura`, { cookie: staff, method: "PATCH", status: 404 });
  await call(`/solicitudes/${localReview.id}/lectura`, { cookie: reader, method: "PATCH" });
  assert.ok((await requests(reader)).find((item) => item.id === localReview.id).leidaEn);
  await submit("recursos", elsewhere, { ...fields, comunaId: "06101" }, { status: 403 });
  await submit("recursos", resource, { ...fields, comunaId: "06101" }, { status: 403 });
  await submit("recursos", resource, fields, { status: 422 });
  await submit("recursos", resource, { ...fields, subareaId: "incorrecta" }, { status: 422 });
  const edited = { ...fields, monto_asignado: 350000, ubicacion: {
    tipo: "propuesta", latitud: -34.58, longitud: -70.99, fuente: "https://fixtures.invalid/punto",
  } };
  const modification = { key: randomUUID(), origin: localReview.id };
  const submissions = await Promise.all([submit("recursos", resource, edited, modification),
    submit("recursos", resource, edited, modification)]);
  const { id } = submissions[0];
  assert.deepEqual(submissions[1], { id });
  await submit("recursos", resource, edited, { status: 409 });
  assert.equal((await row("recursos", resource.id)).monto_asignado, 150000);
  let pending = (await requests(admin)).find((item) => item.id === id);
  assert.equal(pending.estado, "Pendiente");
  assert.equal(pending.prioridadSugerida, "Alta");
  await call(`/solicitudes/${id}/prioridad`, { cookie: admin, method: "PATCH", body: { prioridad: "Baja" } });
  await review(id, true, staff, 403);
  const resolutions = await Promise.all([review(id, true, admin, null), review(id, true, admin, null)]);
  assert.deepEqual(resolutions.map(({ response }) => response.status).sort(), [200, 409]);
  assert.equal((await row("recursos", resource.id)).monto_asignado, 350000);
  await submit("recursos", resource, { ...fields, monto_asignado: 450000 }, { status: 409 });
  const applied = (await requests(staff)).find((item) => item.id === id);
  assert.equal(applied.estado, "Aprobada");
  assert.equal(applied.revisionOrigenId, localReview.id);
  assert.ok(!(await requests(reader)).some((item) => item.id === id));
  assert.equal(applied.prioridad, "Baja");
  assert.equal(applied.leidaEn, null);
  assert.equal(applied.original.monto_asignado, 150000);
  assert.equal(applied.aplicado.monto_asignado, 350000);
  assert.equal(applied.aplicado.ubicacion.verificada, false);
  await call(`/solicitudes/${id}/lectura`, { cookie: admin, method: "PATCH", status: 404 });
  await call(`/solicitudes/${id}/lectura`, { cookie: staff, method: "PATCH" });
  const readAt = (await requests(staff)).find((item) => item.id === id).leidaEn;
  assert.ok(readAt);
  await call("/auth/logout", { cookie: staff, method: "POST" });
  await call("/auth/session", { cookie: staff, status: 401 });

  await stop();
  await start();
  assert.equal((await call("/auth/session", { cookie: admin })).data.role, "administrador");
  const newStaff = await login("funcionario");
  assert.deepEqual(await submit("recursos", resource, edited, { ...modification, cookie: newStaff }), { id });
  assert.ok((await requests(reader)).find((item) => item.id === localReview.id).leidaEn);
  const persisted = (await requests(newStaff)).find((item) => item.id === id);
  assert.equal(persisted.leidaEn, readAt);
  assert.deepEqual(persisted.aplicado, applied.aplicado);

  const { monto_asignado, zona_id, ...common } = fields;
  const projectFields = { ...common, presupuesto: monto_asignado, estado: "En ejecución" };
  await call("/proyectos", { cookie: newStaff, method: "POST", body: { ...projectFields, comunaId: "06101" }, status: 403 });
  const malformed = await call("/proyectos", { cookie: newStaff, method: "POST", body: { ...projectFields, fechaInicio: "2026-02-30" }, status: 400 });
  assert.equal(malformed.details[0].field, "fechaInicio");
  const reversed = await call("/proyectos", { cookie: newStaff, method: "POST",
    body: { ...projectFields, fechaInicio: "2026-09-01", fechaTermino: "2026-08-01" }, status: 422 });
  assert.equal(reversed.details[0].field, "fechaTermino");
  const projectBody = { ...projectFields, fechaInicio: "2026-07-01", fechaTermino: "2026-09-01" };
  const projectKey = randomUUID();
  const projects = await Promise.all([create("proyectos", projectBody, newStaff, projectKey),
    create("proyectos", projectBody, newStaff, projectKey)]);
  assert.deepEqual(projects[0], projects[1]);
  const [project] = projects;
  assert.notEqual((await create("proyectos", projectBody, newStaff)).id, project.id);
  assert.equal(project.fechaInicio, "2026-07-01");
  assert.ok(project.creadoEn);
  const invalidProposal = await submitRequest("proyectos", project, { ...projectFields, fechaTermino: "2026-06-01" }, { cookie: newStaff, status: 422 });
  assert.equal(invalidProposal.details[0].field, "fechaTermino");
  const { id: projectEdit } = await submit("proyectos", project, { ...projectFields, presupuesto: 800000,
    fechaInicio: null, fechaTermino: "2026-12-01" }, { cookie: newStaff });
  assert.equal((await row("proyectos", project.id)).fechaTermino, "2026-09-01");
  await review(projectEdit, true);
  const editedProject = await row("proyectos", project.id);
  assert.equal(editedProject.presupuesto, 800000);
  assert.equal(editedProject.fechaInicio, null);
  assert.equal(editedProject.fechaTermino, "2026-12-01");
  const projectHistory = (await requests(newStaff)).find((item) => item.id === projectEdit);
  assert.equal(projectHistory.original.fechaInicio, "2026-07-01");
  assert.equal(projectHistory.propuesto.fechaInicio, null);
  assert.equal(projectHistory.aplicado.fechaTermino, "2026-12-01");
  assert.equal(projectHistory.aplicado.version, project.version + 1);
  const { id: rejected } = await submit("proyectos", editedProject, null, { cookie: newStaff });
  await review(rejected, false);
  assert.equal((await row("proyectos", project.id)).estado, "En ejecución");
  assert.equal((await requests(newStaff)).find((item) => item.id === rejected).estado, "Rechazada");
  const { id: cancellation } = await submit("proyectos", editedProject, null, { cookie: newStaff });
  await review(cancellation, true);
  const cancelled = await row("proyectos", project.id);
  assert.equal(cancelled.estado, "Cancelado");
  assert.equal(cancelled.fechaTermino, "2026-12-01");
  const cancellationRecord = await row("recursos", resource.id);
  const cancellationOptions = { cookie: newStaff, key: randomUUID() };
  const cancellationAttempts = await Promise.all([submit("recursos", cancellationRecord, null, cancellationOptions),
    submit("recursos", cancellationRecord, null, cancellationOptions)]);
  const { id: legacyLinked } = cancellationAttempts[0];
  assert.deepEqual(cancellationAttempts[1], { id: legacyLinked });
  await review(legacyLinked, true);
  assert.deepEqual(await submit("recursos", cancellationRecord, null, cancellationOptions), { id: legacyLinked });
  assert.equal((await row("recursos", resource.id)).estado, "Cancelado");
  const { data: users } = await call("/usuarios", { cookie: admin });
  assert.ok(users.some((user) => user.role === "consultor"));
  await call("/usuarios", { cookie: newStaff, status: 403 });
  const max = { ...fields, anio: 2100, monto_asignado: Number.MAX_SAFE_INTEGER };
  await create("recursos", max, newStaff);
  await create("recursos", { ...max, monto_asignado: 2 }, newStaff);
  const totals = (await call("/inversiones")).data.totalesAnuales.find((item) => item.grupo === "2100");
  assert.equal(totals.monto, "9007199254740993");
  assert.equal((await create("recursos", fields, newStaff, key)).id, resource.id);
  await assert.rejects(pool.query("DELETE FROM sigat.altas_inversion"), { code: "42501" });
  const baseProyectoUbicado = { nombre: proyectoUbicado.nombre, comunaId: "06301", categoria_id: 1,
    subareaId: "infra-equipamiento", anio: 2096, prioridad: "Media", presupuesto: 2000,
    estado: "En formulación" };
  const observed = await submitRequest("proyectos", proyectoUbicado, {
    ...baseProyectoUbicado, ubicacion: { ...ubicacion, verificada: true },
  }, { cookie: newStaff, status: 400 });
  assert.equal(observed.details[0].field, "ubicacion");
  const expectedNoChanges = await submitRequest("proyectos", proyectoUbicado, {
    ...baseProyectoUbicado, ubicacion,
  }, { cookie: newStaff, status: 422 });
  assert.equal(expectedNoChanges.code, "NO_EFFECTIVE_CHANGES");
  const competing = await Promise.all(["-70.989", "-70.988"].map((longitud) =>
    submitRequest("proyectos", proyectoUbicado, {
      ...baseProyectoUbicado, ubicacion: { ...ubicacion, longitud: Number(longitud) },
    }, { cookie: newStaff, status: null })));
  assert.deepEqual(competing.map((result) => result.response.status).sort(), [201, 409]);
  await review(competing.find((result) => result.response.status === 201).data.id, false);
  const removal = await submitRequest("proyectos", proyectoUbicado, {
    ...baseProyectoUbicado, ubicacion: null,
  }, { cookie: newStaff });
  await review(removal.data.id, true);
  const withoutLocation = (await requests(newStaff)).find((item) => item.id === removal.data.id);
  assert.ok(withoutLocation.original.ubicacion);
  assert.equal(withoutLocation.aplicado.ubicacion, null);
  assert.equal(withoutLocation.aplicado.version, proyectoUbicado.version + 1);
  await assert.rejects(pool.query("DELETE FROM sigat.solicitudes_inversion"), { code: "42501" });
});
