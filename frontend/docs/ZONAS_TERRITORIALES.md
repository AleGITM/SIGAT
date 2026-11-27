# Zonas Territoriales de San Fernando

## Alcance

Página de consulta preparada en `src/pages/Zonas.jsx`, exclusivamente para San Fernando, provincia de Colchagua, Región del Libertador General Bernardo O'Higgins, Chile. Consulta de fuentes: **3 de noviembre de 2026**.

Se eligieron **distritos censales del Censo 2017**: hay 13 polígonos verificables, con códigos, clasificación y estadísticas del INE. «Zonas Territoriales» es el título funcional de SIGAT, no una declaración de que estos sean zonas censales urbanas, barrios o unidades vecinales. Tampoco representan una nueva división municipal.

La base está fechada explícitamente como 2017. Existen resultados y cartografía del Censo 2024; esta implementación no afirma que la base de 2017 sea la delimitación vigente ni mezcla ambas versiones.

## Fuentes oficiales y trazabilidad

1. [INE: Geodatos Abiertos](https://www.ine.gob.cl/herramientas/portal-de-mapas/geodatos-abiertos). Enlace «Censo 2017 Distrito Censal: Población, viviendas por área y densidad».
2. [Ficha del servicio INE en ArcGIS](https://www.arcgis.com/home/item.html?id=c6e62e8bd9f04a6a9df46fbeaf1f22fd). Propietario: `publicaciones_geodatos`; créditos: SIG Corporativo INE; licencia declarada: «Datos de uso público». [Metadatos JSON](https://www.arcgis.com/sharing/rest/content/items/c6e62e8bd9f04a6a9df46fbeaf1f22fd?f=pjson).
3. [Capa consultada](https://services5.arcgis.com/hUyD8u3TeZLKPe4T/arcgis/rest/services/Distrito_Densid_Superficie/FeatureServer/0). Provee geometrías y atributos. El campo `COMUNA` almacena `6301`, sin cero inicial; el código normalizado de presentación es `06301`.
4. [INE: División Político-Administrativa y Censal, Región de O’Higgins](https://geoarchivos.ine.cl/File/pub/poblaci%C3%B3n-y-vivienda-o%27higgins.pdf#page=6). Publicación de enero de 2019, datos Censo 2017. **Página 6 de 7**, sección «06301 Comuna San Fernando»: fuente de los nombres de los distritos 01–13. Se enlazaron por número de distrito dentro de la misma comuna; no por proximidad espacial ni semejanza del nombre.
5. [INE: Alcances de la base cartográfica Censo 2017](https://www.ine.gob.cl/docs/default-source/geodatos-abiertos/manuales/censo/alcances-base-cartografica-censo-2017.pdf). Explica la división censal operativa y su diferencia respecto de la división político-administrativa legal.
6. [Municipalidad de San Fernando: Antecedentes de la comuna](https://municipalidadsanfernando.cl/antecedentes-de-la-comuna/). Contrastada para contexto y localidades. No se usaron sus localidades para inventar límites ni para nombrar polígonos censales.
7. [INE: Visualizador Geográfico Censo 2024](https://visualizador.ine.gob.cl/). Referencia para una futura actualización. No es la fuente de los polígonos incorporados.

### Descarga reproducible

Se guardó la respuesta GeoJSON de `FeatureServer/0/query` con estos parámetros:

```text
where=COMUNA='6301'
outFields=REGION,NOM_REGION,PROVINCIA,NOM_PROVIN,COMUNA,NOM_COMUNA,COD_DISTRI,CODIGO_C17,TIPO_DISTR,T_POB,T_VIV,SUPERFICIE__KM2_
outSR=4326
returnGeometry=true
f=geojson
```

Archivo: `src/data/sanFernandoDistritos.geojson`. Se conserva la respuesta descargada, sin simplificar ni dibujar geometrías manualmente. El servicio convierte su referencia original Web Mercator a longitud/latitud WGS 84 (EPSG:4326). El mapa usa Leaflet con estos polígonos locales, sin teselas ni consultas a servicios externos en tiempo de ejecución. La atribución al INE aparece bajo el mapa y en las fuentes.

Los nombres y enlaces se mantienen por separado en `src/data/sanFernandoTerritorio.json`; no se alteraron propiedades originales del GeoJSON. Los nombres son: Municipalidad, Angostura, Roma, El Naranjal, Pedehue, Talcarehue, Antivero, Agua Buena, Isla de Briones, Sierras de Bellavista, Los Rulos, Estación y Matadero.

### Interpretación de cifras

- `T_POB`: personas censadas en 2017; `T_VIV`: viviendas del mismo censo. No son estimaciones actuales.
- `TIPO_DISTR`: clasificación publicada en la capa. Se conserva aun cuando la tabla PDF también desagrega población urbana/rural; no se recalcula el tipo a partir de esos conteos.
- `SUPERFICIE__KM2_`: superficie publicada por distrito. No se calcula desde grados geográficos ni desde el área de Web Mercator.
- Se encontraron 13 distritos: 7 rurales, 5 mixtos y 1 urbano según esa capa.
- Los distritos suman **73.742 personas**. La tabla PDF también contiene «99 Rezagados» (231 personas) sin polígono en esta capa; por ello la interfaz dice «suma de los distritos encontrados», no población total oficial de la comuna.
- Los límites son censales y referenciales; no certifican deslindes legales ni vigencia administrativa actual. Las superficies se muestran con un decimal y pueden diferir de otras publicaciones y versiones cartográficas.

## Datos demostrativos

`src/data/recursosZonasDemo.json` contiene tres proyectos ficticios, con $45.000.000 CLP en total, vinculados de forma **demostrativa** a tres códigos reales de distrito. Sus nombres comienzan con «Ejemplo». Los avisos de simulación aparecen en cabecera, indicadores, tarjetas y detalle.

Una ausencia de recursos de ejemplo **no significa ausencia de inversión pública real**. No se reutilizaron los identificadores `1` y `2` de las zonas ficticias originales porque no existe correspondencia verificada con distritos INE. El Dashboard regional usa una muestra distinta de estos recursos por distrito; ambas pantallas conservan sus propios resúmenes.

## Funcionalidades

- Tarjetas de los 13 distritos, con tipo, código, población de 2017 y superficie.
- Buscador por nombre, número, código y tipo, sin distinguir mayúsculas ni tildes.
- Filtro de tipo combinado con búsqueda y botón para restablecer.
- Indicadores calculados a partir de resultados filtrados.
- Estado sin resultados.
- Detalle con ficha, contorno geográfico y recursos demostrativos.
- Retorno a resultados conservando los filtros y recuperando el foco del botón de origen.
- Mapa cargado bajo demanda, ampliable y desplazable; funciona sin mapa base externo.
- Estilos delimitados por `.sigat-zonas`, adaptados a escritorio y móvil.
- Fuentes oficiales accesibles desde la propia interfaz.

## Vista previa sin modificar App.jsx

Desde `frontend`, ejecutar el script de desarrollo existente:

```sh
npm run dev
```

Abrir `http://localhost:5173/zonas-preview.html` (ajustar puerto si Vite indica otro). La entrada independiente `src/previews/zonas.jsx` usa el layout existente. El enlace «Zonas» de `SiteLayout.jsx` abre este documento mediante `reloadDocument`, para cargar la entrada correcta incluso desde la aplicación principal. Los demás enlaces mantienen su navegación habitual. La URL `/zonas` sigue mostrando la página provisional hasta integrar la ruta.

`vite.config.js` incluye ambas entradas HTML en el build. Por ello `npm run build` también genera `dist/zonas-preview.html` y sus recursos, incluido el mapa bajo demanda. Se puede comprobar con `npm run preview` y la misma ruta en el puerto que indique Vite.

### Corrección de navegación y recarga

Se detectaron dos problemas: el menú enviaba a `/zonas`, cuya ruta todavía carga el componente provisional de App.jsx; y el build solo incluía index.html, dejando fuera la entrada territorial independiente. Los archivos JSON/GeoJSON eran válidos y conservaban sus 13 distritos. Se corrigieron el enlace del layout y las entradas de compilación; no fue necesario alterar datos, React ni Leaflet.

Verificación posterior: lint y build aprobados; tres renderizados independientes con 13 tarjetas y sin errores de React en servidor; tres cargas HTTP sin caché de la página compilada con respuesta 200, sus recursos y el módulo Leaflet disponibles, y 13 distritos incluidos en el código servido. La comprobación visual, la consola del navegador y las recargas interactivas no pudieron verificarse por fallos del servicio de acceso al navegador.

## Integración posterior

Cuando se coordinen los cambios pendientes en el otro computador, añadir en `src/App.jsx`:

```jsx
import Zonas from "./pages/Zonas";
```

Y sustituir únicamente el elemento provisional de la ruta `/zonas`:

```jsx
<Route path="/zonas" element={<Zonas />} />
```

Al integrar esa ruta, cambiar también el enlace de Zonas en `SiteLayout.jsx` desde `/zonas-preview.html` a `/zonas` y retirar `documento: true` de ese enlace. El CSS se importa desde el propio componente. No se necesitan dependencias nuevas, configuración de backend ni PostgreSQL.

## Verificación

Verificaciones realizadas:

- `npm run lint`: aprobado, sin errores.
- `npm run build`: aprobado; la aplicación principal mantiene los mismos nombres y tamaños de artefactos que antes de añadir Zonas.
- Compilación adicional de `zonas-preview.html` mediante la API de Vite, con `write: false`: aprobada, incluidos el componente Zonas y el mapa cargado bajo demanda. Esta comprobación es necesaria porque el build principal aún no alcanza el componente al no estar conectado en App.jsx.
- Validación local: 13 códigos únicos de la comuna `6301`, región `6`, provincia `63`; correspondencia de los 13 nombres; 1.345 puntos con coordenadas en el entorno de San Fernando; todos los anillos cerrados; tres recursos demostrativos con referencias válidas; sumas de población y montos verificadas. La validación estructural no sustituye una auditoría topológica.
- Se inició Vite en `http://127.0.0.1:5173/`. No fue posible realizar una revisión visual o interacción automatizada: el servicio de acceso al navegador de esta sesión no está disponible. El diseño responsive y la navegación por teclado están implementados, pero pendientes de comprobación visual en navegador.

No se modificaron App.jsx, Recursos, Dashboard, backend, dependencias ni archivos de bloqueo. No se ejecutaron operaciones de Git.
