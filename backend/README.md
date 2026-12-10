# Backend de SIGAT

API REST de SIGAT implementada en Node.js y Express. Expone las consultas de salud y del catálogo municipal, valida solicitudes y define los contratos y permisos de las operaciones de negocio pendientes de conexión.

## Arquitectura

- `server.js` carga la configuración, crea el servidor HTTP y el conjunto de conexiones PostgreSQL. `SIGINT` y `SIGTERM` inician el cierre ordenado del servidor y las conexiones.
- `app.js` configura Express, CORS, el procesamiento de JSON y el tratamiento centralizado de errores. La aplicación puede recibir repositorios de prueba.
- `routes/` declara las rutas y los controles de acceso. `controllers/` adapta las respuestas de autenticación y salud a HTTP.
- `services/` contiene la lógica de autenticación. `middleware/` y `validators/` comprueban identidad, permisos, alcance municipal y formato de las solicitudes.
- `repositories/` concentra el acceso a datos. Salud ejecuta una consulta de disponibilidad y el catálogo consulta la vista `sigat_api.municipalidades`. Los repositorios de usuarios y alcance de inversiones aún están pendientes de conexión.

## Configuración y ejecución

Se requieren Node.js 24 LTS y npm. Preparar PostgreSQL según la [guía de base de datos](../database/README.md#clúster-de-integración-desde-cero), aplicar V001–V009 en `sigat_integration` y establecer la contraseña de `sigat_app`.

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
| `DB_CONNECT_TIMEOUT_MS`, `DB_QUERY_TIMEOUT_MS` | Límites de espera de conexión y consulta. El ejemplo establece 3000 y 5000 ms. |
| `JWT_SECRET`, `JWT_TTL_SECONDS` | Secreto de al menos 32 bytes y vigencia del token entre 60 y 86400 segundos. El ejemplo establece 3600 segundos. El secreto se puede generar con `openssl rand -hex 32`. |

El archivo `.env` se mantiene fuera del control de versiones. Para iniciar el servidor, ejecutar `npm start` o `npm run dev` desde `backend/`. El segundo comando reinicia el proceso cuando cambia el código. Con el servidor en marcha, comprobar la conexión y el catálogo mediante estas solicitudes:

```sh
curl --fail http://127.0.0.1:3000/api/health/db
curl --fail http://127.0.0.1:3000/api/municipalidades
```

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
| Autenticación | `POST /auth/login`, `GET /auth/session`, `POST /auth/logout` | El inicio de sesión recibe `email` y `password` y devuelve `token`, `tokenType`, `expiresIn` y `user` con el repositorio de prueba. La sesión devuelve `id`, `name`, `email`, `role`, `comunaId` y `comunaNombre`. La sesión y el cierre requieren un token Bearer. La persistencia de usuarios y la revocación siguen pendientes. Eliminar un token del cliente no lo revoca. |
| Usuarios | `GET /usuarios`, `GET /usuarios/:id` | Acceso de administrador. El listado admite `buscar` y `rol`. El contrato incluye identidad, nombre, correo, rol, comuna y estado. Persistencia pendiente. Alta, desactivación y cambios de rol aún carecen de ruta. |
| Municipalidades | `GET /municipalidades`, `GET /municipalidades/:comunaId`, `GET /municipalidades/:comunaId/registros` | Rutas públicas. Catálogo y ficha operativos sobre `sigat_api.municipalidades`. Los registros por `area`, `anio` y `estado` siguen pendientes (`501`). |
| Recursos | `GET /recursos`, `POST /recursos`, `GET /recursos/:id`, `PUT /recursos/:id` | Lectura pública con `buscar`, `comuna`, `area`, `zona`, `anio`, `prioridad` y `estado`. Escritura de administrador o funcionario de la comuna. El alta requiere `monto_asignado` y el CUT `comunaId`. `zona_id` es opcional y puede ser `null`. Una zona geográfica asignada debe pertenecer a la comuna. El servidor asigna el estado. Las modificaciones y cancelaciones se gestionan mediante `/solicitudes`. El listado y el detalle públicos operativos se sirven por `/inversiones`. |
| Proyectos | `GET /proyectos`, `POST /proyectos`, `GET /proyectos/:id`, `PUT /proyectos/:id` | Lectura pública con `buscar`, `comuna`, `area`, `anio`, `prioridad` y `estado`. Escritura de administrador o funcionario de la comuna. El cuerpo añade `presupuesto` y `estado`. Persistencia pendiente. El permiso de eliminación del frontend aún carece de una operación asociada. |
| Áreas y subáreas | `GET /areas`, `GET /areas/:id/subareas`, `PATCH /areas/:id`, `PATCH /areas/:id/subareas/:subareaId` | Consultas públicas. `GET /areas` admite `buscar` y `estado` (`true` o `false`). Los cambios reciben `activa` como booleano y requieren rol de administrador. Catálogo y persistencia pendientes en HTTP. |
| Zonas | `GET /zonas/referencia`, `GET /zonas/distritos`, `GET /zonas/distritos/:codigo` | Rutas públicas pendientes de conexión. La consulta distrital admite `buscar` y `tipo`. La respuesta prevista incluye geometría, nombre, población, viviendas y superficie censal. Los polígonos temporales pertenecen a la sesión del frontend. |
| Cancelaciones | `GET /cancelaciones`, `POST /recursos/:id/cancelaciones`, `PATCH /cancelaciones/:id` | Sesión y permiso de cancelación. Listado con `comuna` y `estado`, acotado a la comuna del funcionario. La solicitud requiere `justificacion`. La resolución exige rol de administrador, `aprobada` booleana y `resolucion`. Persistencia pendiente. |
| Panel de indicadores | `GET /dashboard`, `POST /dashboard/analisis-territorial` | Rutas públicas. Filtros `region`, `comuna`, `area`, `anio`, `zona`, `indicador` y `vista`. El análisis añade `geometry` como GeoJSON Polygon en WGS 84. Consultas y totales pendientes. |
| Reportes | `GET /reportes` | Sesión y permiso de consulta. Filtros `comuna`, `area`, `anio` y `comparar`. Comparación por año, área, montos y presupuestos, con variación nula cuando la base previa es cero. Consultas pendientes. La exportación aún carece de ruta. |

### Validación y estados HTTP

- El cuerpo común de recursos y proyectos incluye `nombre`, `descripcion` opcional, `comunaId`, `categoria_id`, `subareaId`, `anio` y `prioridad`. `PUT` valida el cuerpo completo. Los campos desconocidos se rechazan.
- Los CUT son cadenas de cinco dígitos. Los montos CLP se validan como enteros seguros de JavaScript no negativos. Los años admitidos van de 1900 a 2100. Las prioridades son "Alta", "Media" y "Baja". Los estados de proyecto admitidos son "En formulación", "En ejecución", "Finalizado" y "Suspendido". La traducción futura de filtros del cliente debe conservar el contrato, por ejemplo, `categoria` a `area`.
- El validador de análisis admite hasta 5000 vértices dentro del encuadre regional y exige anillos cerrados con área no nula. El atributo heredado `crs` se rechaza. La validación topológica en PostGIS queda pendiente de conexión con la ruta.
- Solicitudes inválidas devuelven `400`. Se utiliza `401` cuando falta una autenticación válida, `403` si el permiso, el ámbito municipal o el origen CORS no están autorizados, `404` para rutas o recursos inexistentes, `413` si se excede el límite del cuerpo y `415` para cuerpos o codificaciones no admitidos. Los fallos inesperados devuelven `500` sin exponer detalles internos.
- Los contratos pendientes devuelven `501 NOT_IMPLEMENTED` después de aplicar los controles y validaciones correspondientes. Los errores de disponibilidad de base de datos contemplados por las rutas operativas se devuelven como `503 DATABASE_UNAVAILABLE`.

### Respuestas del catálogo municipal

- `GET /api/municipalidades` devuelve `200` con un arreglo `data` ordenado por CUT. Admite `buscar` por nombre, municipalidad, alias o CUT sin distinguir mayúsculas ni tildes. `provincia` acepta "Cachapoal", "Cardenal Caro" o "Colchagua". Una búsqueda sin coincidencias devuelve `data: []`.
- Cada entrada incluye `id` como CUT de cinco dígitos, `nombre`, `municipalidad`, `aliases`, `provincia`, `provinciaId`, `regionId`, `edificio` y `fotografia`. El edificio y la fotografía pueden ser nulos. Un edificio sin ubicación publicable conserva sus metadatos con `coordinates: null`. Las coordenadas se expresan en orden longitud y latitud. `fotografia.src` identifica el recurso publicado por el frontend.
- `GET /api/municipalidades/:comunaId` devuelve `200` con un objeto `data` que incorpora `direccion`, `telefono`, `correo` y `sitioWeb`. Cada contacto contiene `valor`, `fuente` y `ambito`, o es nulo si falta ese tipo de contacto.
- Los filtros o CUT inválidos producen `400 VALIDATION_ERROR`. Un CUT válido sin ficha produce `404 MUNICIPALITY_NOT_FOUND`. Los errores de conexión contemplados producen `503 DATABASE_UNAVAILABLE`.

En las consultas territoriales, omitir `zona` incluye todas las inversiones. Un identificador filtra por esa zona y `zona=sin-zona` selecciona los recursos sin asignación y los proyectos, sujetos a los demás filtros. Agrupar por zona devuelve `sin-zona` para ese conjunto.

## Seguridad e integración pendiente

Express limita los cuerpos JSON a 256 kB, deshabilita la cabecera `X-Powered-By` y controla el acceso entre orígenes mediante la lista CORS. El repositorio municipal utiliza consultas parametrizadas. El acceso a PostgreSQL se realiza con el rol de aplicación. [Roles y privilegios de base de datos](../database/README.md#roles-y-privilegios)

El servicio de autenticación valida la contraseña con bcrypt y el JWT HS256 mediante firma, emisor, audiencia y expiración. Los JWT actuales identifican al usuario mediante el campo `sub`. El middleware consulta la identidad vigente y aplica permisos y alcance municipal en las rutas protegidas. La identidad indicada por el cliente no concede permisos. Esta lógica se verifica con un repositorio de prueba. Para habilitarla con PostgreSQL se debe conectar el repositorio de identidad y adaptar el servicio al contrato de sesiones de la base, incluida la revocación individual.

La conexión de las operaciones de negocio debe validar la existencia de la comuna y de la zona y la pertenencia de la subárea. Las ocho áreas conservan sus nombres y colores y las asignaciones históricas a catálogos inactivos se preservan. Las escrituras deben comprobar el ámbito municipal en la transacción.

Una solicitud de cancelación pendiente bloquea la edición del recurso. La aprobación y el cambio al estado "Cancelado" deben ser atómicos. Los indicadores y reportes excluyen los recursos cancelados. Los listados públicos pueden mostrar su estado.

La ubicación de un registro se representa como GeoJSON Point con longitud, latitud, verificación y procedencia. Su resolución corresponde al servidor al integrar la operación de negocio. Los edificios municipales se publican con ubicación y procedencia propias. [Contratos SQL](../database/README.md#integración-con-la-api)
