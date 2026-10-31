# \# SIGAT

# 

# \## 1. Tecnologías utilizadas

# 

# SIGAT se desarrolla mediante una arquitectura web dividida en tres componentes: frontend, backend y base de datos.

# 

# \### Frontend: React + Vite + JavaScript

# 

# El frontend se encarga de la interfaz visual y de la interacción con los usuarios.

# 

# | Tecnología | Función |

# |---|---|

# | React | Desarrollo de interfaces y componentes |

# | Vite | Servidor de desarrollo y compilación |

# | JavaScript | Lenguaje de programación |

# | HTML5 y CSS3 | Estructura y estilos |

# | React Router | Navegación entre páginas |

# | Axios | Comunicación con la API del backend |

# | Leaflet y React-Leaflet | Mapas interactivos |

# | Leaflet-Geoman | Herramientas de edición geográfica |

# | Chart.js y react-chartjs-2 | Gráficos estadísticos |

# | Motion | Animaciones |

# | Lucide React | Iconos |

# | ESLint | Análisis estático del código |

# 

# \### Backend: Node.js + Express.js

# 

# El backend se encarga de procesar solicitudes HTTP, aplicar las reglas del sistema y comunicarse con la base de datos mediante una API REST.

# 

# | Tecnología | Función |

# |---|---|

# | Node.js | Ejecución de JavaScript en el servidor |

# | Express.js | Desarrollo de la API REST |

# | pg | Conexión con PostgreSQL |

# | jsonwebtoken (JWT) | Autenticación mediante tokens |

# | bcrypt | Hash y verificación de contraseñas |

# | CORS | Configuración de solicitudes entre frontend y backend |

# | dotenv | Administración de variables de entorno |

# 

# \### Base de datos: PostgreSQL + PostGIS

# 

# La base de datos se encargará del almacenamiento y consulta de la información del sistema.

# 

# | Tecnología | Función |

# |---|---|

# | PostgreSQL | Base de datos relacional |

# | PostGIS | Almacenamiento y consultas de información geográfica |

# | SQL | Consultas, estructuras y restricciones de datos |

# 

# \*\*Estado:\*\* la instalación y conexión de PostgreSQL/PostGIS están pendientes de implementación.

# 

# \## 2. Estructura del repositorio

# 

# ```text

# SIGAT/

# ├── frontend/          # React + Vite

# ├── backend/           # Node.js + Express

# │   ├── server.js

# │   ├── .env.example

# │   ├── package.json

# │   └── package-lock.json

# ├── database/          # Scripts SQL y documentación

# │   └── README.md

# ├── .gitignore

# └── README.md

# ```

# 

# Frontend y backend administran sus dependencias de manera independiente.

# 

# \## 3. Requisitos previos

# 

# Cada integrante debe tener instalado:

# 

# \- Git

# \- Node.js (versión compatible con Vite 8; se recomienda Node.js 22.12+ o una LTS más reciente)

# \- npm (incluido con Node.js)

# \- Visual Studio Code (recomendado)

# 

# Comprobar las instalaciones desde PowerShell:

# 

# ```powershell

# node -v

# npm -v

# git --version

# ```

# 

# \## 4. Clonar el repositorio

# 

# \*\*Importante:\*\* el repositorio es privado. Cada integrante debe aceptar su invitación de GitHub y autenticarse para poder clonarlo.

# 

# Abrir PowerShell y dirigirse a la carpeta donde se desea guardar SIGAT:

# 

# ```powershell

# cd "$HOME\\Documents"

# ```

# 

# Clonar el repositorio:

# 

# ```powershell

# git clone https://github.com/AleGITM/SIGAT.git

# ```

# 

# Entrar al proyecto:

# 

# ```powershell

# cd SIGAT

# ```

# 

# \## 5. Instalar las dependencias

# 

# \### Frontend

# 

# Desde la carpeta principal de SIGAT:

# 

# ```powershell

# cd frontend

# npm ci

# ```

# 

# \### Backend

# 

# Volver a la raíz y entrar al backend:

# 

# ```powershell

# cd ..

# cd backend

# npm ci

# ```

# 

# `npm ci` utiliza las versiones registradas en los archivos `package-lock.json` para mantener instalaciones reproducibles entre los integrantes.

# 

# \## 6. Configurar el backend

# 

# Dentro de `backend`, crear un archivo `.env` a partir de `.env.example`:

# 

# ```powershell

# Copy-Item .env.example .env

# ```

# 

# Configuración inicial:

# 

# ```dotenv

# PORT=3000

# ```

# 

# El archivo `.env` contiene configuración local y no debe subirse al repositorio. El archivo `.env.example` sí se comparte en GitHub.

# 

# \## 7. Ejecutar el proyecto

# 

# Se necesitan dos terminales: una para el backend y otra para el frontend.

# 

# \### Terminal 1: backend

# 

# Desde `SIGAT/backend`:

# 

# ```powershell

# npm run dev

# ```

# 

# Servidor local:

# 

# http://localhost:3000

# 

# Comprobar la API:

# 

# http://localhost:3000/api/health

# 

# Respuesta esperada:

# 

# ```json

# {

# &#x20; "status": "OK",

# &#x20; "message": "API de SIGAT funcionando correctamente"

# }

# ```

# 

# \### Terminal 2: frontend

# 

# Desde `SIGAT/frontend`:

# 

# ```powershell

# npm run dev

# ```

# 

# Abrir:

# 

# http://localhost:5173/

# 

# El frontend ejecutará la aplicación React mediante Vite.

# 

# \## 8. Verificación del proyecto

# 

# \### Frontend

# 

# Dentro de `frontend`:

# 

# ```powershell

# npm run lint

# npm run build

# npm audit

# ```

# 

# \### Backend

# 

# Dentro de `backend`:

# 

# ```powershell

# npm audit

# ```

# 

# \## 9. Trabajo colaborativo con GitHub

# 

# Cada integrante trabajará en su propia rama. Los cambios se integrarán mediante pull requests una vez configuradas las ramas del equipo.

# 

# Para descargar los cambios más recientes de `main`, estando en esa rama y sin modificaciones locales pendientes:

# 

# ```powershell

# git pull origin main

# ```

# 

# Para instalar las dependencias de una versión actualizada, ejecutar `npm ci` en la carpeta correspondiente cuando cambie su `package-lock.json`.

# 

# No subir al repositorio:

# 

# \- `node\_modules/`

# \- `.env`

# \- `dist/`

# \- Credenciales o contraseñas privadas

# 

# Sí versionar:

# 

# \- Código fuente

# \- `package.json`

# \- `package-lock.json`

# \- `.env.example`

# \- Scripts SQL

# \- Documentación técnica

# 

# \## 10. Estado de configuración

# 

# \- Frontend React + Vite: configurado y probado.

# \- Backend Express: configurado y probado.

# \- Dependencias npm: instaladas y registradas.

# \- PostgreSQL/PostGIS: pendiente de instalación y conexión.

# \- Ramas de colaboración: pendientes de configuración.

# \- Funcionalidades del sistema: pendientes de desarrollo.

