"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Minus, Plus } from "lucide-react";

type MapItem = { d: string; c: [number, number]; tiny?: 1 | 2 };
type MapData = { viewBox: [number, number]; items: Record<string, MapItem> };

export type MapLegendItem = { color: string; label: string };

/** The data file name for a state's Assembly map, e.g. "Tamil Nadu" -> "tamil-nadu". */
export function stateMapSlug(state: string) {
  return state.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

async function loadMap(kind: "lok-sabha" | "assembly", state?: string): Promise<MapData> {
  if (kind === "lok-sabha") return (await import("@/data/maps/india-constituencies.json")).default as unknown as MapData;
  return (await import(`@/data/maps/assembly/${stateMapSlug(state ?? "")}.json`)).default as MapData;
}

const ZOOM_STEPS = [1, 1.5, 2, 3, 4];

/**
 * Constituency map for the Lok Sabha (all of India) or one state's Assembly.
 * The page decides each seat's colour and hover text; this component only draws.
 *
 * `zoomable` adds + / − buttons (the map fits its box at 100% and scrolls when zoomed in),
 * `fillHeight` makes the card stretch to its parent, `onSelect` makes seats clickable and
 * `overlay` draws a panel over the whole card.
 */
export function ElectionMap({
  kind,
  state,
  fill,
  label,
  legend,
  title,
  subtitle,
  toolbar,
  zoomable = false,
  fillHeight = false,
  onSelect,
  overlay,
  footer,
  belowHeader,
  tall = false,
  bare = false,
}: {
  kind: "lok-sabha" | "assembly";
  state?: string;
  fill: (id: string) => string;
  label: (id: string) => string;
  legend?: MapLegendItem[];
  title: string;
  subtitle?: string;
  toolbar?: ReactNode;
  zoomable?: boolean;
  fillHeight?: boolean;
  onSelect?: (id: string) => void;
  overlay?: ReactNode;
  footer?: ReactNode;
  /** A row drawn between the header and the map (e.g. state chips). */
  belowHeader?: ReactNode;
  /** Tablet only: a taller map box (used on the voting and counting pages). */
  tall?: boolean;
  /** Just the map and its hover text: no card, title, legend or footer, so a page can place it inside its own panel. */
  bare?: boolean;
}) {
  const [data, setData] = useState<MapData | null>(null);
  const [failed, setFailed] = useState(false);
  const [hover, setHover] = useState<{ id: string; x: number; y: number } | null>(null);
  const [zoomIndex, setZoomIndex] = useState(0);
  // Touch screens have no hover: the first tap on a seat opens a details bar under the map,
  // a second tap on the same seat selects it (when the page allows selecting).
  const [tapped, setTapped] = useState<string | null>(null);
  const lastPointer = useRef<string>("mouse");
  const pinch = useRef<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  // Tablet: state maps sit in a fixed 1000x676 frame with a lot of empty space, so the frame is
  // cropped to the shapes that are really drawn and the map fills its card.
  const shapes = useRef<SVGGElement>(null);
  const [crop, setCrop] = useState<[number, number, number, number] | null>(null);
  const zoom = ZOOM_STEPS[zoomIndex];

  useEffect(() => {
    let live = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- resets before loading a different map
    setData(null);
    setFailed(false);
    loadMap(kind, state)
      .then((d) => live && setData(d))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [kind, state]);

  function pinchDistance(e: React.TouchEvent) {
    return Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
  }
  function onPinch(e: React.TouchEvent) {
    if (e.touches.length !== 2) return;
    const d = pinchDistance(e);
    if (pinch.current === null) {
      pinch.current = d;
      return;
    }
    if (d > pinch.current * 1.25) {
      setZoomIndex((i) => Math.min(ZOOM_STEPS.length - 1, i + 1));
      pinch.current = d;
    } else if (d < pinch.current * 0.8) {
      setZoomIndex((i) => Math.max(0, i - 1));
      pinch.current = d;
    }
  }
  const tabletTouch = () => lastPointer.current === "touch" && document.documentElement.dataset.device === "tablet";
  function tap(id: string) {
    if (!tabletTouch()) {
      onSelect?.(id);
      return;
    }
    if (tapped === id) {
      setTapped(null);
      onSelect?.(id);
    } else {
      setTapped(id);
    }
  }

  function move(e: React.MouseEvent, id: string) {
    if (tabletTouch()) return;
    const r = box.current?.getBoundingClientRect();
    if (r) setHover({ id, x: e.clientX - r.left, y: e.clientY - r.top });
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- measures the drawn shapes once the map has loaded
    setCrop(null);
    if (!data || document.documentElement.dataset.device !== "tablet" || !shapes.current) return;
    const b = shapes.current.getBBox();
    if (b.width <= 0 || b.height <= 0) return;
    if ((b.width * b.height) / (data.viewBox[0] * data.viewBox[1]) > 0.7) return;
    const pad = Math.max(b.width, b.height) * 0.04;
    setCrop([b.x - pad, b.y - pad, b.width + pad * 2, b.height + pad * 2]);
  }, [data]);

  const svg = data ? (
    <svg
      viewBox={crop ? crop.join(" ") : `0 0 ${data.viewBox[0]} ${data.viewBox[1]}`}
      role="img"
      aria-label={title}
      className={bare ? "mx-auto block h-full max-h-[640px] w-auto max-w-full" : zoomable ? "block h-full w-full" : tall ? "mx-auto block h-auto max-h-[620px] w-full tablet:h-full tablet:max-h-none tablet:min-h-0 tablet:flex-1" : "mx-auto block h-auto max-h-[620px] w-full tablet:max-h-[calc(100svh-16rem)]"}
    >
      <g ref={shapes}>
      {Object.entries(data.items).map(([id, it]) => (
        <g key={id} onPointerDown={(e) => { lastPointer.current = e.pointerType; }} onMouseMove={(e) => move(e, id)} onMouseEnter={(e) => move(e, id)} onClick={() => tap(id)} className={onSelect ? "cursor-pointer" : undefined}>
          {it.tiny === 2 ? (
            // An island group (Lakshadweep): every island is drawn and coloured, thickened so each one can be seen and tapped.
            <>
              <path d={it.d} fill="none" stroke="var(--map-stroke)" strokeWidth={3.4} strokeLinejoin="round" />
              <path d={it.d} fill={fill(id)} stroke={fill(id)} strokeWidth={2.2} strokeLinejoin="round" style={{ transition: "fill 0.4s, stroke 0.4s" }} />
              <path d={it.d} fill="none" stroke="transparent" strokeWidth={12} strokeLinejoin="round" pointerEvents="stroke" />
            </>
          ) : (
            <path d={it.d} fill={fill(id)} stroke="var(--map-stroke)" strokeWidth={0.6} strokeLinejoin="round" style={{ strokeWidth: "var(--map-stroke-width)", transition: "fill 0.4s" }} />
          )}
          {it.tiny === 1 ? <circle cx={it.c[0]} cy={it.c[1]} r={5} fill={fill(id)} stroke="var(--map-stroke)" strokeWidth={0.8} /> : null}
          {it.tiny === 1 ? <circle cx={it.c[0]} cy={it.c[1]} r={10} fill="transparent" className="hidden tablet:inline" /> : null}
        </g>
      ))}
      </g>
    </svg>
  ) : null;

  return (
    <div className={`relative ${bare ? "flex h-full min-h-0 flex-col" : "rounded-xl border border-border bg-card p-4"} ${fillHeight ? "flex h-full min-h-[640px] flex-col overflow-hidden tablet:min-h-[540px]" : tall ? "tablet:flex tablet:min-h-[760px] tablet:flex-col" : ""}`}>
      {bare ? null : <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-heading text-base font-semibold">{title}</h2>
          {subtitle ? <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p> : null}
        </div>
        {toolbar}
      </div>}
      {belowHeader ? <div className="mt-3">{belowHeader}</div> : null}
      <div ref={box} className={`relative ${bare ? "min-h-0 flex-1" : "mt-3"} ${fillHeight ? "flex min-h-0 flex-1 flex-col" : tall ? "tablet:flex tablet:min-h-0 tablet:flex-1 tablet:flex-col" : ""}`} onMouseLeave={() => setHover(null)}>
        {failed ? (
          <p className="grid min-h-[260px] place-items-center text-center text-sm text-muted-foreground">
            The map for {state ?? "this election"} has not been added yet.
          </p>
        ) : !data ? (
          <p className="grid min-h-[260px] place-items-center text-sm text-muted-foreground">Loading map…</p>
        ) : zoomable ? (
          <>
            <div className="relative min-h-[420px] flex-1 overflow-auto rounded-lg border border-border bg-muted/30 tablet:min-h-[400px]" style={{ touchAction: "pan-x pan-y" }} onTouchStart={(e) => { pinch.current = e.touches.length === 2 ? pinchDistance(e) : null; }} onTouchMove={onPinch} onTouchEnd={() => { pinch.current = null; }}>
              <div className="absolute left-0 top-0" style={{ width: `${zoom * 100}%`, height: `${zoom * 100}%` }}>
                {svg}
              </div>
            </div>
            <div className="absolute right-3 top-3 z-[2] flex flex-col items-end gap-2">
              <div className="flex flex-col overflow-hidden rounded-xl border border-border bg-background shadow-md">
                <button type="button" aria-label="Zoom in" disabled={zoomIndex >= ZOOM_STEPS.length - 1} onClick={() => setZoomIndex((i) => Math.min(ZOOM_STEPS.length - 1, i + 1))} className="grid size-11 place-items-center hover:bg-muted disabled:opacity-35">
                  <Plus className="size-[18px]" />
                </button>
                <span className="border-y border-border py-1 text-center text-xs font-semibold text-muted-foreground">{Math.round(zoom * 100)}%</span>
                <button type="button" aria-label="Zoom out" disabled={zoomIndex <= 0} onClick={() => setZoomIndex((i) => Math.max(0, i - 1))} className="grid size-11 place-items-center hover:bg-muted disabled:opacity-35">
                  <Minus className="size-[18px]" />
                </button>
              </div>
              <button type="button" onClick={() => setZoomIndex(0)} className="rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold hover:bg-muted tablet:min-h-11 tablet:px-4">
                Reset view
              </button>
            </div>
          </>
        ) : (
          svg
        )}
        {hover ? (
          <div
            className="pointer-events-none absolute z-10 max-w-[260px] rounded-md border border-border bg-card px-2.5 py-1.5 text-xs text-foreground shadow-md"
            style={{ left: Math.min(hover.x + 12, (box.current?.clientWidth ?? 300) - 220), top: hover.y + 12 }}
          >
            {label(hover.id)}
          </div>
        ) : null}
      </div>
      {tapped ? (
        <div className="mt-3 hidden shrink-0 items-center gap-3 rounded-xl border-2 border-brand bg-card px-3 py-2 text-sm tablet:flex" role="status">
          <p className="min-w-0 flex-1 whitespace-pre-line text-xs">{label(tapped)}</p>
          {onSelect ? (
            <button type="button" onClick={() => { const id = tapped; setTapped(null); onSelect(id); }} className="min-h-11 rounded-xl bg-brand px-4 text-sm font-semibold text-brand-foreground">
              Open
            </button>
          ) : null}
          <button type="button" aria-label="Close details" onClick={() => setTapped(null)} className="grid size-11 place-items-center rounded-xl border border-border">✕</button>
        </div>
      ) : null}
      {!bare && legend?.length ? (
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
          {legend.map((l) => (
            <li key={l.label} className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm" style={{ background: l.color }} /> {l.label}
            </li>
          ))}
        </ul>
      ) : null}
      {bare ? null : footer}
      {overlay}
    </div>
  );
}
