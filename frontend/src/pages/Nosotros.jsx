import { Link } from "react-router-dom";
import sitio from "../data/sitio.json";
import FotoComuna from "../components/FotoComuna";
import "./Acerca.css";

export default function Nosotros() {
  const formacion = [sitio.carrera, sitio.institucion].filter(Boolean).join(", ");

  return <article className="acerca">
    <header className="acerca-cabecera">
      <p className="acerca-antetitulo">Nosotros</p>
      <h1>El equipo SIGAT</h1>
      <p className="acerca-bajada">Somos tres estudiantes{formacion ? ` de ${formacion}` : ""}. SIGAT es nuestro proyecto de titulación: una forma de ver en el mapa dónde y en qué invierten las municipalidades de la Región de O’Higgins.</p>
    </header>

    <FotoComuna lugar="Rancagua" className="foto-comuna-ancha" />

    <div className="acerca-columnas">
      <p>La información sobre la inversión de cada comuna suele estar repartida en planillas y documentos distintos. Quisimos reunirla en un solo lugar, ordenada por área y período, y mostrarla sobre el territorio para que sea fácil de consultar.</p>
      <p>Diseñamos SIGAT junto a su uso real: los funcionarios registran los recursos y proyectos de su comuna, un administrador los revisa antes de publicarlos y los consultores siguen la inversión de toda la región.</p>
    </div>

    <dl className="acerca-ficha">
      <div>
        <dt>Equipo</dt>
        <dd>{sitio.equipo.length > 0
          ? sitio.equipo.map(({ nombre, rol }) => rol ? `${nombre} (${rol})` : nombre).join(", ")
          : "Tres estudiantes a cargo del diseño, el desarrollo y las pruebas del sistema."}</dd>
      </div>
      {sitio.profesorGuia && <div>
        <dt>Profesor guía</dt>
        <dd>{sitio.profesorGuia}</dd>
      </div>}
      <div>
        <dt>Alcance</dt>
        <dd>Las 33 comunas de las provincias de Cachapoal, Colchagua y Cardenal Caro.</dd>
      </div>
      <div>
        <dt>Sigue leyendo</dt>
        <dd><Link to="/acerca-de">Qué hace SIGAT</Link> · <Link to="/contacto">Escríbenos</Link></dd>
      </div>
    </dl>
  </article>;
}
