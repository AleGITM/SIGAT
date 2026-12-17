import { Link } from "react-router-dom";
import { useAuth } from "../context/useAuth";
import sitio from "../data/sitio.json";
import fotos from "../data/inicio.json";
import "./PaginasInformativas.css";

const foto = fotos.find((item) => item.place === "Las Cabras") ?? fotos[0];

export default function Contacto() {
  const { user } = useAuth();
  return <article className="acerca">
    <figure className="contacto-portada">
      <div className="contacto-portada-foto">
      <img src={foto.src} alt="" style={{ objectPosition: `center ${foto.position}%` }} decoding="async" />
      <div className="contacto-portada-texto">
        <p className="acerca-antetitulo">Contáctanos</p>
        <h1>Escríbenos</h1>
        <p>Consultas, errores o ideas para mejorar SIGAT.</p>
        <a className="contacto-correo" href={`mailto:${sitio.correo}`}>{sitio.correo}</a>
      </div>
      </div>
      <figcaption>{foto.place}, provincia de {foto.province}. Foto: <a href={foto.source}>{foto.author}</a>, <a href={foto.licenseUrl}>{foto.license}</a>.</figcaption>
    </figure>

    <div className="contacto-temas">
      <section>
        <h2>Aceptamos sugerencias</h2>
        <p>Tus comentarios nos ayudan a seguir mejorando. Escríbenos con tus consultas o sugerencias y, si es por un error, cuéntanos en qué página ocurrió y qué estabas haciendo.</p>
      </section>
      <section>
        <h2>Municipalidades</h2>
        <p>Si trabajas en una municipalidad de la región, puedes {user ? "solicitar una cuenta desde el inicio de sesión" : <Link to="/login?solicitar=1">solicitar una cuenta</Link>} para registrar los recursos y proyectos de tu comuna. Un administrador recibirá tu solicitud y se te confirmará en breve.</p>
      </section>
    </div>
  </article>;
}
