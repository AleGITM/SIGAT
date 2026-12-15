import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight, Camera, ChevronLeft, ChevronRight, FileBarChart, LayoutDashboard, Map, MapPin, Pause, Play,
} from "lucide-react";
import useReducedMotion from "../hooks/useReducedMotion";
import { savedRoute } from "../utils/routeFilters";
import photos from "../data/inicio.json";
import "./Inicio.css";

const shortcuts = [
  ["Mapa territorial", "/mapa", "mapa-regional", Map],
  ["Dashboard", "/dashboard", "dashboard", LayoutDashboard],
  ["Reportes", "/reportes", "reportes", FileBarChart],
];

const wrap = (index) => (index + photos.length) % photos.length;

function Panorama() {
  const reduced = useReducedMotion();
  const [paused, setPaused] = useState(false);
  const [hover, setHover] = useState(false);
  const [hidden, setHidden] = useState(() => typeof document !== "undefined" && document.hidden);
  const [current, setCurrent] = useState(0);
  const [target, setTarget] = useState(0);
  const [incoming, setIncoming] = useState(null);
  const [ready, setReady] = useState(false);
  const frame = useRef(null);
  const touch = useRef(null);
  const playing = !paused && !reduced && !hover && !hidden;
  const move = (direction) => setTarget((index) => wrap(index + direction));

  useEffect(() => {
    const visibility = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", visibility);
    return () => document.removeEventListener("visibilitychange", visibility);
  }, []);

  useEffect(() => {
    if (!playing || !ready || incoming !== null || current !== target) return;
    const timer = setTimeout(() => setTarget(wrap(current + 1)), 4000);
    return () => clearTimeout(timer);
  }, [current, target, incoming, playing, ready]);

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
    onPointerEnter={(event) => { if (event.pointerType === "mouse") setHover(true); }}
    onPointerLeave={() => setHover(false)}
    onTouchStart={(event) => { touch.current = event.touches.length === 1 ? event.touches[0] : null; }}
    onTouchCancel={() => { touch.current = null; }} onTouchEnd={endSwipe}>
    {[...slides].map((index) => {
      const photo = photos[index];
      const active = index === current;
      const entering = index === incoming;
      return <div key={photo.src} data-slide={index} aria-hidden={!active}
        className={`home-slide${active ? " home-current" : entering ? " home-incoming" : ""}`}>
        <img src={photo.src} alt={photo.alt} draggable="false" decoding="async"
          fetchPriority={active ? "high" : "low"}
          style={{ objectPosition: `50% ${photo.position}%`, animationPlayState: ready && playing ? "running" : "paused" }} />
      </div>;
    })}
    <div aria-live={playing ? "off" : "polite"} aria-atomic="true">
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
    {!reduced && <button type="button" className="home-pause" aria-label={paused ? "Reproducir fotografías" : "Pausar fotografías"}
      onClick={() => setPaused((value) => !value)}>
      {paused ? <Play size={16} aria-hidden="true" /> : <Pause size={16} aria-hidden="true" />}
    </button>}
  </section>;
}

export default function Inicio() {
  return <section className="sigat-home" aria-labelledby="home-title">
    <header className="home-intro">
      <div>
        <h1 id="home-title">Bienvenido a SIGAT</h1>
        <p>Sistema de Gestión y Análisis Territorial de la Región de O’Higgins.</p>
      </div>
      <dl className="home-numbers">
        <div><dt>Comunas</dt><dd>33</dd></div>
        <div><dt>Provincias</dt><dd>3</dd></div>
        <div><dt>Distritos censales <span>· Censo 2024</span></dt><dd>217</dd></div>
      </dl>
    </header>
    <Panorama />
    <nav className="home-shortcuts" aria-label="Accesos directos">
      {shortcuts.map(([label, path, key, Icon]) => <Link key={path} to={savedRoute(path, key)}>
        <span><Icon size={23} strokeWidth={1.8} aria-hidden="true" /></span>{label}
        <ArrowRight size={19} aria-hidden="true" />
      </Link>)}
    </nav>
    <details className="home-credits">
      <summary><Camera size={15} aria-hidden="true" />Créditos fotográficos</summary>
      <p>Fotografías de Wikimedia Commons, redimensionadas y convertidas a WebP. Cada versión conserva la licencia indicada.</p>
      <ul>{photos.map((photo) => <li key={photo.src}>
        <a href={photo.source}>{photo.place}</a> · {photo.author} · <a href={photo.licenseUrl}>{photo.license}</a>
      </li>)}</ul>
    </details>
  </section>;
}
