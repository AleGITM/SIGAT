# Backend de SIGAT

API REST de SIGAT implementada en Node.js y Express. Expone la autenticación, el catálogo municipal, la cartera de inversiones, las solicitudes, el panel, los reportes, los distritos censales y el análisis territorial con PostGIS. Valida las solicitudes y aplica los permisos por perfil y ámbito municipal.

## Arquitectura

- `server.js` carga la configuración, crea el servidor HTTP y los conjuntos de conexiones PostgreSQL de la aplicación, de autenticación y del análisis territorial. `SIGINT` y `SIGTERM` inician el cierre ordenado del servidor y las conexiones.
- `app.js` configura Express, CORS, el procesamiento de JSON y el tratamiento centralizado de errores. La aplicación puede recibir repositorios de prueba.
- `routes/` declara las rutas, los controles de acceso y las respuestas de los módulos de negocio. `controllers/` adapta las respuestas de autenticación y salud a HTTP.
- `services/` contiene la lógica de autenticación y el cálculo de períodos. `middleware/` y `validators/` comprueban identidad, permisos, alcance municipal y formato de las solicitudes.
- `repositories/` concentra el acceso a datos de salud, municipalidades, distritos, inversiones, usuarios y polígonos personalizados mediante las vistas y funciones de `sigat_api`. La autenticación utiliza una conexión de identidad separada de las consultas de la aplicación.
- `test/` contiene las pruebas HTTP y de PostgreSQL. `test-support/` reúne utilidades compartidas por las pruebas. `docs/` conserva la revisión histórica del esquema original.

## Configuración y ejecución

Se requieren Node.js 24 LTS y npm. Preparar PostgreSQL según la [guía de base de datos](../database/README.md#clúster-de-integración-desde-cero), aplicar V001–V035 en `sigat_integration`, establecer las contraseñas de `sigat_app` y `sigat_login` y crear la [primera cuenta de administrador](../database/README.md#primera-cuenta-de-administrador).

Ejecutar desde `backend/`. Crear `.env` con el segundo comando únicamente si el archivo aún no existe. Editar el archivo actual en caso contrario.

```sh
npm ci
(umask 077; set -C; cat .env.example > .env)
```

Completar o ajustar `.env` según la siguiente configuración. Las variables ya exportadas en el entorno del proceso prevalecen sobre las del archivo.

| Variables | Configuración |
|---|---|
| `HOST`, `PORT` | La configuración local escucha en `127.0.0.1:3000`. En acceso remoto, ajustar la interfaz de escucha y servir la API detrás de HTTPS. |
| `CORS_ORIGINS` | Lista separada por comas de orígenes HTTP(S) exactos. El ejemplo incluye los orígenes locales del frontend en el puerto 5173. |
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER` | Para el clúster aislado, indicar la ruta absoluta del directorio del socket en `DB_HOST` y conservar `55441`, `sigat_integration` y `sigat_app`. |
| `DB_PASSWORD` | Contraseña privada del rol `sigat_app` establecida en PostgreSQL. |
| `DB_AUTH_USER`, `DB_AUTH_PASSWORD` | Cuenta de conexión separada que hereda `sigat_auth`, `sigat_login` en el clúster aislado. Ambas variables son necesarias para iniciar sesión. |
| `DB_SSL` | `true` activa TLS con verificación de certificado y nombre en todas las conexiones de PostgreSQL. `false` permite el socket local. Si se omite, se activa en producción y se desactiva en desarrollo. |
| `DB_SSL_CA` | Opcional con TLS activo. Certificado de la autoridad en PEM, con saltos reales o escritos como `\n`. Si se omite se usan las autoridades de confianza de Node. |
| `DB_CONNECT_TIMEOUT_MS`, `DB_QUERY_TIMEOUT_MS` | Límites de espera de conexión y consulta. El ejemplo establece 3000 y 5000 ms. |
| `JWT_SECRET`, `JWT_TTL_SECONDS` | Secreto de al menos 32 bytes y vigencia del token entre 60 y 86400 segundos. El ejemplo establece 3600 segundos. El secreto se puede generar con `openssl rand -hex 32`. |

El archivo `.env` se mantiene fuera del control de versiones. Para iniciar el servidor, ejecutar `npm start` o `npm run dev` desde `backend/`. El segundo comando reinicia el proceso cuando cambia el código. Con el servidor en marcha, comprobar la conexión y el catálogo mediante estas solicitudes:

```sh
curl --fail http://127.0.0.1:3000/api/health/db
curl --fail http://127.0.0.1:3000/api/municipalidades
```

## Render y Supabase

1. En un proyecto dedicado de Supabase, verificar los roles de SIGAT, las 35 migraciones y PostGIS en el esquema `public`. Revisar los privilegios antes de ejecutar [bootstrap.sql](../database/scripts/bootstrap.sql), que revoca permisos en la base y el esquema público. El arranque de Express no instala la base ni ejecuta migraciones.
2. Crear un [servicio web en Render](https://render.com/docs/web-services) con raíz `backend`, Node 24, compilación `npm ci`, inicio `npm start` y comprobación de salud `/api/health`. Definir `HOST=0.0.0.0`, `NODE_ENV=production` y dejar que Render asigne `PORT`.
3. Usar los datos de [conexión de Supabase](https://supabase.com/docs/guides/database/connecting-to-postgres) para `DB_HOST` (nombre DNS), `DB_PORT` y `DB_NAME`. Preferir conexión directa o el pooler en modo sesión si se requiere IPv4. Usar el formato de usuario del endpoint elegido para los dos roles. El análisis territorial y su cancelación requieren conservar la sesión de PostgreSQL.
4. Establecer `DB_SSL=true`. Si la cadena de confianza lo requiere, copiar el [certificado CA de Supabase](https://supabase.com/docs/guides/platform/ssl-enforcement) en `DB_SSL_CA`. Ante fallos, verificar el host y la CA. Mantener activa la [verificación TLS de pg](https://node-postgres.com/features/ssl).
5. Configurar las dos cuentas, sus contraseñas y un `JWT_SECRET` exclusivo de producción en Render. Usar `CORS_ORIGINS=https://sigat.example.com` sustituyendo el ejemplo por el origen público de [Pages](../frontend/README.md#despliegue). Para varios dominios autorizados, separarlos por comas, sin rutas, barras finales ni comodines.

En producción se exige un origen HTTPS autorizado para las escrituras con `sigat_session` o `X-SIGAT-Session: cookie`. Las lecturas pueden llegar sin `Origin`. La cookie se emite y se elimina con `HttpOnly`, `Secure`, `SameSite=Strict` y `Path=/api`, sin atributo `Domain`. El inicio de sesión admite 10 intentos fallidos por cuenta y 50 por dirección IP cada 15 minutos, y responde `429 LOGIN_LIMIT` con `Retry-After` al superarlos. Los inicios de sesión exitosos no consumen el cupo. Las solicitudes de cuenta admiten 5 envíos rechazados por correo y 20 por dirección. El límite por dirección usa la que recibe Express. El proxy de Pages no reenvía la IP del cliente, por lo que el tráfico que llega por el dominio público comparte un mismo límite por dirección.

## Pruebas

`npm test` ejecuta la suite HTTP con repositorios de prueba. Para incluir las comprobaciones reales de PostgreSQL y PostGIS, verificar primero la identidad de la base y el socket y ejecutar desde `backend/`:

```sh
PGOPTIONS='-c default_transaction_read_only=on' SIGAT_TEST_POSTGRES=1 npm test
```

La prueba comprueba la base `sigat_integration`, el puerto `55441`, el uso del socket Unix y el usuario efectivo `sigat_app`. Las pruebas SQL con escrituras se ejecutan por separado en una base `sigat_pruebas_*`.

## Contratos REST

Todas las rutas tienen el prefijo `/api`. Los éxitos de negocio contienen `status: "OK"` y `data`. Las rutas de salud devuelven `status: "OK"` y `message`. Los errores contienen `status: "ERROR"`, `code`, `message` y, cuando corresponde, `details`. Un cuerpo de solicitud se envía con `Content-Type: application/json` cuando el contrato lo exige.

| Módulo | Método y ruta | Acceso, datos y estado |
|---|---|---|
| Salud | `GET /health`, `GET /health/db` | Rutas públicas operativas. La comprobación de base de datos ejecuta `SELECT 1` y devuelve `503` si falla. |
| Autenticación | `POST /auth/login`, `GET /auth/session`, `POST /auth/logout`, `POST /auth/clave` | El inicio recibe `email` y `password`. Con `X-SIGAT-Session: cookie` el token se entrega solo en la cookie. La API también admite Bearer. El inicio y la sesión informan `debeCambiarClave`. El cambio de contraseña recibe `actual` y `nueva`, de al menos 12 caracteres y distinta de la actual, y emite una sesión nueva. El cierre revoca la sesión y elimina la cookie. |
| Usuarios | `GET /usuarios` | Listado para administración con filtros `buscar` y `rol`. |
| Solicitudes de cuenta | `POST /solicitudes-cuenta`, `GET /solicitudes-cuenta`, `PATCH /solicitudes-cuenta/:id` | El envío es público, recibe `nombre` y `email` sin contraseña, tiene límite de intentos y responde `202`. El listado y la resolución requieren el permiso de gestión de usuarios. La aprobación recibe `aprobada`, `rol` y, para un funcionario, `comunaId`, crea la cuenta y devuelve una única vez `claveTemporal`. |
| Municipalidades | `GET /municipalidades`, `GET /municipalidades/:comunaId` | Catálogo y ficha públicos. Las inversiones por comuna se obtienen de la cartera pública. |
| Cartera | `GET /inversiones`, `GET /inversiones/:kind/:id` | Cartera y detalle vigente de `recursos` o `proyectos`. La cartera incluye vínculos, áreas y zonas de referencia, admite `geometria=false` y se comprime con gzip cuando el cliente lo acepta. |
| Ubicación | `GET /inversiones/:kind/:id/ubicacion`, `PATCH /inversiones/:kind/:id/ubicacion` | Consulta de la ubicación propuesta y su verificación por administración. |
| Altas y financiamiento | `POST /recursos`, `POST /proyectos`, `POST /proyectos/con-financiamiento`, `POST /proyectos/:id/financiamiento` | Requieren sesión, autorización municipal cuando corresponde y `Idempotency-Key`. El financiamiento agrega o retira recursos de un proyecto. |
| Áreas y subáreas | `GET /areas`, `PATCH /areas/:id` | Catálogo público con subáreas. El cambio de estado del área requiere administración. |
| Zonas | `GET /zonas/distritos`, `GET /zonas/distritos/:codigo` | Consultas públicas. El listado admite `geometria=false`. |
| Solicitudes | `GET /solicitudes`, `POST /solicitudes`, `PATCH /solicitudes/:id/resolucion`, `PATCH /solicitudes/:id/prioridad`, `PATCH /solicitudes/:id/lectura` | Modificación, cancelación y revisión con control de sesión, perfil y ámbito municipal. El perfil consultor solo envía solicitudes de revisión. La resolución y la prioridad requieren el permiso de revisión. |
| Panel y reportes | `GET /dashboard`, `GET /reportes`, `POST /dashboard/analisis-territorial`, `POST /dashboard/comparacion-territorial` | Consultas públicas por período y territorio. El análisis de un polígono dibujado requiere sesión; las referencias oficiales se consultan sin ella. El cliente genera los archivos PDF y CSV. |
| Territorio | `GET /territorio/punto`, `POST /territorio/superficie`, `POST /territorio/proximidad`, `POST /territorio/distancia` | Identificación de la comuna y las zonas de un punto, medición de superficies, inversiones dentro de un radio y distancia entre dos puntos. |
| Polígonos personalizados | `GET /poligonos-personalizados`, `GET /poligonos-personalizados/:id`, `POST /poligonos-personalizados`, `PATCH /poligonos-personalizados/:id`, `DELETE /poligonos-personalizados/:id` | Polígonos guardados por cada usuario. Requieren sesión. La edición y la eliminación exigen la `version` vigente. |

### Validación y estados HTTP

- El cuerpo común de recursos y proyectos incluye `nombre`, `descripcion` opcional, `comunaId`, `categoria_id`, `subareaId`, `anio` y `prioridad`. Las altas requieren fecha financiera del año indicado (2027 a 2100). Los campos desconocidos se rechazan.
- Los CUT son cadenas de cinco dígitos. Los montos CLP se validan como enteros seguros de JavaScript no negativos. Los años de consulta van de 1900 a 2100. Las prioridades son "Alta", "Media" y "Baja". Los estados de proyecto admitidos son "En formulación", "En ejecución", "Finalizado" y "Suspendido". La traducción futura de filtros del cliente debe conservar el contrato, por ejemplo, `categoria` a `area`.
- El validador de análisis admite hasta 5000 vértices dentro del encuadre regional y exige anillos cerrados con área no nula. El atributo heredado `crs` se rechaza. PostGIS valida la topología.
- Solicitudes inválidas devuelven `400`. Se utiliza `401` cuando falta una autenticación válida, `403` si el permiso, el ámbito municipal o el origen CORS no están autorizados, `404` para rutas o recursos inexistentes, `413` si se excede el límite del cuerpo y `415` para cuerpos o codificaciones no admitidos. Los fallos inesperados devuelven `500` sin exponer detalles internos.
- Los errores de disponibilidad de base de datos contemplados por las rutas operativas se devuelven como `503 DATABASE_UNAVAILABLE`.

### Respuestas del catálogo municipal

- `GET /api/municipalidades` devuelve `200` con un arreglo `data` ordenado por CUT. Admite `buscar` por nombre, municipalidad, alias o CUT sin distinguir mayúsculas ni tildes. `provincia` acepta "Cachapoal", "Cardenal Caro" o "Colchagua". Una búsqueda sin coincidencias devuelve `data: []`.
- Cada entrada incluye `id` como CUT de cinco dígitos, `nombre`, `municipalidad`, `aliases`, `provincia`, `provinciaId`, `regionId`, `edificio` y `fotografia`. El edificio y la fotografía pueden ser nulos. Un edificio sin ubicación publicable conserva sus metadatos con `coordinates: null`. Las coordenadas se expresan en orden longitud y latitud. `fotografia.src` identifica el recurso publicado por el frontend.
- `GET /api/municipalidades/:comunaId` devuelve `200` con un objeto `data` que incorpora `direccion`, `telefono`, `correo` y `sitioWeb`. Cada contacto contiene `valor`, `fuente` y `ambito`, o es nulo si falta ese tipo de contacto.
- Los filtros o CUT inválidos producen `400 VALIDATION_ERROR`. Un CUT válido sin ficha produce `404 MUNICIPALITY_NOT_FOUND`. Los errores de conexión contemplados producen `503 DATABASE_UNAVAILABLE`.

En las consultas territoriales, omitir `zona` incluye todas las inversiones. Un identificador filtra por esa zona y `zona=sin-zona` selecciona los recursos sin asignación y los proyectos, sujetos a los demás filtros. Agrupar por zona devuelve `sin-zona` para ese conjunto.

## Seguridad e integridad

Express limita los cuerpos JSON a 256 kB, deshabilita la cabecera `X-Powered-By` y controla el acceso entre orígenes mediante la lista CORS. Los repositorios utilizan consultas parametrizadas. El acceso a PostgreSQL se realiza con el rol de aplicación. [Roles y privilegios de base de datos](../database/README.md#roles-y-privilegios)

La API no envía correos. Al aprobar una solicitud, Express genera una contraseña temporal aleatoria con el formato `XXXX-XXXX-XXXX`, guarda solo su hash bcrypt y la devuelve en esa respuesta, que no se repite. El administrador la entrega a la persona por un canal privado. La cuenta queda marcada para cambiar la contraseña y la interfaz exige definir una propia antes de abrir cualquier página privada.

El servicio de autenticación valida la contraseña con bcrypt y el JWT HS256 mediante firma, emisor, audiencia y expiración. Los JWT actuales identifican al usuario mediante el campo `sub`. El middleware consulta la identidad vigente y aplica permisos y alcance municipal en las rutas protegidas. La identidad indicada por el cliente no concede permisos. El repositorio de identidad crea la sesión con la cuenta de autenticación. La consulta de identidad vigente y la revocación individual utilizan la cuenta de aplicación.

Las altas y modificaciones validan la pertenencia de la subárea al área y delegan la transacción a las operaciones de `sigat_api`, que comprueban la comuna, la zona y el ámbito municipal. Las ocho áreas conservan sus nombres y colores y las asignaciones históricas a catálogos inactivos se preservan.

Una solicitud de cancelación pendiente bloquea la edición del recurso. La aprobación y el cambio al estado "Cancelado" se realizan en una misma transacción. Los indicadores y reportes excluyen los recursos cancelados. Los listados públicos pueden mostrar su estado.

La ubicación de un registro se representa como GeoJSON Point con longitud, latitud, verificación y procedencia. La administración consulta la ubicación propuesta y la verifica mediante `/inversiones/:kind/:id/ubicacion`. Los edificios municipales se publican con ubicación y procedencia propias. [Contratos SQL](../database/README.md#integración-con-la-api)
