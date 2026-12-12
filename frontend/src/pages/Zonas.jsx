import TerritorialSelect from "../components/territory/TerritorialSelect";
import { lazy, Suspense, useLayoutEffect, useMemo, useRef } from "react";
import { ArrowUpRight, CheckCircle2, ExternalLink, MapPin, Search } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import FichaDistrito from "../components/zonas/FichaDistrito";
import useDistricts from "../hooks/useDistricts";
import useRouteFilters from "../hooks/useRouteFilters";
import { canonicalDistrictCode, districtCommunes, districtManual, districtSource, districtTypes, filterDistricts } from "../services/districts";
import { surface } from "../utils/format";
import "./Zonas.css";

const ZonaMapa = lazy(() => import("../components/zonas/ZonaMapa"));
const sanFernando = "06301";

export default function Zonas({ title = "Zonas Territoriales" }) {
  const { state } = useLocation();
  const navigate = useNavigate();
  const { params, setFilter, setFilters } = useRouteFilters("territorio");
  const historical = params.get("anio") === "2017";
  const edition = historical ? "2017" : "2024";
  const district = canonicalDistrictCode(params.get("distrito"));
  const deepLinkCommune = district?.padStart(7, "0").slice(0, 5);
  const communeOptions = historical ? districtCommunes.filter(({ value }) => value === sanFernando) : districtCommunes;
  const commune = communeOptions.find(({ value }) => value === deepLinkCommune)
    ?? communeOptions.find(({ value }) => value === params.get("comuna"))
    ?? communeOptions.find(({ value }) => value === sanFernando);
  const { districts, status, retry } = useDistricts(commune.value, edition, true);
  const selected = districts.find(({ codigo }) => codigo === district);
  const visible = useMemo(() => filterDistricts(districts, params), [districts, params]);
  const detailTitle = useRef(null);
  const lastCard = useRef(null);
  const search = useRef(null);
  const previous = useRef(false);

  useLayoutEffect(() => {
    if (Boolean(selected) === previous.current) return;
    previous.current = Boolean(selected);
    if (selected) detailTitle.current?.focus();
    else (lastCard.current?.isConnected ? lastCard.current : search.current)?.focus({ preventScroll: true });
  }, [selected]);

  const clear = () => setFilters({ buscar: null, tipo: null });
  const openDistrict = (item, control) => {
    lastCard.current = control;
    setFilters({ comuna: item.comunaId, distrito: item.codigo }, { replace: false, state: { fromDistrictList: true } });
  };
  const back = () => {
    if (state?.districtOrigin || state?.fromDistrictList) navigate(-1);
    else setFilter("distrito", "");
  };

  return <section className="sigat-zonas" aria-labelledby="zt-title">
    <header className="zt-heading"><div><p className="zt-eyebrow">EXPLORADOR TERRITORIAL</p><h1 id="zt-title">{title}</h1><p>{commune.label} · Región de O’Higgins</p></div>
      <span className="zt-badge"><CheckCircle2 size={14} aria-hidden="true" />{historical ? "Archivo INE · Censo 2017" : "INE · Censo 2024"}</span>
    </header>
    <div hidden={Boolean(selected)}>
      <form className="zt-search-panel" onSubmit={(event) => event.preventDefault()} aria-label="Buscar distritos censales">
        <TerritorialSelect label="Comuna" name="comuna" value={commune.value} options={communeOptions} clearable={false}
          onChange={(value) => setFilters({ comuna: value, distrito: null }, { replace: false })} />
        <label className="zt-search-label">Buscar por nombre o código<div><Search size={18} aria-hidden="true" />
          <input ref={search} type="search" value={params.get("buscar") ?? ""} onChange={(event) => setFilter("buscar", event.target.value)} />
        </div></label>
        <label>Tipo de distrito<select value={params.get("tipo") ?? ""} onChange={(event) => setFilter("tipo", event.target.value)}>
          <option value="">Todos los tipos</option>{Object.entries(districtTypes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <button type="button" className="zt-button zt-secondary" disabled={!params.has("buscar") && !params.has("tipo")} onClick={clear}>Limpiar filtros</button>
      </form>
      {status === "loading" && <p role="status">Cargando distritos censales…</p>}
      {status === "error" && <p role="alert">No se pudieron cargar los distritos. <button type="button" className="zt-button zt-secondary" onClick={retry}>Reintentar</button></p>}
      {status === "ready" && <>
        {district && !selected && <p role="status">No se encontró el distrito solicitado en esta edición.</p>}
        {!selected && visible.length > 0 && <section className="zt-district-overview" aria-label="Distritos en el mapa">
          <Suspense fallback={<p className="zt-map-placeholder" role="status">Cargando mapa distrital…</p>}>
            <ZonaMapa distritos={visible} nombre={commune.label} anio={edition} onSelect={openDistrict} />
          </Suspense>
        </section>}
        <div className="zt-results-heading"><h2>Distritos</h2><p role="status">{visible.length} de {districts.length}</p></div>
        {visible.length ? <div className="zt-cards">{visible.map((item) => <article className="zt-card" key={item.codigo}>
          <div className="zt-card-top"><span className="zt-zone-icon"><MapPin size={21} aria-hidden="true" /></span>
            <span className={`zt-type zt-type-${item.tipo.toLowerCase()}`}>{districtTypes[item.tipo]}</span></div>
          <p className="zt-code">DISTRITO {item.numero} · {item.codigo}</p><h3>{item.nombre}</h3>
          <p className="zt-card-location">{item.comuna} · {item.provincia}</p>
          <dl className="zt-card-stats"><div><dt>{historical ? "Superficie censal publicada" : "Superficie calculada"}</dt><dd>{surface.format(item.area)} km²</dd></div></dl>
          <button type="button" className="zt-button zt-card-button" onClick={(event) => openDistrict(item, event.currentTarget)}
            aria-label={`Ver detalle de ${item.nombre}`}>Ver detalle<ArrowUpRight size={17} aria-hidden="true" /></button>
        </article>)}</div> : <p className="zt-empty" role="status">No hay distritos que coincidan con los filtros.</p>}
      </>}
    </div>
    {selected && <FichaDistrito distrito={selected} tituloRef={detailTitle} onBack={back}
      backLabel={state?.districtOrigin ? "Volver al catálogo de distritos" : "Volver a los resultados"} />}
    <section className="zt-sources" aria-labelledby="zt-sources-title">
      <h2 id="zt-sources-title">Fuentes y alcance</h2>
      <p>Los distritos son unidades censales de referencia. {historical ? "Archivo de San Fernando con datos del Censo 2017." : "La capa distrital 2024 no publica conteos de población ni viviendas."}</p>
      <div>
        <a href={historical ? "https://www.arcgis.com/home/item.html?id=c6e62e8bd9f04a6a9df46fbeaf1f22fd" : districtSource} target="_blank" rel="noreferrer">INE · Censo {edition}<ExternalLink size={13} aria-hidden="true" /></a>
        {!historical && <a href={districtManual} target="_blank" rel="noreferrer">Manual de cartografía censal<ExternalLink size={13} aria-hidden="true" /></a>}
        <Link to={historical ? "/zonas?comuna=06301" : "/zonas?anio=2017&comuna=06301"}>{historical ? "Consultar Censo 2024" : "Archivo Censo 2017 · San Fernando"}</Link>
      </div>
    </section>
    <Link className="zt-button zt-secondary" to="/mapa">Mapa territorial</Link>
  </section>;
}
