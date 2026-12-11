import { useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Expand, X } from "lucide-react";
import { VehicleIcon } from "~/components/vehicle-icon";
import { cn } from "~/lib/cn";
import { useT } from "~/lib/i18n";
import type { VehicleCategory } from "~/shared/domain";

// Galerie de la fiche : grande image, flèches, vignettes, glissement au doigt et plein écran (<dialog> natif :
// Échap ferme, le focus reste dans la fenêtre).
export function PhotoGallery({ photos, name, category }: { photos: string[]; name: string; category: VehicleCategory }) {
  const t = useT();
  const [index, setIndex] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const touchX = useRef<number | null>(null);
  const count = photos.length;
  const go = (step: number) => setIndex((current) => (current + step + count) % count);

  if (!count) {
    return <div className="grid aspect-[16/10] place-items-center rounded-[var(--radius-card)] border border-line bg-brand-50 text-brand-200">
      <VehicleIcon category={category} className="size-24" strokeWidth={1.2} /><span className="sr-only">{t.truck.noPhoto}</span>
    </div>;
  }

  const onKey = (event: React.KeyboardEvent) => {
    if (event.key === "ArrowLeft") { event.preventDefault(); go(-1); }
    if (event.key === "ArrowRight") { event.preventDefault(); go(1); }
  };
  const swipe = {
    onTouchStart: (event: React.TouchEvent) => { touchX.current = event.touches[0]?.clientX ?? null; },
    onTouchEnd: (event: React.TouchEvent) => {
      const start = touchX.current;
      const end = event.changedTouches[0]?.clientX;
      touchX.current = null;
      if (start !== null && end !== undefined && Math.abs(end - start) > 40) go(end < start ? 1 : -1);
    },
  };
  const arrows = (large: boolean) => count > 1 && <>
    <button type="button" onClick={() => go(-1)} aria-label={t.market.prevPhoto}
      className={cn("absolute left-2 top-1/2 grid -translate-y-1/2 place-items-center rounded-full bg-white/90 text-ink shadow hover:bg-white", large ? "size-12" : "size-10")}>
      <ChevronLeft className="size-6" aria-hidden="true" />
    </button>
    <button type="button" onClick={() => go(1)} aria-label={t.market.nextPhoto}
      className={cn("absolute right-2 top-1/2 grid -translate-y-1/2 place-items-center rounded-full bg-white/90 text-ink shadow hover:bg-white", large ? "size-12" : "size-10")}>
      <ChevronRight className="size-6" aria-hidden="true" />
    </button>
  </>;

  return <div onKeyDown={onKey}>
    <div className="relative overflow-hidden rounded-[var(--radius-card)] border border-line bg-ink" {...swipe}>
      <button type="button" onClick={() => dialog.current?.showModal()} className="block w-full cursor-zoom-in" aria-label={`${t.market.fullscreen} — ${t.market.photoOf(index + 1, count)}`}>
        <img src={photos[index]} alt={`${name} — ${t.market.photoOf(index + 1, count)}`} width={1200} height={750} className="aspect-[16/10] w-full object-contain" />
      </button>
      {arrows(false)}
      <span className="pointer-events-none absolute bottom-3 left-3 rounded-full bg-ink/75 px-2.5 py-1 text-xs font-semibold text-white" aria-live="polite">{index + 1} / {count}</span>
      <button type="button" onClick={() => dialog.current?.showModal()} aria-label={t.market.fullscreen}
        className="absolute bottom-3 right-3 grid size-10 place-items-center rounded-full bg-white/90 text-ink shadow hover:bg-white"><Expand className="size-5" aria-hidden="true" /></button>
    </div>

    {count > 1 && <div className="scroll-row mt-3 flex gap-2 overflow-x-auto pb-1">
      {photos.map((url, position) => (
        <button key={url} type="button" onClick={() => setIndex(position)} aria-pressed={position === index} aria-label={t.market.photoOf(position + 1, count)}
          className={cn("w-24 shrink-0 overflow-hidden rounded-xl border-2 sm:w-28", position === index ? "border-harvest-400" : "border-transparent opacity-80 hover:opacity-100")}>
          <img src={url} alt="" loading="lazy" width={160} height={100} className="aspect-[16/10] w-full object-cover" />
        </button>
      ))}
    </div>}

    <dialog ref={dialog} onKeyDown={onKey} aria-label={name}
      className="m-0 h-dvh max-h-none w-screen max-w-none bg-ink/95 p-0 text-white backdrop:bg-ink/80">
      <div className="relative grid h-full place-items-center p-4 sm:p-10" {...swipe}
        onClick={(event) => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
        <img src={photos[index]} alt={`${name} — ${t.market.photoOf(index + 1, count)}`} className="max-h-full max-w-full object-contain" />
        {arrows(true)}
        <p className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full bg-black/60 px-3 py-1 text-sm">{t.market.photoOf(index + 1, count)}</p>
        <button type="button" onClick={() => dialog.current?.close()} aria-label={t.common.close} autoFocus
          className="absolute right-4 top-4 grid size-12 place-items-center rounded-full bg-white text-ink shadow"><X className="size-6" aria-hidden="true" /></button>
      </div>
    </dialog>
  </div>;
}
