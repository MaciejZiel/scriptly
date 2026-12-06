import { RefObject, useEffect, useRef } from "react";

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select, [tabindex]:not([tabindex="-1"])';

/**
 * Turns a portalled element into a modal layer: everything else in <body> becomes inert (so Tab
 * and screen readers stay inside), focus moves in, Escape closes, focus goes back on close.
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
    const first = layer.querySelector<HTMLElement>(FOCUSABLE);
    (first ?? layer).focus();

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab" || !layer) return;
      const focusable = Array.from(layer.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (focusable.length === 0) return;
      const firstEl = focusable[0];
      const lastEl = focusable[focusable.length - 1];
      if (!event.shiftKey && document.activeElement === lastEl) {
        event.preventDefault();
        firstEl.focus();
      } else if (event.shiftKey && (document.activeElement === firstEl || document.activeElement === layer)) {
        event.preventDefault();
        lastEl.focus();
      }
    }

    layer.addEventListener("keydown", onKeyDown);
    return () => {
      layer.removeEventListener("keydown", onKeyDown);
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
