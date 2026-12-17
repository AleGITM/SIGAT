import fotos from "../data/inicio.json";

export default function FotoComuna({ lugar, className = "" }) {
  const foto = fotos.find((item) => item.place === lugar) ?? fotos[0];
  return <figure className={`foto-comuna ${className}`.trim()}>
    <img src={foto.src} alt={foto.alt} style={{ objectPosition: `center ${foto.position}%` }} decoding="async" />
    <figcaption>
      {foto.place}, provincia de {foto.province}. Foto: <a href={foto.source}>{foto.author}</a>, <a href={foto.licenseUrl}>{foto.license}</a>.
    </figcaption>
  </figure>;
}
