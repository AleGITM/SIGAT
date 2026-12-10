# Distritos censales de O’Higgins, Censo 2024

El archivo `distritos-2024-ohiggins.csv.gz` contiene únicamente los 217 polígonos distritales publicados por el INE para los 33 CUT regionales. Procede del miembro `Cartografía_censo2024_R06_Distrital.parquet` de la [cartografía oficial R06 en GeoParquet](https://storage.googleapis.com/bktdescargascenso2024/Cartografia/GEOPARQUET/Cartograf%C3%ADa_censo2024_R06.zip). SHA-256 del GeoParquet original: `6ef884a3e25ff593594978ce8975db936ed1d6ca54462fb618568ba8330af544`.

Columnas: identificador INE, CUT de cinco dígitos, número distrital de dos dígitos, nombre del INE, tipo y geometría WKB hexadecimal. Se conservaron las geometrías completas en SIRGAS 2000 (EPSG:4674). V020 las reproyecta a EPSG:4326 y calcula superficie geodésica en km². No se usaron los límites comunales de SIGAT para modificar los polígonos.

El insumo 2024 no publica cifras distritales de población ni viviendas. La migración conserva estos campos como nulos para 2024. Los 13 registros de San Fernando de 2017, sus cifras y su fuente permanecen disponibles mediante la edición 2017.
