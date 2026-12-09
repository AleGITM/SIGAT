import { AreaIcon } from "../components/areas/AreaIdentity";
import { ModuleHeader } from "../components/workspace/Workspace";
import { usePortfolio } from "../context/portfolioState";
import "./AreasInversion.css";

export default function AreasInversion() {
  const { areas, portfolioLoading, portfolioError } = usePortfolio();
  return <section className="sigat-workspace investment-areas">
    <ModuleHeader title="Áreas de inversión" description="Conoce la finalidad de las ocho áreas que clasifican los recursos y proyectos municipales." />
    {areas.length > 0 ? <ul className="investment-area-grid" aria-label="Catálogo de áreas de inversión">
      {areas.map((area) => <li className="investment-area-card" key={area.id} style={{ "--area-color": area.color }}>
        <AreaIcon area={area} />
        <div><h2>{area.nombre}</h2>{area.descripcion && <p>{area.descripcion}</p>}</div>
      </li>)}
    </ul> : !portfolioLoading && !portfolioError && <p role="status">El catálogo de áreas aún no está disponible.</p>}
  </section>;
}
