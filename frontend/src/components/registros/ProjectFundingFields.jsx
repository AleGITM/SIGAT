import { subareaName } from "../../services/subareas";
import { financialDateRange } from "./recordForm";
import { usePortfolio } from "../../context/portfolioState";
import { eligibleFundingResources } from "../../services/projectFunding";
import { money } from "../../utils/format";

export function ExistingFundingResources({ project, selected, onChange }) {
  const data = usePortfolio();
  const eligible = eligibleFundingResources(project, data);
  return <>
    <label className="ws-full">Asociar un recurso existente
      <select name="recurso-existente" value="" disabled={selected.length >= 100 || !eligible.some(({ id }) => !selected.includes(id))} onChange={(event) => {
        if (event.target.value) onChange([...selected, Number(event.target.value)]);
      }}>
        <option value="">{eligible.length ? "Selecciona un recurso" : "Sin recursos disponibles para la comuna, área y año"}</option>
        {eligible.filter(({ id }) => !selected.includes(id)).map(({ id, nombre, monto_asignado, subareaId }) =>
          <option value={id} key={id}>#{id} · {nombre} · {subareaName(data.areas, project.categoria_id, subareaId)} · {money.format(monto_asignado)}</option>)}
      </select>
    </label>
    {selected.length > 0 && <ul className="ws-funding-list ws-full">{selected.map((id) => {
      const record = data.recursos.find((item) => item.id === id);
      return <li key={id}>
        <span>{record?.nombre ?? `Recurso #${id}`}{record && ` · ${money.format(record.monto_asignado)}`}</span>
        <button type="button" className="ws-text-button" onClick={() => onChange(selected.filter((value) => value !== id))}
          aria-label={`Quitar ${record?.nombre ?? `recurso #${id}`}`}>Quitar</button>
      </li>;
    })}</ul>}
  </>;
}

export default function ProjectFundingFields({ draft, errors, disabled, onChange }) {
  const { existentes, nuevos } = draft.financiamiento;
  function edit(index, field, value) {
    onChange({ existentes, nuevos: nuevos.map((record, i) => i === index ? { ...record, [field]: value } : record) });
  }
  return <fieldset className="ws-form-group ws-full" disabled={disabled}>
    <legend>Recursos para financiar el proyecto</legend>
    <ExistingFundingResources project={draft} selected={existentes} onChange={(ids) => onChange({ existentes: ids, nuevos })} />
    {nuevos.length > 0 && <p className="ws-note ws-full">Los recursos nuevos usan la comuna, área, subárea, año y prioridad del proyecto.</p>}
    {nuevos.map((item, index) => <fieldset className="ws-form-group ws-full" key={item.key}>
      <legend>Recurso nuevo {index + 1}</legend>
      <label>Nombre del recurso <input name={`recurso-nombre-${index}`} value={item.nombre} maxLength={160}
        aria-invalid={Boolean(errors[`recurso-nombre-${index}`])}
        onChange={(event) => edit(index, "nombre", event.target.value)} />
        {errors[`recurso-nombre-${index}`] && <small className="ws-error">{errors[`recurso-nombre-${index}`]}</small>}</label>
      <label>Monto asignado (CLP) <input name={`recurso-monto-${index}`} value={item.monto_asignado}
        min="0" max={Number.MAX_SAFE_INTEGER} step="1" type="number"
        aria-invalid={Boolean(errors[`recurso-monto-${index}`])}
        onChange={(event) => edit(index, "monto_asignado", event.target.value)} />
        {errors[`recurso-monto-${index}`] && <small className="ws-error">{errors[`recurso-monto-${index}`]}</small>}</label>
      <label>Fecha de asignación * <input name={`recurso-fecha-${index}`} type="date" required
        {...financialDateRange(draft.anio)} value={item.fechaAsignacion}
        aria-invalid={Boolean(errors[`recurso-fecha-${index}`])}
        onChange={(event) => edit(index, "fechaAsignacion", event.target.value)} />
        {errors[`recurso-fecha-${index}`] && <small className="ws-error">{errors[`recurso-fecha-${index}`]}</small>}</label>
      <button type="button" className="ws-text-button" onClick={() => onChange({ existentes, nuevos: nuevos.filter((_, i) => i !== index) })}>Quitar recurso nuevo {index + 1}</button>
    </fieldset>)}
    <div className="ws-full"><button type="button" className="ws-button ws-secondary" disabled={nuevos.length >= 30}
      onClick={() => onChange({ existentes, nuevos: [...nuevos, { key: crypto.randomUUID(), nombre: "", monto_asignado: "", fechaAsignacion: "" }] })}>Agregar recurso nuevo</button></div>
  </fieldset>;
}
