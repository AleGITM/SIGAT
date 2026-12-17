# Catálogo territorial de O’Higgins

Revisión documental: **16 de noviembre de 2026**. Código regional CUT `06`.
Los contactos y ubicaciones son datos institucionales; los recursos y proyectos
de `frontend/tests/fixtures/demoData.js` siguen siendo una muestra ficticia independiente.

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

## Fotografías del inicio de sesión

El inicio de sesión y las páginas Acerca de, Nosotros y Contáctanos muestran
20 fotografías de comunas de la región, una por comuna, convertidas a WebP
en `public/inicio/`. Todas proceden de Wikimedia Commons con licencia CC BY o
CC BY-SA. Cada imagen muestra en pantalla su lugar, autor y licencia, tomados de
`src/data/inicio.json`.

| Comuna | Archivo original | Autor | Licencia |
|---|---|---|---|
| Machalí | [Sewell flickr.jpg](https://commons.wikimedia.org/wiki/File:Sewell_flickr.jpg) | Setnom from Chile | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) |
| Pichilemu | [09-07 Lobos por Siempre (Punta de Lobos, Pichilemu) (54021914301).jpg](https://commons.wikimedia.org/wiki/File:09-07_Lobos_por_Siempre_(Punta_de_Lobos,_Pichilemu)_(54021914301).jpg) | Diego Grez al CORE por Cardenal Caro 2024 | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) |
| Santa Cruz | [Viña Montes (20348984418).jpg](https://commons.wikimedia.org/wiki/File:Vi%C3%B1a_Montes_(20348984418).jpg) | Tjeerd Wiersma from Amsterdam, Netherlands. | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) |
| Rancagua | [Plaza de los Héroes, Rancagua 20241013 04.jpg](https://commons.wikimedia.org/wiki/File:Plaza_de_los_H%C3%A9roes,_Rancagua_20241013_04.jpg) | Carlos Figueroa Rojas | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| Coltauco | [Edificio Municipalidad de Coltauco.jpg](https://commons.wikimedia.org/wiki/File:Edificio_Municipalidad_de_Coltauco.jpg) | Marco Antonio Correa Flores | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) |
| Chimbarongo | [Plaza de Armas de Chimbarongo 01.jpg](https://commons.wikimedia.org/wiki/File:Plaza_de_Armas_de_Chimbarongo_01.jpg) | Marco Antonio Correa Flores | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) |
| Pichidegua | [Azudas de Larmahue 8.jpg](https://commons.wikimedia.org/wiki/File:Azudas_de_Larmahue_8.jpg) | Jonathan JimenezRifo | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| Paredones | [Bucalemu, Paredones, VI Región, Chile - panoramio.jpg](https://commons.wikimedia.org/wiki/File:Bucalemu,_Paredones,_VI_Regi%C3%B3n,_Chile_-_panoramio.jpg) | alexander morales | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) |
| Doñihue | [Plaza de Armas de Doñihue.jpg](https://commons.wikimedia.org/wiki/File:Plaza_de_Armas_de_Do%C3%B1ihue.jpg) | Marco Antonio Correa Flores | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) |
| Lolol | [Lolol casona (41327289434).jpg](https://commons.wikimedia.org/wiki/File:Lolol_casona_(41327289434).jpg) | RL GNZLZ from Chile | [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/) |
| San Vicente de Tagua Tagua | [Parque comunal La Puntilla (San Vicente de Tagua Tagua) 11.jpg](https://commons.wikimedia.org/wiki/File:Parque_comunal_La_Puntilla_(San_Vicente_de_Tagua_Tagua)_11.jpg) | Benjaminpvera | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| Codegua | [I M Codegua 06.jpg](https://commons.wikimedia.org/wiki/File:I_M_Codegua_06.jpg) | Penarc | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) |
| Chépica | [Reserva Las Palmas Chépica VI Región.JPG](https://commons.wikimedia.org/wiki/File:Reserva_Las_Palmas_Ch%C3%A9pica_VI_Regi%C3%B3n.JPG) | Malissette | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) |
| Rengo | [Rengo-calleDemocracia20150808 160255.jpg](https://commons.wikimedia.org/wiki/File:Rengo-calleDemocracia20150808_160255.jpg) | Aeveraal | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| Navidad | [Matanza. - panoramio (2).jpg](https://commons.wikimedia.org/wiki/File:Matanza._-_panoramio_(2).jpg) | R.A.T.P. | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) |
| Coínco | [I M Coinco 03.jpg](https://commons.wikimedia.org/wiki/File:I_M_Coinco_03.jpg) | Penarc | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) |
| Pumanque | [Pumanque (8041957755).jpg](https://commons.wikimedia.org/wiki/File:Pumanque_(8041957755).jpg) | Gabriel Urrutia Galaz | [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/) |
| Las Cabras | [Atardecer Lago Rapel, VI Región.jpg](https://commons.wikimedia.org/wiki/File:Atardecer_Lago_Rapel,_VI_Regi%C3%B3n.jpg) | Paodurang | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) |
| Olivar | [Fiesta Cuasimodo.jpg](https://commons.wikimedia.org/wiki/File:Fiesta_Cuasimodo.jpg) | Marco Antonio Correa Flores | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) |
| San Fernando | [Viña Casa Silva - Viñedo Angostura Vineyard.jpg](https://commons.wikimedia.org/wiki/File:Vi%C3%B1a_Casa_Silva_-_Vi%C3%B1edo_Angostura_Vineyard.jpg) | Psommaruga | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |

## Estructura y futura API

- `municipalities.json`: una ficha por CUT, datos de contacto con fuente,
  `edificio` y `fotografia`. Campos desconocidos: `null`.
- `metadata.json`: cobertura, encuadre calculado desde todos los vértices,
  fuentes y hashes de los archivos originales.
- `public/territory/ohiggins-comunas.geojson`: 33 polígonos, cargados por el mapa
  desde el mismo origen. El mapa base usa las teselas estándar de OpenStreetMap
  y, en la vista satelital, las imágenes World Imagery de Esri con sus etiquetas
  de límites y lugares. Ambas muestran su atribución y no se descargan para uso
  offline.
- `edificio.coordinates`: `[longitud, latitud]`, exclusivo de la sede municipal.
- Un recurso/proyecto puede recibir `ubicacion` mediante la futura API:
  `{ type: "Point", coordinates: [longitud, latitud], verificada: true, fuente: "https://…" }`.
  El mapa nunca copia las coordenadas del edificio a un recurso. La muestra local
  no incluye ubicaciones de proyectos y no muestra botones de localización falsos.
  Al cambiar de comuna un registro se invalida su ubicación anterior.
- El catálogo oficial de las ocho áreas y sus subáreas procede de PostgreSQL.
  La muestra de `frontend/tests/fixtures/areaCatalog.js` se usa en las pruebas.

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
