import { ChevronDown, X } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { matchingTerritories } from "../../services/territorialOptions";
import "./TerritorialSelect.css";

function positionList(input, popup) {
  const rect = input.getBoundingClientRect();
  const viewport = window.visualViewport;
  const leftEdge = viewport?.offsetLeft ?? 0;
  const topEdge = viewport?.offsetTop ?? 0;
  const width = viewport?.width ?? window.innerWidth;
  const bottomEdge = topEdge + (viewport?.height ?? window.innerHeight);
  const listWidth = Math.min(Math.max(rect.width, 210), width - 16);
  const below = bottomEdge - rect.bottom - 8;
  const above = rect.top - topEdge - 8;
  const up = below < 190 && above > below;
  Object.assign(popup.style, {
    left: `${Math.min(Math.max(rect.left, leftEdge + 8), leftEdge + width - listWidth - 8)}px`,
    width: `${listWidth}px`,
    top: up ? "auto" : `${rect.bottom + 4}px`,
    bottom: up ? `${window.innerHeight - rect.top + 4}px` : "auto",
    maxHeight: `${Math.max(56, Math.min(270, up ? above : below))}px`,
  });
}

export default function TerritorialSelect({
  label, options, value = "", onChange, emptyLabel = "Selecciona una opción", name, required = false,
  clearable = true, disabled = false, inputRef, description, invalid = false,
}) {
  const id = useId();
  const localInput = useRef(null);
  const listRef = useRef(null);
  const root = useRef(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeValue, setActiveValue] = useState(null);
  const expanded = open && !disabled;
  const selected = options.find((item) => item.value === value);
  const matches = matchingTerritories(options, query);
  const activeIndex = matches.findIndex((item) => item.value === activeValue);
  const optionId = (index) => `${id}-option-${index}`;

  useLayoutEffect(() => {
    const input = localInput.current;
    input.setCustomValidity(required && !selected ? "Selecciona una opción del listado." : "");
  }, [required, selected]);

  useLayoutEffect(() => {
    if (!expanded) return;
    const popup = listRef.current;
    if (typeof popup.showPopover === "function") popup.showPopover();
    const place = () => positionList(localInput.current, popup);
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    window.visualViewport?.addEventListener("resize", place);
    window.visualViewport?.addEventListener("scroll", place);
    return () => {
      if (typeof popup.hidePopover === "function") popup.hidePopover();
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      window.visualViewport?.removeEventListener("resize", place);
      window.visualViewport?.removeEventListener("scroll", place);
    };
  }, [expanded]);

  useEffect(() => {
    if (!expanded || activeIndex < 0) return;
    listRef.current.querySelectorAll('[role="option"]')[activeIndex]?.scrollIntoView({ block: "nearest" });
  }, [expanded, activeIndex]);

  useEffect(() => {
    if (!expanded) return;
    const dismiss = (event) => {
      if (!root.current.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", dismiss, true);
    return () => document.removeEventListener("pointerdown", dismiss, true);
  }, [expanded]);

  function start(active = selected?.value) {
    setQuery("");
    setActiveValue(active);
    setOpen(true);
  }

  function commit(option) {
    onChange(option?.value ?? "");
    setOpen(false);
  }

  function keys(event) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      if (!expanded) {
        start(selected?.value ?? (step > 0 ? options[0]?.value : options.at(-1)?.value));
        return;
      }
      const next = activeIndex < 0 && step < 0 ? matches.length - 1 : activeIndex + step;
      setActiveValue(matches[Math.max(0, Math.min(matches.length - 1, next))]?.value);
    } else if (expanded && event.key === "Enter") {
      event.preventDefault();
      const choice = matches[activeIndex] ?? matches[0];
      if (choice) commit(choice);
    } else if (expanded && event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    }
  }

  const clearingQuery = expanded && Boolean(query);
  return <div className="territorial-select" ref={root} onBlur={(event) => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }}>
    <div className="territorial-select-control">
      <label htmlFor={id}>{label}{required && " *"}
        <input id={id} type="text" role="combobox" ref={(element) => {
          localInput.current = element;
          if (inputRef) inputRef.current = element;
        }} className="territorial-select-input" disabled={disabled} autoComplete="off" spellCheck={false}
          aria-autocomplete="list" aria-expanded={expanded} aria-controls={`${id}-options`}
          aria-activedescendant={expanded && activeIndex >= 0 ? optionId(activeIndex) : undefined}
          aria-required={required || undefined} aria-invalid={invalid || undefined}
          aria-describedby={description ? `${id}-description` : undefined}
          value={expanded ? query : selected ? [selected.label, selected.code].filter(Boolean).join(" · ") : ""}
          placeholder={expanded ? "Buscar por nombre o código" : emptyLabel}
          onFocus={(event) => event.currentTarget.select()} onClick={() => { if (!expanded) start(); }}
          onKeyDown={keys} onChange={(event) => {
            const text = event.target.value;
            setQuery(text);
            setActiveValue(matchingTerritories(options, text)[0]?.value);
            setOpen(true);
          }} />
      </label>
      <div className="territorial-select-actions">
        {!disabled && (clearingQuery || (clearable && selected)) &&
          <button type="button" aria-label={clearingQuery ? "Limpiar búsqueda" : `Quitar selección de ${label}`}
            onMouseDown={(event) => event.preventDefault()} onClick={() => {
              if (clearingQuery) start();
              else commit(null);
              localInput.current.focus();
            }}><X size={15} aria-hidden="true" /></button>}
        <button type="button" disabled={disabled} aria-label={`${expanded ? "Cerrar" : "Abrir"} opciones de ${label}`}
          onMouseDown={(event) => event.preventDefault()} onClick={() => {
            localInput.current.focus();
            if (expanded) setOpen(false);
            else start();
          }}><ChevronDown size={17} aria-hidden="true" /></button>
      </div>
    </div>
    {name && <input type="hidden" name={name} value={value} disabled={disabled} />}
    {description && <small id={`${id}-description`} className={invalid ? "ws-error" : "ws-note"}>{description}</small>}
    <div className="territorial-select-popover" ref={listRef} popover="manual" hidden={!expanded}>
      <ul id={`${id}-options`} role="listbox" aria-label={label}>
        {matches.map((option, index) => <li key={option.value} id={optionId(index)} role="option"
          aria-selected={option.value === value} data-active={activeIndex === index}
          onMouseDown={(event) => event.preventDefault()} onClick={() => commit(option)}>
          <span>{option.label}</span>{option.code && <small>{option.code}</small>}
        </li>)}
      </ul>
      {expanded && !matches.length && <p role="status">Sin coincidencias.</p>}
    </div>
  </div>;
}
