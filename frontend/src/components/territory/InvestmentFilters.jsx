import { communeOptions, provinces } from "../../services/territorialOptions";
import { investmentTypes } from "../../services/territorialAnalysis";
import TerritorialSelect from "./TerritorialSelect";

export function ProvinceCommuneFilters({ route }) {
  const { params, setFilters } = route;
  const province = params.get("provincia") ?? "";
  return <>
    <label>Provincia<select name="provincia" value={province}
      onChange={(e) => setFilters({ provincia: e.target.value, comuna: null, distrito: null })}>
      <option value="">Toda la región</option>
      {provinces.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
    </select></label>
    <TerritorialSelect name="comuna" label="Comuna" emptyLabel="Todas las comunas"
      options={communeOptions.filter((c) => c.value.startsWith(province))}
      value={params.get("comuna") ?? ""} onChange={(value) => setFilters({ comuna: value, distrito: null })} />
  </>;
}

export function InvestmentTypeFilter({ value, onChange }) {
  return <label>Tipo de inversión<select name="tipo" value={value} onChange={(event) => onChange(event.target.value)}>
    <option value="">Todos los tipos</option>
    {Object.entries(investmentTypes).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
  </select></label>;
}
