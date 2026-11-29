# Backend SIGAT

Express y PostgreSQL/PostGIS. El servidor HTTP y el pool se crean en `server.js`; `app.js` se puede montar en pruebas con repositorios explícitos.

## Ejecutar en integración

1. Usa Node.js 24 LTS y npm. Desde `backend`, ejecuta `npm ci`.
2. Sigue el [procedimiento de instalación de base de datos](../database/README.md#clúster-de-integración-desde-cero). Aplica V001–V009 en `sigat_integration` y configura la contraseña de `sigat_app`.
3. Copia el ejemplo con `(umask 077; set -C; cat .env.example > .env)`. Si ya tienes un `.env`, edítalo directamente. Configura `DB_HOST` con el valor absoluto de `PGHOST` del clúster recién creado. Conserva `DB_PORT=55441`, `DB_NAME=sigat_integration` y `DB_USER=sigat_app`. Rellena `DB_PASSWORD` con la contraseña de ese rol y `JWT_SECRET` con un valor generado mediante `openssl rand -hex 32`. El archivo `.env` es privado.
4. En la terminal de Express, asegúrate de que las variables `DB_*` y `JWT_SECRET` exportadas no sobrescriban los valores del archivo. Ejecuta `npm start` o `npm run dev`. El servidor escucha en `127.0.0.1:3000`. Si accedes desde otra máquina, configura `HOST` y `CORS_ORIGINS` para ese entorno y protege el acceso remoto con HTTPS.
5. Comprueba `curl --fail http://127.0.0.1:3000/api/health/db` y `curl --fail http://127.0.0.1:3000/api/municipalidades`.

`npm test` ejecuta la suite HTTP con repositorios de prueba. Después de comprobar la identidad de la base y del socket, ejecuta `PGOPTIONS='-c default_transaction_read_only=on' SIGAT_TEST_POSTGRES=1 npm test` para incluir PostgreSQL/PostGIS. La prueba comprueba el nombre `sigat_integration`, el puerto `55441`, el socket privado y el usuario efectivo `sigat_app`. La suite SQL con escrituras se ejecuta por separado en una base `sigat_pruebas_*`.

## Contratos REST

El prefijo es `/api`. El formato de éxito de negocio es `{status:"OK",data:...}`. Las rutas de salud conservan `{status:"OK",message:...}`. Los errores usan `{status:"ERROR",code,message,details?}`. Los cuerpos se envían como `application/json`. Los contratos pendientes dan `501 NOT_IMPLEMENTED` tras aplicar sus guardas y validaciones. Las peticiones pueden recibir antes `400`, `401`, `403` o `415` según el error. Una ruta desconocida da `404`; un error interno no expone detalles del servidor.

| Módulo | Método y ruta | Datos, acceso y estado |
|---|---|---|
| Salud | GET `/health`, GET `/health/db` | Públicos y operativos. El segundo ejecuta `SELECT 1` y devuelve `503` si falla. |
| Autenticación | POST `/auth/login`, GET `/auth/session`, POST `/auth/logout` | Login recibe `email,password` y su éxito devuelve `token,tokenType,expiresIn,user`. La sesión devuelve `id,name,email,role,comunaId,comunaNombre`. JWT y bcrypt se verifican con doble del repositorio. En ejecución normal, falta integrar usuarios en SQL. Logout requiere Bearer y la revocación queda pendiente. Quitar el token del cliente no revoca un token emitido. |
| Usuarios | GET `/usuarios`, GET `/usuarios/:id` | Administrador. Filtros `buscar,rol`; identidad, nombre, correo, rol, comuna y estado. Persistencia pendiente. Alta, desactivación y cambios de rol aún sin ruta. |
| Municipalidades | GET `/municipalidades`, GET `/municipalidades/:comunaId`, GET `/municipalidades/:comunaId/registros` | Públicos. Catálogo y ficha consultan `sigat_api.municipalidades`. El endpoint de registros por `area,anio,estado` sigue pendiente (501). |
| Recursos | GET/POST `/recursos`, GET/PUT `/recursos/:id` | Lectura pública con `buscar,comuna,area,zona,anio,prioridad,estado`. Escritura de administrador o funcionario de la comuna. Añade `monto_asignado,zona_id` al cuerpo común. El servidor asignará el estado. Persistencia pendiente. |
| Proyectos | GET/POST `/proyectos`, GET/PUT `/proyectos/:id` | Lectura pública con `buscar,comuna,area,anio,prioridad,estado`. Mismo alcance de escritura. Añade `presupuesto,estado` al cuerpo común. Persistencia pendiente. El frontend declara permiso de eliminación pero no ofrece esa operación. |
| Áreas y subáreas | GET `/areas`, GET `/areas/:id/subareas`, PATCH `/areas/:id`, PATCH `/areas/:id/subareas/:subareaId` | Consulta pública. `/areas` acepta `buscar,estado` (true/false). PATCH recibe `activa` booleana y exige administrador. Catálogo y persistencia pendientes. |
| Zonas | GET `/zonas/referencia`, GET `/zonas/distritos`, GET `/zonas/distritos/:codigo` | Públicos. Distritos filtrables por `buscar,tipo`; se esperan geometría, nombre, población, viviendas y superficie censal. Datos pendientes. Los polígonos temporales pertenecen a la sesión del frontend. |
| Cancelaciones | GET `/cancelaciones`, POST `/recursos/:id/cancelaciones`, PATCH `/cancelaciones/:id` | Listado por `comuna,estado`, acotado a la comuna del funcionario. Solicitud con `justificacion`. Resolución de administrador con `aprobada` booleana y `resolucion`. Persistencia pendiente. |
| Dashboard | GET `/dashboard`, POST `/dashboard/analisis-territorial` | Públicos. Filtros `region,comuna,area,anio,zona,indicador,vista`. El POST añade `geometry` con un GeoJSON Polygon WGS84 de hasta 5.000 vértices, dentro del encuadre regional. Se rechaza el miembro heredado `crs`; las coordenadas se interpretan en WGS84. Consultas y totales pendientes. |
| Reportes | GET `/reportes` | Sesión y permiso de consulta. Filtros `comuna,area,anio,comparar`. Comparación por año, área, montos y presupuestos; variación nula cuando la base previa es cero. Consultas pendientes. Exportación sin ruta. |

El cuerpo común de recursos y proyectos es `nombre,descripcion?,comunaId,categoria_id,subareaId,anio,prioridad`. PUT valida el cuerpo completo. CUT es una cadena de cinco dígitos. Los montos CLP son enteros seguros de JavaScript y no negativos. Las prioridades son Alta, Media y Baja. Los proyectos admiten En formulación, En ejecución, Finalizado y Suspendido. Los filtros del cliente se traducen explícitamente al contrato (por ejemplo `categoria` de la URL pública a `area` en la API).

## Integración SQL pendiente

- Los repositorios de identidad deben entregar el rol y la comuna vigentes, el estado de cuenta y, solo para login, el hash bcrypt. El JWT HS256 transporta el identificador de usuario y se valida por firma, emisor, audiencia y expiración. La identidad vigente se carga para cada petición protegida. Los campos de identidad enviados por el cliente no conceden permisos.
- Los repositorios de negocio deben comprobar existencia de comuna, zona y pertenencia de subárea al área. Las ocho áreas conservan sus nombres y colores; se preservan asignaciones históricas a catálogos inactivos. En futuras escrituras, comprobar el ámbito municipal también dentro de la transacción.
- Cancelación requiere una única solicitud pendiente y bloquea la edición mientras esté pendiente. La aprobación y el cambio del recurso a Cancelado deben ser atómicos. Dashboard y reportes excluyen recursos cancelados. Los listados públicos pueden mostrar su estado.
- Ubicación de registros en lectura como GeoJSON Point con coordenadas longitud/latitud, verificación y procedencia. Esos metadatos serán determinados por el servidor. Para análisis espacial, el validador actual comprueba la estructura y los límites del polígono. La validez topológica y la consulta con PostGIS se integrarán con el esquema. Los edificios municipales tienen ubicación y procedencia propias.

### Respuestas del catálogo municipal

- `GET /api/municipalidades` devuelve `{status:"OK",data:[...]}` ordenado por CUT. Admite `buscar` por nombre, municipalidad, alias o CUT, sin distinguir mayúsculas ni tildes, y `provincia` por nombre. Una búsqueda sin coincidencias devuelve 200 y `data:[]`.
- Cada entrada devuelve `id` como CUT de cinco dígitos, `nombre`, `municipalidad`, `aliases`, `provincia`, `provinciaId`, `regionId`, `edificio` y `fotografia`. Edificio y fotografía pueden ser nulos. Un edificio sin ubicación publicable conserva sus metadatos y `coordinates:null`. Las coordenadas son longitud y latitud. La ruta `fotografia.src` corresponde a un archivo publicado por el frontend.
- `GET /api/municipalidades/:comunaId` devuelve `{status:"OK",data:{...}}` con los mismos campos y `direccion`, `telefono`, `correo` y `sitioWeb`. Cada contacto tiene `valor`, `fuente` y `ambito`, o es nulo si no hay un contacto de ese tipo.
- Los filtros o CUT inválidos dan 400 (`VALIDATION_ERROR`), un CUT sin ficha da 404 (`MUNICIPALITY_NOT_FOUND`) y una conexión no disponible da 503 (`DATABASE_UNAVAILABLE`). Los errores siguen el formato general de la API.
