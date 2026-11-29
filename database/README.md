# Base de datos de SIGAT

El esquema de PostgreSQL 18 y PostGIS 3.7 contiene 20 tablas operativas en `sigat`. El backend accede por vistas y funciones de `sigat_api`. El historial de migraciones se conserva en `sigat_migraciones.historial`.

- [Modelo entidad-relación](docs/modelo-entidad-relacion.md) con cardinalidades y CUT.
- [Diccionario de datos](docs/diccionario-de-datos.md) con tipos y restricciones.
- [Diseño y migraciones](docs/diseno-y-migraciones.md) con los contratos de integración.
- [SQL histórico](historico/SIGAT_BASE_DE_DATOS.sql) preservado byte por byte.

## Instalar y verificar

### Clúster de integración desde cero

Usa Bash en Linux, macOS o WSL con PostgreSQL 18 (incluidos sus binarios de servidor), PostGIS 3.7, Python 3, `gzip` y `openssl`. Ejecuta los comandos desde la raíz del repositorio, como usuario sin privilegios del sistema. El clúster se crea en un directorio nuevo, escucha solo en su propio socket Unix y no usa ningún servidor PostgreSQL existente.

```bash
set -euo pipefail
umask 077
unset PGSERVICE PGHOSTADDR PGUSER PGDATABASE PGPASSWORD PGOPTIONS PG_CLUSTER_CONF_ROOT PGCLUSTER
SIGAT_TMP=$(mktemp -d /tmp/sigat.XXXXXX)
export PGHOST="$SIGAT_TMP/socket" PGPORT=55441
mkdir "$PGHOST"
initdb -D "$SIGAT_TMP/pgdata" --auth-local=peer --auth-host=scram-sha-256 --no-locale -E UTF8
printf '%s\n' 'local sigat_integration sigat_app scram-sha-256' 'local all all peer' > "$SIGAT_TMP/pgdata/pg_hba.conf"
pg_ctl -D "$SIGAT_TMP/pgdata" -l "$SIGAT_TMP/postgresql.log" -o "-k $PGHOST -p $PGPORT -h ''" -w start

createdb --template=template0 sigat_integration
psql -X -w -v ON_ERROR_STOP=1 -d sigat_integration -c \
  "SELECT current_database(), current_setting('port'), current_setting('unix_socket_directories'), inet_server_addr() IS NULL;"
psql -X -w -v ON_ERROR_STOP=1 -d sigat_integration -f database/scripts/bootstrap.sql
python3 database/scripts/migrar.py sigat_integration
python3 database/scripts/migrar.py sigat_integration
psql -X -d sigat_integration -c '\password sigat_app'
```

La consulta de identidad debe mostrar `sigat_integration`, el puerto `55441`, el socket que acabas de crear y `t` para la conexión por socket. `\password` solicita una contraseña privada. Usa esa misma contraseña y el valor de `PGHOST` al [configurar Express](../backend/README.md#ejecutar-en-integración). Guarda el valor de `SIGAT_TMP` para recuperar o parar el clúster desde otra terminal.

### Pruebas SQL en una base separada

Usa la misma terminal, con `SIGAT_TMP`, `PGHOST` y `PGPORT` del clúster que acabas de crear. Ejecuta cada vez en una base nueva. El prefijo `sigat_pruebas_` activa la protección del runner de pruebas y los fixtures solo se escriben en esa base temporal.

```bash
test "${PGHOST:?}" = "${SIGAT_TMP:?}/socket"
test "${PGPORT:?}" = 55441
SIGAT_SQL_TEST_DB="sigat_pruebas_$(date +%Y%m%d%H%M%S)"
createdb --template=template0 "$SIGAT_SQL_TEST_DB"
psql -X -w -v ON_ERROR_STOP=1 -d "$SIGAT_SQL_TEST_DB" -f database/scripts/bootstrap.sql
python3 database/scripts/migrar.py "$SIGAT_SQL_TEST_DB"
python3 database/tests/verificar.py "$SIGAT_SQL_TEST_DB"
```

Cuando termines de probar Express y la base, detén únicamente el clúster temporal con `pg_ctl -D "${SIGAT_TMP:?}/pgdata" -m fast -w stop`.

### Administración y migraciones

El bootstrap se ejecuta como administrador de PostgreSQL sobre una base dedicada e instala PostGIS si corresponde. Ajusta los permisos de conexión y del esquema `public` en esa base. `sigat_owner` es el propietario sin login. `sigat_migrator` es un rol de administración sin login que puede asumir explícitamente al propietario. El administrador habilita a un operador existente con `psql -X -w -d sigat_integration -v operador=nombre_del_operador -f database/scripts/habilitar_migrador.sql`. El script concede `CONNECT` directamente sobre la base elegida y permite asumir `sigat_owner` a través de `sigat_migrator` sin herencia automática. El operador ejecuta el runner con su propia conexión libpq. El runner asume `sigat_owner`, aplica una transacción por versión y comprueba orden y SHA-256 bajo un bloqueo de despliegue. Una segunda pasada reconoce todas las versiones ya aplicadas. Agrega nuevas versiones consecutivas para cambios posteriores.

`sigat_app` conecta por SCRAM y recibe `USAGE` en `sigat_api`, lectura sobre vistas públicas y ejecución de funciones expresamente concedidas. El runtime usa consultas parametrizadas. Los secretos del backend pertenecen a `backend/.env`, que está excluido de Git. Sincroniza la contraseña del rol con `DB_PASSWORD` mediante un canal privado. Si hay un proceso activo que ya cargó las variables, reinícialo con la nueva configuración. Tras rotar `JWT_SECRET`, los usuarios con tokens anteriores deben volver a iniciar sesión.

Antes de actualizar una base existente, inspecciona sus objetos, crea un respaldo privado con `pg_dump -Fc` y verifica una restauración en otra base. Para actualizar desde V006, vuelve a ejecutar el bootstrap como administrador para provisionar `sigat_auth`. Después ejecuta el runner. V007 vuelve a comprobar la integridad y el manifiesto histórico sin reemplazar las seis versiones originales. Corrige cualquier inconsistencia informada con evidencia validada antes de reintentar. Los fixtures se cargan únicamente mediante la suite sobre una base recién migrada cuyo nombre empieza por `sigat_pruebas_`. La suite usa conexiones independientes y comprueba esperas de bloqueo, así que conserva datos de prueba en su base aislada.

## Datos y cobertura

La carga inicial incluye 33 comunas, municipalidades y límites comunales, 132 contactos, 33 registros de sedes con 30 ubicaciones publicables, 9 fotografías atribuidas, y 13 distritos INE del Censo 2017 de San Fernando. Los catálogos de aplicación mantienen los ocho IDs de áreas y las 16 subáreas de `1494058`.

La migración V006 lee el archivo comprimido de [datos](datos/) y registra su procedencia. El runner comprueba el SHA-256 del artefacto. Para reconstruirlo desde el commit de frontend fijado en el script, ejecuta `python3 database/scripts/preparar_territorio.py`. Las tres sedes con discrepancias conservan sus referencias históricas. Una zona geográfica debe estar cubierta por el límite oficial vigente de su comuna. Se admite el borde común. Si el insumo atraviesa límites, debe dividirse en polígonos comunales validados antes de la carga. La base rechaza el polígono cruzado y no lo recorta. Las zonas genéricas siguen siendo compartidas y carecen de geometría. El catálogo operativo requiere fuentes aprobadas antes de dar de alta recursos. Las semillas dejan vacíos usuarios operativos, sesiones, zonas e inversiones.

## Integración con la API

El catálogo y la ficha municipal ya consultan `sigat_api.municipalidades` en solo lectura con `sigat_app`. Los [contratos y pendientes HTTP](../backend/README.md#contratos-rest) se mantienen en la documentación del backend. Para probarlos usa `sigat_integration`. Ejecuta los ocho grupos de `database/tests/verificar.py` en una base temporal recién migrada, como en el procedimiento anterior.

- El repositorio de inversiones debe enviar la versión al editar. Los DTO SQL devuelven `version`. Se propone exponerla como ETag y recibirla en `If-Match`. La base distingue versión faltante (`SG428`), versión obsoleta (`SG412`) y conflicto de cancelación (`SG409`).
- Un login dedicado de autenticación hereda `sigat_auth` con `INHERIT TRUE, SET FALSE`. Solo su conexión ejecuta `identidad_login` y `crear_sesion`. Express verifica bcrypt y pasa el UUID `revisionCredencial` a `crear_sesion`. El hash se usa solo para esa comprobación. La función devuelve `jti`, `iat` y `exp` para firmar el JWT.
- La conexión `sigat_app` ejecuta `sesion_vigente(jti, sub)` y `revocar_sesion(jti, sub)`. La integración HTTP debe transmitir ambos claims desde el JWT verificado y conectar logout con la revocación individual. Falta configurar el login dedicado en el despliegue de Express.
- Los montos unitarios son enteros seguros. `sigat_api.resumen` y `sigat_api.reporte_anual` devuelven montos agregados como cadenas decimales exactas. El resumen admite GeoJSON Polygon para computar solo ubicaciones verificadas.
- La base aplica integridad, autorización de mutaciones, versiones, transiciones y auditoría. Express mantiene la validación HTTP, JWT, bcrypt, el enrutamiento y la traducción de errores. La integración HTTP debe llamar a las operaciones de `sigat_api` en vez de repetir sus transacciones.
