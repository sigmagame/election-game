"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import UseAnimations from "react-useanimations";
import plusToX from "react-useanimations/lib/plusToX";
import { Search } from "lucide-react";
import { AllianceName } from "@/components/alliance-name";
import { ElectionMap } from "@/components/map/election-map";
import { PartyMark } from "@/components/party-mark";
import { Button } from "@/components/ui/button";
import {
  buildCounts,
  countedShare,
  leadChanges,
  longestRound,
  seatAt,
  unitOf,
  type CountingSeatInput,
  type CountUnit,
  type SeatCount,
  type SeatView,
  type UnitContext,
} from "@/engine/counting-engine";
import type { ExitUnit } from "@/lib/exit-poll";
import { allianceFull, blocColor, partyColor } from "@/lib/party-style";
import { allianceMemberUnion } from "@/lib/seat-projection";

type Speed = "slow" | "normal" | "fast";
const TICK_MS: Record<Speed, number> = { slow: 1800, normal: 1000, fast: 300 };
const SPEEDS: Array<[Speed, string]> = [["slow", "Slow"], ["normal", "Normal"], ["fast", "Fast"]];
type SeatFilter = "all" | "won" | "early" | "leading" | "close" | "changed";

const fmt = (n: number) => n.toLocaleString("en-IN");
/** A close seat is one where the lead is under 2% of every vote polled. */
const CLOSE_SHARE = 0.02;

export interface CountingBoardProps {
  kind: "lok-sabha" | "assembly";
  /** The state of an Assembly election (for its map). */
  state?: string;
  gameId: string;
  title: string;
  intro: string;
  groupTitle: string;
  groupNoun: string;
  /** One entry per seat, already carrying the real voting result and its counting plan. */
  seats: CountingSeatInput[];
  ctx: UnitContext;
  majority: number;
  /** National exit poll units, to compare against the count as it goes. */
  exitUnits: ExitUnit[];
  resultsHref: string;
  votingHref: string;
  /** Where this game's counting progress is saved, so coming back shows the finished count instead of restarting. */
  saveKey: string;
}

/** Name of an alliance (N.D.A / I.N.D.I.A with full forms for the rivals) or a party contesting alone. */
function UnitLabel({ unit, block = false }: { unit: CountUnit | Pick<ExitUnit, "name" | "alliance"> & { isPlayer?: boolean }; block?: boolean }) {
  if (!unit.alliance || ("isPlayer" in unit && unit.isPlayer && !allianceFull(unit.name))) return <span>{unit.name}</span>;
  return <AllianceName name={unit.name} block={block} />;
}

/**
 * Colour of an alliance on the map and bars: the same rule as the results pages (BJP lends N.D.A its saffron,
 * INC lends I.N.D.I.A its colour). Only an alliance the player created takes the player's party colour.
 */
const memberCache = new WeakMap<UnitContext, Map<string, string[]>>();
const allMembers = (ctx: UnitContext) => {
  let m = memberCache.get(ctx);
  if (!m) memberCache.set(ctx, (m = allianceMemberUnion(ctx.groupsByState, ctx.playerAllianceName)));
  return m;
};
const colorOf = (unit: CountUnit, ctx: UnitContext) =>
  unit.alliance ? blocColor(unit.name, allMembers(ctx).get(unit.id) ?? unit.members, { isPlayer: unit.isPlayer, playerPartyId: ctx.playerPartyId, playerColor: ctx.playerAllianceColor, contested: ctx.contested }) : partyColor(unit.members[0] ?? unit.name);

export function CountingBoard(props: CountingBoardProps) {
  const { kind, state, gameId, seats, ctx, majority, exitUnits, resultsHref, votingHref, saveKey } = props;
  const counts = useMemo(() => buildCounts(gameId, seats), [gameId, seats]);
  const last = useMemo(() => longestRound(counts), [counts]);
  const [clock, setClock] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(saveKey) ?? "null") as { gameId: string; round: number } | null;
      return saved && saved.gameId === gameId ? Math.min(Math.max(0, saved.round), longestRound(buildCounts(gameId, seats))) : 0;
    } catch {
      return 0;
    }
  });
  const [speed, setSpeed] = useState<Speed>("normal");
  // Counting waits for the player to press Start. Coming back to a count already under way shows it paused.
  const [started, setStarted] = useState(clock >= 1);
  const [paused, setPaused] = useState(clock >= 1 && clock < last);
  const [tallyBy, setTallyBy] = useState<"alliance" | "party">("alliance");
  const [groupName, setGroupName] = useState<string | null>(null);
  const [seatId, setSeatId] = useState<string | null>(null);
  const [filter, setFilter] = useState<SeatFilter>("all");
  const [query, setQuery] = useState("");
  // Round-by-round detail opens in place of the seat list (via the → button), not below it.
  const [detailOpen, setDetailOpen] = useState(false);
  const [groupsOpen, setGroupsOpen] = useState(true);
  const finished = clock >= last;
  // When counting ends, Pause and Skip to end fade out first, then the results button takes their place.
  const [resultsShown, setResultsShown] = useState(clock >= last);
  useEffect(() => {
    if (!finished) return;
    const timer = window.setTimeout(() => setResultsShown(true), 700);
    return () => window.clearTimeout(timer);
  }, [finished]);

  // Progress is saved every round, so leaving and coming back shows the count as it was (or finished).
  useEffect(() => {
    try {
      localStorage.setItem(saveKey, JSON.stringify({ gameId, round: clock }));
    } catch {
      /* storage unavailable */
    }
  }, [saveKey, gameId, clock]);

  // Counting runs on its own: one round per tick, every seat in the election at once.
  useEffect(() => {
    if (!started || paused || finished) return;
    const timer = window.setTimeout(() => setClock((c) => Math.min(last, c + 1)), TICK_MS[speed]);
    return () => window.clearTimeout(timer);
  }, [clock, started, paused, finished, speed, last]);

  const unitCache = useMemo(() => new Map<string, CountUnit>(), [ctx]);
  const unitFor = (state: string, party: string) => {
    const key = `${state}|${party}`;
    let u = unitCache.get(key);
    if (!u) {
      u = unitOf(ctx, state, party);
      unitCache.set(key, u);
    }
    return u;
  };

  const views = counts.map((c) => seatAt(c, clock));
  const indexById = useMemo(() => new Map(counts.map((c, i) => [c.id, i])), [counts]);
  const won = views.filter((v) => v?.won).length;
  const wonEarly = views.filter((v) => v?.wonEarly).length;
  const counted = countedShare(counts, clock);

  // Groups (states, or regions), biggest first.
  const groups = useMemo(() => {
    const byGroup = new Map<string, SeatCount[]>();
    for (const c of counts) byGroup.set(c.group, [...(byGroup.get(c.group) ?? []), c]);
    return [...byGroup].map(([name, list]) => ({ name, list })).sort((a, b) => b.list.length - a.list.length || a.name.localeCompare(b.name));
  }, [counts]);
  const activeGroup = groups.find((g) => g.name === groupName) ?? groups[0];

  // Columns: the biggest units by their final seats, always including the player's.
  const columns = useMemo(() => {
    const final = new Map<string, { unit: CountUnit; seats: number }>();
    for (const c of counts) {
      const u = unitFor(c.state, c.winnerPartyId);
      final.set(u.id, { unit: u, seats: (final.get(u.id)?.seats ?? 0) + 1 });
    }
    const all = [...final.values()].sort((a, b) => b.seats - a.seats);
    const top = all.slice(0, 4);
    const mine = all.find((x) => x.unit.isPlayer);
    if (mine && !top.includes(mine)) top[top.length - 1] = mine;
    return top.map((x) => x.unit);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- unitFor reads a cache keyed on ctx
  }, [counts, ctx]);

  // Running tally by alliance and by party.
  type Row = { id: string; unit: CountUnit | null; party: string; won: number; leading: number };
  const buildTally = (by: "alliance" | "party"): Row[] => {
    const rows = new Map<string, Row>();
    counts.forEach((c, i) => {
      const v = views[i];
      if (!v) return;
      const unit = unitFor(c.state, v.leaderId);
      const id = by === "alliance" ? unit.id : v.leaderId;
      const row = rows.get(id) ?? { id, unit: by === "alliance" ? unit : null, party: v.leaderId, won: 0, leading: 0 };
      if (v.won) row.won++;
      else row.leading++;
      rows.set(id, row);
    });
    return [...rows.values()].sort((a, b) => b.won + b.leading - (a.won + a.leading) || a.id.localeCompare(b.id));
  };
  /* eslint-disable react-hooks/exhaustive-deps -- views is rebuilt from clock every render */
  const allianceTally = useMemo(() => buildTally("alliance"), [counts, clock, ctx]);
  const partyTally = useMemo(() => buildTally("party"), [counts, clock, ctx]);
  // Each alliance's member parties with the seats they lead or have won, for the map legend and the side panel.
  const partiesOfUnit = useMemo(() => {
    const byUnit = new Map<string, Map<string, number>>();
    counts.forEach((c, i) => {
      const v = views[i];
      if (!v) return;
      const id = unitFor(c.state, v.leaderId).id;
      const parties = byUnit.get(id) ?? new Map<string, number>();
      parties.set(v.leaderId, (parties.get(v.leaderId) ?? 0) + 1);
      byUnit.set(id, parties);
    });
    return new Map([...byUnit].map(([id, m]) => [id, [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))] as const));
  }, [counts, clock, ctx]);
  /* eslint-enable react-hooks/exhaustive-deps */
  const tally = tallyBy === "alliance" ? allianceTally : partyTally;

  // Seats each alliance (or party contesting alone) has won and is still leading in right now, for the exit poll comparison.
  const seatsByUnit = new Map<string, { won: number; leading: number }>();
  counts.forEach((c, i) => {
    const v = views[i];
    if (!v) return;
    const id = unitFor(c.state, v.leaderId).id;
    const row = seatsByUnit.get(id) ?? { won: 0, leading: 0 };
    if (v.won) row.won++;
    else row.leading++;
    seatsByUnit.set(id, row);
  });

  const seatsOfGroup = activeGroup.list;
  const needle = query.trim().toLowerCase();
  const shownSeats = seatsOfGroup.filter((c) => {
    if (needle && !c.name.toLowerCase().includes(needle)) return false;
    const v = views[indexById.get(c.id) ?? 0];
    if (filter === "all") return true;
    if (!v) return false;
    if (filter === "won") return v.won;
    if (filter === "early") return v.wonEarly;
    if (filter === "leading") return !v.won;
    if (filter === "close") return v.leaderShare > 0 && v.lead < c.totalVotes * CLOSE_SHARE;
    return leadChanges(c, clock).length > 0;
  });
  const selected = seatsOfGroup.find((c) => c.id === seatId) ?? shownSeats[0] ?? seatsOfGroup[0];
  const selectedView = selected ? views[indexById.get(selected.id) ?? 0] : null;
  const chips: Array<[SeatFilter, string, number]> = [
    ["all", `All ${seatsOfGroup.length}`, seatsOfGroup.length],
    ["won", "Won", seatsOfGroup.filter((c) => views[indexById.get(c.id) ?? 0]?.won).length],
    ["early", "Won early", seatsOfGroup.filter((c) => views[indexById.get(c.id) ?? 0]?.wonEarly).length],
    ["leading", "Leading", seatsOfGroup.filter((c) => { const v = views[indexById.get(c.id) ?? 0]; return v && !v.won; }).length],
    ["close", "Close margins", 0],
    ["changed", "Lead changed", 0],
  ];

  const seatLine = (c: SeatCount, v: SeatView | null) => {
    if (!v) return "Counting has not begun";
    return `${c.name} · ${v.won ? (v.wonEarly ? "Won" : "Won, count finished") : "Leading"}: ${v.leaderId} by ${fmt(v.lead)} · round ${v.round} of ${c.rounds}`;
  };
  const mapFill = (id: string) => {
    const i = indexById.get(id);
    const v = i === undefined ? null : views[i];
    if (!v || i === undefined) return "var(--muted)";
    // In the Party view every seat takes the colour of the party leading or winning it; otherwise its alliance's colour.
    const hex = tallyBy === "party" ? partyColor(v.leaderId) : colorOf(unitFor(counts[i].state, v.leaderId), ctx);
    return v.won ? hex : `${hex}66`;
  };

  const totalSeats = counts.length || 1;
  const majorityAt = (majority / totalSeats) * 100;
  const closest = [...counts].filter((c) => c.finalMargin >= 0).sort((a, b) => a.finalMargin - b.finalMargin)[0];
  const biggest = [...counts].sort((a, b) => b.finalMargin - a.finalMargin)[0];

  return (
    <main className="mx-auto max-w-[1280px] space-y-5 px-6 py-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-semibold">{props.title}</h1>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{props.intro}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!started ? (
            <Button size="lg" className="tablet:min-h-11 bg-brand text-brand-foreground hover:bg-brand/90" onClick={() => setStarted(true)}>Start counting</Button>
          ) : (
            <>
              <div role="group" aria-label="Counting speed" className="inline-flex animate-in fade-in overflow-hidden rounded-lg border border-border text-sm duration-500">
                {SPEEDS.map(([id, label]) => (
                  <button key={id} type="button" aria-pressed={speed === id} onClick={() => setSpeed(id)} className={`tablet:min-h-11 px-3 py-1.5 font-medium transition ${speed === id ? "bg-brand text-brand-foreground" : "bg-card text-muted-foreground hover:bg-muted"}`}>
                    {label}
                  </button>
                ))}
              </div>
              {resultsShown ? (
                <Button asChild className="tablet:min-h-11 animate-in fade-in bg-brand text-brand-foreground duration-500 hover:bg-brand/90"><Link href={resultsHref}>View election results →</Link></Button>
              ) : (
                <>
                  <Button variant="outline" disabled={finished} onClick={() => setPaused((p) => !p)} className="tablet:min-h-11 transition-opacity duration-700 disabled:opacity-0">{paused ? "Resume" : "Pause"}</Button>
                  <Button variant="outline" disabled={finished} onClick={() => setClock(last)} className="tablet:min-h-11 transition-opacity duration-700 disabled:opacity-0">Skip to end</Button>
                </>
              )}
            </>
          )}
        </div>
      </div>

      <section className="rounded-xl border border-border bg-card p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold">
            {clock < 1 ? "Counting has not begun" : `Round ${clock} of ${last}`} · all {counts.length} constituencies counting
          </h2>
          <span className="text-sm text-muted-foreground">{won} won · {counts.length - won} still leading · about {Math.round(counted * 100)}% of votes counted</span>
        </div>
        <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full bg-success transition-all" style={{ width: `${(clock / last) * 100}%` }} />
        </div>
        <div className="mt-1.5 flex justify-between text-[11px] text-muted-foreground"><span>Round 1</span><span>{Math.round(last / 2)}</span><span>Round {last}</span></div>
        <p className="mt-2 text-xs text-muted-foreground">
          Each seat has its own number of rounds, set by its polling stations; the bar runs to the longest seat ({last}).
          {clock >= 1 ? ` Of the ${won} won so far, ${won - wonEarly} have finished all their rounds and ${wonEarly} were won early with rounds still to count.` : ""}
        </p>
      </section>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(230px,20%)]">
        <ElectionMap
          kind={kind}
          state={state}
          title="Counting map"
          tall
          subtitle="Click a seat to find it in the list"
          fill={mapFill}
          label={(id) => { const i = indexById.get(id); return i === undefined ? id : seatLine(counts[i], views[i]); }}
          onSelect={(id) => { const i = indexById.get(id); if (i === undefined) return; setGroupName(counts[i].group); setSeatId(id); setFilter("all"); }}
          belowHeader={kind === "assembly" ? (
            <div className="flex flex-wrap gap-2 text-sm">
              {groups.map((g) => (
                <button key={g.name} type="button" onClick={() => { setGroupName(g.name); setSeatId(null); setFilter("all"); }} className={`inline-flex tablet:min-h-11 items-center rounded-full border px-3 py-1 ${g.name === activeGroup.name ? "border-brand bg-brand/10 font-semibold text-brand" : "border-border text-foreground/80 hover:bg-muted"}`}>
                  {g.name} · {g.list.length}
                </button>
              ))}
            </div>
          ) : undefined}
          legend={[{ color: "var(--success)", label: "Solid colour: Won (even if rounds are still to count)" }, { color: "var(--muted)", label: "Faded colour: leading, still counting" }]}
          footer={clock >= 1 ? (
            tallyBy === "party" ? (
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
                {partyTally.slice(0, 14).map((r) => (
                  <span key={r.id} className="inline-flex items-center gap-1.5 text-muted-foreground"><span className="size-2.5 rounded-sm" style={{ background: partyColor(r.party) }} />{r.party} <b className="text-foreground">{r.won + r.leading}</b></span>
                ))}
                {partyTally.length > 14 ? <span className="text-muted-foreground">Others <b className="text-foreground">{partyTally.slice(14).reduce((a, r) => a + r.won + r.leading, 0)}</b></span> : null}
              </div>
            ) : (
              <div className="mt-3 space-y-1.5 text-xs">
                {allianceTally.slice(0, 10).map((r) => (
                  <div key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <span className="min-w-[4.5rem] font-semibold text-muted-foreground">{r.unit ? <UnitLabel unit={r.unit} /> : r.party}</span>
                    {(partiesOfUnit.get(r.id) ?? []).slice(0, 6).map(([party, n]) => (
                      <span key={party} className="inline-flex items-center gap-1.5 text-muted-foreground"><span className="size-2.5 rounded-sm" style={{ background: r.unit ? colorOf(r.unit, ctx) : partyColor(party) }} />{party} <b className="text-foreground">{n}</b></span>
                    ))}
                  </div>
                ))}
              </div>
            )
          ) : undefined}
        />

        <section className="relative rounded-xl border border-border bg-card lg:min-h-[420px]">
          <div className="flex h-full flex-col gap-4 p-4 lg:absolute lg:inset-0">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-heading text-base font-semibold">Seats</h2>
            <span className="text-xs text-muted-foreground">Majority {majority}</span>
          </div>
          <div className="flex gap-1 rounded-lg bg-muted p-1 text-xs">
            {(["alliance", "party"] as const).map((k) => (
              <button key={k} type="button" aria-pressed={tallyBy === k} onClick={() => setTallyBy(k)} className={`tablet:min-h-11 flex-1 rounded-md px-2 py-1.5 font-semibold ${tallyBy === k ? "bg-brand text-brand-foreground" : "text-muted-foreground hover:text-foreground"}`}>{k === "alliance" ? "Alliance" : "Party"}</button>
            ))}
          </div>
          {tally.length === 0 ? <p className="text-sm text-muted-foreground">Seats appear here once round 1 closes.</p> : (
            <ul className="min-h-0 max-h-[480px] flex-1 space-y-5 overflow-y-auto pr-1 lg:max-h-none">
              {tally.slice(0, tallyBy === "party" ? 16 : 10).map((r) => {
                const total = r.won + r.leading;
                const color = r.unit ? colorOf(r.unit, ctx) : partyColor(r.party);
                const parties = r.unit ? (partiesOfUnit.get(r.id) ?? []) : [];
                return (
                  <li key={r.id} className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2 text-sm">
                      <span className="font-semibold">{r.unit ? <UnitLabel unit={r.unit} block /> : <span className="inline-flex items-center gap-1.5"><PartyMark id={r.party} size={16} />{r.party}</span>}{r.unit?.isPlayer || (!r.unit && r.party === ctx.playerPartyId) ? <span className="ml-2 text-xs font-normal text-brand">You</span> : null}</span>
                      <b className="tabular-nums text-base">{total}</b>
                    </div>
                    <p className="text-xs text-muted-foreground">{r.won} won · {r.leading} leading</p>
                    <div className="relative h-2.5 rounded-full bg-muted">
                      <div className="absolute inset-y-0 left-0 rounded-l-full" style={{ width: `${Math.min(100, (r.won / totalSeats) * 100)}%`, background: color }} />
                      <div className="absolute inset-y-0 rounded-r-full" style={{ left: `${Math.min(100, (r.won / totalSeats) * 100)}%`, width: `${Math.min(100 - Math.min(100, (r.won / totalSeats) * 100), (r.leading / totalSeats) * 100)}%`, background: `${color}66` }} />
                      <div className="absolute -bottom-0.5 -top-0.5 w-0.5 bg-foreground/70" style={{ left: `${majorityAt}%` }} />
                    </div>
                    {parties.length > 0 ? (
                      <div className="flex flex-wrap gap-1">
                        {parties.slice(0, 6).map(([party, n]) => <span key={party} className="inline-flex items-center rounded-full border border-border bg-muted px-2 py-0.5 text-[11px]">{party} {n}</span>)}
                        {parties.length > 6 ? <span className="inline-flex items-center rounded-full border border-border bg-muted px-2 py-0.5 text-[11px]">Others {parties.slice(6).reduce((a, [, n]) => a + n, 0)}</span> : null}
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
          <p className="mt-auto border-t border-border pt-3 text-[11px] leading-snug text-muted-foreground">Solid is won, faded is leading. The tick marks the majority. Choose Party to list every party on its own.</p>
          </div>
        </section>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[1.4fr_1fr]">
        <section className="rounded-xl border border-border bg-card p-4">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-heading text-base font-semibold">Running tally{clock >= 1 ? ` after round ${clock}` : ""}</h2>
            <span className="text-xs text-muted-foreground">Majority mark {majority} of {totalSeats}</span>
          </div>
          {allianceTally.length === 0 ? <p className="mt-4 text-sm text-muted-foreground">Seats appear here once round 1 closes.</p> : (
            <ul className="mt-4 max-h-[420px] space-y-4 overflow-y-auto pr-1">
              {allianceTally.slice(0, 10).map((r) => {
                const total = r.won + r.leading;
                const color = r.unit ? colorOf(r.unit, ctx) : partyColor(r.party);
                return (
                  <li key={r.id} className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2 text-sm">
                      <span className="flex items-start gap-2 font-semibold">{r.unit ? <UnitLabel unit={r.unit} block /> : r.party}{r.unit?.isPlayer ? <span className="rounded-full bg-brand/15 px-2 py-0.5 text-[11px] font-semibold text-brand">You</span> : null}</span>
                      <span className="shrink-0 tabular-nums"><b className="text-base">{total}</b> <span className="text-xs text-muted-foreground">({r.won} won · {r.leading} leading)</span></span>
                    </div>
                    <div className="relative h-3 rounded-full bg-muted">
                      <div className="absolute inset-y-0 left-0 rounded-l-full" style={{ width: `${Math.min(100, (r.won / totalSeats) * 100)}%`, background: color }} />
                      <div className="absolute inset-y-0 rounded-r-full" style={{ left: `${Math.min(100, (r.won / totalSeats) * 100)}%`, width: `${Math.min(100 - Math.min(100, (r.won / totalSeats) * 100), (r.leading / totalSeats) * 100)}%`, background: `${color}66` }} />
                      <div className="absolute -bottom-1 -top-1 w-0.5 rounded-full bg-foreground/75" style={{ left: `${majorityAt}%` }} />
                    </div>
                    <p className="text-xs">
                      {r.won >= majority ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-success/15 px-2.5 py-0.5 font-bold text-success">✓ Majority reached · {r.won} won ({majority} needed)</span>
                      ) : total >= majority ? (
                        <span className="text-muted-foreground">{majority - r.won} more won seats needed</span>
                      ) : (
                        <span className="text-muted-foreground">{majority - total} short of the majority</span>
                      )}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5"><span className="h-2 w-3.5 rounded-sm bg-foreground/80" />Solid: won</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-2 w-3.5 rounded-sm bg-foreground/30" />Faded: leading</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-3.5 w-0.5 bg-foreground/75" />Majority mark ({majority})</span>
          </div>
        </section>

          <section className="rounded-xl border border-brand/40 bg-brand/5 p-4">
          <h2 className="font-heading text-base font-semibold">Exit poll vs the count now</h2>
          <ul className="mt-3 space-y-2 text-sm">
            {exitUnits.slice(0, 5).map((u) => {
              const { won: wonNow, leading: leadingNow } = seatsByUnit.get(u.id) ?? { won: 0, leading: 0 };
              return (
                <li key={u.id} className="flex justify-between gap-2">
                  <UnitLabel unit={{ ...u, isPlayer: u.alliance && u.name === ctx.playerAllianceName.trim() }} />
                  <span className="text-muted-foreground">exit poll {u.lo} – {u.hi} · {clock >= 1 ? `won ${wonNow} · leading ${leadingNow}` : "count not begun"}</span>
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      <section className="rounded-xl border border-border bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-heading text-base font-semibold">{props.groupTitle}</h2>
          <div className="flex items-center gap-3">
            {groupsOpen ? <span className="text-xs text-muted-foreground">Seats won and still leading for each group. Round shows the longest seat. Click a row to see its seats.</span> : <span className="text-xs text-muted-foreground">{groups.length} {props.groupNoun.toLowerCase()}{groups.length === 1 ? "" : "s"} hidden</span>}
            <button
              type="button"
              aria-expanded={groupsOpen}
              aria-label={groupsOpen ? "Minimize the results table" : "Expand the results table"}
              title={groupsOpen ? "Minimize" : "Expand"}
              onClick={() => setGroupsOpen((o) => !o)}
              className="inline-grid size-9 shrink-0 place-items-center rounded-lg text-foreground hover:bg-muted tablet:size-11 [&>div]:!size-full [&_svg]:!size-full"
            >
              <UseAnimations animation={plusToX} size={32} strokeColor="currentColor" reverse={groupsOpen} wrapperStyle={{ padding: 4 }} />
            </button>
          </div>
        </div>
        {groupsOpen ? (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead>
              <tr className="border-b border-border text-xs text-muted-foreground">
                <th className="py-2 pr-2 font-medium">{props.groupNoun}</th><th className="py-2 pr-2 font-medium">Seats</th><th className="py-2 pr-2 font-medium">Round</th>
                {columns.map((u) => <th key={u.id} className="py-2 pr-2 font-medium"><UnitLabel unit={u} /></th>)}
                <th className="py-2 pr-2 font-medium">Others</th><th className="py-2 text-right font-medium">Declared</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => {
                const mine = g.list.map((c) => ({ c, v: views[indexById.get(c.id) ?? 0] }));
                const longest = Math.max(...g.list.map((c) => c.rounds));
                const perColumn = columns.map((u) => {
                  const inUnit = mine.filter(({ c, v }) => v && unitFor(c.state, v.leaderId).id === u.id);
                  return { won: inUnit.filter(({ v }) => v?.won).length, leading: inUnit.filter(({ v }) => v && !v.won).length };
                });
                const othersWon = mine.filter(({ v }) => v?.won).length - perColumn.reduce((a, x) => a + x.won, 0);
                const othersLeading = mine.filter(({ v }) => v && !v.won).length - perColumn.reduce((a, x) => a + x.leading, 0);
                const decl = mine.filter(({ v }) => v?.won).length;
                return (
                  <tr key={g.name} onClick={() => { setGroupName(g.name); setSeatId(null); setFilter("all"); }} className={`cursor-pointer border-b border-border/60 ${g.name === activeGroup.name ? "bg-brand/5" : "hover:bg-muted/50"}`}>
                    <td className="py-2.5 pr-2 font-semibold">{g.name}</td>
                    <td className="py-2.5 pr-2">{g.list.length}</td>
                    <td className="py-2.5 pr-2 tabular-nums">{clock >= longest ? `Done · ${longest}` : `${Math.min(clock, longest)} / ${longest}`}</td>
                    {perColumn.map((n, i) => <td key={columns[i].id} className={`py-2.5 pr-2 tabular-nums ${columns[i].isPlayer ? "text-brand" : ""}`}><b>{n.won}</b> <span className="text-xs text-muted-foreground">won</span> · {n.leading} <span className="text-xs text-muted-foreground">leading</span></td>)}
                    <td className="py-2.5 pr-2 tabular-nums"><b>{Math.max(0, othersWon)}</b> <span className="text-xs text-muted-foreground">won</span> · {Math.max(0, othersLeading)} <span className="text-xs text-muted-foreground">leading</span></td>
                    <td className="py-2.5 text-right tabular-nums">{decl} won</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        ) : null}
      </section>

      {selected ? (
        <section className="rounded-xl border border-border bg-card p-4">
          {detailOpen ? (
            <div>
              <button type="button" onClick={() => setDetailOpen(false)} className="inline-flex min-h-9 tablet:min-h-11 items-center gap-1.5 rounded-lg border border-border px-3 text-sm font-medium hover:bg-muted">
                <span aria-hidden="true">←</span> Back to {activeGroup.name} seats
              </button>
              <RoundByRound count={selected} view={selectedView} clock={clock} />
            </div>
          ) : (
          <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 font-heading text-base font-semibold">
              <label className="sr-only" htmlFor="seat-group-select">Choose {props.groupNoun.toLowerCase()}</label>
              <select
                id="seat-group-select"
                value={activeGroup.name}
                onChange={(e) => { setGroupName(e.target.value); setSeatId(null); setFilter("all"); }}
                className="h-10 max-w-[min(18rem,70vw)] truncate rounded-lg border border-border bg-muted px-3 font-heading text-base font-semibold text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/60 tablet:h-11"
              >
                {groups.map((g) => <option key={g.name} value={g.name}>{g.name}</option>)}
              </select>
              <span>· seat by seat</span>
            </h2>
            <div className="flex flex-wrap gap-1.5 text-sm">
              {chips.map(([id, label, n]) => (
                <button key={id} type="button" onClick={() => setFilter(id)} className={`tablet:min-h-11 rounded-lg px-3 py-1.5 ${filter === id ? "bg-brand font-semibold text-brand-foreground" : "text-muted-foreground hover:bg-muted"}`}>
                  {label}{id === "close" || id === "changed" || id === "all" ? "" : ` ${n}`}
                </button>
              ))}
            </div>
          </div>
          <div className="relative mt-3">
            <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 size-[18px] -translate-y-1/2 text-muted-foreground" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search a constituency"
              aria-label="Search a constituency"
              className="h-11 w-full rounded-xl border border-border bg-muted pl-10 pr-28 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/60"
            />
            <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">{shownSeats.length} of {seatsOfGroup.length} seats</span>
          </div>
          <div className="mt-3 max-h-[460px] overflow-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead className="sticky top-0 bg-card">
                <tr className="border-b border-border text-xs text-muted-foreground">
                  <th className="py-2 pr-2 font-medium">Constituency</th><th className="py-2 pr-2 font-medium">Round</th><th className="py-2 pr-2 font-medium">Status</th>
                  <th className="py-2 pr-2 font-medium">Leading / won</th><th className="py-2 pr-2 font-medium">Trailing</th><th className="py-2 text-right font-medium">Lead now</th><th className="w-14 py-2"><span className="sr-only">Round by round</span></th>
                </tr>
              </thead>
              <tbody>
                {shownSeats.map((c) => {
                  const v = views[indexById.get(c.id) ?? 0];
                  const close = v ? v.lead < c.totalVotes * CLOSE_SHARE : false;
                  const left = c.rounds - (v?.round ?? 0);
                  return (
                    <tr key={c.id} onClick={() => setSeatId(c.id)} className={`cursor-pointer border-b border-border/60 ${c.id === selected.id ? "bg-brand/5" : "hover:bg-muted/50"}`}>
                      <td className="py-2.5 pr-2 font-semibold">{c.name}</td>
                      <td className="py-2.5 pr-2 tabular-nums">{v ? `${v.round} / ${c.rounds}` : `0 / ${c.rounds}`}</td>
                      <td className="py-2.5 pr-2">
                        {!v ? <span className="text-xs text-muted-foreground">Waiting</span> : v.won ? (
                          <span><span className="rounded-full bg-success px-2.5 py-0.5 text-xs font-bold text-white">Won</span><span className="mt-0.5 block text-[11px] text-muted-foreground">{v.wonEarly ? `${left} round${left === 1 ? "" : "s"} still to count` : "Count finished"}</span></span>
                        ) : <span className="rounded-full border border-brand px-2.5 py-0.5 text-xs font-bold text-brand">Leading</span>}
                      </td>
                      <td className="py-2.5 pr-2">{v ? <span className={`${columns.find((u) => u.id === unitFor(c.state, v.leaderId).id)?.isPlayer ? "font-semibold text-brand" : ""}`}>{v.leaderId} · {fmt(v.leaderVotes)}</span> : "—"}</td>
                      <td className="py-2.5 pr-2 text-muted-foreground">{v && v.runnerId ? `${v.runnerId} · ${fmt(v.runnerVotes)}` : "—"}</td>
                      <td className={`py-2.5 text-right tabular-nums ${close && v && !v.done ? "font-semibold text-brand" : ""}`}>{v ? `+${fmt(v.lead)}${v.done ? " final" : close ? " · close" : ""}` : "—"}</td>
                      <td className="py-1.5 pl-2 text-right">
                        <button type="button" aria-label={`Round by round for ${c.name}`} title="Round by round" onClick={(e) => { e.stopPropagation(); setSeatId(c.id); setDetailOpen(true); }} className="inline-grid size-9 tablet:size-11 place-items-center rounded-lg border border-border text-base font-semibold hover:bg-muted">→</button>
                      </td>
                    </tr>
                  );
                })}
                {shownSeats.length === 0 ? <tr><td colSpan={7} className="py-6 text-center text-sm text-muted-foreground">No seats match this filter yet.</td></tr> : null}
              </tbody>
            </table>
          </div>
          </>
          )}
        </section>
      ) : null}

      <section className={`flex flex-wrap items-center justify-between gap-4 rounded-xl border p-4 ${finished ? "border-success/40 bg-success/5" : "border-border bg-card"}`}>
        <div>
          <p className={`font-semibold ${finished ? "text-success" : ""}`}>{finished ? `Counting is complete · all ${counts.length} seats are won` : `When round ${last} closes (the longest seat)`}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {finished
              ? `Every seat shows its final margin. Closest contest: ${closest?.name} (${fmt(closest?.finalMargin ?? 0)} votes). Biggest margin: ${biggest?.name} (${fmt(biggest?.finalMargin ?? 0)} votes).`
              : "Every seat has finished its own rounds and shows its final margin. Seats where no party has over half the votes are won on the last round by the biggest count. The tally then shows only seats won."}
          </p>
        </div>
      </section>
      <p className="text-xs text-muted-foreground">Counting uses the votes already cast. <Link href={votingHref} className="underline underline-offset-4">Back to voting</Link></p>
    </main>
  );
}

/** Every counted round of one seat: who led, the share of all polled votes, and when it was won. */
function RoundByRound({ count, view, clock }: { count: SeatCount; view: SeatView | null; clock: number }) {
  if (!view) return null;
  const upTo = Math.min(clock, count.rounds);
  const changes = new Set(leadChanges(count, clock));
  const rows = Array.from({ length: upTo }, (_, i) => {
    const v = seatAt(count, i + 1)!;
    return { r: i + 1, v };
  });
  const half = Math.floor(count.totalVotes / 2) + 1;
  return (
    <div className="mt-5 rounded-lg border border-border bg-background p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-semibold">{count.name} · round by round</h3>
        <span className="text-xs text-muted-foreground">{fmt(count.totalVotes)} votes polled · {count.rounds} rounds · {count.stations} polling stations · more than half is {fmt(half)}</span>
      </div>
      <div className="mt-3 max-h-[360px] overflow-auto">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="sticky top-0 bg-background"><tr className="border-b border-border text-xs text-muted-foreground"><th className="py-2 pr-2 font-medium">Round</th><th className="py-2 pr-2 font-medium">Leading</th><th className="py-2 pr-2 font-medium">Trailing</th><th className="py-2 pr-2 font-medium">Share of all polled</th><th className="py-2 text-right font-medium">Lead</th></tr></thead>
          <tbody>
            {rows.map(({ r, v }) => (
              <tr key={r} className={`border-b border-border/50 ${r === count.wonAt && v.won ? "bg-success/10" : ""} ${changes.has(r) ? "text-brand" : ""}`}>
                <td className="py-1.5 pr-2 tabular-nums">{r}</td>
                <td className="py-1.5 pr-2">{v.leaderId} · {fmt(v.leaderVotes)}{changes.has(r) ? " ↑" : ""}{r === count.wonAt ? <span className="ml-2 rounded-full bg-success px-2 py-0.5 text-[11px] font-bold text-white">WON</span> : null}</td>
                <td className="py-1.5 pr-2 text-muted-foreground">{v.runnerId ? `${v.runnerId} · ${fmt(v.runnerVotes)}` : "—"}</td>
                <td className="py-1.5 pr-2 tabular-nums">{(v.leaderShare * 100).toFixed(1)}%</td>
                <td className="py-1.5 text-right tabular-nums">+{fmt(v.lead)}{r === count.rounds ? " final" : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        {count.early
          ? `This seat flips from Leading to Won in round ${count.wonAt}, when the leader passes half of all polled votes. ${count.rounds - upTo > 0 ? `Rounds ${upTo + 1} to ${count.rounds} are still to count and only they decide the final margin.` : `Rounds ${count.wonAt + 1} to ${count.rounds} only added to the margin.`}`
          : "No party passes half of all polled votes before the end, so this seat is won when its last round closes."}
        {" "}An arrow marks a round where the lead changed hands.
      </p>
    </div>
  );
}
