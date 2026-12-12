import { MissingDates } from "../workspace/PeriodFilters";
import { AreaLabel } from "../areas/AreaIdentity";
import { DataTable } from "../workspace/Workspace";
import { fundingCoverage } from "../../services/projectFunding";
import { spatialColor } from "../../services/spatialColors";
import { money, number } from "../../utils/format";
import { perimeterText, surfaceText } from "../../utils/spatialFormat";
import "./SpatialComparison.css";

const clp = (value) => money.format(BigInt(value));
const percentage = new Intl.NumberFormat("es-CL", { style: "percent", maximumFractionDigits: 2 });

function SurfaceName({ zone }) {
  if (!zone) return <strong>Unión de las superficies</strong>;
  return <span className="spatial-zone-name"><span className="spatial-zone-color" aria-hidden="true"
    style={{ backgroundColor: zone.color ?? spatialColor(zone.id) }} />{zone.nombre}</span>;
}

const surfaceColumn = { label: "Superficie", render: ({ zone }) => <SurfaceName zone={zone} /> };
const fundingColumn = (label, key) => ({ label, render: ({ financiamiento }) => clp(financiamiento[key]) });

export default function SpatialComparison({ data, zones, areas }) {
  const rows = data.individuales.map((result, index) => ({ ...result, id: zones[index].id, zone: zones[index] }));
  const tableRows = [...rows, { ...data.conjunto, id: "union" }];
  const areaRows = tableRows.flatMap((row) => row.areas.map((area) => ({ ...area, id: `${row.id}:${area.clave}`, zone: row.zone })));
  const par = data.par;

  return <section className="spatial-comparison" aria-label="Comparación de superficies">
    <h2>Comparación de superficies</h2>
    <MissingDates count={data.conjunto.sinFecha} />
    {data.conjunto.financiamiento.recursos + data.conjunto.financiamiento.proyectos === 0 &&
      <p role="status">No hay inversiones con ubicación verificada para el período y las superficies seleccionadas.</p>}
    <p className="ws-note">Cada polígono se calcula por separado. La unión cuenta cada registro una sola vez. Los conteos territoriales incluyen las intersecciones con superficie.</p>
    <DataTable caption="Superficie, perímetro y registros por polígono y unión" rows={tableRows} columns={[
      surfaceColumn,
      { label: "Área", render: ({ superficieM2 }) => surfaceText(superficieM2) },
      { label: "Perímetro", render: ({ perimetroMetros }) => perimeterText(perimetroMetros) },
      { label: "Comunas", render: ({ comunas }) => number.format(comunas) },
      { label: "Distritos 2024", render: ({ distritos }) => number.format(distritos) },
      ...(data.conjunto.sinFecha ? [{ label: "Sin fecha financiera", render: (row) => number.format(row.sinFecha) }] : []),
      { label: "Recursos", render: ({ financiamiento }) => number.format(financiamiento.recursos) },
      { label: "Proyectos", render: ({ financiamiento }) => number.format(financiamiento.proyectos) },
    ]} />
    {par && <section aria-label="Superposición de dos polígonos">
      <h3>Superposición</h3>
      <dl className="spatial-overlap">
        <div><dt>Superficie compartida</dt><dd>{surfaceText(par.compartidaM2)}</dd></div>
        <div><dt>Exclusiva de {zones[0].nombre}</dt><dd>{surfaceText(par.exclusivaPrimeraM2)}</dd></div>
        <div><dt>Exclusiva de {zones[1].nombre}</dt><dd>{surfaceText(par.exclusivaSegundaM2)}</dd></div>
        <div><dt>Superficie de la unión</dt><dd>{surfaceText(par.unionM2)}</dd></div>
        <div><dt>Porcentaje de la unión que comparten</dt><dd>{percentage.format(par.porcentajeSuperposicion / 100)}</dd></div>
      </dl>
    </section>}
    <section aria-label="Financiamiento por superficie">
      <h3>Presupuesto y financiamiento</h3>
      <p className="ws-note">El financiamiento asociado incluye los recursos activos de los proyectos seleccionados, incluso los asignados fuera del período o de la superficie.</p>
      <DataTable caption="Presupuesto, financiamiento y recursos por superficie" rows={tableRows} columns={[
        surfaceColumn,
        fundingColumn("Presupuesto", "presupuesto"),
        fundingColumn("Asociado a los proyectos", "asignado"),
        fundingColumn("De ese financiamiento, dentro de la selección y filtros", "asignadoEnSeleccion"),
        fundingColumn("Pendiente", "pendiente"),
        { label: "Cobertura financiera", render: ({ financiamiento }) => fundingCoverage(financiamiento) },
        fundingColumn("Recursos vinculados dentro de la selección", "asociadosEnSeleccion"),
        fundingColumn("Recursos independientes dentro de la selección", "independientes"),
      ]} />
    </section>
    <details>
      <summary>Distribución por área de inversión</summary>
      <DataTable caption="Distribución comparativa de inversiones por área" rows={areaRows} empty={<p className="ws-note">Sin inversiones en la selección.</p>}
        columns={[
          surfaceColumn,
          { label: "Área de inversión", render: ({ clave }) => <AreaLabel areas={areas} id={Number(clave)} /> },
          { label: "Registros", render: ({ cantidad }) => number.format(cantidad) },
          { label: "Monto de recursos", render: ({ recursosClp }) => clp(recursosClp) },
          { label: "Presupuesto", render: ({ presupuesto }) => clp(presupuesto) },
        ]} />
    </details>
  </section>;
}
