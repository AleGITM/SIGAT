# Autenticación y permisos del frontend

El frontend no decide quién es la persona ni qué puede hacer: la identidad, el perfil y la comuna provienen de la [API de autenticación](../../backend/README.md#contratos-rest), que también comprueba los permisos en cada operación. Los permisos del navegador solo deciden qué páginas, menús y botones se muestran.

## Perfiles

| Perfil | Alcance |
|---|---|
| Administrador | Todas las funciones, incluida la gestión de usuarios, áreas, distritos y la revisión de solicitudes. |
| Funcionario municipal | Consulta regional. Crea y edita recursos y proyectos solo de su comuna asignada y envía solicitudes sobre ellos. |
| Consultor | Consulta, reportes, filtros avanzados y envío de solicitudes de revisión. No modifica registros. |

No existe acceso sin cuenta. Sin sesión, la aplicación solo muestra el inicio de sesión y las páginas informativas.

## Cuentas

1. **Solicitud.** En el inicio de sesión, «Solicitar cuenta» pide nombre y correo, sin contraseña. `/login?solicitar=1` abre el formulario directamente.
2. **Aprobación.** El administrador revisa la solicitud en Gestión de usuarios, elige el perfil y, para un funcionario, la comuna. Al aprobar, un aviso muestra una contraseña temporal con el formato `XXXX-XXXX-XXXX` y un botón para copiarla. El aviso no se vuelve a mostrar después de cerrarlo, por lo que la contraseña se copia antes. El administrador la entrega a la persona por un canal privado.
3. **Primer ingreso.** La persona entra con la contraseña temporal. Mientras la sesión informe `debeCambiarClave`, cualquier página privada se reemplaza por la pantalla de cambio de contraseña, que pide la contraseña actual y una nueva de al menos 12 caracteres, distinta de la actual. Al guardarla, la API emite una sesión nueva y la persona continúa a la página pedida.

La aplicación no envía correos y no ofrece recuperación de contraseña. Si la contraseña temporal se pierde antes de usarla, el restablecimiento se hace directamente en la base de datos.

## Arquitectura

- `config/permissions.js`: perfiles, etiquetas, matriz de permisos y reglas por comuna. Perfiles o permisos desconocidos se rechazan.
- `services/authService.js`: `getSession`, `login`, `changePassword` y `logout` sobre `/api/auth`. Usa la cookie `HttpOnly` de la API. El navegador no guarda contraseñas ni tokens.
- `context/AuthContext.jsx`, `context/authState.js` y `context/useAuth.js`: restauración de la sesión al cargar, vencimiento según la hora del servidor, reconexión y métodos de autenticación.
- `components/ProtectedRoute.jsx`: espera la restauración, envía al inicio de sesión a quien no tiene sesión, muestra el cambio de contraseña cuando corresponde y presenta acceso denegado a perfiles sin permiso.
- `pages/Login.jsx`: inicio de sesión con la fotografía de la región, solicitud de cuenta y enlaces a Acerca de, Nosotros y Contáctanos.
- `pages/CambiarClave.jsx`: cambio obligatorio de la contraseña temporal, con opción de cerrar sesión.
- `components/accounts/`: bandeja de solicitudes de cuenta y aviso de la contraseña temporal en Gestión de usuarios.
- `components/LocalDevelopmentAccounts.jsx`: botones de acceso rápido, solo en el servidor de desarrollo, según las [cuentas locales](../README.md#cuentas-locales-de-desarrollo).

## Matriz

| Función | Consultor | Funcionario | Administrador |
|---|---|---|---|
| Inicio, panel, mapa, recursos, distritos y reportes | Sí | Sí | Sí |
| Filtros avanzados | Sí | No | Sí |
| Enviar solicitudes de revisión | Sí | Solo su comuna | Sí |
| Crear, editar y cancelar recursos y proyectos | No | Solo su comuna | Sí |
| Historial de solicitudes | No | Sí | Sí |
| Resolver solicitudes | No | No | Sí |
| Gestionar distritos, áreas y usuarios | No | No | Sí |

La consulta no se limita a la comuna asignada: la restricción del funcionario se aplica a las escrituras. Para mostrar una acción sobre un registro no basta `hasPermission`; se comprueba la comuna con `canAccessRecord` y, al editar, la comuna original y la de destino con `canModifyRecord`, que impide trasladar registros entre comunas.

## Rutas

- Sin sesión: `/login`, `/acerca-de`, `/nosotros` y `/contacto`.
- Con sesión: `/`, `/dashboard`, `/mapa`, `/recursos`, `/zonas` y `/reportes`.
- Con permiso del perfil: `/gestion/recursos`, `/gestion/proyectos`, `/gestion/solicitudes`, `/gestion/historial`, `/gestion/zonas`, `/gestion/categorias` y `/gestion/usuarios`.
- Una ruta privada abierta sin sesión lleva a `/login?next=...`. El destino posterior se limita a rutas internas conocidas para evitar redirecciones externas.
- `/zonas-preview.html` y los enlaces antiguos a fichas distritales redirigen a `/zonas` y conservan la consulta.

## Verificación

```sh
npm test
npm run lint
npm run build
```

Las pruebas cubren los permisos de cada perfil, la sesión y sus errores, la respuesta a sesiones vencidas y la carga de las páginas protegidas. La [guía del frontend](../README.md#pruebas-de-navegador) describe la suite de navegador, que recorre el inicio de sesión y las páginas de cada perfil con la API y una base temporal.
