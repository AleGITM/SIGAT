import { perimeterText, surfaceText } from "../../utils/spatialFormat";

const percent = new Intl.NumberFormat("es-CL", { style: "percent", maximumFractionDigits: 2 });
const relation = { total: "Cobertura total", parcial: "Cobertura parcial", borde: "Contacto de borde" };

function CoverageLayer({ title, rows, source, district = false }) {
  return <details className="geo-coverage">
    <summary>{title} · {rows.length}</summary>
    {rows.length === 0 ? <p className="ws-note">Sin intersecciones.</p> : <ul className="geo-results">
      {rows.map((item) => <li key={district ? item.codigo : item.cut}>
        <strong>{item.nombre} · {district ? `${item.comuna} · ${item.codigo}` : item.provincia.nombre}</strong>
        <span>{relation[item.relacion]} · {surfaceText(item.metrosCuadrados)} · {percent.format(item.porcentajeCobertura / 100)} del territorio oficial</span>
      </li>)}
    </ul>}
    <p className="ws-note"><a href={source.url} target="_blank" rel="noreferrer">{source.titulo} · revisión {source.revision}</a></p>
  </details>;
}

export default function TerritorialCoverage({ result }) {
  return <section aria-label="Resultado de superficie">
    <dl className="geo-results">
      <div><dt>Superficie seleccionada</dt><dd>{surfaceText(result.seleccionM2)}</dd></div>
      <div><dt>Perímetro</dt><dd>{perimeterText(result.perimetroMetros)}</dd></div>
      <div><dt>Cobertura comunal conjunta</dt><dd>{surfaceText(result.cubiertaM2)}</dd></div>
      <div><dt>Fuera de cobertura comunal</dt><dd>{surfaceText(result.fueraM2)}</dd></div>
    </dl>
    <CoverageLayer title="Comunas intersectadas" rows={result.comunas} source={result.fuente} />
    <CoverageLayer title="Distritos intersectados · Censo 2024" rows={result.distritos} source={result.fuenteDistrital} district />
  </section>;
}
