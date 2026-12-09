import { AreaIcon } from "../areas/AreaIdentity";
import { cloneElement, useId, useState } from "react";
import { communes } from "../../data/territory";
import { ROLES } from "../../config/permissions";
import { estadosProyecto, prioridades } from "../../data/recordCatalog";
import useSubmission from "../../hooks/useSubmission";
import FormDialog from "../workspace/FormDialog";
import { hasDraftChanges } from "../../utils/formDraft";
import { serverFieldErrors, validateRecordDraft } from "./recordForm";

export default function RecordEditor({ kind, item, areas, zonas, user, onSave, onSaved, onClose, title }) {
  const resource = kind === "recursos";
  const staff = user?.role === ROLES.FUNCIONARIO;
  const formId = useId();
  const [initial] = useState(() => ({
    nombre: "", comunaId: staff ? user.comunaId : "", categoria_id: "", subareaId: "",
    zona_id: "", anio: new Intl.DateTimeFormat("es-CL", { year: "numeric", timeZone: "America/Santiago" }).format(new Date()), prioridad: "Media",
    cambiarUbicacion: false, longitud: "", latitud: "", fuenteUbicacion: "",
    estado: resource ? "Activo" : "En formulación", monto_asignado: "", presupuesto: "", ...item,
    descripcion: item?.descripcion ?? "", fechaInicio: item?.fechaInicio ?? "", fechaTermino: item?.fechaTermino ?? "",
  }));
  const [draft, setDraft] = useState(initial);
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState({});
  const [confirmation, setConfirmation] = useState(false);
  const { busy, error, submit, unconfirmed } = useSubmission();
  const area = areas.find((entry) => entry.id === Number(draft.categoria_id));
  const subareas = (area?.subareas ?? []).filter((entry) => entry.activa
    || (area.id === item?.categoria_id && entry.id === item?.subareaId));
  const availableZones = zonas.filter((zone) => (zone.activa || zone.id === item?.zona_id)
    && (!zone.comunaId || zone.comunaId === draft.comunaId));
  const amount = resource ? "monto_asignado" : "presupuesto";

  function update(name, value) {
    setConfirmation(false);
    setErrors({});
    if (name === "justificacion") {
      setReason(value);
      return;
    }
    setDraft((current) => ({
      ...current, [name]: value,
      ...(name === "categoria_id" && { subareaId: "" }),
      ...(name === "comunaId" && zonas.some((zone) => zone.id === Number(current.zona_id)
        && zone.comunaId && zone.comunaId !== value) && { zona_id: "" }),
    }));
  }

  function field(name, label, control, { required = false, wide = false, leading = null } = {}) {
    const errorId = `${formId}-${name}-error`;
    const input = cloneElement(control, {
      name, required, value: name === "justificacion" ? reason : draft[name],
      onChange: (event) => update(name, event.target.value),
      "aria-invalid": Boolean(errors[name]), "aria-describedby": errors[name] ? errorId : undefined,
    });
    return <label className={wide ? "ws-full" : undefined}>{label}{required && " *"}
      {leading ? <span className="area-filter">{leading}{input}</span> : input}
      {errors[name] && <small className="ws-error" id={errorId}>{errors[name]}</small>}
    </label>;
  }

  function save(event) {
    event.preventDefault();
    if (unconfirmed) return submit();
    const form = event.currentTarget;
    const localErrors = validateRecordDraft(draft, { resource, original: item, reason, subareas, availableZones, form });
    setErrors(localErrors);
    if (Object.keys(localErrors).length) {
      form.elements.namedItem(Object.keys(localErrors)[0])?.focus();
      return;
    }
    if (!item && !confirmation) {
      setConfirmation(true);
      return;
    }
    submit(async () => {
      try {
        await onSave({ ...draft, nombre: draft.nombre.trim() }, reason.trim());
        onSaved();
      } catch (failure) {
        setErrors(serverFieldErrors(failure));
        setConfirmation(false);
        throw failure;
      }
    });
  }

  return <FormDialog title={title} onClose={onClose} dirty={reason !== "" || hasDraftChanges(initial, draft)} size="wide">{(dismiss) => (
    <form className="ws-form" onSubmit={save} aria-busy={busy} noValidate>
      <p className="ws-note ws-full">Los campos marcados con * son obligatorios.</p>
      <fieldset disabled={busy || unconfirmed} className="ws-form-group ws-full"><legend>Identificación</legend>
        {field("nombre", "Nombre", <input maxLength={160} />, { required: true, wide: true })}
        {field("descripcion", "Descripción", <textarea maxLength={10000} />, { wide: true })}
      </fieldset>
      <fieldset disabled={busy || unconfirmed} className="ws-form-group ws-full"><legend>Territorio y clasificación</legend>
        {field("comunaId", "Comuna", <select disabled={staff}><option value="">Selecciona una comuna</option>{communes.map((comuna) => <option key={comuna.id} value={comuna.id}>{comuna.nombre}</option>)}</select>, { required: true })}
        {field("categoria_id", "Área", <select><option value="">Selecciona un área</option>{areas.filter((entry) => entry.activa || entry.id === item?.categoria_id).map((entry) => <option key={entry.id} value={entry.id}>{entry.nombre}{!entry.activa && " (inactiva)"}</option>)}</select>, { required: true, leading: area && <AreaIcon area={area} /> })}
        {area?.descripcion && <details className="area-description ws-full">
          <summary>Acerca del área seleccionada</summary>
          <p>{area.descripcion}</p>
        </details>}
        {field("subareaId", "Subárea", <select disabled={!area}><option value="">{area ? "Selecciona una subárea" : "Selecciona un área primero"}</option>{subareas.map((entry) => <option key={entry.id} value={entry.id}>{entry.nombre}{!entry.activa && " (inactiva)"}</option>)}</select>, { required: true })}
        {area && !subareas.length && <p className="ws-note ws-full">Esta área no tiene subáreas disponibles.</p>}
        {resource && field("zona_id", "Zona de referencia", <select><option value="">Selecciona una zona</option>{availableZones.map((zone) => <option key={zone.id} value={zone.id}>{zone.nombre}</option>)}</select>, { required: true })}
      </fieldset>
      <fieldset disabled={busy || unconfirmed} className="ws-form-group ws-full"><legend>Planificación</legend>
        {field("anio", "Año presupuestario", <input type="number" min="1900" max="2100" step="1" />, { required: true })}
        {field(amount, resource ? "Monto asignado (CLP)" : "Presupuesto (CLP)", <input type="number" min="0" max={Number.MAX_SAFE_INTEGER} step="1" />, { required: true })}
        {field("prioridad", "Prioridad del registro", <select>{prioridades.map((value) => <option key={value}>{value}</option>)}</select>, { required: true })}
        {!resource && <>
          {field("estado", "Estado", <select>{estadosProyecto.map((value) => <option key={value}>{value}</option>)}</select>, { required: true })}
          {field("fechaInicio", "Fecha de inicio", <input type="date" max="9999-12-31" />)}
          {field("fechaTermino", "Fecha de término", <input type="date" max="9999-12-31" />)}
        </>}
      </fieldset>
      {item && <fieldset disabled={busy || unconfirmed} className="ws-form-group ws-full"><legend>Ubicación propuesta</legend>
        <label className="ws-checkbox ws-full"><input type="checkbox" checked={draft.cambiarUbicacion} onChange={(event) => update("cambiarUbicacion", event.target.checked)} />Proponer un cambio de ubicación</label>
        {draft.cambiarUbicacion && <>
          {field("latitud", "Latitud", <input type="number" min="-90" max="90" step="any" />, { required: true })}
          {field("longitud", "Longitud", <input type="number" min="-180" max="180" step="any" />, { required: true })}
          {field("fuenteUbicacion", "Enlace de la fuente", <input type="url" maxLength={2048} />, { required: true, wide: true })}
          <p className="ws-note ws-full">La ubicación propuesta quedará sin verificar.</p>
        </>}
      </fieldset>}
      {item && field("justificacion", "Justificación de la modificación", <textarea maxLength={4000} disabled={busy || unconfirmed} />, { required: true, wide: true })}
      {Object.keys(errors).length > 0 && <p className="ws-error ws-full" role="alert">Revisa los campos indicados.</p>}
      {error && <p className="ws-error ws-full" role="alert">{error}</p>}
      {confirmation && <p className="ws-note ws-full" role="status">Confirma el alta de «{draft.nombre.trim()}». El registro estará disponible en la consulta territorial.</p>}
      <div className="ws-form-footer ws-full">
        <button type="button" className="ws-button ws-secondary" onClick={confirmation ? () => setConfirmation(false) : dismiss} disabled={busy}>{confirmation ? "Seguir editando" : "Volver"}</button>
        <button className="ws-button" type="submit" disabled={busy}>{busy ? "Guardando…" : unconfirmed ? "Recuperar confirmación" : item ? "Enviar solicitud" : confirmation ? "Confirmar alta" : "Guardar registro"}</button>
      </div>
    </form>
  )}</FormDialog>;
}
