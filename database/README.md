# Base de datos de SIGAT

PostgreSQL 18 y PostGIS 3.7 sustentan el modelo relacional y espacial de las 33 comunas de la Región de O'Higgins. El esquema `sigat` contiene 26 tablas operativas de territorio, fuentes, identidad, inversiones, solicitudes, polígonos personalizados y auditoría. El esquema `sigat_api` expone vistas y funciones con privilegios explícitos. El historial de migraciones se conserva en `sigat_migraciones.historial`.

- [Modelo entidad-relación](docs/modelo-entidad-relacion.md), cardinalidades y códigos CUT.
- [Diccionario de datos](docs/diccionario-de-datos.md), tipos, relaciones y restricciones.
- [Diseño y migraciones](docs/diseno-y-migraciones.md), decisiones de implementación y contratos.
- [SQL histórico](historico/SIGAT_BASE_DE_DATOS.sql), conservado íntegramente como antecedente.

## Instalar y verificar

### Clúster de integración desde cero

Se requieren Bash en Linux, macOS o WSL, los binarios de servidor y cliente de PostgreSQL 18, PostGIS 3.7, Python 3, `gzip` y `openssl`. Ejecutar desde la raíz del repositorio con una cuenta sin privilegios de superusuario del sistema. El procedimiento crea un clúster en un directorio nuevo y habilita escucha únicamente en su socket Unix privado.

```bash
set -euo pipefail
umask 077
unset PGSERVICE PGHOSTADDR PGUSER PGDATABASE PGPASSWORD PGOPTIONS PG_CLUSTER_CONF_ROOT PGCLUSTER
SIGAT_TMP=$(mktemp -d /tmp/sigat.XXXXXX)
export PGHOST="$SIGAT_TMP/socket" PGPORT=55441
mkdir "$PGHOST"
initdb -D "$SIGAT_TMP/pgdata" --auth-local=peer --auth-host=scram-sha-256 --no-locale -E UTF8
printf '%s\n' 'local sigat_integration sigat_app scram-sha-256' 'local sigat_integration sigat_login scram-sha-256' 'local all all peer' > "$SIGAT_TMP/pgdata/pg_hba.conf"
pg_ctl -D "$SIGAT_TMP/pgdata" -l "$SIGAT_TMP/postgresql.log" -o "-k $PGHOST -p $PGPORT -h ''" -w start

createdb --template=template0 sigat_integration
psql -X -w -v ON_ERROR_STOP=1 -d sigat_integration -c \
  "SELECT current_database(), current_setting('port'), current_setting('unix_socket_directories'), inet_server_addr() IS NULL;"
psql -X -w -v ON_ERROR_STOP=1 -d sigat_integration -f database/scripts/bootstrap.sql
python3 database/scripts/migrar.py sigat_integration
python3 database/scripts/migrar.py sigat_integration
psql -X -d sigat_integration -c '\password sigat_app'
psql -X -w -v ON_ERROR_STOP=1 -d sigat_integration -c \
  'CREATE ROLE sigat_login LOGIN; GRANT sigat_auth TO sigat_login WITH INHERIT TRUE, SET FALSE;'
psql -X -d sigat_integration -c '\password sigat_login'
```

La consulta de identidad debe devolver `sigat_integration`, el puerto `55441`, el directorio indicado por `PGHOST` y `t` para la conexión por socket. Las órdenes `\password` establecen de forma interactiva las contraseñas de `sigat_app` y de `sigat_login`, la cuenta separada de inicio de sesión que hereda `sigat_auth`. El directorio del socket y las contraseñas se utilizan en la [configuración de Express](../backend/README.md#configuración-y-ejecución). Conservar el valor de `SIGAT_TMP` para administrar el clúster desde otra terminal.

### Primera cuenta de administrador

Las migraciones dejan vacía la tabla de usuarios. Para entrar por primera vez, crear un administrador con la misma terminal del clúster. La contraseña se escribe sin mostrarse y se guarda únicamente como hash bcrypt, generado con las dependencias de `backend/` ya instaladas. Sustituir el nombre y el correo de ejemplo por los propios.

```bash
read -rsp 'Contraseña del administrador: ' SIGAT_CLAVE; echo
SIGAT_HASH=$(cd backend && SIGAT_CLAVE="$SIGAT_CLAVE" node -e "require('bcrypt').hash(process.env.SIGAT_CLAVE, 12).then(console.log)")
unset SIGAT_CLAVE
psql -X -w -v ON_ERROR_STOP=1 -d sigat_integration -v hash="$SIGAT_HASH" <<'SQL'
BEGIN;
SET LOCAL ROLE sigat_owner;
INSERT INTO sigat.usuarios (nombre, email, password_hash, rol_codigo)
VALUES ('Administrador local', 'admin@sigat.local', :'hash', 'administrador');
COMMIT;
SQL
unset SIGAT_HASH
```

Con esa cuenta se inicia sesión en la aplicación. Las cuentas de funcionario y consultor se piden desde «Solicitar cuenta» en el inicio de sesión y se aprueban en Gestión de usuarios, donde el administrador elige el perfil y, para un funcionario, su comuna. Al aprobar, la aplicación muestra una contraseña temporal una sola vez. En su primer ingreso, la persona debe reemplazarla por una contraseña propia de al menos 12 caracteres.

### Pruebas SQL en una base separada

Ejecutar en la misma terminal, con `SIGAT_TMP`, `PGHOST` y `PGPORT` del clúster anterior. Cada ejecución requiere una base recién migrada. La suite exige el prefijo `sigat_pruebas_` para cargar los datos de prueba y conserva esos datos en dicha base. Las comprobaciones usan conexiones independientes para verificar, entre otros aspectos, las esperas por bloqueos.

```bash
test "${PGHOST:?}" = "${SIGAT_TMP:?}/socket"
test "${PGPORT:?}" = 55441
SIGAT_SQL_TEST_DB="sigat_pruebas_$(date +%Y%m%d%H%M%S)"
createdb --template=template0 "$SIGAT_SQL_TEST_DB"
psql -X -w -v ON_ERROR_STOP=1 -d "$SIGAT_SQL_TEST_DB" -f database/scripts/bootstrap.sql
python3 database/scripts/migrar.py "$SIGAT_SQL_TEST_DB"
python3 database/tests/verificar.py "$SIGAT_SQL_TEST_DB"
```

El procedimiento ejecuta las pruebas de `database/tests/verificar.py`. Para detener el clúster temporal después de completar las comprobaciones, ejecutar `pg_ctl -D "${SIGAT_TMP:?}/pgdata" -m fast -w stop`.

Para ensayar V018 → V019, crea otra base de pruebas, ejecuta solo `bootstrap.sql` y llama a `python3 database/tests/verificar.py BASE --actualizacion-v019`. La prueba construye el estado V018, conserva un recurso con zona y solicitudes históricas y pendientes, aplica V019 y verifica la resolución de la solicitud pendiente.

### Roles y privilegios

La inicialización (`bootstrap.sql`) requiere un administrador de PostgreSQL y una base dedicada. Instala PostGIS si corresponde y configura los permisos de conexión y del esquema `public` en esa base.

| Rol | Responsabilidad |
|---|---|
| `sigat_owner` | Propietario de los objetos, sin inicio de sesión. |
| `sigat_migrator` | Rol sin inicio de sesión que permite asumir explícitamente `sigat_owner`, sin herencia automática. |
| `sigat_app` | Rol de aplicación autenticado mediante SCRAM. Recibe `USAGE` en `sigat_api`, lectura de vistas autorizadas y ejecución de funciones concedidas expresamente. |
| `sigat_auth` | Rol sin inicio de sesión reservado para las funciones de consulta de identidad y emisión de sesiones. |
| Cuenta de inicio de sesión | Rol con inicio de sesión, `sigat_login` en el clúster local, miembro de `sigat_auth` con `INHERIT TRUE, SET FALSE`. Express la usa mediante `DB_AUTH_USER` y `DB_AUTH_PASSWORD`. |

Para habilitar un operador existente, ejecutar como administrador el siguiente comando sobre la base aislada, con la conexión al clúster configurada:

```sh
psql -X -w -d sigat_integration -v operador=nombre_del_operador -f database/scripts/habilitar_migrador.sql
```

La habilitación concede `CONNECT` explícito sobre la base elegida y permite al operador asumir `sigat_owner` a través de `sigat_migrator`. El operador ejecuta las migraciones mediante su propia conexión libpq.

La aplicación utiliza consultas parametrizadas. Las contraseñas de `sigat_app` y de la cuenta de inicio de sesión y el secreto de Express se almacenan en `backend/.env`, excluido de Git. Las contraseñas deben coincidir con `DB_PASSWORD` y `DB_AUTH_PASSWORD` y se gestionan por un canal privado. Los cambios de configuración requieren reiniciar el proceso de Express que los haya cargado. La rotación de `JWT_SECRET` invalida los tokens emitidos con el secreto anterior.

### Migraciones, respaldo y recuperación

El ejecutor de migraciones asume `sigat_owner`, aplica una transacción por versión y verifica el orden y las huellas SHA-256 bajo un bloqueo por base. Una segunda ejecución reconoce las versiones aplicadas. Los cambios posteriores se agregan como nuevas versiones consecutivas.

Las migraciones no se aplican al desplegar Express. Para actualizar la base de producción en Supabase, un operador habilitado con `habilitar_migrador.sql` define la conexión con las variables de libpq (`PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD` o `~/.pgpass` y `PGSSLMODE=verify-full` con el certificado CA de Supabase en `PGSSLROOTCERT`) y ejecuta `python3 database/scripts/migrar.py postgres` desde la raíz, sustituyendo `postgres` por el nombre de la base. El ejecutor aplica solo las versiones pendientes. La versión vigente es V035, que se aplica antes de publicar el backend que la usa: sin ella, el inicio de sesión falla.

Antes de modificar una base existente, inspeccionar sus objetos, generar un respaldo privado con `pg_dump -Fc`, consultar el inventario con `pg_restore --list` y comprobar su restauración en una base separada.

Para actualizar desde V006, volver a ejecutar `bootstrap.sql` como administrador a fin de provisionar `sigat_auth` y ejecutar después las migraciones. V007 verifica nuevamente la integridad y el manifiesto histórico y conserva las seis versiones previas. Si se detectan inconsistencias, corregir los datos a partir de evidencia validada antes de reintentar.

## Datos y cobertura

La carga inicial incluye 33 comunas, municipalidades y límites comunales, 132 contactos, 33 registros de sedes con 30 ubicaciones publicables, nueve fotografías atribuidas y 13 distritos del Censo 2017 del INE en San Fernando. V020 agrega los 217 distritos del Censo 2024 del INE para las 33 comunas, a partir del [archivo distrital comprimido](datos/distritos-2024-ohiggins.csv.gz) documentado en [su procedencia](datos/distritos-2024-ohiggins.md). Los catálogos conservan los ocho identificadores de área de `1494058`. V032 reemplaza las 16 subáreas iniciales por un catálogo de 50 subáreas. La carga inicial deja vacías las tablas de usuarios operativos, sesiones, solicitudes de cuenta, zonas, inversiones y polígonos personalizados.

La migración V006 importa el [archivo territorial comprimido](datos/territorio.csv.gz) y registra su procedencia. El ejecutor valida el SHA-256 del archivo. Para reconstruirlo desde el commit de frontend fijado por el script, ejecutar `python3 database/scripts/preparar_territorio.py` desde la raíz. Los límites comunales corresponden a SMA/DPA 2023, las sedes a SUBDERE y los contactos a CPLT/SINIM, según la documentación de procedencia. Las fotografías conservan su autoría y licencia por archivo. Las tres sedes con discrepancias mantienen sus referencias históricas. [Fuentes y atribuciones](../frontend/src/data/territory/README.md)

### Integridad territorial

Las zonas genéricas son compartidas y carecen de geometría. El polígono de una zona geográfica debe quedar cubierto por el límite oficial vigente de su comuna. El borde común es admisible. Cuando un insumo cruza límites, dividirlo en polígonos comunales y validarlos antes de la carga. La base rechaza los polígonos que cruzan límites sin recortarlos. El catálogo operativo requiere fuentes aprobadas antes de dar de alta recursos.

## Integración con la API

Express consulta las vistas y ejecuta las funciones de `sigat_api` con `sigat_app`, y la emisión de sesiones con la cuenta de inicio de sesión. El catálogo y la ficha municipal consultan `sigat_api.municipalidades` en solo lectura. Las pruebas de conectividad HTTP se realizan sobre `sigat_integration`. El estado de las rutas se detalla en los [contratos REST](../backend/README.md#contratos-rest).

- **Control de versiones.** Las respuestas SQL incluyen `version` y las ediciones la reciben en el cuerpo de la solicitud. La base distingue versión faltante (`SG428`), versión obsoleta (`SG412`) y conflicto de cancelación (`SG409`). Express traduce la versión obsoleta y el conflicto a `409 STALE_RECORD` y `409 REQUEST_CONFLICT`.
- **Emisión de sesiones.** La cuenta dedicada de autenticación hereda `sigat_auth` con `INHERIT TRUE, SET FALSE`. Su conexión ejecuta `identidad_login` y `crear_sesion`. Express verifica el hash con bcrypt y transmite el UUID `revisionCredencial` a `crear_sesion`. El hash se utiliza únicamente en la comprobación de la contraseña. La función devuelve `jti`, `iat` y `exp` para firmar el JWT.
- **Validación y revocación.** `sigat_app` ejecuta `identidad_sesion(jti, sub)`, que valida la sesión y devuelve la identidad vigente, y `revocar_sesion(jti, sub)`. Express transmite ambos campos del JWT verificado en cada solicitud protegida y el cierre de sesión ejecuta la revocación individual.
- **Montos y resúmenes.** Los montos unitarios son enteros seguros. `sigat_api.resumen` y `sigat_api.reporte_anual` devuelven montos agregados como cadenas decimales exactas. El resumen admite GeoJSON Polygon y computa únicamente ubicaciones verificadas cuando se aplica ese filtro.
- **Responsabilidades.** La base aplica integridad, autorización de escrituras, control de versiones, transiciones y auditoría. Express se encarga de la validación HTTP, JWT, bcrypt, el enrutamiento y la traducción de errores. Las rutas HTTP delegan las transacciones a las operaciones de `sigat_api`.
