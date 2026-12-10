"use client";
import { useEffect, useState } from "react";
import { HouseSeatingButton } from "@/components/government/house-seating";
import { loadAssemblyGame } from "@/engine/assembly-game-engine";
import { loadAssemblyVoting } from "@/engine/assembly-voting-engine";
import { loadLokSabhaGame } from "@/engine/lok-sabha-game-engine";
import { LOK_SABHA_VOTING_SAVE_KEY } from "@/engine/lok-sabha-voting-engine";
import {
  buildAssemblyNegotiationOverview,
  buildHouseSeating,
  buildNegotiationOverview,
  loadNegotiationSave,
  recordMajorityWithoutNegotiation,
  type HouseSeating,
} from "@/engine/lok-sabha-negotiation-engine";
import type { LokSabhaVotingSave } from "@/types/lok-sabha-voting";

/** The House seating button for pages that only have the finished government: rebuilds the seating for older saves. */
export function HouseSeatingAuto({ election }: { election: "LOK_SABHA" | "ASSEMBLY" }) {
  const [house, setHouse] = useState<HouseSeating | null>(null);
  const [stateName, setStateName] = useState<string | undefined>(undefined);
  useEffect(() => {
    try {
      const game = election === "ASSEMBLY" ? loadAssemblyGame() : loadLokSabhaGame();
      if (!game) return;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reads client-only saved state after mount
      setStateName(election === "ASSEMBLY" ? (game as { state?: string }).state : "Indian Union");
      let save = loadNegotiationSave(game.gameId, election);
      if (save.outcome?.house) {
        setHouse(save.outcome.house);
        return;
      }
      let overview = null;
      if (election === "ASSEMBLY") {
        const voting = loadAssemblyVoting(game.gameId);
        if (voting) overview = buildAssemblyNegotiationOverview(game as never, voting, 0);
      } else {
        const raw = window.localStorage.getItem(LOK_SABHA_VOTING_SAVE_KEY);
        if (raw) overview = buildNegotiationOverview(game as never, JSON.parse(raw) as LokSabhaVotingSave);
      }
      if (!overview) return;
      // A clear majority never opens the talks; record it now so its seating exists.
      if (!save.outcome && !overview.triggerNegotiations) save = recordMajorityWithoutNegotiation(game.gameId, overview) ?? save;
      if (!save.outcome || save.outcome.kind === "HUNG_PARLIAMENT") return;
      const found = save.outcome.house ?? buildHouseSeating(overview, save);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reads client-only saved state after mount
      setHouse(found);
    } catch {
      setHouse(null);
    }
  }, [election]);
  // The government is formed on the pages that use this button, so every member is shown seated.
  return <HouseSeatingButton house={house} fillAbsent state={stateName} title={election === "ASSEMBLY" ? "The Assembly" : "The Lok Sabha"} />;
}
