# SIGAT

Sistema web para gestionar, visualizar geográficamente y analizar la distribución de recursos públicos entre zonas de una comuna. Proyecto de titulación desarrollado por un equipo de tres integrantes.

## 1. Tecnologías utilizadas

SIGAT se desarrolla mediante una arquitectura web dividida en tres componentes: frontend, backend y base de datos.

### Frontend: React + Vite + JavaScript

El frontend se encarga de la interfaz visual y de la interacción con los usuarios.

| Tecnología | Función |
|---|---|
| React | Desarrollo de interfaces y componentes |
| Vite | Servidor de desarrollo y compilación |
| JavaScript | Lenguaje de programación |
| HTML5 y CSS3 | Estructura y estilos |
| React Router | Navegación entre páginas |
| Axios | Comunicación con la API del backend |
| Leaflet y React-Leaflet | Mapas interactivos |
| Leaflet-Geoman | Herramientas de edición geográfica (opcional, según avance del proyecto) |
| Chart.js y react-chartjs-2 | Gráficos estadísticos |
| Motion | Animaciones |
| Lucide React | Iconos |
| ESLint | Análisis estático del código |

Las librerías se incorporan al proyecto a medida que se necesitan.

### Backend: Node.js + Express.js

El backend se encarga de procesar solicitudes HTTP, aplicar las reglas del sistema y comunicarse con la base de datos mediante una API REST.

| Tecnología | Función |
|---|---|
| Node.js | Ejecución de JavaScript en el servidor |
| Express.js | Desarrollo de la API REST |
| pg | Conexión con PostgreSQL |
| jsonwebtoken (JWT) | Autenticación mediante tokens |
| bcrypt | Hash y verificación de contraseñas |
| CORS | Configuración de solicitudes entre frontend y backend |
| dotenv | Administración de variables de entorno |

### Base de datos: PostgreSQL + PostGIS

La base de datos se encarga del almacenamiento y consulta de la información del sistema.

| Tecnología | Función |
|---|---|
| PostgreSQL | Base de datos relacional |
| PostGIS | Almacenamiento y consultas de información geográfica |
| SQL | Consultas, estructuras y restricciones de datos |

**Estado:** la instalación y conexión de PostgreSQL/PostGIS están pendientes de implementación.

## 2. Estructura del repositorio

```text
SIGAT/
├── frontend/          # React + Vite
├── backend/           # Node.js + Express
│   ├── server.js
│   ├── .env.example
│   ├── package.json
│   └── package-lock.json
├── database/          # Scripts SQL y documentación
│   └── README.md
├── .gitignore
└── README.md
```

Frontend y backend administran sus dependencias de manera independiente.

Nuevas carpetas (por ejemplo `docs/` o subcarpetas dentro de `src/`) se crean cuando se necesitan, no antes.

## 3. Requisitos previos

Cada integrante debe tener instalado:

- Git
- Node.js (versión compatible con Vite 8; se recomienda Node.js 22.12+ o una LTS más reciente)
- npm (incluido con Node.js)
- Visual Studio Code (recomendado)

Comprobar las instalaciones desde PowerShell:

```powershell
node -v
npm -v
git --version
```

## 4. Clonar el repositorio

**Importante:** el repositorio es privado. Cada integrante debe aceptar su invitación de GitHub y autenticarse para poder clonarlo.

Abrir PowerShell y dirigirse a la carpeta donde se desea guardar SIGAT:

```powershell
cd "$HOME\Documents"
```

Clonar el repositorio:

```powershell
git clone https://github.com/AleGITM/SIGAT.git
```

Entrar al proyecto:

```powershell
cd SIGAT
```

Al clonar, quedas parado en la rama `main`. **No trabajes ahí:** antes de tocar cualquier archivo, cámbiate a tu rama (ver sección 6).

## 5. Instalar las dependencias

### Frontend

Desde la carpeta principal de SIGAT:

```powershell
cd frontend
npm ci
```

### Backend

Volver a la raíz y entrar al backend:

```powershell
cd ..
cd backend
npm ci
```

`npm ci` utiliza las versiones registradas en los archivos `package-lock.json` para mantener instalaciones reproducibles entre los integrantes.

## 6. Trabajo colaborativo con Git y GitHub

### Ramas del proyecto

El repositorio tiene una rama estable y una rama de trabajo por área:

| Rama | Responsable | Carpeta principal |
|---|---|---|
| `main` | Equipo completo | Versión estable del proyecto |
| `feature/frontend` | Integrante de frontend | `frontend/` |
| `feature/backend` | Integrante de backend | `backend/` |
| `feature/database` | Integrante de base de datos | `database/` |

### Por qué hay que cambiarse de rama

Una rama es una línea de trabajo independiente. Cada integrante necesita estar en la suya por estas razones:

- **Protege `main`.** `main` es la versión que funciona y se entrega. Si alguien sube cambios a medio hacer directamente ahí, el proyecto puede dejar de arrancar para todos, incluso justo antes de una demo.
- **Evita pisarse el trabajo.** Si tres personas suben a la misma rama al mismo tiempo, Git rechaza los cambios o se generan conflictos. Con una rama por persona, cada uno avanza sin depender de los demás.
- **Permite revisar antes de unir.** Los cambios llegan a `main` mediante un pull request, y otro integrante los revisa. Así los tres entienden lo que entra al proyecto.
- **Facilita deshacer errores.** Si algo sale mal en tu rama, `main` no se ve afectada.

Al clonar el repositorio, Git te deja en `main`. Si no te cambias de rama y haces commits ahí, estás saltándote todo este flujo.

### Cambiarse a tu rama (una sola vez por computador)

Estando en la carpeta `SIGAT`, ejecuta el comando de tu área:

```powershell
git checkout feature/frontend
```

```powershell
git checkout feature/backend
```

```powershell
git checkout feature/database
```

Confirma en qué rama estás:

```powershell
git branch
```

La rama con asterisco (`*`) es la activa. Debe ser la tuya, no `main`.

**Revisa tu rama cada vez que te sientes a trabajar.** El error más común es hacer commits en `main` sin darse cuenta.

Si Git no te permite cambiar de rama porque tienes cambios sin guardar, haz primero `git add .` y `git commit`, y después cambia de rama.

### Rutina diaria

1. Verifica tu rama con `git branch`.
2. Trabaja en tu carpeta (`frontend/`, `backend/` o `database/`).
3. Guarda tu avance:

```powershell
git add .
git commit -m "feat: descripcion corta de lo que hiciste"
git push
```

La primera vez que subes una rama nueva, usa `git push -u origin nombre-de-tu-rama`.

Mensajes de commit sugeridos, con prefijo: `feat:` (funcionalidad nueva), `fix:` (corrección), `docs:` (documentación), `chore:` (configuración o tareas menores).

### Unir tu trabajo a `main`

Cuando tengas algo que funcione:

1. Sube tu rama con `git push`.
2. En GitHub, abre un **pull request** desde tu rama hacia `main`.
3. Otro integrante lo revisa y lo une.
4. Nadie sube cambios directamente a `main`.

Conviene unir seguido, cada pocos días. Si cada uno trabaja semanas sin unir, la integración se vuelve difícil.

### Recibir lo que hicieron los demás

Después de que se une un pull request, trae los cambios de `main` a tu rama. Estando en tu rama y sin cambios pendientes:

```powershell
git pull origin main
```

Si cambió el `package-lock.json` de una carpeta, ejecuta `npm ci` en ella para actualizar tus dependencias.

### Qué subir y qué no

No subir al repositorio:

- `node_modules/`
- `.env`
- `dist/`
- Credenciales o contraseñas privadas

Sí versionar:

- Código fuente
- `package.json`
- `package-lock.json`
- `.env.example`
- Scripts SQL
- Documentación técnica

## 7. Configurar el backend

Dentro de `backend`, crear un archivo `.env` a partir de `.env.example`:

```powershell
Copy-Item .env.example .env
```

Configuración inicial:

```dotenv
PORT=3000
```

El archivo `.env` contiene configuración local y no debe subirse al repositorio. El archivo `.env.example` sí se comparte en GitHub.

## 8. Ejecutar el proyecto

Se necesitan dos terminales: una para el backend y otra para el frontend.

### Terminal 1: backend

Desde `SIGAT/backend`:

```powershell
npm run dev
```

Servidor local: http://localhost:3000

Comprobar la API: http://localhost:3000/api/health

Respuesta esperada:

```json
{
  "status": "OK",
  "message": "API de SIGAT funcionando correctamente"
}
```

### Terminal 2: frontend

Desde `SIGAT/frontend`:

```powershell
npm run dev
```

Abrir: http://localhost:5173/

El frontend ejecutará la aplicación React mediante Vite.

## 9. Verificación del proyecto

### Frontend

Dentro de `frontend`:

```powershell
npm run lint
npm run build
npm audit
```

### Backend

Dentro de `backend`:

```powershell
npm audit
```

## 10. Estado de configuración

- Frontend React + Vite: configurado y probado.
- Backend Express: configurado y probado.
- Dependencias npm: instaladas y registradas.
- Ramas de colaboración: creadas (`feature/frontend`, `feature/backend` y `feature/database`).
- PostgreSQL/PostGIS: pendiente de instalación y conexión.
- Funcionalidades del sistema: pendientes de desarrollo.

