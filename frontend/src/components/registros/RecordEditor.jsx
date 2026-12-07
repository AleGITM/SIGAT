import { useState } from "react";
import { communes } from "../../data/territory";
import { ROLES } from "../../config/permissions";
import { estadosProyecto, prioridades } from "../../data/recordCatalog";
import useSubmission from "../../hooks/useSubmission";
import FormDialog from "../workspace/FormDialog";
import { hasDraftChanges } from "../../utils/formDraft";

export default function RecordEditor({ kind, item, areas, zonas, user, onSave, onSaved, onClose, title }) {
  const isResource = kind === "recursos";
  const [initial] = useState(() => ({
    nombre: "", descripcion: "", comunaId: user?.role === ROLES.FUNCIONARIO ? user.comunaId : "",
    categoria_id: "", subareaId: "", zona_id: "", anio: "2026", prioridad: "Media",
    cambiarUbicacion: false, longitud: "", latitud: "", fuenteUbicacion: "",
    estado: isResource ? "Activo" : "En formulación", monto_asignado: "", presupuesto: "", ...item,
  }));
  const [draft, setDraft] = useState(initial);
  const [reason, setReason] = useState("");
  const { busy, error, submit } = useSubmission();
  const update = (name, value) => setDraft((current) => ({ ...current, [name]: value, ...(name === "categoria_id" ? { subareaId: "" } : {}) }));
  const area = areas.find((entry) => entry.id === Number(draft.categoria_id));
  function save(event) {
    event.preventDefault();
    submit(async () => { await onSave(draft, reason); onSaved(); });
  }
  return <FormDialog title={title} onClose={onClose} dirty={reason !== "" || hasDraftChanges(initial, draft)} size="wide">{(dismiss) => (
    <form className="ws-form" onSubmit={save} aria-busy={busy}>
    <fieldset disabled={busy} className="ws-form-group ws-full"><legend>Identificación</legend>
    <label className="ws-full">Nombre<input required maxLength={160} value={draft.nombre} onChange={(event) => update("nombre", event.target.value)} /></label>
    <label className="ws-full">Descripción<textarea maxLength={10000} value={draft.descripcion} onChange={(event) => update("descripcion", event.target.value)} /></label>
    </fieldset>
    <fieldset disabled={busy} className="ws-form-group ws-full"><legend>Territorio y clasificación</legend>
    <label>Comuna<select required value={draft.comunaId} disabled={user?.role === ROLES.FUNCIONARIO} onChange={(event) => update("comunaId", event.target.value)}><option value="">Selecciona una comuna</option>{communes.map((comuna) => <option key={comuna.id} value={comuna.id}>{comuna.nombre}</option>)}</select></label>
    <label>Área<select required value={draft.categoria_id} onChange={(event) => update("categoria_id", event.target.value)}><option value="">Selecciona un área</option>{areas.filter((entry) => entry.activa || entry.id === item?.categoria_id).map((entry) => <option key={entry.id} value={entry.id}>{entry.nombre}{!entry.activa ? " (inactiva)" : ""}</option>)}</select></label>
    <label>Subárea<select required disabled={!area} value={draft.subareaId} onChange={(event) => update("subareaId", event.target.value)}><option value="">{area ? "Selecciona una subárea" : "Selecciona un área primero"}</option>{(area?.subareas ?? []).filter((entry) => entry.activa || entry.id === item?.subareaId).map((entry) => <option key={entry.id} value={entry.id}>{entry.nombre}{!entry.activa ? " (inactiva)" : ""}</option>)}</select></label>
    {area && !area.subareas.some((entry) => entry.activa || entry.id === item?.subareaId) && <p className="ws-note ws-full">Esta área no tiene subáreas activas. Administración debe habilitar una antes de registrar una asignación.</p>}
    {isResource && <label>Zona de referencia local<select required value={draft.zona_id} onChange={(event) => update("zona_id", event.target.value)}><option value="">Selecciona una zona</option>{zonas.filter((zone) => (zone.activa || zone.id === item?.zona_id) && (!zone.comunaId || zone.comunaId === draft.comunaId)).map((zone) => <option key={zone.id} value={zone.id}>{zone.nombre}</option>)}</select></label>}
    </fieldset>
    <fieldset disabled={busy} className="ws-form-group ws-full"><legend>Planificación</legend>
    <label>Año<input required type="number" min="1900" max="2100" step="1" value={draft.anio} onChange={(event) => update("anio", event.target.value)} /></label>
    <label>{isResource ? "Monto asignado (CLP)" : "Presupuesto (CLP)"}<input required type="number" min="0" step="1" value={isResource ? draft.monto_asignado : draft.presupuesto} onChange={(event) => update(isResource ? "monto_asignado" : "presupuesto", event.target.value)} /></label>
    <label>Prioridad<select required value={draft.prioridad} onChange={(event) => update("prioridad", event.target.value)}>{prioridades.map((value) => <option key={value}>{value}</option>)}</select></label>
    {!isResource && <label>Estado<select value={draft.estado} onChange={(event) => update("estado", event.target.value)}>{estadosProyecto.map((value) => <option key={value}>{value}</option>)}</select></label>}
    </fieldset>
    {item && <fieldset disabled={busy} className="ws-form-group ws-full"><legend>Ubicación propuesta</legend>
      <label className="ws-checkbox ws-full"><input type="checkbox" checked={draft.cambiarUbicacion} onChange={(event) => update("cambiarUbicacion", event.target.checked)} />Proponer un cambio de ubicación</label>
      {draft.cambiarUbicacion && <>
        <label>Latitud<input type="number" min="-90" max="90" step="any" required value={draft.latitud} onChange={(event) => update("latitud", event.target.value)} /></label>
        <label>Longitud<input type="number" min="-180" max="180" step="any" required value={draft.longitud} onChange={(event) => update("longitud", event.target.value)} /></label>
        <label className="ws-full">Enlace de la fuente<input type="url" required value={draft.fuenteUbicacion} onChange={(event) => update("fuenteUbicacion", event.target.value)} /></label>
        <p className="ws-note ws-full">La ubicación propuesta quedará sin verificar.</p>
      </>}
    </fieldset>}
    {item && <label className="ws-full">Justificación de la modificación<textarea required maxLength={4000} disabled={busy} value={reason} onChange={(event) => setReason(event.target.value)} /></label>}
    {error && <p className="ws-error ws-full" role="alert">{error}</p>}
    <div className="ws-form-footer ws-full"><button type="button" className="ws-button ws-secondary" onClick={dismiss} disabled={busy}>Volver</button><button className="ws-button" type="submit" disabled={busy}>{busy ? "Guardando…" : item ? "Enviar solicitud" : "Guardar registro"}</button></div>
    </form>
  )}</FormDialog>;
}
