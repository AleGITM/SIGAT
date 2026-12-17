import FotoComuna from "../components/FotoComuna";
import "./PaginasInformativas.css";

const trazo = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" };

const conceptos = [
  {
    titulo: "Visualizar",
    texto: "Conocer la distribución territorial de los recursos.",
    icono: <>
      <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z" />
      <circle cx="12" cy="10" r="2.4" />
    </>,
  },
  {
    titulo: "Analizar",
    texto: "Identificar necesidades y comparar territorios.",
    icono: <>
      <path d="M4 20h16" />
      <path d="M7 16.5v-3M11 16.5v-5M15 16.5v-4M19 16.5v-7" />
      <path d="m5 10 4.5-4 3.5 2.5L19 3.5" />
      <path d="M15.5 3.5H19V7" />
    </>,
  },
  {
    titulo: "Gestionar",
    texto: "Facilitar la administración de recursos y proyectos.",
    icono: <>
      <rect x="5" y="4.5" width="14" height="16.5" rx="2.5" />
      <path d="M9.5 3h5a1 1 0 0 1 1 1v1.5h-7V4a1 1 0 0 1 1-1Z" />
      <path d="m8.5 11 1.3 1.3 2.2-2.3M14 11.2h2" />
      <path d="m8.5 16 1.3 1.3 2.2-2.3M14 16.2h2" />
    </>,
  },
];

export default function Acerca() {
  return <article className="acerca">
    <header className="acerca-cabecera">
      <h1>Acerca de SIGAT</h1>
    </header>

    <div className="acerca-relato">
      <p>SIGAT nace ante la necesidad de reducir las brechas de información existentes en la gestión de los recursos públicos, donde la dispersión de los datos y la falta de detalle territorial dificultan conocer dónde y cómo se distribuyen las inversiones.</p>
      <p>Esta problemática dificulta la identificación de las necesidades de cada territorio y la planificación de una distribución más equitativa de los recursos públicos.</p>
      <p>Por ello, SIGAT busca reducir estas brechas mediante herramientas de gestión, visualización y análisis territorial que faciliten la toma de decisiones al momento de planificar e implementar nuevos proyectos municipales.</p>
      <p>Nuestro propósito es contribuir a una gestión pública más transparente, eficiente y equitativa, promoviendo un desarrollo territorial que responda a las necesidades de las comunidades de la Región de O’Higgins.</p>
    </div>

    <FotoComuna lugar="San Fernando" className="foto-comuna-ancha" />

    <ul className="acerca-conceptos">
      {conceptos.map(({ titulo, texto, icono }) => <li key={titulo}>
        <span className="acerca-concepto-icono"><svg viewBox="0 0 24 24" aria-hidden="true" {...trazo}>{icono}</svg></span>
        <h2>{titulo}</h2>
        <p>{texto}</p>
      </li>)}
    </ul>

    <footer className="acerca-firma">
      <p>Chile · 2026</p>
      <p>Proyecto de titulación — Instituto Profesional AIEP.</p>
    </footer>
  </article>;
}
