"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { FloorTestRecord, FloorVote } from "@/engine/lok-sabha-negotiation-engine";
import { partyColor } from "@/lib/party-style";

const VIEW_W = 640;
const VIEW_H = 330;
const VOTE_COLOR: Record<FloorVote, string> = { FOR: "#16a34a", AGAINST: "#dc2626", ABSTAIN: "#9ca3af" };
const VOTE_WORD: Record<FloorVote, string> = { FOR: "Aye", AGAINST: "No", ABSTAIN: "Abstain" };
const KIND_MS = 1100;
const HOLD_MS = 1800;

type Dot = { x: number; y: number };

/** One dot per MP on concentric half-rings, ordered left to right so each party sits in one block. */
function layoutDots(total: number): { dots: Dot[]; r: number } {
  const inner = 95;
  const outer = 295;
  const perDot = Math.sqrt((Math.PI * (outer * outer - inner * inner)) / 2 / Math.max(1, total));
  const rings = Math.max(2, Math.round((outer - inner) / perDot) + 1);
  const radii = Array.from({ length: rings }, (_, i) => inner + (i * (outer - inner)) / (rings - 1));
  const sum = radii.reduce((a, b) => a + b, 0);
  const counts = radii.map((rad) => Math.max(2, Math.round((total * rad) / sum)));
  counts[counts.length - 1] += total - counts.reduce((a, b) => a + b, 0);
  const cx = VIEW_W / 2;
  const cy = VIEW_H - 20;
  const dots: { a: number; r: number; x: number; y: number }[] = [];
  radii.forEach((rad, ri) => {
    const n = Math.max(2, counts[ri]);
    for (let i = 0; i < n; i++) {
      const a = Math.PI - (Math.PI * i) / (n - 1);
      dots.push({ a, r: rad, x: cx + rad * Math.cos(a), y: cy - rad * Math.sin(a) });
    }
  });
  dots.sort((p, q) => q.a - p.a || p.r - q.r);
  return { dots: dots.slice(0, total), r: Math.min(9, Math.max(2.4, perDot * 0.36)) };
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
  allianceShort,
  children,
}: {
  tests: FloorTestRecord[];
  partyNames: Record<string, string>;
  allianceShort: (name: string) => string;
  children?: ReactNode;
}) {
  const [index, setIndex] = useState(0);
  const [cursor, setCursor] = useState(0);
  const [finished, setFinished] = useState(false);
  const [sound, setSound] = useState(false);
  const [table, setTable] = useState(false);
  const [reduced, setReduced] = useState(false);
  const soundRef = useRef(sound);
  soundRef.current = sound;

  const test = tests[Math.min(index, tests.length - 1)];
  const layout = useMemo(() => {
    // Everyone on the floor. Alliances and fronts sit and vote together: the tested bloc first, then the others, largest first.
    const all = [...(test.supporters ?? [{ partyId: test.blocId, seats: test.blocSeats, vote: "FOR" as FloorVote }]), ...test.votes];
    const byId = new Map(all.map((v) => [v.partyId, v]));
    const recorded = test.groups ?? [
      { id: test.blocId, name: test.blocName, partyIds: (test.supporters ?? [{ partyId: test.blocId }]).map((p) => p.partyId) },
      ...test.votes.map((v) => ({ id: v.partyId, name: v.partyId, partyIds: [v.partyId] })),
    ];
    const placed = new Set<string>();
    const blocsRaw = recorded
      .map((g) => {
        const parties = g.partyIds
          .filter((id) => byId.has(id) && !placed.has(id))
          .map((id) => { placed.add(id); return byId.get(id)!; })
          .sort((x, y) => y.seats - x.seats || x.partyId.localeCompare(y.partyId));
        return { id: g.id, name: g.name, parties, seats: parties.reduce((n, p) => n + p.seats, 0) };
      })
      .filter((g) => g.parties.length > 0);
    all.filter((v) => !placed.has(v.partyId)).forEach((v) => blocsRaw.push({ id: v.partyId, name: v.partyId, parties: [v], seats: v.seats }));
    blocsRaw.sort((x, y) => Number(y.id === test.blocId) - Number(x.id === test.blocId) || y.seats - x.seats);

    const flat = blocsRaw.flatMap((g) => g.parties.map((p) => ({ ...p, blocId: g.id })));
    const total = flat.reduce((n, v) => n + Math.max(1, v.seats), 0);
    const { dots, r } = layoutDots(total);
    let k = 0;
    const groups = flat.map((v) => {
      const n = Math.max(1, v.seats);
      const own = dots.slice(k, k + n);
      k += n;
      return { ...v, n, own, cx: own.reduce((a, d) => a + d.x, 0) / own.length, cy: own.reduce((a, d) => a + d.y, 0) / own.length };
    });
    const blocs = blocsRaw.map((g) => ({
      id: g.id,
      name: g.name,
      label: g.id === test.blocId ? allianceShort(test.blocName) : g.parties.length > 1 ? allianceShort(g.name) : partyNames[g.parties[0].partyId] ?? g.parties[0].partyId,
      together: g.parties.length > 1 && g.parties.every((p) => p.vote === g.parties[0].vote),
      members: groups.map((p, i) => (p.blocId === g.id ? i : -1)).filter((i) => i >= 0),
    }));
    // The order of the count: every Aye at once, then every No, then every Abstain. Within a kind, bloc by bloc.
    const sequence: { gi: number; di: number; vote: FloorVote; blocId: string }[] = [];
    const kindStart: Record<FloorVote, number> = { FOR: -1, AGAINST: -1, ABSTAIN: -1 };
    (["FOR", "AGAINST", "ABSTAIN"] as FloorVote[]).forEach((vote) => {
      kindStart[vote] = sequence.length;
      groups.forEach((g, gi) => { if (g.vote === vote) for (let di = 0; di < g.n; di++) sequence.push({ gi, di, vote, blocId: g.blocId }); });
    });
    return { groups, blocs, sequence, kindStart, total, r };
  }, [test, partyNames, allianceShort]);

  const total = layout.total;
  const spoken = finished ? total : Math.min(cursor, total);
  const done = spoken >= total;
  const tally = { FOR: 0, AGAINST: 0, ABSTAIN: 0 } as Record<FloorVote, number>;
  for (let i = 0; i < spoken; i++) tally[layout.sequence[i].vote] += 1;
  // A kind lights up all at once, the moment its count starts; the counter then climbs.
  const lit = (v: FloorVote) => spoken > layout.kindStart[v] && layout.sequence.some((m) => m.vote === v);
  const votedIn = layout.groups.map((g) => (lit(g.vote) ? g.n : 0));
  const houseSeats = total;
  const current = !done && spoken > 0 ? { vote: layout.sequence[spoken - 1].vote } : null;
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

  // Ayes, then Noes, then Abstained: each kind lights up at once and its counter climbs. Then the result is held.
  useEffect(() => {
    if (reduced || finished) return;
    const lastTest = index >= tests.length - 1;
    if (cursor < total) {
      const here = layout.sequence[cursor].vote;
      const size = layout.sequence.filter((m) => m.vote === here).length;
      const step = Math.max(1, Math.ceil((size * 40) / KIND_MS));
      const newKind = cursor === 0 || layout.sequence[cursor - 1].vote !== here;
      const t = window.setTimeout(() => {
        const end = layout.kindStart[here] + size;
        const next = Math.min(end, newKind ? cursor + 1 : cursor + step);
        setCursor(next);
        if (newKind && soundRef.current) blip(here);
      }, cursor === 0 ? 700 : newKind ? 450 : 40);
      return () => window.clearTimeout(t);
    }
    if (lastTest) {
      setFinished(true);
      try { window.sessionStorage.setItem(seenKey, "1"); } catch { /* storage is optional */ }
      return;
    }
    const t = window.setTimeout(() => { setIndex(index + 1); setCursor(0); }, HOLD_MS);
    return () => window.clearTimeout(t);
  }, [index, cursor, total, finished, reduced, tests.length, layout.sequence, layout.kindStart, seenKey]);

  const skipBloc = () => setCursor(total);
  const skipAll = () => { setIndex(tests.length - 1); setFinished(true); try { window.sessionStorage.setItem(seenKey, "1"); } catch { /* optional */ } };
  const replay = () => { setIndex(0); setCursor(0); setFinished(false); };
  const word = (v: FloorVote) => VOTE_WORD[v];
  const nameOf = (id: string) => (id === test.blocId ? allianceShort(test.blocName) : partyNames[id] ?? id);

  return (
    <div className="mt-3 rounded-2xl border border-border bg-background p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="font-heading text-base font-bold">Floor test {Math.min(index + 1, tests.length)} of {tests.length} · {allianceShort(test.blocName)}</p>
          <p className="text-xs text-muted-foreground">Passes when the Ayes outnumber the Noes · {test.blocSeats} seats in the bloc, {houseSeats} in the House · 1 dot = 1 MP</p>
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
                const voted = lit(g.vote);
                const color = partyColor(g.partyId);
                const mine = test.playerFront?.partyIds.includes(g.partyId);
                return (
                  <g key={`${g.partyId}-${di}`}>
                    {mine ? (
                      <circle cx={d.x} cy={d.y} r={layout.r * 1.55} fill="none" stroke="#f97316" strokeWidth={Math.max(0.8, layout.r * 0.22)} strokeDasharray={`${layout.r * 0.7} ${layout.r * 0.5}`} />
                    ) : null}
                  <circle
                    cx={d.x}
                    cy={d.y}
                    r={layout.r}
                    fill={voted ? color : "var(--card, #fff)"}
                    stroke={voted ? VOTE_COLOR[g.vote] : color}
                    strokeWidth={voted ? Math.max(1.2, layout.r * 0.32) : Math.max(1, layout.r * 0.26)}
                  />
                  </g>
                );
              }),
            )}
          </svg>
          {current ? (
            <span
              className="pointer-events-none absolute left-1/2 top-[6%] -translate-x-1/2 whitespace-nowrap rounded-full px-3 py-1 text-sm font-bold text-white shadow"
              style={{ background: VOTE_COLOR[current.vote] }}
            >
              {current.vote === "FOR" ? "Ayes!" : current.vote === "AGAINST" ? "Noes!" : "Abstaining"}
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
            {layout.blocs.map((bloc) => (
              <span key={bloc.id} className="contents">
                {bloc.members.length > 1 ? <span className="basis-full pt-1 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">{bloc.label}</span> : null}
                {bloc.members.map((gi) => {
                  const g = layout.groups[gi];
                  return (
                    <span key={g.partyId} className={`inline-flex items-center gap-1.5 rounded-full border border-border px-2 py-0.5 ${votedIn[gi] > 0 ? "bg-card" : "border-dashed opacity-70"}`}>
                      <i className="size-2.5 rounded-full" style={{ background: partyColor(g.partyId) }} />
                      {nameOf(g.partyId)} · {votedIn[gi] >= g.n ? `${word(g.vote)} ${g.n}` : votedIn[gi] > 0 ? `${word(g.vote)} ${votedIn[gi]}/${g.n}` : `${g.n} seats`}
                    </span>
                  );
                })}
              </span>
            ))}
          </div>
        </div>
      </div>

      <p aria-live="polite" className="sr-only">{current ? (current.vote === "FOR" ? "Ayes" : current.vote === "AGAINST" ? "Noes" : "Abstaining") : ""}</p>
      {done ? (
        <p className={`mt-3 rounded-xl px-3 py-2 text-sm font-semibold ${test.passed ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive"}`}>
          {test.passed ? "Carried" : "Failed"}: {test.forSeats} ayes to {test.againstSeats} noes, {test.abstainSeats} abstained{test.passed ? ` · ${margin} to spare` : ` · ${margin} short`}
          {test.playerFront ? ` · Your front (${allianceShort(test.playerFront.name)}) voted ${test.playerFront.vote === "FOR" ? "Aye" : test.playerFront.vote === "AGAINST" ? "No" : "Abstain"}${test.playerFront.vote === "FOR" && test.passed ? ", backing the government from outside support" : ""}` : ""}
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
