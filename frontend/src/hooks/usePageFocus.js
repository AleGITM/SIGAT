import { useEffect, useRef } from "react";
import { useLocation, useNavigationType } from "react-router-dom";

export default function usePageFocus() {
  const { key, pathname } = useLocation();
  const navigationType = useNavigationType();
  const mainRef = useRef(null);
  const previousPath = useRef(pathname);
  const origin = useRef(null);

  function rememberLink(event) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest("a[data-restore-focus]");
    if (link?.id) origin.current = { key, id: link.id, scroll: window.scrollY };
  }

  useEffect(() => {
    if (previousPath.current === pathname) return;
    previousPath.current = pathname;
    const main = mainRef.current;
    main?.focus({ preventScroll: true });
    const entry = origin.current;
    if (navigationType !== "POP" || entry?.key !== key || !main) return;

    const restore = () => {
      const link = document.getElementById(entry.id);
      if (!link || !main.contains(link)) return false;
      if (document.activeElement === main || document.activeElement === document.body) {
        link.focus({ preventScroll: true });
        window.scrollTo(0, entry.scroll);
      }
      return true;
    };
    if (restore()) return;
    const observer = new MutationObserver(() => { if (restore()) observer.disconnect(); });
    observer.observe(main, { childList: true, subtree: true });
    const timeout = setTimeout(() => observer.disconnect(), 4000);
    return () => { observer.disconnect(); clearTimeout(timeout); };
  }, [key, pathname, navigationType]);

  return { mainRef, rememberLink };
}
