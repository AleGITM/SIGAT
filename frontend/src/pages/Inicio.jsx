import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ChevronLeft, ChevronRight, Info, MapPin, X } from "lucide-react";
import DialogBase from "../components/workspace/DialogBase";
import useReducedMotion from "../hooks/useReducedMotion";
import photos from "../data/inicio.json";
import "./Inicio.css";

const wrap = (index) => (index + photos.length) % photos.length;
const interval = 7000;

function Panorama() {
  const reduced = useReducedMotion();
  const [current, setCurrent] = useState(0);
  const [target, setTarget] = useState(0);
  const [incoming, setIncoming] = useState(null);
  const [ready, setReady] = useState(false);
  const frame = useRef(null);
  const touch = useRef(null);
  const move = (direction) => setTarget((index) => wrap(index + direction));

  // Un solo fundido a la vez. Los clics durante el fundido actualizan el destino.
  useEffect(() => {
    if (incoming !== null || (current === target && ready)) return;
    let cancelled = false;
    const image = frame.current.querySelector(`[data-slide="${target}"] img`);
    image.decode().then(() => {
      if (cancelled) return;
      if (reduced || !ready) setCurrent(target);
      else setIncoming(target);
      setReady(true);
    }).catch(() => {
      if (!cancelled) setTarget(current);
    });
    return () => { cancelled = true; };
  }, [target, current, incoming, ready, reduced]);

  useEffect(() => {
    if (reduced || !ready || incoming !== null || current !== target) return;
    const timer = setTimeout(() => setTarget((index) => wrap(index + 1)), interval);
    return () => clearTimeout(timer);
  }, [reduced, ready, incoming, current, target]);

  useEffect(() => {
    if (incoming === null) return;
    let cancelled = false;
    const layer = frame.current.querySelector(".home-incoming");
    // También termina si el usuario activa la reducción de movimiento en pleno fundido.
    Promise.allSettled(layer.getAnimations().map((a) => a.finished)).then(() => {
      if (!cancelled) {
        setCurrent(incoming);
        setIncoming(null);
      }
    });
    return () => { cancelled = true; };
  }, [incoming]);

  function onKeyDown(event) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      move(event.key === "ArrowRight" ? 1 : -1);
    }
  }
  function endSwipe(event) {
    const start = touch.current;
    touch.current = null;
    if (!start) return;
    const { clientX, clientY } = event.changedTouches[0];
    const dx = clientX - start.clientX;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(clientY - start.clientY)) move(dx < 0 ? 1 : -1);
  }

  const visible = incoming ?? current;
  const slides = new Set([current, target, visible]);
  if (ready) {
    slides.add(wrap(visible - 1));
    slides.add(wrap(visible + 1));
  }
  return <section className="home-panorama" ref={frame} aria-label="Paisajes de la Región de O’Higgins"
    aria-roledescription="carrusel" onKeyDown={onKeyDown}
    onTouchStart={(event) => { touch.current = event.touches.length === 1 ? event.touches[0] : null; }}
    onTouchCancel={() => { touch.current = null; }} onTouchEnd={endSwipe}>
    {[...slides].map((index) => {
      const photo = photos[index];
      const active = index === current;
      const entering = index === incoming;
      return <div key={photo.src} data-slide={index} aria-hidden={!active}
        role="group" aria-roledescription="fotografía" aria-label={`${index + 1} de ${photos.length}`}
        className={`home-slide${index % 2 ? " home-drift" : ""}${active ? " home-current" : entering ? " home-incoming" : ""}`}>
        <img src={photo.src} alt={photo.alt} draggable="false" decoding="async"
          fetchPriority={active ? "high" : "low"}
          style={{ objectPosition: `50% ${photo.position}%` }} />
      </div>;
    })}
    <div aria-live="polite" aria-atomic="true">
      {[current, incoming].map((index) => index !== null && <div key={index} aria-hidden={index !== current}
        className={`home-caption${incoming === null ? "" : index === current ? " home-out" : " home-in"}`}>
        <strong>{photos[index].place}</strong>
        <span><MapPin size={17} aria-hidden="true" />Provincia de {photos[index].province}</span>
      </div>)}
    </div>
    <button type="button" className="home-previous" aria-label="Fotografía anterior" onClick={() => move(-1)}>
      <ChevronLeft aria-hidden="true" />
    </button>
    <button type="button" className="home-next" aria-label="Fotografía siguiente" onClick={() => move(1)}>
      <ChevronRight aria-hidden="true" />
    </button>
    <span className="home-position" aria-hidden="true">{visible + 1} / {photos.length}</span>
    {!reduced && ready && <span key={visible} className="home-progress" aria-hidden="true" />}
  </section>;
}

function PhotoCredits() {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return <>
    <button type="button" className="home-photo-info" aria-label="Autoría y licencias de las fotografías"
      title="Autoría y licencias de las fotografías" aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <Info size={19} aria-hidden="true" />
    </button>
    {open && <DialogBase titleId="photo-credits-title" onClose={close}>
      <div className="recurso-modal-header">
        <h2 id="photo-credits-title">Autoría y licencias de las fotografías</h2>
        <button type="button" onClick={close} aria-label="Cerrar ventana"><X size={20} aria-hidden="true" /></button>
      </div>
      <div className="home-credits">
        <p>Fotografías de Wikimedia Commons, redimensionadas y convertidas a WebP. Cada versión conserva la licencia indicada.</p>
        <ol>{photos.map((photo) => <li key={photo.src}>
          <a href={photo.source}>{photo.place}</a> · {photo.author} · <a href={photo.licenseUrl}>{photo.license}</a>
        </li>)}</ol>
      </div>
    </DialogBase>}
  </>;
}


const facts = [["33", "comunas"], ["3", "provincias"], ["8", "áreas de inversión"]];

export default function Inicio() {
  return <section className="sigat-home" aria-labelledby="home-title">
    <div className="home-gallery">
      <Panorama />
      <header className="home-intro">
        <p className="home-eyebrow">Región del Libertador General Bernardo O’Higgins</p>
        <h1 id="home-title">Bienvenido a SIGAT</h1>
        <p>Herramienta de gestión y análisis territorial de la Región de O’Higgins.</p>
        <p>Consulta, visualiza y analiza recursos y proyectos de inversión municipal.</p>
        <div className="home-actions">
          <Link className="home-cta" to="/mapa">Explorar el mapa<ArrowRight size={18} aria-hidden="true" /></Link>
          <Link className="home-cta home-cta-secondary" to="/dashboard">Ver el Dashboard</Link>
        </div>
      </header>
      <PhotoCredits />
    </div>
    <dl className="home-facts" aria-label="Cobertura de SIGAT">
      {facts.map(([value, label]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl>
  </section>;
}
