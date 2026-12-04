"use client";
import { useMemo } from "react";
import { allianceShort } from "@/lib/party-style";
import {
  previewPlayerFloorVote,
  type FloorVote,
  type NegotiationOverview,
  type NegotiationSave,
} from "@/engine/lok-sabha-negotiation-engine";

const CHOICES: Array<{ vote: FloorVote; label: string; tone: string; effect: (bloc: string, front: string) => string }> = [
  { vote: "FOR", label: "Aye", tone: "border-success/50 hover:bg-success/10", effect: (b, f) => `${f} backs ${b} from outside support.` },
  { vote: "AGAINST", label: "No", tone: "border-destructive/50 hover:bg-destructive/10", effect: () => "Your front votes against." },
  { vote: "ABSTAIN", label: "Abstain", tone: "border-border hover:bg-muted", effect: () => "Your front sits it out." },
];

/** Asks the player how their whole front votes in another bloc's floor test. */
export function FloorVotePrompt({
  overview,
  save,
  onVote,
}: {
  overview: NegotiationOverview;
  save: NegotiationSave;
  onVote: (vote: FloorVote) => void;
}) {
  const pending = save.pendingFloorVote;
  const preview = useMemo(
    () => (pending ? previewPlayerFloorVote(overview, save, pending.blocId) : null),
    [overview, save, pending],
  );
  if (!pending || !preview) return null;
  const bloc = allianceShort(preview.bloc.name);
  const front = allianceShort(preview.front.name);
  return (
    <section className="mt-5 rounded-2xl border border-brand/60 bg-card p-5">
      <p className="text-xs font-bold uppercase tracking-wide text-brand">Floor test · your vote</p>
      <h2 className="mt-1 text-xl font-black">{bloc} faces the House</h2>
      <p className="mt-1 text-sm text-foreground/80">
        As leader of {front} ({preview.front.seats} MPs) you decide how the whole front votes. One vote counts for every party in it.
      </p>
      <p className="mt-2 text-xs text-muted-foreground">
        Without your front: {preview.withoutFront.forSeats} for · {preview.withoutFront.againstSeats} against · {preview.withoutFront.abstainSeats} abstaining.
      </p>
      <div className="mt-4 grid gap-3 min-[640px]:grid-cols-3">
        {CHOICES.map((c) => {
          const o = preview.options[c.vote];
          return (
            <button key={c.vote} onClick={() => onVote(c.vote)} className={`rounded-xl border bg-background p-4 text-left ${c.tone}`}>
              <b className="text-lg">{c.label}</b>
              <p className={`mt-1 text-sm font-semibold ${o.passed ? "text-success" : "text-destructive"}`}>
                {o.passed ? "Carries" : "Fails"} · {o.forSeats} to {o.againstSeats}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">{c.effect(bloc, front)}</p>
            </button>
          );
        })}
      </div>
    </section>
  );
}
