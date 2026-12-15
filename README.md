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
│   ├── functions/
│   ├── dev/
│   ├── scripts/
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
│   ├── test/
│   ├── test-support/
│   └── docs/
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

1. Preparar PostgreSQL y aplicar las migraciones V001–V034 según el [procedimiento de base de datos](database/README.md#instalar-y-verificar).
2. Configurar la conexión, iniciar Express y consultar las rutas de salud según la [guía del backend](backend/README.md#configuración-y-ejecución).
3. Iniciar Vite y ejecutar las pruebas, el análisis estático y la compilación según la [guía del frontend](frontend/README.md#ejecutar-y-verificar). Las pruebas SQL se ejecutan en una base separada.

Para producción, consultar la configuración de [Render y Supabase](backend/README.md#render-y-supabase) y del [proxy en Cloudflare Pages](frontend/README.md#despliegue).

## Estado funcional

La versión pública se sirve en [sigat-4vr.pages.dev](https://sigat-4vr.pages.dev). El frontend se publica en Cloudflare Pages, la API en Render y la base de datos en Supabase.

- **Consulta pública.** Listado y fichas de las 33 municipalidades, cartera de recursos y proyectos, panel de indicadores, reportes con exportación a PDF y CSV, distritos censales y mapa territorial.
- **Análisis territorial.** Identificación de puntos, medición de superficies y distancias, inversiones próximas, análisis y comparación de polígonos con PostGIS.
- **Gestión.** Altas de recursos y proyectos con financiamiento, verificación de ubicaciones, solicitudes de modificación, cancelación y revisión, catálogo de áreas, usuarios, solicitudes de cuenta y polígonos personalizados guardados por usuario.
- **Autenticación.** Sesión con cookie `HttpOnly` emitida por Express y PostgreSQL, con perfiles administrador, funcionario municipal y consultor. El acceso rápido a cuentas locales queda restringido al desarrollo.

Todas las operaciones consultan la API REST. El detalle de rutas y permisos se encuentra en los [contratos REST](backend/README.md#contratos-rest).

## Flujo de trabajo

`main` contiene la versión integrada del proyecto. `feature/frontend`, `feature/backend` y `feature/database` corresponden a las ramas del desarrollo inicial y su contenido ya está integrado en `main`.

Crear una rama `feature/<nombre>` desde `main` actualizada para cada funcionalidad. Registrar cambios relacionados en commits con mensajes descriptivos. Publicar la rama y abrir un Pull Request hacia `main` con el alcance y las verificaciones realizadas. La incorporación a `main` se realiza tras la revisión del Pull Request.

```sh
git switch main
git pull --ff-only origin main
git switch -c feature/nombre-funcionalidad
```
