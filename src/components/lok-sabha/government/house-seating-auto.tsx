"use client";
import { useEffect, useState } from "react";
import { HouseSeatingButton } from "@/components/lok-sabha/government/house-seating";
import { loadLokSabhaGame } from "@/engine/lok-sabha/game-engine";
import { LOK_SABHA_VOTING_SAVE_KEY } from "@/engine/lok-sabha/voting-engine";
import {
  buildHouseSeating,
  houseWithDeputy,
  buildNegotiationOverview,
  loadNegotiationSave,
  recordMajorityWithoutNegotiation,
  type HouseSeating,
} from "@/engine/lok-sabha/negotiation-engine";
import type { LokSabhaVotingSave } from "@/types/lok-sabha/voting";

/** The House seating button for Lok Sabha pages that only have the finished government: rebuilds the seating for older saves. */
export function HouseSeatingAuto() {
  const [house, setHouse] = useState<HouseSeating | null>(null);
  useEffect(() => {
    try {
      const game = loadLokSabhaGame();
      if (!game) return;
      let save = loadNegotiationSave(game.gameId, "LOK_SABHA");
      if (save.outcome?.house) {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- reads client-only saved state after mount
        setHouse(houseWithDeputy(save.outcome.house, save));
        return;
      }
      const raw = window.localStorage.getItem(LOK_SABHA_VOTING_SAVE_KEY);
      if (!raw) return;
      const overview = buildNegotiationOverview(game, JSON.parse(raw) as LokSabhaVotingSave);
      // A clear majority never opens the talks; record it now so its seating exists.
      if (!save.outcome && !overview.triggerNegotiations) save = recordMajorityWithoutNegotiation(game.gameId, overview) ?? save;
      if (!save.outcome || save.outcome.kind === "HUNG_PARLIAMENT") return;
      const found = houseWithDeputy(save.outcome.house ?? buildHouseSeating(overview, save), save);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reads client-only saved state after mount
      setHouse(found);
    } catch {
      setHouse(null);
    }
  }, []);
  // The government is formed on the pages that use this button, so every member is shown seated.
  return <HouseSeatingButton house={house} fillAbsent state="Indian Union" title="The Lok Sabha" />;
}
