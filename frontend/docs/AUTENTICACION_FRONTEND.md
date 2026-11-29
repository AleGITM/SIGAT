# Autenticación y permisos del frontend

Implementación de demostración, 14 de noviembre de 2026. No valida identidad ni protege datos reales. No se implementaron endpoints, base de datos ni CRUD nuevos.

## Cuentas ficticias

| Perfil | Correo | Contraseña ficticia |
|---|---|---|
| Administrador | admin@sigat.example | DemoAdmin2026! |
| Funcionario municipal | funcionario@sigat.example | DemoFuncionario2026! |
| Consultor | consultor@sigat.example | DemoConsultor2026! |

El funcionario está asignado a San Fernando (`06301`). El invitado no tiene cuenta ni sesión; se representa con `user === null`.

## Arquitectura

- `config/permissions.js`: roles, etiquetas, matriz explícita de permisos y reglas por comuna. Roles o permisos desconocidos se rechazan.
- `services/authService.js`: adaptador asíncrono con `getSession`, `login` y `logout`. Devuelve usuarios sin contraseña. El formulario nunca decide el rol.
- `context/AuthContext.jsx`: proveedor con restauración de sesión y métodos de autenticación. Evita aplicar restauraciones antiguas después de otra operación.
- `context/authState.js` y `context/useAuth.js`: contexto y hook separados para compatibilidad con Fast Refresh.
- `components/ProtectedRoute.jsx`: espera la restauración, redirige invitados al login y presenta acceso denegado a cuentas sin permisos.
- `pages/Login.jsx` y `Login.css`: validación, mostrar/ocultar contraseña, errores, estado de envío y acceso público sin cuenta.
- `pages/AccessDenied.jsx`: aviso de acceso denegado.
- `pages/gestion/` y `pages/Reportes.jsx`: páginas con acceso por perfil. Las operaciones disponibles usan datos de demostración.

El servicio guarda **solo el identificador de una cuenta demo en sessionStorage**; nunca guarda la contraseña, un rol elegido por el formulario o un token real. Esto mantiene el perfil al recargar y al cambiar entre las dos entradas HTML en la misma pestaña. El almacenamiento puede manipularse: no representa seguridad. Si el navegador lo bloquea, la sesión funciona solo en memoria hasta recargar o cambiar de documento.

## Matriz

| Función | Invitado | Consultor | Funcionario | Administrador |
|---|---|---|---|---|
| Dashboard, mapa, recursos e información territorial pública | Sí | Sí | Sí | Sí |
| Consultar reportes restringidos | No | Sí | Sí | Sí |
| Permiso de filtros avanzados | No | Sí | No | Sí |
| Crear/editar/eliminar recursos y proyectos | No | No | Solo su comuna | Sí |
| Gestionar zonas, categorías y usuarios | No | No | No | Sí |

La consulta no se restringe a la comuna asignada: la restricción del funcionario se aplica a las escrituras. Esta tarea no amplía los datos territoriales disponibles: Zonas sigue mostrando los 13 distritos de San Fernando y el Dashboard conserva sus datos originales. Los filtros avanzados quedan modelados como permiso reutilizable; su interfaz y los reportes reales se implementarán en sus módulos.

Para autorizar una escritura, no basta `hasPermission` (usado para visibilidad y acceso a secciones). Se debe comprobar el registro:

```jsx
const { canAccessRecord, canModifyRecord } = useAuth();
const crear = canAccessRecord(PERMISSIONS.CREATE_RESOURCE, { comunaId: destino });
const editar = canModifyRecord(PERMISSIONS.EDIT_RESOURCE, original, actualizado);
```

Usar `comunaId` en el contrato de recursos/proyectos. `canModifyRecord` valida comuna original y destino; bloquea trasladar registros entre comunas para un funcionario. Los códigos de 4 y 5 dígitos se normalizan; la ausencia de comuna se rechaza para escrituras del funcionario. Las pantallas de gestión aplican estas reglas a las altas y ediciones de demostración. Los cambios quedan en el estado local.

## Rutas y entradas

- Públicas: `/`, `/mapa`, `/recursos`, `/zonas`, `/zonas-preview.html` y `/login`.
- Privadas: `/reportes`, `/gestion/recursos`, `/gestion/proyectos`, `/gestion/zonas`, `/gestion/categorias`, `/gestion/usuarios`.
- La página distrital vive en `/zonas` y se enlaza desde el mapa territorial. `/zonas-preview.html` y los enlaces antiguos a `/mapa?distrito=…` sin municipalidad redirigen a `/zonas` preservando la consulta y el fragmento.
- Ambas entradas usan la misma aplicación y el mismo proveedor de sesión. Las rutas protegidas comprueban los permisos de demostración antes de cargar la página.
- Los invitados que abren una ruta privada van a `/login?next=...`. El destino posterior se limita a rutas internas conocidas para evitar redirecciones externas; una cuenta autenticada sin permisos ve acceso denegado.
- «Continuar como invitado» elimina cualquier sesión demo y vuelve al Dashboard público.

## Integración futura

Conectar el adaptador `authService` con [los endpoints de autenticación de Express](../../backend/README.md#contratos-rest) cuando la persistencia de usuarios y sesiones esté disponible. El backend deberá verificar credenciales con hashes, manejar la sesión de forma segura, emitir el usuario con rol/comuna y comprobar permisos sobre cada petición y registro. No confiar en roles, comunas, identificadores o comprobaciones enviados por el navegador. Incorporar tratamiento central de 401/403 y expiración al existir la API.

## Verificación

```sh
npm run lint
npm run build
node --test tests/auth.test.js tests/routes.test.js
```

Las pruebas cubren cuentas, errores, restauración, logout, permisos de los cuatro tipos de acceso, escrituras dentro/fuera de comuna y traslado entre comunas; renderizan las rutas públicas y privadas para cada perfil, el login, la navegación autorizada y las 13 tarjetas territoriales. La prueba de rutas usa Vite para renderizar las páginas. La [guía del frontend](../README.md#ejecutar-y-verificar) documenta la verificación en navegador.
