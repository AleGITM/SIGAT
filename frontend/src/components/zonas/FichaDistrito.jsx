import { lazy, Suspense } from "react";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { districtTypes } from "../../services/districts";
import { number, surface } from "../../utils/format";

const ZonaMapa = lazy(() => import("./ZonaMapa"));
const formatCount = (value) => value == null ? "Sin dato disponible" : number.format(value);

export default function FichaDistrito({ distrito, tituloRef, onBack, backLabel }) {
  const { anioCensal, numero, codigo, nombre, comuna, provincia, tipo, comunaId, poblacion, viviendas, area, fuenteNombre } = distrito;
  return <div className="zt-detail">
    <button type="button" className="zt-button zt-secondary" onClick={onBack}><ArrowLeft size={16} aria-hidden="true" />{backLabel}</button>
    <div className="zt-detail-heading">
      <div><p className="zt-code">DISTRITO {numero} · {codigo}</p>
        <h2 ref={tituloRef} tabIndex={-1}>{nombre}</h2>
        <p>{comuna} · {provincia} · Región de O’Higgins</p>
      </div>
      <span className="zt-type">{districtTypes[tipo]} · Clasificación INE {anioCensal}</span>
    </div>
    <div className="zt-detail-grid">
      <section className="zt-panel">
        <h3>Ficha territorial</h3>
        <dl className="zt-facts">
          <div><dt>Código distrital INE</dt><dd>{codigo}</dd></div>
          <div><dt>CUT de la comuna</dt><dd>{comunaId}</dd></div>
          <div><dt>Población · Censo {anioCensal}</dt><dd>{formatCount(poblacion)}</dd></div>
          <div><dt>Viviendas · Censo {anioCensal}</dt><dd>{formatCount(viviendas)}</dd></div>
          <div><dt>{anioCensal === 2024 ? "Superficie calculada" : "Superficie censal publicada"}</dt><dd>{surface.format(area)} km²</dd></div>
        </dl>
        <a className="zt-source-link" href={fuenteNombre} target="_blank" rel="noreferrer">Fuente INE<ExternalLink size={14} aria-hidden="true" /></a>
      </section>
      <section className="zt-panel">
        <h3>Límite geográfico de referencia</h3>
        <Suspense fallback={<p className="zt-map-placeholder" role="status">Cargando mapa del distrito…</p>}>
          <ZonaMapa distritos={[distrito]} nombre={nombre} anio={anioCensal} />
        </Suspense>
      </section>
    </div>
  </div>;
}
