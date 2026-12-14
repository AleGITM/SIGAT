import { availableSubareas, subareaName } from "../../services/subareas";
import { AreaIcon } from "../areas/AreaIdentity";
import { firstInvestmentYear, investmentYears } from "../../config/investmentYears";
import { cloneElement, lazy, Suspense, useEffect, useId, useRef, useState } from "react";
import { communeOptions } from "../../services/territorialOptions";
import TerritorialSelect from "../territory/TerritorialSelect";
import { ROLES } from "../../config/permissions";
import { estadosProyecto, prioridades } from "../../data/recordCatalog";
import useSubmission from "../../hooks/useSubmission";
import { geospatial } from "../../services/geospatial";
import { localZoneLabel } from "../../services/localZones";
import { locationCoordinates } from "../../services/recordLocation";
import ProjectFundingFields from "./ProjectFundingFields";
import FormDialog from "../workspace/FormDialog";
import { hasDraftChanges } from "../../utils/formDraft";
import { financialDateRange, serverFieldErrors, unavailableZoneDecision, validateRecordDraft } from "./recordForm";

const TerritoryPointPicker = lazy(() => import("../territory/TerritoryPointPicker"));

export default function RecordEditor({ kind, item, areas, zonas, user, onSave, onSaved, onClose, title }) {
  const resource = kind === "recursos";
  const dateField = resource ? "fechaAsignacion" : "fechaPresupuestaria";
  const dateRequired = !item || Boolean(item[dateField]);
  const staff = user?.role === ROLES.FUNCIONARIO;
  const formId = useId();
  const [initial] = useState(() => ({
    nombre: "", comunaId: staff ? user.comunaId : "", categoria_id: "", subareaId: "",
    anio: String(firstInvestmentYear), prioridad: "Media",
    cambiarUbicacion: false, retirarUbicacion: false, longitud: "", latitud: "", fuenteUbicacion: "",
    estado: resource ? "Activo" : "En formulación", monto_asignado: "", presupuesto: "", ...item,
    financiamiento: { existentes: [], nuevos: [] },
    [dateField]: item?.[dateField] ?? "",
    zona_id: item?.zona_id ?? "", descripcion: item?.descripcion ?? "", fechaInicio: item?.fechaInicio ?? "", fechaTermino: item?.fechaTermino ?? "",
  }));
  const [draft, setDraft] = useState(initial);
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState({});
  const [confirmation, setConfirmation] = useState(false);
  const [picking, setPicking] = useState(false);
  const pickerButton = useRef(null);
  const communeInput = useRef(null);
  const [identified, setIdentified] = useState(null);
  const [locationRevision, invalidateLocation] = useState(0);
  const coordinates = draft.cambiarUbicacion ? locationCoordinates(draft) : null;
  const longitude = coordinates?.[0];
  const latitude = coordinates?.[1];
  const declaredCommune = draft.comunaId;
  const queryKey = coordinates?.join(",");
  const location = identified?.revision === locationRevision && identified.key === queryKey
    && identified.commune === declaredCommune ? identified : null;
  const compatible = location?.result?.comunas.some(({ cut }) => cut === declaredCommune);
  useEffect(() => {
    if (longitude == null || latitude == null) return;
    const request = { revision: locationRevision, key: [longitude, latitude].join(","), commune: declaredCommune };
    const controller = new AbortController();
    const timer = setTimeout(() => {
      geospatial.identify([longitude, latitude], controller.signal).then(
        (result) => { if (!controller.signal.aborted) setIdentified({ ...request, result }); },
        (error) => { if (!controller.signal.aborted) setIdentified({ ...request, error: error.message }); },
      );
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [longitude, latitude, declaredCommune, locationRevision]);

  const { busy, error, submit, unconfirmed } = useSubmission();
  const area = areas.find((entry) => entry.id === Number(draft.categoria_id));
  const subareas = availableSubareas(areas, draft.categoria_id, item);
  const availableZones = zonas.filter((zone) => (zone.activa || zone.id === item?.zona_id)
    && (!zone.comunaId || zone.comunaId === draft.comunaId));
  const zoneUnavailable = resource && Boolean(draft.zona_id) && !availableZones.some((zone) => zone.id === Number(draft.zona_id));
  const amount = resource ? "monto_asignado" : "presupuesto";

  function update(name, value) {
    setConfirmation(false);
    setErrors({});
    if (["latitud", "longitud", "comunaId", "cambiarUbicacion", "retirarUbicacion"].includes(name)
      && value !== draft[name]) invalidateLocation((revision) => revision + 1);
    if ((name === "cambiarUbicacion" && !value) || (name === "retirarUbicacion" && value)) setPicking(false);
    if (name === "justificacion") {
      setReason(value);
      return;
    }
    setDraft((current) => ({
      ...current, [name]: value,
      ...(name === "cambiarUbicacion" && value && { retirarUbicacion: false }),
      ...(name === "retirarUbicacion" && value && { cambiarUbicacion: false }),
      ...(name === "categoria_id" && !availableSubareas(areas, value, item).some((sub) => sub.id === current.subareaId)
        && { subareaId: "" }),
      ...(["comunaId", "categoria_id", "anio"].includes(name) && value !== current[name]
        && { financiamiento: { ...current.financiamiento, existentes: [] } }),
    }));
  }

  function field(name, label, control, { required = false, wide = false, leading = null, hint } = {}) {
    const descriptionId = `${formId}-${name}-description`;
    const description = errors[name] || hint;
    const input = cloneElement(control, {
      name, required, value: name === "justificacion" ? reason : draft[name],
      onChange: (event) => update(name, event.target.value),
      "aria-invalid": Boolean(errors[name]), "aria-describedby": description ? descriptionId : undefined,
    });
    return <label className={wide ? "ws-full" : undefined}>{label}{required && " *"}
      {leading ? <span className="area-filter">{leading}{input}</span> : input}
      {description && <small className={errors[name] ? "ws-error" : "ws-note"} id={descriptionId}>{description}</small>}
    </label>;
  }

  function save(event) {
    event.preventDefault();
    if (unconfirmed) return submit();
    const form = event.currentTarget;
    const localErrors = validateRecordDraft(draft, { resource, original: item, reason, subareas, zoneUnavailable, form });
    if (compatible === false && draft.comunaId) {
      localErrors.latitud = "La ubicación no pertenece a la comuna declarada.";
    }
    if (!resource && !item) {
      draft.financiamiento.nuevos.forEach((record, index) => {
        if (!record.nombre.trim()) localErrors[`recurso-nombre-${index}`] = "Ingresa el nombre del recurso.";
        if (!record.monto_asignado || !Number.isSafeInteger(Number(record.monto_asignado)) || Number(record.monto_asignado) < 0) {
          localErrors[`recurso-monto-${index}`] = "Ingresa un monto entero en CLP.";
        }
      });
    }
    setErrors(localErrors);
    if (Object.keys(localErrors).length) {
      const firstError = Object.keys(localErrors)[0];
      (firstError === "comunaId" ? communeInput.current : form.elements.namedItem(firstError))?.focus();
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

  return <FormDialog title={title} onClose={onClose} dirty={reason !== "" || hasDraftChanges(initial, draft) || draft.financiamiento.existentes.length > 0 || draft.financiamiento.nuevos.length > 0} size="wide">{(dismiss) => (
    <form className="ws-form" onSubmit={save} aria-busy={busy} noValidate>
      <p className="ws-note ws-full">Los campos marcados con * son obligatorios.</p>
      <fieldset disabled={busy || unconfirmed} className="ws-form-group ws-full"><legend>Identificación</legend>
        {field("nombre", "Nombre", <input maxLength={160} />, { required: true, wide: true })}
        {field("descripcion", "Descripción", <textarea maxLength={10000} />, { wide: true })}
      </fieldset>
      <fieldset disabled={busy || unconfirmed} className="ws-form-group ws-full"><legend>Territorio y clasificación</legend>
        <TerritorialSelect label="Comuna" name="comunaId" options={communeOptions} value={draft.comunaId} required disabled={staff}
          inputRef={communeInput} description={errors.comunaId} invalid={Boolean(errors.comunaId)}
          emptyLabel="Selecciona una comuna" onChange={(value) => update("comunaId", value)} />
        {field("categoria_id", "Área", <select><option value="">Selecciona un área</option>{areas.filter((entry) => entry.activa || entry.id === item?.categoria_id).map((entry) => <option key={entry.id} value={entry.id}>{entry.nombre}{!entry.activa && " (inactiva)"}</option>)}</select>, { required: true, leading: area && <AreaIcon area={area} /> })}
        {area?.descripcion && <details className="area-description ws-full">
          <summary>Acerca del área seleccionada</summary>
          <p>{area.descripcion}</p>
        </details>}
        {field("subareaId", "Subárea", <select disabled={!area}><option value="">{area ? "Selecciona una subárea" : "Selecciona un área primero"}</option>{subareas.map((entry) => <option key={entry.id} value={entry.id}>{entry.nombre}{!entry.activa && " (inactiva)"}</option>)}</select>, {
          required: true, hint: "Selecciona la finalidad específica de la inversión.",
        })}
        {area && !subareas.length && <p className="ws-note ws-full">Esta área no tiene subáreas disponibles.</p>}
        {resource && field("zona_id", "Zona de referencia (opcional)", <select>
          {zoneUnavailable && <option value={draft.zona_id} disabled>{localZoneLabel(draft.zona_id, zonas)}</option>}
          <option value="">{localZoneLabel(null)}</option>
          {availableZones.map((zone) => <option key={zone.id} value={zone.id}>{localZoneLabel(zone.id, zonas)}</option>)}
        </select>, { hint: zoneUnavailable ? unavailableZoneDecision : undefined })}
      </fieldset>
      <fieldset disabled={busy || unconfirmed} className="ws-form-group ws-full"><legend>Planificación</legend>
        {field("anio", "Año presupuestario", <select>
          {item?.anio < firstInvestmentYear && <option value={item.anio}>{item.anio} (año original)</option>}
          {investmentYears.map((year) => <option key={year} value={year}>{year}</option>)}
        </select>, { required: true })}
        {field(dateField, resource ? "Fecha de asignación" : "Fecha presupuestaria",
          <input type="date" {...financialDateRange(draft.anio)} />,
          { required: dateRequired, hint: !dateRequired && !draft[dateField] ? "Sin fecha registrada" : undefined })}
        {field(amount, resource ? "Monto asignado (CLP)" : "Presupuesto (CLP)", <input type="number" min="0" max={Number.MAX_SAFE_INTEGER} step="1" />, { required: true })}
        {field("prioridad", "Prioridad del registro", <select>{prioridades.map((value) => <option key={value}>{value}</option>)}</select>, { required: true })}
        {!resource && <>
          {field("estado", "Estado", <select>{estadosProyecto.map((value) => <option key={value}>{value}</option>)}</select>, { required: true })}
          {field("fechaInicio", "Fecha de inicio", <input type="date" max="9999-12-31" />)}
          {field("fechaTermino", "Fecha de término", <input type="date" max="9999-12-31" />)}
        </>}
      </fieldset>
      {!resource && !item && <ProjectFundingFields draft={draft} errors={errors} disabled={busy || unconfirmed} onChange={(value) => update("financiamiento", value)} />}
      <fieldset disabled={busy || unconfirmed} className="ws-form-group ws-full"><legend>Ubicación geográfica opcional</legend>
        <label className="ws-checkbox ws-full"><input type="checkbox" checked={draft.cambiarUbicacion}
          onChange={(event) => update("cambiarUbicacion", event.target.checked)} />
          {item ? "Proponer un cambio de ubicación" : "Agregar una ubicación"}
        </label>
        {item && <>
          <label className="ws-checkbox ws-full"><input type="checkbox" checked={draft.retirarUbicacion}
            onChange={(event) => update("retirarUbicacion", event.target.checked)} />Retirar la ubicación existente</label>
          {item.comunaId !== declaredCommune && !draft.retirarUbicacion && !draft.cambiarUbicacion &&
            <p className="ws-note ws-full">Si existe una ubicación, se comprobará con la comuna de destino.</p>}
        </>}
        {draft.cambiarUbicacion && <>
          {field("latitud", "Latitud", <input type="number" min="-90" max="90" step="any" />, { required: true })}
          {field("longitud", "Longitud", <input type="number" min="-180" max="180" step="any" />, { required: true })}
          {field("fuenteUbicacion", "Enlace de la fuente (opcional)", <input type="url" maxLength={2048} />, { wide: true })}
          <div className="ws-full"><button ref={pickerButton} type="button" className="ws-button ws-secondary"
            aria-expanded={picking} onClick={() => setPicking((open) => !open)}>{picking ? "Cerrar mapa" : "Elegir en el mapa"}</button></div>
          {picking && <Suspense fallback={<p className="ws-note ws-full" role="status">Cargando el mapa…</p>}>
            <TerritoryPointPicker coordinates={coordinates} onPick={([longitud, latitud]) => {
              invalidateLocation((revision) => revision + 1);
              setDraft((current) => ({ ...current, latitud: String(latitud), longitud: String(longitud) }));
              setErrors({});
              setConfirmation(false);
              setPicking(false);
              pickerButton.current?.focus();
            }} />
          </Suspense>}
          {queryKey && <div className="ws-full" aria-live="polite">
            {!location && <p className="ws-note">Identificando comuna y provincia…</p>}
            {location?.error && <p className="ws-error">No se pudo consultar la cartografía en este momento. La ubicación se comprobará al guardar.</p>}
            {location?.result && <>
              {location.result.comunas.length ? <ul>
                {location.result.comunas.map(({ cut, nombre, provincia }) => <li key={cut}>{nombre} · Provincia de {provincia.nombre}</li>)}
              </ul> : <p className="ws-error">El punto está fuera de la cobertura cartográfica vigente.</p>}
              {draft.comunaId && compatible === false && location.result.comunas.length > 0 && <p className="ws-error">La ubicación no pertenece a la comuna declarada.</p>}
              {compatible && <p className="ws-location-compatible">{location.result.estado === "limite_compartido"
                ? "Límite compartido compatible con la comuna declarada." : "Ubicación compatible con la comuna declarada."}</p>}
            </>}
          </div>}
          <p className="ws-note ws-full">{item ? "Un cambio efectivo de ubicación quedará sin verificar al aprobarse."
            : "Las coordenadas se guardarán sin verificar."}</p>
        </>}
      </fieldset>
      {item && field("justificacion", "Justificación de la modificación", <textarea maxLength={4000} disabled={busy || unconfirmed} />, { required: true, wide: true })}
      {Object.keys(errors).length > 0 && <p className="ws-error ws-full" role="alert">Revisa los campos indicados.</p>}
      {error && <p className="ws-error ws-full" role="alert">{error}</p>}
      {confirmation && <p className="ws-note ws-full" role="status">Confirma el alta de «{draft.nombre.trim()}» en {area?.nombre} / {subareaName(areas, draft.categoria_id, draft.subareaId)}{draft.financiamiento.existentes.length + draft.financiamiento.nuevos.length > 0
        ? " y sus vínculos de financiamiento." : "."}</p>}
      <div className="ws-form-footer ws-full">
        <button type="button" className="ws-button ws-secondary" onClick={confirmation ? () => setConfirmation(false) : dismiss} disabled={busy}>{confirmation ? "Seguir editando" : "Volver"}</button>
        <button className="ws-button" type="submit" disabled={busy}>{busy ? "Guardando…" : unconfirmed ? "Recuperar confirmación" : item ? "Enviar solicitud" : confirmation ? "Confirmar alta" : "Guardar registro"}</button>
      </div>
    </form>
  )}</FormDialog>;
}
