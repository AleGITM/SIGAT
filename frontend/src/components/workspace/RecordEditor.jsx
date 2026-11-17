import { useState } from "react";
import { useAuth } from "../../context/useAuth";
import { comunasDemo } from "../../data/demoData";
import { ROLES } from "../../config/permissions";
import { demoStore, estadosProyecto, prioridades } from "../../services/demoStore";
import { AreaLabel } from "./Workspace";

export default function RecordEditor({ kind, item, areas, zonas, onSaved, onClose }) {
  const { user } = useAuth();
  const isResource = kind === "recursos";
  const [draft, setDraft] = useState(() => ({
    nombre: "", descripcion: "", comunaId: user?.role === ROLES.FUNCIONARIO ? user.comunaId : "",
    categoria_id: "", subareaId: "", zona_id: "", anio: "2026", prioridad: "Media",
    estado: isResource ? "Activo" : "En formulación", monto_asignado: "", presupuesto: "", ...item,
  }));
  const [error, setError] = useState("");
  const update = (name, value) => setDraft((current) => ({ ...current, [name]: value, ...(name === "categoria_id" ? { subareaId: "" } : {}) }));
  const area = areas.find((entry) => entry.id === Number(draft.categoria_id));
  function submit(event) {
    event.preventDefault();
    try { demoStore.saveRecord(kind, user, draft, item?.id); onSaved(); }
    catch (failure) { setError(failure.message); }
  }
  return <form className="ws-form" onSubmit={submit}>
    <label className="ws-full">Nombre<input required maxLength={160} value={draft.nombre} onChange={(event) => update("nombre", event.target.value)} /></label>
    <label className="ws-full">Descripción<textarea value={draft.descripcion} onChange={(event) => update("descripcion", event.target.value)} /></label>
    <label>Comuna<select required value={draft.comunaId} disabled={user?.role === ROLES.FUNCIONARIO} onChange={(event) => update("comunaId", event.target.value)}><option value="">Selecciona una comuna</option>{comunasDemo.map((comuna) => <option key={comuna.id} value={comuna.id}>{comuna.nombre}</option>)}</select></label>
    <label>Área<select required value={draft.categoria_id} onChange={(event) => update("categoria_id", event.target.value)}><option value="">Selecciona un área</option>{areas.filter((entry) => entry.activa || entry.id === item?.categoria_id).map((entry) => <option key={entry.id} value={entry.id}>{entry.nombre}{!entry.activa ? " (inactiva)" : ""}</option>)}</select></label>
    {area && <div className="ws-full"><AreaLabel areas={areas} id={area.id} /></div>}
    <label>Subárea<select required value={draft.subareaId} onChange={(event) => update("subareaId", event.target.value)}><option value="">Selecciona una subárea</option>{(area?.subareas ?? []).filter((entry) => entry.activa || entry.id === item?.subareaId).map((entry) => <option key={entry.id} value={entry.id}>{entry.nombre}{!entry.activa ? " (inactiva)" : ""}</option>)}</select></label>
    {area && !area.subareas.some((entry) => entry.activa || entry.id === item?.subareaId) && <p className="ws-note ws-full">Esta área no tiene subáreas activas. Administración debe habilitar una antes de registrar una asignación.</p>}
    {isResource && <label>Zona de referencia local<select required value={draft.zona_id} onChange={(event) => update("zona_id", event.target.value)}><option value="">Selecciona una zona</option>{zonas.map((zone) => <option key={zone.id} value={zone.id}>{zone.nombre}</option>)}</select></label>}
    <label>Año<input required type="number" min="1900" max="2100" step="1" value={draft.anio} onChange={(event) => update("anio", event.target.value)} /></label>
    <label>{isResource ? "Monto asignado (CLP)" : "Presupuesto (CLP)"}<input required type="number" min="0" step="1" value={isResource ? draft.monto_asignado : draft.presupuesto} onChange={(event) => update(isResource ? "monto_asignado" : "presupuesto", event.target.value)} /></label>
    <label>Prioridad<select required value={draft.prioridad} onChange={(event) => update("prioridad", event.target.value)}>{prioridades.map((value) => <option key={value}>{value}</option>)}</select></label>
    {!isResource && <label>Estado<select value={draft.estado} onChange={(event) => update("estado", event.target.value)}>{estadosProyecto.map((value) => <option key={value}>{value}</option>)}</select></label>}
    {user?.role === ROLES.FUNCIONARIO && <p className="ws-note ws-full">La municipalidad se deriva de la comuna. Solo puedes modificar registros de tu comuna asignada.</p>}
    {error && <p className="ws-error ws-full" role="alert">{error}</p>}
    <div className="ws-form-footer ws-full"><button type="button" className="ws-button ws-secondary" onClick={onClose}>Volver</button><button className="ws-button" type="submit">Guardar en esta sesión</button></div>
  </form>;
}
