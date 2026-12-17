# Frontend de SIGAT

Aplicación React para la consulta territorial de las 33 comunas de la Región de O'Higgins y la gestión de inversiones públicas. Vite resuelve los módulos, proporciona el servidor de desarrollo y genera la compilación de producción. La interfaz utiliza JavaScript, JSX y CSS, con React Router para la navegación, Leaflet y React-Leaflet para los mapas, Leaflet-Geoman para el dibujo de zonas temporales, Chart.js y react-chartjs-2 para los gráficos y Lucide React para los iconos.

## Organización

| Ruta | Contenido |
|---|---|
| `src/App.jsx` y `src/pages/` | Definición de rutas, inicio de sesión, cambio de contraseña, páginas informativas y páginas de consulta y gestión. |
| `src/components/` | Elementos de navegación, fichas, mapas, formularios y gráficos reutilizables. |
| `src/context/` y `src/config/` | Contextos de sesión y de cartera, permisos de interfaz y años de inversión admitidos. |
| `src/hooks/` y `src/services/` | Consultas a la API, estado de interfaz y filtros, análisis territorial, solicitudes y exportación de reportes en PDF y CSV. |
| `src/data/` y `public/territory/` | Catálogos, cartografía y fotografías versionadas. |
| `functions/` | Proxy de Cloudflare Pages hacia la API. |
| `dev/` y `scripts/` | Cuentas locales del servidor de desarrollo y scripts de importación territorial y búsqueda de fotografías municipales. |
| `tests/` y `docs/` | Pruebas y documentación técnica. |

## Ejecutar y verificar

Se requieren Node.js 24 LTS y npm. Ejecutar desde `frontend/`.

```sh
npm ci
npm run dev
```

La aplicación se sirve normalmente en `http://localhost:5173`. Para la consulta municipal, iniciar [Express](../backend/README.md#configuración-y-ejecución) en `127.0.0.1:3000`. El servicio municipal utiliza Fetch con rutas relativas bajo `/api`. Vite reenvía esas solicitudes a Express en desarrollo y en la vista previa de la compilación.

```sh
npm test
npm run lint
npm run build
npm run preview -- --host 127.0.0.1
```

### Cuentas locales de desarrollo

En `npm run dev`, el inicio de sesión puede mostrar botones para entrar con cuentas de prueba sin escribir la contraseña. Las cuentas deben existir en la base local. Guardar sus datos en un archivo JSON fuera de la carpeta del repositorio, legible solo por el usuario propio, e indicar su ruta absoluta en `frontend/.env.local`, que Git ignora:

```sh
SIGAT_LOCAL_ACCOUNTS_FILE=/ruta/privada/cuentas-sigat.json
```

```json
[
  { "name": "Administrador local", "role": "administrador", "email": "admin@sigat.local", "password": "contraseña de esa cuenta" }
]
```

`role` admite `administrador`, `funcionario` y `consultor`. En Linux y macOS, aplicar `chmod 600` al archivo. En Windows, solo el usuario, SYSTEM y Administradores pueden tener acceso. Si el archivo no cumple estas condiciones, los botones no aparecen. La compilación de producción no incluye esta función.

### Pruebas de navegador

Desde `frontend/`, con las dependencias de frontend y backend instaladas:

```sh
npm run test:browser
```

La suite requiere Node.js, Python 3, PostgreSQL 18 (incluidos `initdb`, `postgres`, `pg_isready` y `psql`), PostGIS y Chrome o Chromium. Usa `CHROME_BIN` si el ejecutable no está en la ubicación predeterminada de macOS o disponible como `google-chrome` en Linux. En Windows, ejecuta la suite en WSL con herramientas Linux. La ejecución nativa de Windows se rechaza porque el aislamiento requiere un socket Unix privado.

La suite inicia sus propias instancias temporales de PostgreSQL, Express y Vite, aplica las migraciones y carga sus datos de prueba. Verifica la identidad del clúster, la base y el socket antes de usar las conexiones. Deja `SIGAT_BROWSER_URL` sin definir. No hace falta iniciar Express o Vite de antemano ni preparar una base de datos.

## Carga por página

React carga de forma diferida el panel de indicadores, los mapas, los recursos, las zonas, los reportes y las páginas de gestión. Los permisos se comprueban antes de cargar una página protegida. Chart.js se distribuye con las páginas de indicadores y reportes. Leaflet y las herramientas de dibujo se descargan con los mapas que las requieren. El formulario de inicio de sesión está disponible desde la carga inicial.

La navegación permanece disponible mientras se carga una página. Un fallo de descarga permite recargar la página o abrir otra sección. El catálogo y la ficha municipal muestran sus propios estados de carga y error. El catálogo puede reintentarse desde una ficha abierta. Las peticiones anteriores de ficha se cancelan al cambiar de municipalidad.

### Comparación con `ef3e74c`

El bloque compartido se redujo de **649,47 kB a 233,03 kB** (200,40 a 73,77 kB en gzip). El mayor archivo JavaScript se redujo de **649,47 kB a 291,00 kB** y corresponde al mapa regional. La compilación dejó de emitir la advertencia de 500 kB de Vite con el mismo límite.

| Ruta | Archivos JS | JS descargado, kB | JS en gzip, kB | Primer contenido, ms | Ruta lista, ms |
|---|---:|---:|---:|---:|---:|
| Panel de indicadores | 3 → 11 | 662,36 → 544,08 | 202,93 → 170,97 | 316 → 200 | 307 → 487 |
| Inicio de sesión | 3 → 4 | 662,36 → 284,18 | 202,93 → 91,55 | 304 → 200 | 299 → 197 |
| Mapa territorial | 5 → 14 | 1105,58 → 816,30 | 324,02 → 232,85 | 648 → 436 | 953 → 832 |

Se informan las medianas de siete aperturas por ruta y compilación en Chrome sin interfaz gráfica, con caché deshabilitada, latencia simulada de 40 ms, ancho de banda de 10 Mbit/s y CPU ralentizada 2×. Los tamaños corresponden a los recursos JavaScript solicitados. El tamaño en gzip se calculó por archivo. "Ruta lista" corresponde al lienzo del gráfico del panel, al formulario de acceso o a los 30 marcadores del mapa. Las teselas externas quedaron fuera de la medición. La carga diferida adelanta la aparición de la estructura del panel y retrasa la del gráfico completo.

## Alcance funcional

Todas las páginas consultan la API REST en el mismo origen. Las rutas y permisos se describen en los [contratos REST](../backend/README.md#contratos-rest).

- **Acceso.** Sin sesión solo se muestran `/login`, `/acerca-de`, `/nosotros` y `/contacto`. Cualquier otra ruta lleva al inicio de sesión y, después de entrar, vuelve a la página pedida. `/login?solicitar=1` abre el formulario «Solicitar cuenta», que pide nombre y correo.
- **Consulta.** Inicio con el catálogo y las fichas de las 33 municipalidades, panel de indicadores, cartera de recursos y proyectos, distritos censales, mapa territorial con vista de mapa o satelital y reportes con exportación a PDF y CSV. Los límites comunales y las fotografías se sirven desde archivos versionados. Sus fuentes y licencias se documentan en la [referencia territorial](src/data/territory/README.md).
- **Análisis territorial.** El mapa permite dibujar polígonos con Leaflet-Geoman, analizarlos y compararlos, medir distancias y superficies y consultar inversiones próximas. Los usuarios con sesión pueden guardar sus polígonos.
- **Gestión.** Según el perfil, registro y edición de recursos y proyectos con financiamiento, verificación de ubicaciones, bandeja de solicitudes, áreas de inversión, usuarios y solicitudes de cuenta y catálogo de distritos.
- **Sesión.** El navegador usa la [API de autenticación](../backend/README.md#contratos-rest) con cookie `HttpOnly`. Una cuenta creada con contraseña temporal ve solo la pantalla para definir su contraseña hasta cambiarla. Gestión de usuarios muestra la contraseña temporal al aprobar una solicitud, una sola vez, para copiarla antes de cerrar el aviso. El acceso rápido con cuentas locales es exclusivo del servidor de desarrollo. [Autenticación y permisos](docs/AUTENTICACION_FRONTEND.md)

## Despliegue

En [Cloudflare Pages](https://developers.cloudflare.com/pages/functions/get-started/), conectar el repositorio con raíz `frontend`, Node 24, comando `npm run build` y salida `dist`. Pages procesa `functions/api/[[path]].js` desde la raíz del proyecto. Subir únicamente los archivos estáticos de `dist` dejaría la aplicación sin proxy.

Configurar [la variable de ejecución](https://developers.cloudflare.com/pages/functions/bindings/) `BACKEND_URL` con el origen HTTPS de [Render](../backend/README.md#render-y-supabase), por ejemplo `https://sigat-api.example.com`, sin ruta `/api`, parámetros ni credenciales. Configurar por separado cada entorno autorizado. Evitar el prefijo `VITE_` y mantener los secretos de la API y `SIGAT_LOCAL_ACCOUNTS_FILE` fuera de Pages. El proxy local de Vite sigue apuntando a `127.0.0.1:3000`.

Verificar desde el dominio público que `/api/health` y `/api/health/db` responden con JSON y estado `OK`. Comprobar que una ruta privada sin sesión lleva al inicio de sesión, el ingreso, la recuperación tras recargar y el cierre. La cookie debe pertenecer al dominio público y el token debe quedar fuera del JSON de inicio de sesión del navegador.

La compilación se genera en `dist/` y se puede comprobar con la vista previa de Vite. En un despliegue estático, el servidor debe reenviar `/api` a Express y servir `index.html` para las rutas de React sin archivo asociado. El archivo `zonas-preview.html` conserva la compatibilidad con los enlaces anteriores a las fichas distritales.
