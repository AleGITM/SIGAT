import { localZoneLabel } from "../../services/localZones";
import { AreaLabel } from "../areas/AreaIdentity";
import { Link } from "react-router-dom";
import { canAccessRecord, PERMISSIONS as P } from "../../config/permissions";
import { useAuth } from "../../context/useAuth";
import { usePortfolio } from "../../context/portfolioState";
import { calendarDate, money, registeredDate } from "../../utils/format";
import { communeName, getRecordPoint, municipalityName } from "../../data/territory";
import { ProjectFundingDetail } from "./ProjectFunding";
import { Badge } from "../workspace/Workspace";

export default function RecordDetails({ item, kind, areas, zonas }) {
  const { user } = useAuth();
  const resource = kind === "recursos";
  const { proyectos, vinculosFinanciamiento = [] } = usePortfolio();
  const financialDate = resource ? item.fechaAsignacion : item.fechaPresupuestaria;
  const projectId = resource ? vinculosFinanciamiento.find(({ recursoId }) => recursoId === item.id)?.proyectoId : null;
  const funded = projectId == null ? null : proyectos.find(({ id }) => id === projectId);
  const point = getRecordPoint(item);
  const municipality = `/mapa?municipio=${encodeURIComponent(item.comunaId)}`;
  const mapLink = `${municipality}&pestana=registros&tipoRegistro=${kind}&registro=${item.id}`;
  return <div className="ws-record-details">
    {canAccessRecord(user, P.REPORT_INCONSISTENCY, item) && <p>
      <Link className="ws-button ws-secondary" to={`/gestion/solicitudes?kind=${kind}&revision=${item.id}`} state={{ rememberFilters: false }}>Reportar inconsistencia</Link>
    </p>}
    <section>
      <h3>Información general</h3>
      <dl className="ws-details">
        <dt>Nombre</dt><dd>{item.nombre}</dd><dt>Descripción</dt><dd>{item.descripcion || "Sin descripción"}</dd>
        <dt>Estado</dt><dd><Badge value={item.estado} /></dd><dt>Prioridad del registro</dt><dd><Badge value={item.prioridad} /></dd>
      </dl>
    </section>
    <section>
      <h3>Territorio y clasificación</h3>
      <dl className="ws-details">
        <dt>Municipalidad</dt><dd><Link to={municipality} state={{ rememberFilters: false }}>{municipalityName(item.comunaId)}</Link></dd>
        <dt>Comuna</dt><dd>{communeName(item.comunaId)}</dd>
        <dt>Área</dt><dd><AreaLabel areas={areas} id={item.categoria_id} /></dd>
        <dt>Subárea</dt><dd>{areas.find((area) => area.id === item.categoria_id)?.subareas.find((subarea) => subarea.id === item.subareaId)?.nombre ?? "Sin subárea"}</dd>
        {resource && <><dt>Zona</dt><dd>{localZoneLabel(item.zona_id, zonas)}</dd></>}
        <dt>Ubicación</dt><dd>{point ? <Link to={mapLink} state={{ rememberFilters: false }}>Ver ubicación verificada en el mapa</Link> : "Sin ubicación verificada"}</dd>
      </dl>
    </section>
    <section>
      <h3>Finanzas y fechas</h3>
      <dl className="ws-details">
        <dt>{resource ? "Monto asignado" : "Presupuesto"}</dt><dd>{money.format(resource ? item.monto_asignado : item.presupuesto)}</dd>
        {resource && <><dt>Proyecto financiado</dt><dd>{funded ? `${funded.nombre} · #${funded.id}` : "Sin proyecto asociado"}</dd></>}
        <dt>Año presupuestario</dt><dd>{item.anio}</dd>
        <dt>{resource ? "Fecha de asignación" : "Fecha presupuestaria"}</dt>
        <dd>{financialDate ? calendarDate(financialDate) : "Sin fecha registrada"}</dd>
        <dt>Fecha de registro</dt><dd>{registeredDate(item.creadoEn)}</dd>
        {!resource && <>
          <dt>Fecha de inicio</dt><dd>{calendarDate(item.fechaInicio)}</dd>
          <dt>Fecha de término</dt><dd>{calendarDate(item.fechaTermino)}</dd>
        </>}
      </dl>
    </section>
    {!resource && <ProjectFundingDetail project={item} />}
  </div>;
}
