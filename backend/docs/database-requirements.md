# Requisitos de base de datos de SIGAT

Referencia para revisar el esquema con el encargado de base de datos. Los nombres de tablas nuevas y los tipos propuestos son orientativos. Los campos y comportamientos de la API se derivan del código revisado.

| Fuente | Versión revisada |
|---|---|
| SQL entregado | `SIGAT_BASE_DE_DATOS.sql`, SHA-256 `b148d91133aa0a09a455fa0b96433642830cc42bed163250ec03df9157f4e7ee` |
| Frontend | Commit `1494058`. En particular `demoStore.js`, `permissions.js`, `areaCatalog.js`, `territory.js`, `territorialAnalysis.js`, `dashboardAnalysis.js` y `reporting.js`. |
| Backend | Commit `d08b351` de `feature/backend`. Véanse [contratos REST](../README.md), [validadores](../validators/contracts.js) y [middleware de autorización](../middleware/auth.js). |

## 1. Cobertura del SQL entregado

El archivo declara PostGIS y cinco tablas: `roles`, `usuarios`, `categorias`, `zonas` y `recursos`. Crea tres índices B-tree sobre referencias de recursos y un GiST sobre `zonas.geom`. No incluye semillas, tablas de negocio adicionales, roles de conexión, permisos SQL, auditoría ni migraciones. La revisión es estática. El backend puede consultar PostgreSQL para salud y devuelve `501` para los contratos de negocio pendientes de persistencia.

| Tabla actual | Conservar | Brecha y requisito |
|---|---|---|
| `roles` (líneas 3–7) | PK y unicidad del nombre | Definir códigos estables `administrador`, `funcionario` y `consultor`. `permisos TEXT` carece de formato e integridad. La matriz vigente ya vive en el backend. Si se decide administrarla en SQL, usar catálogo y relación rol–permiso con claves únicas, y coordinar el cambio de fuente de autoridad. |
| `usuarios` (9–15) | PK, nombre, correo y capacidad del hash | Añadir estado de cuenta y FK opcional al CUT. Rol obligatorio. Correo admitido por el validador de login hasta 254 caracteres frente a los 150 del SQL. Unicidad sobre correo normalizado y persistencia coherente con `trim().toLowerCase()`. Añadir fechas y actores para el ciclo de vida. |
| `categorias` (17–20) | PK y nombre único | Añadir color y disponibilidad `activa`. Representa las ocho áreas fijas y compartidas. Conservar los identificadores de catálogo usados por el frontend, o definir mapeo explícito, incluidos los históricos 1 y 2. Añadir subáreas relacionadas. |
| `zonas` (22–26) | PK, nombre y GiST si se conserva geometría | El SQL contiene una sola noción de zona. Determinar si representa la referencia local obligatoria del recurso. La capa censal tiene código, comuna, tipo, población, viviendas, superficie, año y procedencia. Los polígonos temporales de análisis permanecen en el cliente. |
| `recursos` (28–37) | PK, descripción, año, monto y referencias útiles | Añadir CUT, subárea, prioridad, estado, ubicación opcional y datos de auditoría. `nombre` debe admitir 160 caracteres frente a los 150 actuales. `NUMERIC(12,2)` permite fracciones y limita la magnitud a diez dígitos enteros. Zona y categoría deben ser obligatorias. Sustituir el borrado en cascada desde zona por una política que preserve el historial. Precisar si `usuario_id` es el creador y registrar también al último editor. |

## 2. Entidades y relaciones que faltan

| Entidad o capacidad | Datos y relaciones |
|---|---|
| Comunas y municipalidades | Catálogo inicial de 33 comunas de O’Higgins. CUT único, nombre, código regional `06`, provincia, nombre municipal y alias si se usan en búsqueda. Contactos con valor y fuente, admitiendo datos desconocidos. Edificio con punto opcional, estado de verificación, fuente y fecha. Fotografía opcional con procedencia, autoría y licencia. Puede resolverse con una ficha por comuna o dos entidades 1:1. Usuarios, recursos, proyectos y distritos referencian la comuna. |
| Subáreas | Identificador estable compatible con los slugs de `subareaId`, nombre, `activa` y FK al área. Asegurar que la pareja área–subárea de cada recurso o proyecto existe, mediante FK compuesta si se almacenan ambas columnas. El listado inicial es controlado y provisional. |
| Proyectos | PK, nombre, descripción opcional, comuna, área y subárea, año, prioridad, presupuesto, estado, ubicación opcional y datos de auditoría. Comparte catálogos con recursos. El frontend carece de zona obligatoria para proyectos y no declara una relación recurso–proyecto. |
| Distritos censales | Entidad o dataset de consulta con código INE textual, nombre, CUT padre, tipo urbano/rural/mixto, población, viviendas, superficie en km², año censal, fuente y geometría. El frontend usa distritos del Censo 2017 en San Fernando, CUT `06301`. Acordar unicidad por código y versión de fuente si se incorporan otras ediciones. |
| Solicitudes de cancelación | FK a recurso, solicitante y revisor; justificación, estado, resolución, fecha de solicitud y fecha de revisión. Un recurso admite un historial de solicitudes. Acordar si se conserva nombre visible o comuna histórica como dato de auditoría además de las FK. |
| Auditoría | Registro persistente de acciones sobre recursos, proyectos, solicitudes, disponibilidad del catálogo, usuarios, roles y asignaciones municipales. Puede ser una tabla de eventos o un mecanismo equivalente. |
| Revocación de sesión | Capacidad pendiente, condicionada al diseño de logout. Si se necesita revocación individual inmediata, definir identificador de sesión o `jti`, usuario, expiración y marca de revocación. Si se adopta otra estrategia, documentar el alcance sobre los tokens ya emitidos. |

Dashboard y reportes se pueden derivar de las tablas operativas. Acordar vistas o agregados persistentes solo si el volumen y las mediciones los justifican. Publicar recursos y proyectos por separado en montos, presupuestos y conteos. Dashboard y reportes excluyen recursos cancelados. El listado público y la ficha municipal pueden mostrar el estado cancelado. Para reportes, la comparación es anual y la variación es nula cuando el monto base es cero.

## 3. Tipos, mapeos e integridad

- **Identificadores territoriales.** Usar texto con comprobación de cinco dígitos para CUT, por ejemplo `varchar(5)` con `^[0-9]{5}$`, y mantener los ceros iniciales. La API usa `comunaId`. Los códigos distritales siguen su fuente y tienen validación API de 6 a 7 dígitos. El código regional también conserva el cero inicial. No reutilizar el identificador interno de `zonas` como código oficial.
- **Identificadores internos.** `SERIAL` es compatible con los IDs numéricos existentes. Para nuevas definiciones se puede usar identidad. Si se elige `BIGINT` o UUID, acordar la serialización de cada API; los validadores actuales de áreas, zonas, recursos, proyectos y cancelaciones esperan IDs dentro del rango entero seguro de JavaScript. El sujeto JWT se trata como cadena.
- **Montos CLP.** Recomendar `BIGINT` con `CHECK` entre 0 y 9007199254740991 para cada monto o presupuesto, acorde a la API actual. Los repositorios deben convertir explícitamente los valores que entrega `pg` como texto y comprobar el rango. Antes de convertir datos existentes, identificar fracciones y acordar su tratamiento sin redondeo silencioso. Los totales también pueden superar el rango seguro aunque cada fila lo respete. Definir una representación exacta para esos agregados, con cambio de contrato si corresponde.
- **Restricciones de filas.** `NOT NULL` para campos de negocio obligatorios y `CHECK` para nombre no vacío de hasta 160 caracteres, año entre 1900 y 2100, prioridad Alta/Media/Baja y estados válidos. Recursos nacen Activo y pueden pasar a Cancelado por resolución. Proyectos admiten En formulación, En ejecución, Finalizado y Suspendido. Alinear descripciones y justificaciones con los límites HTTP de 10.000 y 4.000 caracteres respectivamente. Definir formatos estables para estados internos y mapear a las etiquetas de API si difieren.
- **Referencias y cambios.** Exigir comuna, área y subárea en ambos registros y zona en recursos. Conservar referencias históricas con FK restrictivas y desactivación de catálogos. Permitir conservar la misma asignación inactiva al editar, y exigir catálogo activo para una asignación nueva. Validar en la misma transacción cuando el catálogo pueda cambiar concurrentemente. Si las zonas de referencia son locales a una comuna, decidir si la relación es exclusiva o compartida antes de imponer una FK compuesta; la maqueta solo valida existencia.
- **Frontera SQL/API.** Mapear columnas como `comuna_id`, `subarea_id` y `nombre` a `comunaId`, `subareaId` y `name` donde corresponda. Mantener `categoria_id`, `zona_id` y `monto_asignado` en el contrato de registros. Derivar `comunaNombre` por FK. Los filtros pueden normalizar acentos y mayúsculas para reproducir la búsqueda de la maqueta.

## 4. Geografía y análisis

- Mantener PostGIS y SRID 4326. Obtener los límites comunales de la capa oficial versionada y modelarlos con capacidad de `MultiPolygon`. Aplicar el mismo criterio a distritos si la fuente contiene geometrías multipartes, normalizando mediante `ST_Multi` cuando corresponda. Preservar metadatos, código y fuente. Comprobar geometría válida, no vacía y coordenadas en orden longitud, latitud.
- Distinguir el punto municipal del punto de cada recurso o proyecto. Usar `geometry(Point,4326)` opcional para cada ubicación de negocio, con fuente, estado de verificación y fecha cuando corresponda. El DTO de ubicación verificada entrega GeoJSON `Point`, `coordinates`, `verificada` y `fuente` HTTP(S). El servidor controla los metadatos. Si cambia el CUT de un registro, limpiar o volver a verificar la ubicación como parte de la operación.
- Conservar los distritos y sus estadísticas de referencia sin tratarlos como registros de inversión. Si se calcula superficie desde una geometría 4326, usar geografía o una proyección métrica adecuada y conservar por separado la superficie censal de origen.
- El contrato de análisis recibe GeoJSON `Polygon` temporal, hasta 5.000 vértices y dentro del encuadre regional. Validar topología en PostGIS antes de consultar. Incluir solo puntos verificados. El frontend cuenta el borde exterior y excluye los huecos, incluidos sus bordes. `ST_Covers` permite incluir el borde exterior, pero por sí solo también incluye los bordes de los huecos. Probar la semántica y excluir esos bordes si se mantiene la paridad. Incluir pruebas de límites, huecos, multipolígonos de referencia y registros sin ubicación.

## 5. Índices y patrones de acceso

| Patrón | Índice a evaluar con consultas reales |
|---|---|
| Login y sesión | Unicidad de correo normalizado y PK del usuario. Índices en FK de rol y comuna si se usan para búsqueda o mantenimiento. |
| Registro regional y filtros | Conservar índices existentes útiles de zona, categoría y creador. En recursos y proyectos, evaluar B-tree `(comuna_id, anio)` y `(categoria_id, anio)`, además de las FK que se consulten o se mantengan con frecuencia. Evitar duplicar índices cubiertos por PK, unicidad o prefijos adecuados. |
| Cancelaciones | Índice único parcial por `recurso_id` para filas `Pendiente`. Índice de historial `(recurso_id, solicitada_en)`. Evaluar un índice para la cola por estado y fecha, y el alcance municipal a través de la FK al recurso. |
| Catálogos y búsqueda textual | Claves únicas de CUT y código distrital versionado. Índices por provincia y comuna padre según volumen. Evaluar trigramas o una clave normalizada indexable si la búsqueda sin acentos por subcadena crece. |
| Análisis espacial | GiST para límites comunales y distritales cuando se consulten espacialmente. GiST en puntos de recursos y proyectos, eventualmente parcial para ubicaciones verificadas si las consultas incluyen ese predicado. Mantener GiST de zonas de referencia cuando se utilice su geometría. |
| Auditoría y revocación | Auditoría por entidad, ID y fecha, y por actor si se consulta. Para revocación individual, unicidad por identificador y un índice de expiración para limpieza. |

Confirmar selectividad y coste con `EXPLAIN (ANALYZE, BUFFERS)` una vez disponibles datos representativos y consultas parametrizadas.

## 6. Identidad, autorización, auditoría y transacciones

- **Identidad.** `findByEmail` debe entregar `passwordHash` solo en login. `findById` debe entregar identidad y estado vigentes sin exponer el hash. El backend verifica bcrypt y recarga la identidad para cada JWT autenticado. Los roles de app y el rol de conexión PostgreSQL son distintos. La identidad del funcionario activo requiere CUT asignado; las cuentas de los otros perfiles pueden tenerlo nulo. La obligación de CUT según el rol puede resolverse con un código de rol canónico en la fila o con validación transaccional, porque un `CHECK` ordinario no valida otra tabla.
- **Alcance municipal.** El administrador tiene alcance global. El funcionario tiene lectura regional y mutaciones de recursos y proyectos limitadas a su comuna. Una edición comprueba el CUT original y el de destino. La solicitud y el listado de cancelaciones se acotan a la comuna del funcionario. La revisión exige administrador. El consultor consulta reportes y cuenta con permiso de filtros avanzados. Capturar la identidad desde JWT y el repositorio. Reaplicar el alcance en el `UPDATE` o bajo bloqueo en la misma transacción de escritura, incluso cuando el middleware ya haya validado el registro. Si se adopta RLS, definir contexto por transacción para evitar que una conexión del pool arrastre permisos de otra petición.
- **Auditoría.** Usar `timestamptz` para creación, actualización y eventos. Registrar actor autenticado, rol y CUT relevantes al momento de la acción, entidad/ID, acción, antes/después o campos modificados, fecha e identificador de correlación si existe. Excluir contraseñas, hashes y tokens de los eventos. Proteger el historial contra modificaciones desde el rol de runtime y conservar referencias aunque se desactive una cuenta.
- **Cancelaciones.** Justificación obligatoria y estado inicial Pendiente. Resolver una sola vez a Aprobada o Rechazada, con revisor, motivo y fecha. La solicitud pendiente bloquea la edición y una segunda solicitud. El recurso cancelado tampoco se edita. Solicitar, editar y resolver deben serializarse sobre el recurso con un orden de bloqueo común. Usar el índice único parcial como garantía adicional. Si se aprueba, actualizar solicitud y recurso a Cancelado en una transacción. Si se rechaza, conservar el estado del recurso y el historial. Definir la respuesta de conflicto para reintentos y carreras.
- **Permisos SQL.** Ejecutar migraciones y provisión de PostGIS con un rol de administración o migraciones. Otorgar al runtime solo los permisos sobre tablas, vistas y secuencias que requieran los repositorios, además de conexión y uso del esquema. Proteger las credenciales con SCRAM y conservarlas fuera de Git.

## 7. Acuerdos previos a la integración

1. Confirmar cardinalidad de zonas de referencia, formato de estados, IDs, origen de cada dataset y política de conservación de geometrías y auditoría.
2. Preparar una migración revisable con catálogo de roles, ocho áreas y subáreas acordadas, CUT oficiales e importaciones geográficas versionadas. Verificar que no se incorporen registros ficticios ni credenciales de demostración como datos operativos.
3. Probar rechazo de datos inválidos, referencias inconsistentes y montos fraccionarios. Verificar cambios de comuna, cancelaciones concurrentes, límites y huecos espaciales, y totales anuales. Validar luego los contratos REST con repositorios reales y medir los índices con datos representativos.
