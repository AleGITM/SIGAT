import { lazy, Suspense } from "react";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { districtTypes } from "../../data/districts";
import territorio from "../../data/sanFernandoTerritorio.json";
import demostracion from "../../data/recursosZonasDemo.json";
import { money, number, surface } from "../../utils/format";

const ZonaMapa = lazy(() => import("./ZonaMapa"));

export default function FichaDistrito({ distrito, tituloRef, onBack }) {
  const fuenteNombres = territorio.fuentes.find((fuente) => fuente.id === "nombres");

  return <div className="zt-detail">
    <button type="button" className="zt-button zt-secondary" onClick={onBack}>
      <ArrowLeft size={16} aria-hidden="true" />Volver a los resultados
    </button>
    <div className="zt-detail-heading">
      <div>
        <p className="zt-code">DISTRITO {distrito.numero} · {distrito.codigo}</p>
        <h2 ref={tituloRef} tabIndex={-1}>{distrito.nombre}</h2>
        <p>San Fernando · Colchagua · Región de O’Higgins</p>
      </div>
      <span className="zt-type">{districtTypes[distrito.tipo]} · Clasificación INE 2017</span>
    </div>
    <div className="zt-detail-grid">
      <section className="zt-panel">
        <h3>Ficha territorial</h3>
        <dl className="zt-facts">
          <div><dt>Unidad territorial</dt><dd>Distrito censal</dd></div>
          <div><dt>Código en la capa INE</dt><dd>{distrito.codigo}</dd></div>
          <div><dt>Código comunal normalizado</dt><dd>{territorio.codigoComuna}</dd></div>
          <div><dt>Población · Censo 2017</dt><dd>{number.format(distrito.poblacion)} personas</dd></div>
          <div><dt>Viviendas · Censo 2017</dt><dd>{number.format(distrito.viviendas)}</dd></div>
          <div><dt>Superficie de la capa censal</dt><dd>{surface.format(distrito.area)} km²</dd></div>
          <div><dt>Sistema de coordenadas</dt><dd>WGS 84 · EPSG:4326</dd></div>
        </dl>
        <a className="zt-source-link" href={fuenteNombres.url} target="_blank" rel="noreferrer">
          Ver nombres en publicación INE<ExternalLink size={14} aria-hidden="true" />
        </a>
      </section>
      <section className="zt-panel">
        <h3>Límite geográfico de referencia</h3>
        <Suspense fallback={<p className="zt-map-placeholder" role="status">Cargando polígono local…</p>}>
          <ZonaMapa feature={distrito.feature} nombre={distrito.nombre} />
        </Suspense>
      </section>
    </div>
    <section className="zt-panel zt-demo-resources">
      <div className="zt-resource-heading">
        <div><h3>Recursos asociados · Demostración</h3><p>{demostracion.advertencia}</p></div>
        <strong>{money.format(distrito.monto)}</strong>
      </div>
      {distrito.recursos.length ? <ul>{distrito.recursos.map((recurso) => <li key={recurso.id}>
        <div><strong>{recurso.nombre}</strong><small>{recurso.categoria} · {recurso.anio} · {recurso.id}</small></div>
        <span>{money.format(recurso.monto)}</span>
      </li>)}</ul> : <p className="zt-no-resources">Sin recursos de ejemplo asociados. Esto no indica ausencia de inversión pública real.</p>}
    </section>
  </div>;
}
