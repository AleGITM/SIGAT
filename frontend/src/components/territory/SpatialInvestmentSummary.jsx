import { useState } from "react";
import { communeName } from "../../data/territory";
import { money, number } from "../../utils/format";
import { localZoneLabel, unassignedZoneScope } from "../../services/localZones";
import { investmentTypes } from "../../services/territorialAnalysis";
import { AreaLabel } from "../areas/AreaIdentity";
import { DataTable } from "../workspace/Workspace";

const dimensions = { tipo: "Tipo de registro", comuna: "Comuna", area: "Área de inversión", anio: "Año", zona: "Zona de referencia local" };

function dimensionLabel(dimension, item, areas, localZones) {
  if (dimension === "area") return areas.find((area) => area.id === Number(item.clave))?.nombre ?? item.clave;
  if (dimension === "comuna") return communeName(item.clave);
  if (dimension === "zona") return localZoneLabel(item.clave, localZones);
  if (dimension === "tipo") return investmentTypes[item.clave];
  return item.clave;
}

export default function SpatialInvestmentSummary({ data, areas, localZones, renderChart, children }) {
  const [dimension, setDimension] = useState("tipo");
  const [metric, setMetric] = useState("clp");
  const rows = data.distribucion.filter((item) => item.dimension === dimension)
    .map((item) => ({ ...item, id: item.clave, label: dimensionLabel(dimension, item, areas, localZones) }));
  const table = <DataTable caption="Distribución de las inversiones de la selección" rows={rows} columns={[
    { label: dimensions[dimension], render: (item) => dimension === "area"
      ? <AreaLabel areas={areas} id={Number(item.clave)} /> : item.label },
    { label: "Registros", render: (item) => number.format(item.cantidad) },
    { label: "Total CLP", render: (item) => money.format(BigInt(item.clp)) },
  ]} />;
  const showChart = renderChart && rows.some((row) => row.cantidad > 0 && (metric === "cantidad" || row.clp !== "0"));
  return <section aria-label="Resultados de inversión espacial">
    {data.cantidad === 0 ? <p role="status">No hay inversiones con ubicación verificada dentro de la selección y los filtros aplicados.</p> : <>
      <dl className="municipality-summary">
        <div><dt>Inversiones encontradas</dt><dd>{number.format(data.cantidad)}</dd></div>
        <div><dt>Monto total en CLP</dt><dd>{money.format(BigInt(data.clp))}</dd></div>
      </dl>
      <label>Distribuir por <select value={dimension} onChange={(event) => setDimension(event.target.value)}>
        {Object.entries(dimensions).filter(([value]) => value !== "zona" || data.distribucion.some((row) => row.dimension === "zona")).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
      {dimension === "zona" && <p className="ws-note">{unassignedZoneScope}</p>}
      {renderChart && <label> Indicador del gráfico <select value={metric} onChange={(event) => setMetric(event.target.value)}>
        <option value="clp">Monto total en CLP</option><option value="cantidad">Cantidad de registros</option>
      </select></label>}
      {showChart ? renderChart({
        title: `Distribución por ${dimensions[dimension].toLowerCase()}`,
        dimension, metric, rows, labels: rows.map((row) => row.label),
        colors: rows.map((row) => (dimension === "area" ? areas.find((area) => area.id === Number(row.clave))?.color : null) ?? "#167d8d"),
        table,
      }) : table}
      {children}
    </>}
    <p className="ws-note">Registros excluidos por falta de ubicación verificada en las comunas intersectadas: {number.format(data.excluidos)}.</p>
    <p className="ws-note">Registros con ubicación verificada incompatible con la comuna declarada o fuera de cobertura: {number.format(data.inconsistencias)}.</p>
    <p className="ws-note">Fuente cartográfica{" "}<a href={data.fuente.url} target="_blank" rel="noreferrer">{data.fuente.titulo} · revisión {data.fuente.revision}</a></p>
  </section>;
}
