"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { FloorTestRecord, FloorVote } from "@/engine/lok-sabha-negotiation-engine";
import { partyColor } from "@/lib/party-style";

const VIEW_W = 640;
const VIEW_H = 330;
const VOTE_COLOR: Record<FloorVote, string> = { FOR: "#16a34a", AGAINST: "#dc2626", ABSTAIN: "#9ca3af" };
const VOTE_WORD: Record<FloorVote, string> = { FOR: "Aye", AGAINST: "No", ABSTAIN: "Abstain" };
const BLOC_MS = 4500;
const HOLD_MS = 1800;

type Dot = { x: number; y: number };

/** Dots on concentric half-rings, ordered left to right so each party sits in one block. */
function layoutDots(total: number): Dot[] {
  const rings = total < 40 ? 3 : 5;
  const radii = Array.from({ length: rings }, (_, i) => 150 + i * (140 / (rings - 1)));
  const sum = radii.reduce((a, b) => a + b, 0);
  const counts = radii.map((r) => Math.max(2, Math.round((total * r) / sum)));
  counts[counts.length - 1] += total - counts.reduce((a, b) => a + b, 0);
  const cx = VIEW_W / 2;
  const cy = VIEW_H - 20;
  const dots: { a: number; r: number; x: number; y: number }[] = [];
  radii.forEach((r, ri) => {
    const n = Math.max(2, counts[ri]);
    for (let i = 0; i < n; i++) {
      const a = Math.PI - (Math.PI * i) / (n - 1);
      dots.push({ a, r, x: cx + r * Math.cos(a), y: cy - r * Math.sin(a) });
    }
  });
  dots.sort((p, q) => q.a - p.a || p.r - q.r);
  return dots.slice(0, total);
}

function blip(vote: FloorVote) {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = vote === "FOR" ? 660 : vote === "AGAINST" ? 330 : 440;
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.18);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.2);
    window.setTimeout(() => void ctx.close(), 400);
  } catch {
    /* sound is optional */
  }
}

/**
 * The floor test as an animated 2D vote: one scene per bloc, party by party. Dots stand for seats and are filled with the
 * party colour; the ring shows the vote. `children` is the plain-text tally, kept under "Show table instead".
 */
export function FloorTestScene({
  tests,
  partyNames,
  seatsPerDot,
  allianceShort,
  children,
}: {
  tests: FloorTestRecord[];
  partyNames: Record<string, string>;
  seatsPerDot: number;
  allianceShort: (name: string) => string;
  children?: ReactNode;
}) {
  const [index, setIndex] = useState(0);
  const [step, setStep] = useState(0);
  const [finished, setFinished] = useState(false);
  const [sound, setSound] = useState(false);
  const [table, setTable] = useState(false);
  const [reduced, setReduced] = useState(false);
  const soundRef = useRef(sound);
  soundRef.current = sound;

  const test = tests[Math.min(index, tests.length - 1)];
  const order = useMemo(() => [...(test.supporters ?? [{ partyId: test.blocId, seats: test.blocSeats, vote: "FOR" as FloorVote }]), ...test.votes].sort((a, b) => b.seats - a.seats || a.partyId.localeCompare(b.partyId)), [test]);
  const layout = useMemo(() => {
    const sized = order.map((v) => ({ ...v, dots: Math.max(1, Math.round(v.seats / seatsPerDot)) }));
    const total = sized.reduce((a, v) => a + v.dots, 0);
    const dots = layoutDots(total);
    let k = 0;
    return {
      dots,
      groups: sized.map((v) => {
        const own = dots.slice(k, k + v.dots);
        k += v.dots;
        const cx = own.reduce((a, d) => a + d.x, 0) / own.length;
        const cy = own.reduce((a, d) => a + d.y, 0) / own.length;
        return { ...v, own, cx, cy };
      }),
      total,
    };
  }, [order, seatsPerDot]);

  const revealed = finished ? layout.groups.length : step;
  const done = revealed >= layout.groups.length;
  const tally = layout.groups.slice(0, revealed).reduce(
    (acc, g) => ({ ...acc, [g.vote]: acc[g.vote] + g.seats }),
    { FOR: 0, AGAINST: 0, ABSTAIN: 0 } as Record<FloorVote, number>,
  );
  const houseSeats = order.reduce((a, v) => a + v.seats, 0) || 1;
  const current = !done && revealed > 0 ? layout.groups[revealed - 1] : null;
  const margin = Math.abs(test.forSeats - test.againstSeats);

  // Reduced motion, or a test already watched: show the final result straight away.
  const seenKey = `floor-test-seen:${tests.map((t) => `${t.blocId}-${t.forSeats}-${t.againstSeats}`).join("|")}`;
  useEffect(() => {
    let seen = false;
    try { seen = window.sessionStorage.getItem(seenKey) === "1"; } catch { /* storage is optional */ }
    const calm = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setReduced(calm);
    if (calm || seen) {
      setIndex(tests.length - 1);
      setFinished(true);
    }
  }, [seenKey, tests.length]);

  // Advance party by party, hold the result, then move to the next bloc.
  useEffect(() => {
    if (reduced) return;
    const lastTest = index >= tests.length - 1;
    if (!done) {
      const wait = step === 0 ? 700 : Math.min(900, Math.max(250, BLOC_MS / Math.max(1, layout.groups.length)));
      const t = window.setTimeout(() => {
        const next = step + 1;
        setStep(next);
        const g = layout.groups[next - 1];
        if (g && soundRef.current) blip(g.vote);
      }, wait);
      return () => window.clearTimeout(t);
    }
    if (lastTest) {
      setFinished(true);
      try { window.sessionStorage.setItem(seenKey, "1"); } catch { /* storage is optional */ }
      return;
    }
    const t = window.setTimeout(() => { setIndex(index + 1); setStep(0); }, HOLD_MS);
    return () => window.clearTimeout(t);
  }, [index, step, done, reduced, tests.length, layout.groups, seenKey]);

  const skipBloc = () => setStep(layout.groups.length);
  const skipAll = () => { setIndex(tests.length - 1); setFinished(true); try { window.sessionStorage.setItem(seenKey, "1"); } catch { /* optional */ } };
  const replay = () => { setIndex(0); setStep(0); setFinished(false); };
  const word = (v: FloorVote) => VOTE_WORD[v];
  const nameOf = (id: string) => (id === test.blocId ? allianceShort(test.blocName) : partyNames[id] ?? id);

  return (
    <div className="mt-3 rounded-2xl border border-border bg-background p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="font-heading text-base font-bold">Floor test {Math.min(index + 1, tests.length)} of {tests.length} · {allianceShort(test.blocName)}</p>
          <p className="text-xs text-muted-foreground">Passes when the Ayes outnumber the Noes · {test.blocSeats} seats in the bloc, {houseSeats} in the House · 1 dot = {seatsPerDot} seat{seatsPerDot === 1 ? "" : "s"}</p>
        </div>
        <div className="flex items-center gap-1.5">
          {finished ? (
            <Button type="button" variant="outline" size="sm" onClick={replay}>Replay</Button>
          ) : (
            <>
              <Button type="button" variant="outline" size="sm" onClick={skipBloc} disabled={done}>Skip bloc</Button>
              <Button type="button" variant="outline" size="sm" onClick={skipAll}>Skip all</Button>
            </>
          )}
          <Button type="button" variant="ghost" size="sm" aria-pressed={sound} aria-label={sound ? "Turn sound off" : "Turn sound on"} title={sound ? "Sound on" : "Sound off"} onClick={() => setSound((s) => !s)}>{sound ? "🔊" : "🔇"}</Button>
        </div>
      </div>

      <div className="mt-3 grid items-center gap-4 min-[640px]:grid-cols-[1.45fr_1fr]">
        <div className="relative">
          <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} role="img" aria-label={`${allianceShort(test.blocName)} floor test: ${tally.FOR} ayes, ${tally.AGAINST} noes, ${tally.ABSTAIN} abstained`} className="block h-auto w-full">
            {layout.groups.map((g, gi) =>
              g.own.map((d, di) => {
                const voted = gi < revealed;
                const color = partyColor(g.partyId);
                return (
                  <circle
                    key={`${g.partyId}-${di}`}
                    cx={d.x}
                    cy={d.y}
                    r={Math.min(10, Math.max(4.5, 7 * Math.sqrt(120 / layout.total)))}
                    fill={voted ? color : "var(--card, #fff)"}
                    stroke={voted ? VOTE_COLOR[g.vote] : color}
                    strokeWidth={voted ? 2.6 : 2}
                    style={{ transition: "fill 0.35s, stroke 0.35s" }}
                  />
                );
              }),
            )}
          </svg>
          {current ? (
            <span
              className="pointer-events-none absolute -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold text-white shadow"
              style={{ left: `${(current.cx / VIEW_W) * 100}%`, top: `${(current.cy / VIEW_H) * 100 - 3}%`, background: VOTE_COLOR[current.vote] }}
            >
              {nameOf(current.partyId)}: “{current.vote === "FOR" ? "Aye!" : current.vote === "AGAINST" ? "No!" : "Abstain"}”
            </span>
          ) : null}
          <p className="pointer-events-none absolute inset-x-0 bottom-0 text-center font-heading text-xs font-semibold text-muted-foreground">Speaker's chair</p>
        </div>

        <div className="min-w-0 space-y-2.5">
          <div className="grid grid-cols-3 gap-2">
            {(["FOR", "AGAINST", "ABSTAIN"] as FloorVote[]).map((v) => (
              <div key={v} className="rounded-xl border-2 bg-card px-2.5 py-1.5" style={{ borderColor: VOTE_COLOR[v] }}>
                <p className="text-xs font-bold" style={{ color: v === "ABSTAIN" ? undefined : VOTE_COLOR[v] }}>{v === "FOR" ? "Ayes" : v === "AGAINST" ? "Noes" : "Abstained"}</p>
                <p className="font-heading text-2xl font-bold tabular-nums">{tally[v]}</p>
              </div>
            ))}
          </div>
          <div className="relative flex h-4 overflow-hidden rounded-full bg-muted" aria-hidden="true">
            {(["FOR", "AGAINST", "ABSTAIN"] as FloorVote[]).map((v) => <div key={v} style={{ width: `${(tally[v] / houseSeats) * 100}%`, background: VOTE_COLOR[v], transition: "width 0.35s" }} />)}
            <div className="absolute inset-y-0 left-1/2 w-0.5 bg-foreground" />
          </div>
          <p className="text-xs text-muted-foreground">Black line: half the house ({Math.ceil(houseSeats / 2)} of {houseSeats} seats)</p>
          <div className="flex flex-wrap gap-1.5 text-xs">
            {layout.groups.map((g, gi) => (
              <span key={g.partyId} className={`inline-flex items-center gap-1.5 rounded-full border border-border px-2 py-0.5 ${gi < revealed ? "bg-card" : "border-dashed opacity-70"}`}>
                <i className="size-2.5 rounded-full" style={{ background: partyColor(g.partyId) }} />
                {nameOf(g.partyId)} · {gi < revealed ? `${word(g.vote)} ${g.seats}` : gi === revealed ? "voting next" : `${g.seats} seats`}
              </span>
            ))}
          </div>
        </div>
      </div>

      <p aria-live="polite" className="sr-only">{current ? `${nameOf(current.partyId)} votes ${word(current.vote)}, ${current.seats} seats.` : ""}</p>
      {done ? (
        <p className={`mt-3 rounded-xl px-3 py-2 text-sm font-semibold ${test.passed ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive"}`}>
          {test.passed ? "Carried" : "Failed"}: {test.forSeats} ayes to {test.againstSeats} noes, {test.abstainSeats} abstained{test.passed ? ` · ${margin} to spare` : ` · ${margin} short`}
        </p>
      ) : null}

      <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
        <span>{finished ? "All floor tests are complete" : "Playing · about 5 seconds per bloc"}</span>
        {children ? <button type="button" aria-expanded={table} onClick={() => setTable((t) => !t)} className="underline underline-offset-2">{table ? "Hide table" : "Show table instead"}</button> : null}
      </div>
      {table ? children : null}
    </div>
  );
}
