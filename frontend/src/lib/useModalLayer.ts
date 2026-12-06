import { RefObject, useEffect, useRef } from "react";

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select, [tabindex]';

/** What Tab can reach: roving controls with tabIndex -1 (inactive tabs, list rows) don't count. */
function tabbable(layer: HTMLElement) {
  return Array.from(layer.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((element) => element.tabIndex >= 0);
}

// Open layers, newest last. Keys go to the newest one only.
const openLayers: HTMLElement[] = [];

/**
 * Turns a portalled element into a modal layer: everything else in <body> becomes inert (so Tab
 * and screen readers stay inside), focus moves in, Escape closes, focus goes back on close.
 * Keys are read on the document, so Escape works even after a click left focus on <body>.
 * Layers stack: a dialog opened from a sheet makes the sheet inert until it closes.
 */
export function useModalLayer(ref: RefObject<HTMLElement | null>, open: boolean, onClose: () => void) {
  // Parents pass inline callbacks; keep the latest without re-running the effect.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const layer = ref.current;
    if (!open || !layer) return;

    const top = topLevelAncestor(layer);
    const madeInert = Array.from(document.body.children).filter(
      // Toasts stay live so "Copied" is still announced while a sheet is open.
      (element) => element !== top && !element.hasAttribute("inert") && !element.hasAttribute("data-stays-live"),
    );
    madeInert.forEach((element) => element.setAttribute("inert", ""));

    const previous = document.activeElement as HTMLElement | null;
    const first = tabbable(layer)[0];
    if (first) first.focus();
    openLayers.push(layer);

    function onKeyDown(event: KeyboardEvent) {
      if (!layer || openLayers[openLayers.length - 1] !== layer) return;
      if (event.key === "Escape") {
        event.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = tabbable(layer);
      if (focusable.length === 0) return;
      const firstEl = focusable[0];
      const lastEl = focusable[focusable.length - 1];
      const inside = layer.contains(document.activeElement);
      if (!inside) {
        event.preventDefault();
        (event.shiftKey ? lastEl : firstEl).focus();
      } else if (!event.shiftKey && document.activeElement === lastEl) {
        event.preventDefault();
        firstEl.focus();
      } else if (event.shiftKey && document.activeElement === firstEl) {
        event.preventDefault();
        lastEl.focus();
      }
    }

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      openLayers.splice(openLayers.indexOf(layer), 1);
      madeInert.forEach((element) => element.removeAttribute("inert"));
      previous?.focus();
    };
  }, [open, ref]);
}

function topLevelAncestor(element: HTMLElement) {
  let node: HTMLElement = element;
  while (node.parentElement && node.parentElement !== document.body) node = node.parentElement;
  return node;
}
