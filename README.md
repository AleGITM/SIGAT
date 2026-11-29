# SIGAT

Sistema web de gestión y análisis territorial de recursos públicos para las 33 comunas de la Región de O'Higgins. Proyecto de titulación desarrollado por un equipo de tres integrantes.

## Arquitectura

| Capa | Responsabilidad | Tecnologías |
|---|---|---|
| [Frontend](frontend/README.md) | Consulta municipal, cartografía e interfaz de gestión | JavaScript, HTML, CSS, React, React Router, Vite, Fetch, Leaflet, React-Leaflet, Leaflet-Geoman, Chart.js, react-chartjs-2 y Lucide React. ESLint para el análisis estático. |
| [Backend](backend/README.md) | API REST, validación de solicitudes, control de acceso y consultas al catálogo | Node.js, Express, `pg`, CORS, dotenv, jsonwebtoken y bcrypt. |
| [Base de datos](database/README.md) | Persistencia relacional, integridad y consultas espaciales | PostgreSQL, PostGIS y SQL. |

El frontend consulta la API REST mediante Fetch. Express consulta las vistas autorizadas de `sigat_api` en PostgreSQL. La cartografía y las fotografías que muestra el frontend se distribuyen como recursos versionados. Las fuentes cartográficas y fotográficas se documentan junto con sus atribuciones. [Procedencia y licencias territoriales](frontend/src/data/territory/README.md)

## Estructura del repositorio

```text
SIGAT/
├── frontend/
│   ├── src/
│   ├── public/
│   ├── tests/
│   └── docs/
├── backend/
│   ├── app.js
│   ├── server.js
│   ├── .env.example
│   ├── config/
│   ├── routes/
│   ├── controllers/
│   ├── services/
│   ├── repositories/
│   ├── middleware/
│   ├── validators/
│   └── test/
├── database/
│   ├── migrations/
│   ├── scripts/
│   ├── datos/
│   ├── fixtures/
│   ├── tests/
│   ├── historico/
│   └── docs/
├── .gitignore
└── README.md
```

Frontend y backend mantienen archivos `package.json` y `package-lock.json` independientes. La configuración de ejemplo se versiona en `backend/.env.example`. Las credenciales, los archivos `.env`, las dependencias instaladas y las compilaciones se mantienen fuera del control de versiones.

## Requisitos y obtención del código

- Git y acceso autenticado al repositorio privado de GitHub.
- Node.js 24 LTS y npm para frontend y backend.
- PostgreSQL 18, PostGIS 3.7, Python 3, Bash, `gzip` y `openssl` para el procedimiento de base de datos.
- Chrome o Chromium para las pruebas específicas de navegador.

```sh
git clone https://github.com/AleGITM/SIGAT.git
cd SIGAT
(cd frontend && npm ci)
(cd backend && npm ci)
```

`npm ci` instala las versiones registradas en el archivo de bloqueo de cada capa.

## Ejecución y verificación

1. Preparar PostgreSQL y aplicar las migraciones V001–V009 según el [procedimiento de base de datos](database/README.md#instalar-y-verificar).
2. Configurar la conexión, iniciar Express y consultar las rutas de salud según la [guía del backend](backend/README.md#configuración-y-ejecución).
3. Iniciar Vite y ejecutar las pruebas, el análisis estático y la compilación según la [guía del frontend](frontend/README.md#ejecutar-y-verificar). Las pruebas SQL se ejecutan en una base separada.

## Estado funcional

- **Integrado.** Listado y fichas de las 33 municipalidades en solo lectura. La API consulta PostgreSQL para el catálogo, los contactos, las sedes y los metadatos de las fotografías.
- **Demostración.** El inicio de sesión y los permisos de interfaz son simulados. El panel de indicadores, los reportes, la gestión y los registros asociados a las fichas municipales utilizan datos de demostración. Los mapas regional y distrital utilizan cartografía versionada.
- **Pendiente.** Autenticación y sesión persistentes, registros municipales y conexión de las operaciones de negocio restantes. El estado de cada ruta se indica en los [contratos REST](backend/README.md#contratos-rest).

## Flujo de trabajo

`main` contiene la versión integrada del proyecto. `feature/frontend`, `feature/backend` y `feature/database` corresponden a las ramas del desarrollo inicial.

Crear una rama `feature/<nombre>` desde `main` actualizada para cada funcionalidad. Registrar cambios relacionados en commits con mensajes descriptivos. Publicar la rama y abrir un Pull Request hacia `main` con el alcance y las verificaciones realizadas. La incorporación a `main` se realiza tras la revisión del Pull Request.

```sh
git switch main
git pull --ff-only origin main
git switch -c feature/nombre-funcionalidad
```
