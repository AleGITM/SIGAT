import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { geospatial } from "../../services/geospatial";
import { communeName } from "../../data/territory";
import { AreaLabel } from "../areas/AreaIdentity";
import { money, number } from "../../utils/format";
import { validCoordinates } from "../../utils/geometry";

const meters = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 2 });
const converted = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 6 });
const pointLabels = {
  interior: "Punto dentro de una comuna",
  borde: "Punto en el borde de una comuna",
  limite_compartido: "Punto en un límite compartido",
  coincidencia_multiple: "Punto cubierto por varias comunas",
  fuera_de_cobertura: "Punto fuera de la cobertura de O’Higgins",
};
const areaLabels = { total: "Cobertura total", parcial: "Cobertura parcial", borde: "Contacto por borde" };
const emptyPoint = { longitud: "", latitud: "" };
const secondary = "ws-button ws-secondary";

function sourceText(source) {
  return `${source.titulo} · revisión ${source.revision}`;
}

function CartographicSource({ source }) {
  return <small className="geo-source">Fuente cartográfica{" "}
    <a href={source.url} target="_blank" rel="noreferrer">{sourceText(source)}</a>
  </small>;
}

function CoordinateFields({ field, label, value, onChange, onPick }) {
  return <fieldset className="geo-coordinates">
    <legend>{label}</legend>
    <label>Latitud<input type="number" required min="-90" max="90" step="any" value={value.latitud}
      onChange={(event) => onChange(field, "latitud", event.target.value)} /></label>
    <label>Longitud<input type="number" required min="-180" max="180" step="any" value={value.longitud}
      onChange={(event) => onChange(field, "longitud", event.target.value)} /></label>
    <button type="button" className={secondary} onClick={(event) => onPick(field, event.currentTarget)}>Elegir en el mapa</button>
  </fieldset>;
}

function readPoint(fields) {
  if (Object.values(fields).some((value) => String(value).trim() === "")) return null;
  const value = [Number(fields.longitud), Number(fields.latitud)];
  return validCoordinates(value) ? value : null;
}

function PointResult({ result, onSelectCommune }) {
  return <section aria-label="Resultado de identificación">
    <h3>{pointLabels[result.estado]}</h3>
    {result.comunas.length > 0 && <ul className="geo-results">
      {result.comunas.map((commune) => <li key={commune.cut}>
        <strong>{commune.nombre} · {commune.cut}</strong>
        <span>{commune.provincia.nombre} · {commune.relacion === "borde" ? "En el borde" : "En el interior"}</span>
        {commune.estadoZonal === "sin_cobertura_zonal" && <span>Sin información zonal disponible.</span>}
        {commune.estadoZonal === "sin_coincidencias" && <span>El punto queda fuera de las zonas geográficas disponibles.</span>}
        {commune.zonas.map((zone) => <div key={zone.id}>{zone.nombre} <CartographicSource source={zone.fuente} /></div>)}
        <button type="button" className={secondary} onClick={() => onSelectCommune(commune.cut)}>Abrir ficha de {commune.nombre}</button>
      </li>)}
    </ul>}
    <CartographicSource source={result.fuente} />
  </section>;
}

function areaText(value) {
  return `${meters.format(value)} m² · ${converted.format(value / 10000)} ha · ${converted.format(value / 1000000)} km²`;
}

function AreaResult({ result }) {
  return <section aria-label="Resultado de superficie">
    <dl className="geo-results">
      <div><dt>Superficie seleccionada</dt><dd>{areaText(result.seleccionM2)}</dd></div>
      <div><dt>Cobertura comunal conjunta</dt><dd>{areaText(result.cubiertaM2)}</dd></div>
      <div><dt>Fuera de cobertura</dt><dd>{areaText(result.fueraM2)}</dd></div>
    </dl>
    {result.comunas.length > 0 ? <ul className="geo-results">
      {result.comunas.map((commune) => <li key={commune.cut}>
        <strong>{commune.nombre} · {commune.provincia.nombre}</strong>
        <span>{areaLabels[commune.relacion]} · {areaText(commune.metrosCuadrados)}</span>
      </li>)}
    </ul> : <p>La selección no intersecta ninguna comuna de O’Higgins.</p>}
    <CartographicSource source={result.fuente} />
  </section>;
}

function ProximityResult({ result, areas }) {
  return <section aria-label="Resultados de proximidad">
    {result.cantidad === 0 ? <p>No hay recursos ni proyectos con ubicación verificada dentro del radio.</p> : <>
      <p>{number.format(result.cantidad)} inversiones dentro del radio. {result.cantidad > result.registros.length
        && `Se muestran las ${result.registros.length} más cercanas.`}</p>
      <ol className="geo-results">{result.registros.map((item) => <li key={`${item.tipo}:${item.id}`}>
        <strong>{item.nombre}</strong>
        <span>{item.tipo === "recursos" ? "Recurso" : "Proyecto"} · {communeName(item.comunaId)} · {item.anio}</span>
        <span><AreaLabel areas={areas} id={item.areaId} /> · {money.format(BigInt(item.clp))}</span>
        <span>{meters.format(item.metros)} m · {converted.format(item.metros / 1000)} km</span>
      </li>)}</ol>
    </>}
    <p className="ws-note">Sin ubicación verificada en las comunas alcanzadas: {number.format(result.excluidos)}. Inconsistencias territoriales dentro del radio: {number.format(result.inconsistencias)}.</p>
    <CartographicSource source={result.fuente} />
    <p className="ws-note">El círculo en el mapa es referencial. Las distancias son geodésicas.</p>
  </section>;
}

export default function TerritorialTools({ context, zones, selectedZone, areas, onDraw, picking, onPick, onCancelPick, onMarkPoints, onSelectCommune }) {
  const [tool, setTool] = useState("punto");
  const [coordinates, setCoordinates] = useState({ punto: emptyPoint, inicio: emptyPoint, termino: emptyPoint, centro: emptyPoint });
  const [radius, setRadius] = useState("1");
  const [unit, setUnit] = useState("km");
  const [zoneIds, setZoneIds] = useState(null);
  const [query, setQuery] = useState({ loading: false, error: "", result: null });
  const pending = useRef(null);
  const pickTrigger = useRef(null);

  useLayoutEffect(() => () => {
    if (pending.current?.context === context) pending.current.controller.abort();
  }, [context]);

  function cancelPick() {
    onCancelPick();
    pickTrigger.current?.focus({ preventScroll: true });
    pickTrigger.current = null;
  }

  const escapePick = useEffectEvent((event) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    cancelPick();
  });

  useEffect(() => {
    if (!picking) return;
    const handleKey = (event) => escapePick(event);
    window.addEventListener("keydown", handleKey, true);
    return () => window.removeEventListener("keydown", handleKey, true);
  }, [picking]);

  const selected = zones.filter((zone) => zoneIds === null ? zone.id === selectedZone?.id : zoneIds.includes(zone.id));

  const matchesSelection = !query.selection || (query.selection.length === selected.length
    && query.selection.every((zone, index) => zone === selected[index]));
  const visibleQuery = query.context === context && matchesSelection ? query : {};

  function clearResult() {
    pending.current?.controller.abort();
    setQuery({ loading: false, error: "", result: null });
    onMarkPoints([]);
  }

  async function run(request, showPoints, selection) {
    pending.current?.controller.abort();
    const current = new AbortController();
    pending.current = { controller: current, context };
    onCancelPick();
    onMarkPoints([]);
    setQuery({ loading: true, error: "", result: null, selection, context });
    try {
      const result = await request(current.signal);
      if (current.signal.aborted) return;
      setQuery({ loading: false, error: "", result, selection, context });
      if (showPoints) showPoints(result);
    } catch (error) {
      if (!current.signal.aborted) setQuery({ loading: false, error: error.message, result: null, selection, context });
    }
  }

  function identify(point) {
    if (point) void run((signal) => geospatial.identify(point, signal),
      (result) => onMarkPoints(result.comunas.length > 0 ? [point] : []));
  }

  function updateCoordinate(field, axis, value) {
    clearResult();
    onCancelPick();
    setCoordinates((previous) => ({ ...previous, [field]: { ...previous[field], [axis]: value } }));
  }

  function pickCoordinate(field, trigger) {
    clearResult();
    pickTrigger.current = trigger;
    onPick((point) => {
      pickTrigger.current = null;
      setCoordinates((previous) => ({ ...previous, [field]: { longitud: point[0], latitud: point[1] } }));
      if (field === "punto") identify(point);
    });
  }

  function submit(event) {
    event.preventDefault();
    if (tool === "punto") {
      identify(readPoint(coordinates.punto));
    } else if (tool === "proximidad") {
      const center = readPoint(coordinates.centro);
      const radiusMeters = Number(radius) * (unit === "km" ? 1000 : 1);
      if (center && radiusMeters >= 1 && radiusMeters <= 100000) {
        void run((signal) => geospatial.nearby(center, radiusMeters, signal), (result) => onMarkPoints([center], result));
      }
    } else if (tool === "superficie") {
      void run((signal) => geospatial.measureArea(selected.map((zone) => zone.geometry), signal), null, selected);
    } else {
      const start = readPoint(coordinates.inicio);
      const end = readPoint(coordinates.termino);
      if (start && end) void run((signal) => geospatial.measureDistance(start, end, signal), () => onMarkPoints([start, end]));
    }
  }

  return <details className="geo-tools" onToggle={(event) => {
    if (event.currentTarget.open) return;
    onCancelPick();
    pickTrigger.current = null;
    clearResult();
  }}>
    <summary>Consultas y mediciones territoriales</summary>
    <form className="geo-form" onSubmit={submit}>
      <label>Herramienta<select value={tool} onChange={(event) => {
        clearResult();
        onCancelPick();
        setTool(event.target.value);
      }}>
        <option value="punto">Identificar un punto</option>
        <option value="proximidad">Buscar inversiones cercanas</option>
        <option value="superficie">Medir superficies</option>
        <option value="distancia">Medir distancia</option>
      </select></label>
      {tool === "punto" && <CoordinateFields field="punto" label="Coordenadas WGS 84" value={coordinates.punto}
        onChange={updateCoordinate} onPick={pickCoordinate} />}
      {tool === "proximidad" && <>
        <CoordinateFields field="centro" label="Centro de búsqueda" value={coordinates.centro} onChange={updateCoordinate} onPick={pickCoordinate} />
        <label>Radio de búsqueda<input type="number" required min={unit === "km" ? 0.001 : 1}
          max={unit === "km" ? 100 : 100000} step="any" value={radius}
          onChange={(event) => { clearResult(); setRadius(event.target.value); }} /></label>
        <label>Unidad del radio<select value={unit} onChange={(event) => {
          const metersValue = Number(radius) * (unit === "km" ? 1000 : 1);
          clearResult();
          setRadius(radius && String(event.target.value === "km" ? metersValue / 1000 : metersValue));
          setUnit(event.target.value);
        }}><option value="m">Metros</option><option value="km">Kilómetros</option></select></label>
      </>}
      {tool === "distancia" && <>
        <CoordinateFields field="inicio" label="Punto inicial" value={coordinates.inicio} onChange={updateCoordinate} onPick={pickCoordinate} />
        <CoordinateFields field="termino" label="Punto final" value={coordinates.termino} onChange={updateCoordinate} onPick={pickCoordinate} />
      </>}
      {tool === "superficie" && <fieldset className="geo-zones">
        <legend>Superficies para medir</legend>
        <p className="ws-note">Esta selección es independiente del análisis de inversiones.</p>
        {zones.length > 0 ? zones.map((zone) => <label key={zone.id}>
          <input type="checkbox" checked={selected.includes(zone)} onChange={(event) => {
            clearResult();
            const checked = event.target.checked;
            setZoneIds(checked ? [...selected.map(({ id }) => id), zone.id] : selected.filter(({ id }) => id !== zone.id).map(({ id }) => id));
          }} />{zone.nombre}
        </label>) : <p>Dibuja una superficie con la herramienta «Analizar zona».</p>}
        <button type="button" className={secondary} onClick={onDraw}>Ir al dibujo de superficies</button>
      </fieldset>}
      {picking && <div role="status">Selecciona un punto en el mapa.{" "}
        <button type="button" className={secondary} onClick={cancelPick}>Cancelar selección</button>
      </div>}
      <button type="submit" className="ws-button" disabled={visibleQuery.loading || (tool === "superficie" && !selected.length)}>
        {tool === "punto" ? "Consultar coordenadas" : tool === "proximidad" ? "Buscar inversiones" : "Medir"}
      </button>
    </form>
    {visibleQuery.loading && <div><p role="status">Consultando PostGIS…</p>
      <button type="button" className={secondary} onClick={clearResult}>Cancelar consulta</button></div>}
    {visibleQuery.error && <p className="ws-error" role="alert">{visibleQuery.error}</p>}
    <div aria-live="polite">
      {visibleQuery.result && tool === "punto" && <PointResult result={visibleQuery.result} onSelectCommune={onSelectCommune} />}
      {visibleQuery.result && tool === "proximidad" && <ProximityResult result={visibleQuery.result} areas={areas} />}
      {visibleQuery.result && tool === "superficie" && <AreaResult result={visibleQuery.result} />}
      {visibleQuery.result && tool === "distancia" && <p><strong>Distancia geodésica</strong>{" "}
        {meters.format(visibleQuery.result.metros)} m · {converted.format(visibleQuery.result.metros / 1000)} km</p>}
    </div>
  </details>;
}
