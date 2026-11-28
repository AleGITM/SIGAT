import { regionMetadata } from "../../data/territory";

export default function TerritorialSources({ municipality }) {
  const fields = municipality ? [["Dirección", municipality.direccion], ["Teléfono", municipality.telefono], ["Correo", municipality.correo], ["Sitio web", municipality.sitioWeb]] : [];
  const links = new Map(Object.values(regionMetadata.sources).map((source) => [source.url, source.label]));
  for (const [title, field] of fields) if (field?.fuente) links.set(field.fuente, `${links.get(field.fuente) ?? "Directorio institucional"} · ${title.toLocaleLowerCase("es-CL")}`);
  return <details className="territorial-sources"><summary>Fuentes y actualización</summary>
    <ul>{[...links].map(([url, label]) => <li key={url}><a href={url} target="_blank" rel="noreferrer">{label}</a></li>)}</ul>
    <p>33 códigos CUT y polígonos DPA 2023. Los puntos de edificios proceden de la capa SUBDERE publicada el 28 de abril de 2020, consultada el {regionMetadata.checkedAt}. La verificación es documental; no acredita inspección en terreno ni vigencia operativa de sedes o contactos. Rengo, Graneros y Nancagua conservan sus fichas pero requieren reconciliar direcciones antes de habilitar su marcador.</p>
    {municipality && <><h3>{municipality.municipalidad}</h3>{municipality.edificio?.observacion && <p>{municipality.edificio.observacion}</p>}
      {municipality.fotografia && <p>Fotografía: <a href={municipality.fotografia.source} target="_blank" rel="noreferrer">{municipality.fotografia.author}</a>{municipality.fotografia.date && <> · {municipality.fotografia.date}</>} · <a href={municipality.fotografia.licenseUrl} target="_blank" rel="noreferrer">{municipality.fotografia.license}</a>. {municipality.fotografia.changes}</p>}
    </>}
    <p>Los recursos y proyectos pertenecen a la muestra local de SIGAT. Las zonas dibujadas son temporales y se conservan únicamente en esta pestaña; no modifican la cartografía oficial.</p>
  </details>;
}
