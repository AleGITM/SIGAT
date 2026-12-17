import FotoComuna from "../components/FotoComuna";
import "./PaginasInformativas.css";

export default function Nosotros() {
  return <article className="acerca">
    <header className="acerca-cabecera">
      <p className="acerca-antetitulo">Nosotros</p>
      <h1>El equipo detrás de SIGAT</h1>
    </header>

    <FotoComuna lugar="Rancagua" className="foto-comuna-ancha" />

    <div className="acerca-relato">
      <p>Somos un equipo de tres estudiantes de Ingeniería en Informática que comparte una visión: contribuir a una distribución más justa, transparente y equitativa de los recursos públicos mediante la tecnología.</p>
      <p>SIGAT nace ante la necesidad de reducir las brechas de información existentes en la gestión pública, donde la dispersión de los datos y la falta de detalle territorial dificultan conocer dónde y cómo se distribuyen las inversiones, así como identificar aquellos territorios que requieren mayor atención.</p>
      <p>Creemos que todas las comunidades, independientemente de su ubicación geográfica, deberían tener las mismas oportunidades de desarrollo y acceso a recursos públicos. Para ello, buscamos integrar herramientas de gestión, visualización y análisis territorial que permitan identificar necesidades, reconocer desigualdades y apoyar la planificación de nuevos proyectos municipales.</p>
      <p>Nuestro propósito es contribuir a reducir las brechas territoriales entre las 33 comunas de la Región de O’Higgins, promoviendo una distribución más equitativa de los recursos, donde las inversiones respondan a las necesidades reales de cada comunidad.</p>
      <p className="acerca-cierre">Un proyecto nacido en la región, pensado para la región.</p>
    </div>
  </article>;
}
