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
        {eligible.filter(({ id }) => !selected.includes(id)).map(({ id, nombre, monto_asignado }) =>
          <option value={id} key={id}>#{id} · {nombre} · {money.format(monto_asignado)}</option>)}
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
