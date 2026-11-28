# Catálogo territorial de O’Higgins

Revisión documental: **16 de noviembre de 2026**. Código regional CUT `06`.
Los contactos y ubicaciones son datos institucionales; los recursos y proyectos
de `demoData.js` siguen siendo una muestra ficticia independiente.

## Cobertura y fuentes

- **33 comunas:** 17 de Cachapoal, 6 de Cardenal Caro y 10 de Colchagua.
  Nombres y códigos CUT conservados desde la capa DPA, no códigos tributarios SII.
- **33 polígonos:** servicio oficial [SMA · Comunas DPA 2023](https://ideserver.sma.gob.cl/arcgis/rest/services/IDE/Limites/MapServer/2),
  publicado con atribución al Grupo de Trabajo de División Política Administrativa.
  Consulta: `CUT_REG='06'`, `outSR=4326`. La conversión Esri → GeoJSON conserva
  todos los vértices; solo organiza exteriores/huecos y normaliza su orientación.
- **33 puntos fuente:** [SUBDERE · Municipios en Geoportal Chile](https://geoportal.cl/index.php/geoportal/catalog/35603/municipios).
  La ficha describe edificios consistoriales geolocalizados a partir de direcciones
  SINIM, con colaboración de Carabineros. Fecha de publicación de la ficha: 2020-04-28.
  Se conserva el ZIP descargado, su hash y el shapefile WGS84. No se calculan
  centroides de comunas ni se geocodifican direcciones aproximadas.
- **Contactos:** directorios oficiales de
  [CPLT](https://consejotransparencia.cl/transparencia_activa/paginacontingenciaportal/listaorganismos.html)
  y [SINIM](https://datos.sinim.gov.cl/ficha_comunal.php).
  Cada campo tiene su URL fuente. Marchihue figura como “Marchige” en la
  [lista de contingencia de CPLT](https://mantencion.cplt.cl/listaorganismos.html);
  se conserva ese registro fuente y se usa el nombre comunal de DPA en la interfaz.
  El correo de Transparencia se identifica como tal. No se infieren sitios web
  a partir de correos. Los directorios contienen teléfono, correo y sitio para
  las 33 municipalidades; su publicación no garantiza vigencia operativa.

## Puntos visibles y discrepancias

Se habilitan **30 marcadores** exactamente en los puntos del shapefile oficial,
comprobados dentro de sus polígonos comunales. `verificado-en-fuente` significa
contraste documental, no inspección en terreno ni confirmación de sede en 2026.

Tres municipalidades mantienen su ficha, contactos, polígono y registros pero
no muestran marcador de edificio, por discrepancias de dirección:

| CUT | Municipalidad | Capa SUBDERE | Directorio institucional |
| --- | --- | --- | --- |
| 06106 | Graneros | Luis Barros Borgoño s/n | Guillermo Berríos 50 |
| 06115 | Rengo | Urriola 26 | José Bisquert 262 |
| 06305 | Nancagua | Armando Jaramillo 21 | José Domingo Jaramillo 99 |

Contrastes adicionales: [Secretaría Municipal de Graneros](https://www.municipalidadgraneros.cl/departamentos/secretaria-municipal)
y [Municipalidad de Rengo](https://municipalidadrengo.cl/munidigital/).
Un mapa de feria en el sitio de Graneros y un encuadre regional en el sitio de
Nancagua se descartaron como pruebas de posición del edificio municipal.
Las coordenadas originales de estos tres puntos se conservan solo como
`referenciaHistorica`, nunca como alternativa para dibujar un marcador.

## Fotografías autorizadas

Se conservan las fotografías de Rancagua, Santa Cruz y Pichilemu y se agregan
Codegua, Coinco, Machalí, Rengo, Navidad y Chépica: **9 fotografías autorizadas**.
Todas proceden de Wikimedia Commons con licencia CC BY o CC BY-SA y fueron
inspeccionadas visualmente. Cobertura, búsquedas y descartes por comuna en
[PHOTO_RESEARCH.md](PHOTO_RESEARCH.md).

`sources/photos.json` y `municipalities.json` conservan autor, fecha, licencia,
URL original y página de archivo. Los recortes circulares se realizan mediante
CSS; no se afirma que las imágenes reflejen el estado actual del edificio.
Las **24 municipalidades pendientes** conservan su ficha sin espacio reservado
para fotografías ni mensajes de ausencia. Sus marcadores usan el símbolo
institucional. Rengo conserva fotografía pero no marcador por la discrepancia
documental de su sede. Los tres archivos fotográficos anteriores no se modifican.

## Estructura y futura API

- `municipalities.json`: una ficha por CUT, datos de contacto con fuente,
  `edificio` y `fotografia`. Campos desconocidos: `null`.
- `metadata.json`: cobertura, encuadre calculado desde todos los vértices,
  fuentes y hashes de los archivos originales.
- `public/territory/ohiggins-comunas.geojson`: 33 polígonos, cargados por el mapa
  desde el mismo origen. El mapa base usa las teselas estándar de OpenStreetMap,
  con atribución visible, sin precarga masiva ni descarga para uso offline.
- `edificio.coordinates`: `[longitud, latitud]`, exclusivo de la sede municipal.
- Un recurso/proyecto puede recibir `ubicacion` mediante la futura API:
  `{ type: "Point", coordinates: [longitud, latitud], verificada: true, fuente: "https://…" }`.
  El mapa nunca copia las coordenadas del edificio a un recurso. La muestra local
  no incluye ubicaciones de proyectos y no muestra botones de localización falsos.
  Al cambiar de comuna un registro se invalida su ubicación anterior.
- Las ocho áreas principales están en `areaCatalog.js`, con IDs estables para
  Infraestructura (`1`) y Espacios públicos (`2`). Se conservan las cuatro
  subáreas históricas; las subáreas adicionales son controladas y provisionales.

Regeneración offline de los archivos derivados:

```sh
node scripts/import-territory.mjs
```

Queda pendiente reconciliar las tres sedes, confirmar vigencia de los contactos,
ampliar fotografías con licencia comprobada e integrar registros y ubicaciones
reales mediante backend. Ninguna operación de esta implementación escribe en una
base de datos.

## Navegación y análisis temporal

Los límites de navegación y el zoom mínimo se calculan desde la envolvente de
las geometrías oficiales y el tamaño real del mapa. maxBoundsViscosity: 1
contiene el arrastre; el zoom mínimo cambia al redimensionar el contenedor.
La envolvente rectangular permite ver las 33 comunas completas; no recorta las
teselas a su silueta ni representa límites administrativos nuevos.

Geoman solo edita polígonos temporales explícitamente habilitados. Las capas
oficiales y los marcadores quedan excluidos. Las zonas se conservan en memoria
y en sessionStorage de la pestaña (máximo 20); no se envían a una API. El enlace
al dashboard transfiere CUT, filtros o ID temporal mediante React Router. Si
una zona dejó de estar disponible no se sustituyen sus resultados por totales
regionales. El análisis espacial solo admite ubicación verificada con fuente;
nunca utiliza coordenadas municipales para localizar proyectos. El dashboard
identifica los cálculos de la muestra local como no oficiales.
