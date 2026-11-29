# Frontend de SIGAT

React y Vite para la consulta territorial y la gestión de demostración de la Región de O’Higgins.

## Ejecutar y verificar

Usa Node.js 24 LTS y npm. Desde `frontend`:

```sh
npm ci
npm run dev
```

Abre `http://localhost:5173`. Para el catálogo y las fichas municipales, inicia también [el backend de integración](../backend/README.md#ejecutar-en-integración) en `127.0.0.1:3000`. Vite reenvía `/api` a Express en desarrollo y en la vista previa del build.

```sh
npm test
npm run lint
npm run build
npm run preview -- --host 127.0.0.1
```

Con Express y la vista previa en ejecución, prueba en Chrome el fallo independiente del catálogo y los cambios rápidos de CUT. Desde `frontend`, indica la ruta del ejecutable de Chrome o Chromium de tu equipo:

```sh
CHROME_BIN=/ruta/al/ejecutable SIGAT_BROWSER_URL=http://127.0.0.1:4173 node --test tests/browser/municipalities.mjs
```

La vista previa sirve el build de producción. Si se publica como sitio estático, el servidor debe reenviar `/api` al backend y servir `index.html` para las rutas de React cuando no haya un archivo estático. Mantén disponible `zonas-preview.html` para los enlaces anteriores a las fichas distritales.

La verificación de esta etapa pasó 30 pruebas de frontend, 8 de backend contra la base de integración y los ocho grupos SQL en un clúster temporal. Se comprobó en Chrome el acceso temporal, la navegación protegida, los mapas, las fichas y la recuperación de errores de carga y de conexión.

## Carga por página

El Dashboard, los mapas, recursos, zonas, reportes y gestión se descargan al abrir su ruta. En las rutas protegidas, los permisos se comprueban antes de cargar la página. Chart.js se usa en el Dashboard y los reportes. Leaflet y las herramientas de dibujo se cargan con el mapa que los necesita. El acceso temporal sigue disponible desde el arranque.

La navegación permanece disponible mientras se descarga una página. Si falla su carga, se puede recargar desde el aviso o abrir otra sección. Los avisos del catálogo y de la ficha municipal permiten reintentar sus propias consultas.

### Comparación con `ef3e74c`

El bloque compartido pasó de **649,47 kB a 233,03 kB** (200,40 → 73,77 kB en gzip). El archivo JavaScript más grande pasó de **649,47 kB a 291,00 kB** y corresponde ahora al mapa regional. Vite dejó de emitir la advertencia de 500 kB con el mismo límite.

| Ruta | Archivos JS | JS descargado, kB | JS en gzip, kB | Primer contenido, ms | Ruta lista, ms |
|---|---:|---:|---:|---:|---:|
| Dashboard | 3 → 11 | 662,36 → 544,08 | 202,93 → 170,97 | 316 → 200 | 307 → 487 |
| Inicio de sesión | 3 → 4 | 662,36 → 284,18 | 202,93 → 91,55 | 304 → 200 | 299 → 197 |
| Mapa territorial | 5 → 14 | 1105,58 → 816,30 | 324,02 → 232,85 | 648 → 436 | 953 → 832 |

Medianas de siete aperturas por ruta y build en Chrome headless, con caché deshabilitada, latencia simulada de 40 ms, 10 Mbit/s y CPU ralentizada 2×. Los tamaños se midieron sobre los recursos JS solicitados y el gzip se calculó por archivo. «Ruta lista» corresponde al lienzo del gráfico del Dashboard, al formulario de acceso o a los 30 marcadores del mapa. Las teselas externas se excluyeron de la medición. El Dashboard muestra primero la estructura, aunque su gráfico termina más tarde por la descarga diferida.

## Alcance de esta etapa

El catálogo y las fichas consultan la API real. La búsqueda y el filtro de provincia se aplican a las 33 entradas cargadas. Los límites comunales y las fotos se sirven desde archivos versionados. Los registros de recursos y proyectos en la ficha, los reportes y la gestión usan datos de demostración. El login temporal muestra las cuentas ficticias y permite comprobar los permisos. Consulta [los contratos y el estado de la API](../backend/README.md#contratos-rest) para distinguir los endpoints operativos de los pendientes.
