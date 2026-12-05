"use client";
import { useEffect, useState } from "react";
import { HouseSeatingButton } from "@/components/government/house-seating";
import { TOTAL_POINTS_WITH_DEPUTIES } from "@/engine/assembly-cabinet-engine";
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
  useEffect(() => {
    try {
      const game = election === "ASSEMBLY" ? loadAssemblyGame() : loadLokSabhaGame();
      if (!game) return;
      let save = loadNegotiationSave(game.gameId, election);
      if (save.outcome?.house) {
        setHouse(save.outcome.house);
        return;
      }
      let overview = null;
      if (election === "ASSEMBLY") {
        const voting = loadAssemblyVoting(game.gameId);
        if (voting) overview = buildAssemblyNegotiationOverview(game as never, voting, TOTAL_POINTS_WITH_DEPUTIES);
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
  return <HouseSeatingButton house={house} title={election === "ASSEMBLY" ? "The Assembly" : "The Lok Sabha"} />;
}
