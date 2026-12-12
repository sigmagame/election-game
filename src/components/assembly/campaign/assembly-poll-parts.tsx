"use client";

import { PartyMark } from "@/components/party-mark";
import { partyColor } from "@/lib/party-style";

const pct = (v: number) => `${v.toFixed(1)}%`;

/** A seat bar: solid up to the low end of the range, faded up to the high end (no faded part for exact seats). */
export function RangeBar({ lo, hi, max, color, thick = false }: { lo: number; hi: number; max: number; color: string; thick?: boolean }) {
  const m = max || 1;
  return (
    <div className={`flex overflow-hidden rounded-full bg-muted ${thick ? "h-3" : "h-2"}`}>
      <div className="h-full" style={{ width: `${(lo / m) * 100}%`, background: color }} />
      <div className="h-full opacity-45" style={{ width: `${((hi - lo) / m) * 100}%`, background: color }} />
    </div>
  );
}

export function PollShareList({ rows }: { rows: Array<[string, number]> }) {
  const top = rows[0]?.[1] || 1;
  return (
    <ul className="mt-2 space-y-2">
      {rows.map(([id, v]) => (
        <li key={id}>
          <div className="flex items-center gap-2 text-sm"><PartyMark id={id} size={18} /><span className="flex-1">{id}</span><span className="tabular-nums">{pct(v)}</span></div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full" style={{ width: `${(v / top) * 100}%`, background: partyColor(id) }} /></div>
        </li>
      ))}
    </ul>
  );
}
