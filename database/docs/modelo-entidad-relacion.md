# Modelo entidad-relación de SIGAT

El modelo cubre el catálogo territorial de O’Higgins, la gestión de inversiones municipales y el historial de sus cambios. El [diccionario de datos](diccionario-de-datos.md) define tipos y restricciones. El [diseño y plan de migraciones](diseno-y-migraciones.md) documenta las reglas operativas y los acuerdos pendientes.

```mermaid
erDiagram
    REGIONES ||..o{ PROVINCIAS : contiene
    PROVINCIAS ||..o{ COMUNAS : contiene
    COMUNAS ||--|| MUNICIPALIDADES : corresponde
    MUNICIPALIDADES ||--o{ CONTACTOS_MUNICIPALES : publica
    MUNICIPALIDADES ||--o| EDIFICIOS_MUNICIPALES : tiene_sede
    MUNICIPALIDADES ||--o| FOTOS_MUNICIPALES : muestra
    COMUNAS ||--o{ LIMITES_COMUNALES : se_delimita
    COMUNAS ||..o{ DISTRITOS_CENSALES : agrupa
    FUENTES ||--o{ LIMITES_COMUNALES : aporta
    FUENTES ||--o{ DISTRITOS_CENSALES : documenta_capa
    FUENTES ||..o{ DISTRITOS_CENSALES : documenta_nombre
    FUENTES ||..o{ CONTACTOS_MUNICIPALES : documenta
    FUENTES ||..o{ EDIFICIOS_MUNICIPALES : documenta
    FUENTES ||..o{ FOTOS_MUNICIPALES : acredita
```

```mermaid
erDiagram
    ROLES ||..o{ USUARIOS : asigna
    COMUNAS o|..o{ USUARIOS : acota
    USUARIOS ||..o{ SESIONES : inicia
    COMUNAS ||..o{ RECURSOS : administra
    COMUNAS ||..o{ PROYECTOS : administra
    AREAS ||--o{ SUBAREAS : agrupa
    SUBAREAS ||..o{ RECURSOS : clasifica
    SUBAREAS ||..o{ PROYECTOS : clasifica
    COMUNAS o|..o{ ZONAS_REFERENCIA : ubica
    ZONAS_REFERENCIA ||..o{ RECURSOS : referencia
    FUENTES o|..o{ ZONAS_REFERENCIA : documenta
    FUENTES o|..o{ RECURSOS : identifica_origen
    FUENTES o|..o{ PROYECTOS : identifica_origen
    FUENTES o|..o{ RECURSOS : acredita_posicion
    FUENTES o|..o{ PROYECTOS : acredita_posicion
    USUARIOS ||..o{ RECURSOS : crea
    USUARIOS ||..o{ RECURSOS : ultima_edicion
    USUARIOS ||..o{ PROYECTOS : crea
    USUARIOS ||..o{ PROYECTOS : ultima_edicion
    RECURSOS ||..o{ CANCELACIONES : acumula
    USUARIOS ||..o{ CANCELACIONES : solicita
    USUARIOS o|..o{ CANCELACIONES : resuelve
    USUARIOS o|..o{ EVENTOS_AUDITORIA : actua
```

## Relaciones y cardinalidades

| Relación | Regla |
| --- | --- |
| Región → provincia → comuna | Cada provincia pertenece a una región y cada comuna a una provincia. Una región o provincia puede tener varias subdivisiones. La carga de O’Higgins contiene una región, tres provincias y 33 comunas. |
| Comuna ↔ municipalidad | Relación 1:1 en el catálogo publicado, con el CUT como clave compartida. La FK única exige que toda ficha tenga comuna. La cobertura inversa se verifica al publicar el catálogo. |
| Municipalidad → contactos, edificio y foto | Cero o un valor por tipo de contacto, cero o una sede en la ficha y cero o una foto publicada. La sede puede estar pendiente y conservar un punto histórico. |
| Comuna → límites y distritos | Una comuna conserva cero o más versiones de su límite y puede tener cero o más distritos por edición. Cada fila espacial pertenece a una comuna. La capa censal inicial cubre San Fernando. |
| Fuente → datos con procedencia | Una revisión puede documentar múltiples filas. Una fila importada identifica su revisión y clave de origen cuando corresponde. Los distritos separan la procedencia de la capa y del nombre. En inversiones, la procedencia del registro y la del punto son independientes. |
| Rol y comuna → usuario | Cada usuario tiene exactamente un rol y hasta una comuna asignada. Un funcionario activo requiere asignación. Los usuarios se conservan para mantener las referencias históricas. |
| Usuario → sesiones | Cada sesión corresponde a un usuario. Un usuario puede tener varias sesiones concurrentes, con expiración y revocación individuales. |
| Área → subárea → inversión | Cada subárea pertenece a un área. Cada recurso o proyecto referencia una subárea por la clave compuesta área–slug. El mismo par clasifica muchos registros. |
| Zona → recurso | Cada recurso puede tener una zona de referencia o quedar sin asignación. Una zona genérica puede compartirse. Una zona geográfica pertenece a exactamente una comuna, exige geometría y fuente, y solo se asigna a recursos de ese CUT. Los proyectos se clasifican por comuna y subárea. Los distritos censales y los polígonos temporales tienen sus propias reglas de consulta. |
| Comuna y usuarios → inversión | Cada recurso o proyecto tiene un CUT, un creador y un último editor. Una inversión manual toma su trazabilidad del actor y de la auditoría. Creador y último editor pueden ser la misma cuenta. |
| Recurso → cancelaciones | Cada solicitud pertenece a un recurso y tiene un solicitante. El revisor es obligatorio al resolver. Se conserva todo el historial y se permite a lo sumo una solicitud pendiente y una aprobada por recurso. |
| Usuario → auditoría | Un usuario puede originar muchos eventos. Las tareas de importación o mantenimiento registran un actor de sistema. La entidad afectada se identifica mediante tipo y clave en el evento, lo que permite guardar snapshots de varias tablas en un historial común. |

## Cobertura comunal inicial

Los nombres corresponden al insumo SMA / DPA 2023 versionado en el frontend. La ficha pública puede incorporar alias institucionales para búsqueda.

| Provincia | Comunas por CUT |
| --- | --- |
| `061` Cachapoal | `06101` Rancagua, `06102` Codegua, `06103` Coinco, `06104` Coltauco, `06105` Doñihue, `06106` Graneros, `06107` Las Cabras, `06108` Machalí, `06109` Malloa, `06110` Mostazal, `06111` Olivar, `06112` Peumo, `06113` Pichidegua, `06114` Quinta de Tilcoco, `06115` Rengo, `06116` Requínoa, `06117` San Vicente |
| `062` Cardenal Caro | `06201` Pichilemu, `06202` La Estrella, `06203` Litueche, `06204` Marchihue, `06205` Navidad, `06206` Paredones |
| `063` Colchagua | `06301` San Fernando, `06302` Chépica, `06303` Chimbarongo, `06304` Lolol, `06305` Nancagua, `06306` Palmilla, `06307` Peralillo, `06308` Placilla, `06309` Pumanque, `06310` Santa Cruz |
