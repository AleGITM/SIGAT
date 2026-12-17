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

## Requisitos

- Git y acceso autenticado al repositorio privado de GitHub.
- Node.js 24 LTS y npm para frontend y backend.
- PostgreSQL 18, PostGIS 3.7, Python 3, Bash, `gzip` y `openssl` para la base de datos. En Windows, la base local se prepara en WSL.
- Chrome o Chromium para las pruebas de navegador.

## Instalación local

1. **Obtener el código e instalar dependencias.** `npm ci` instala las versiones registradas en el archivo de bloqueo de cada capa.

   ```sh
   git clone https://github.com/AleGITM/SIGAT.git
   cd SIGAT
   (cd frontend && npm ci)
   (cd backend && npm ci)
   ```

2. **Preparar la base de datos.** Crear el clúster local y la base `sigat_integration`, ejecutar `bootstrap.sql` y aplicar todas las migraciones, de V001 a V035, con `python3 database/scripts/migrar.py sigat_integration`, según el [procedimiento de base de datos](database/README.md#clúster-de-integración-desde-cero). El mismo procedimiento define las contraseñas de las cuentas de conexión `sigat_app` y `sigat_login`.
3. **Crear la primera cuenta.** La instalación deja vacía la tabla de usuarios. Crear un administrador local con [este paso](database/README.md#primera-cuenta-de-administrador). Las demás cuentas se crean desde la aplicación.
4. **Configurar e iniciar la API.** Crear `backend/.env` a partir de `backend/.env.example`, completar la conexión y el secreto e iniciar Express con `npm run dev` desde `backend/`, según la [guía del backend](backend/README.md#configuración-y-ejecución). `http://127.0.0.1:3000/api/health/db` debe responder `OK`.
5. **Iniciar el frontend.** Ejecutar `npm run dev` desde `frontend/` y abrir `http://localhost:5173`. Vite reenvía `/api` a Express. Para cambiar de perfil con un clic en desarrollo, configurar las [cuentas locales](frontend/README.md#cuentas-locales-de-desarrollo).
6. **Verificar.** Ejecutar las pruebas, el análisis estático y la compilación según la [guía del frontend](frontend/README.md#ejecutar-y-verificar) y las [pruebas del backend](backend/README.md#pruebas). Las pruebas SQL se ejecutan en una base separada.

Para producción, consultar la configuración de [Render y Supabase](backend/README.md#render-y-supabase) y del [proxy en Cloudflare Pages](frontend/README.md#despliegue). Las migraciones pendientes se aplican a Supabase a mano antes de publicar en `main` el código que las necesita.

## Estado funcional

La versión pública se sirve en [sigat-4vr.pages.dev](https://sigat-4vr.pages.dev). El frontend se publica en Cloudflare Pages, la API en Render y la base de datos en Supabase.

- **Acceso con cuenta.** Sin sesión solo se muestran el inicio de sesión y las páginas Acerca de, Nosotros y Contáctanos. Quien no tiene cuenta la pide en «Solicitar cuenta» con su nombre y correo.
- **Consulta.** Listado y fichas de las 33 municipalidades, cartera de recursos y proyectos, panel de indicadores, reportes con exportación a PDF y CSV, distritos censales y mapa territorial con vista de mapa o satelital.
- **Análisis territorial.** Identificación de puntos, medición de superficies y distancias, inversiones próximas, análisis y comparación de polígonos con PostGIS.
- **Gestión.** Altas de recursos y proyectos con financiamiento, verificación de ubicaciones, solicitudes de modificación, cancelación y revisión, catálogo de áreas, usuarios, solicitudes de cuenta y polígonos personalizados guardados por usuario.
- **Cuentas.** El administrador aprueba cada solicitud, asigna el perfil y la comuna y recibe una contraseña temporal que se muestra una sola vez. En el primer ingreso, el sistema exige reemplazarla por una contraseña propia.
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
