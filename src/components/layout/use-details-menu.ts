import { useCallback, useEffect, useRef, useState } from "react";
import type { FocusEvent, KeyboardEvent, MouseEvent, SyntheticEvent } from "react";

// Logique commune des menus déroulants de l'en-tête (<details>/<summary>) : fermeture au clic extérieur, avec Échap,
// quand le focus sort du menu et après le choix d'un élément ; flèches haut/bas, Début/Fin pour parcourir les éléments.
// Les éléments du menu sont les liens et boutons placés après le <summary>.
const ITEMS = ":scope > :not(summary) a[href], :scope > :not(summary) button:not([disabled])";

export function useDetailsMenu() {
  const ref = useRef<HTMLDetailsElement>(null);
  const [open, setOpen] = useState(false);

  const close = useCallback((restoreFocus = false) => {
    const details = ref.current;
    if (!details?.open) return;
    details.open = false;
    if (restoreFocus) details.querySelector("summary")?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) close();
    };
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") close(true);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, close]);

  const items = () => Array.from(ref.current?.querySelectorAll<HTMLElement>(ITEMS) ?? []);

  const onKeyDown = (event: KeyboardEvent<HTMLDetailsElement>) => {
    const details = ref.current;
    if (!details || !["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    if (!details.open) details.open = true;
    const list = items();
    if (list.length === 0) return;
    const current = list.indexOf(document.activeElement as HTMLElement);
    const last = list.length - 1;
    const next = event.key === "Home" ? 0
      : event.key === "End" ? last
      : event.key === "ArrowDown" ? (current < 0 || current === last ? 0 : current + 1)
      : (current <= 0 ? last : current - 1);
    list[next]!.focus();
  };

  return {
    open,
    close,
    detailsProps: {
      ref,
      onToggle: (event: SyntheticEvent<HTMLDetailsElement>) => setOpen(event.currentTarget.open),
      onKeyDown,
      // Le focus quitte le menu (Tab après le dernier élément, Maj+Tab avant le bouton) : on le referme.
      onBlur: (event: FocusEvent<HTMLDetailsElement>) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget as Node)) close();
      },
      // Un élément choisi (lien ou bouton du menu) referme le menu.
      onClick: (event: MouseEvent<HTMLDetailsElement>) => {
        const target = event.target as HTMLElement;
        if (!target.closest("summary") && target.closest("a[href], button")) close();
      },
    },
    summaryProps: { "aria-expanded": open, "aria-haspopup": "menu" as const },
  };
}
