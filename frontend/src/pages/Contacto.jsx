import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import sitio from "../data/sitio.json";
import FotoComuna from "../components/FotoComuna";
import "./Acerca.css";

export default function Contacto() {
  const [copiado, setCopiado] = useState(false);

  useEffect(() => {
    if (!copiado) return;
    const timer = setTimeout(() => setCopiado(false), 2500);
    return () => clearTimeout(timer);
  }, [copiado]);

  const copiar = () => navigator.clipboard?.writeText(sitio.correo).then(() => setCopiado(true), () => {});

  return <article className="acerca">
    <section className="contacto-principal">
      <div>
        <header className="acerca-cabecera">
          <p className="acerca-antetitulo">Contáctanos</p>
          <h1>Escríbenos</h1>
          <p className="acerca-bajada">¿Tienes una consulta, encontraste un error o tienes una idea para mejorar SIGAT? Nos ayuda mucho saberlo.</p>
        </header>
        <p className="contacto-correo"><a href={`mailto:${sitio.correo}`}>{sitio.correo}</a></p>
        <button type="button" className="contacto-copiar" onClick={copiar}>{copiado ? "Correo copiado" : "Copiar correo"}</button>
        <span className="sr-only" role="status">{copiado ? "Correo copiado" : ""}</span>
      </div>
      <FotoComuna lugar="Las Cabras" className="foto-comuna-alta" />
    </section>

    <dl className="acerca-ficha">
      <div>
        <dt>Consultas y sugerencias</dt>
        <dd>Respondemos por correo. Si nos escribes por un error, cuéntanos en qué página ocurrió y qué estabas haciendo.</dd>
      </div>
      <div>
        <dt>Municipalidades</dt>
        <dd>Si trabajas en una municipalidad de la región, puedes <Link to="/login?solicitar=1">solicitar una cuenta</Link> para registrar los recursos y proyectos de tu comuna. Un administrador revisa cada solicitud.</dd>
      </div>
      <div>
        <dt>Datos y fotografías</dt>
        <dd>Las fuentes de los mapas y de las fotografías están en <Link to="/acerca-de">Acerca de</Link>.</dd>
      </div>
    </dl>
  </article>;
}
