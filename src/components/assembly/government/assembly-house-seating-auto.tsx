"use client";
import { useEffect, useState } from "react";
import { HouseSeatingButton } from "@/components/assembly/government/assembly-house-seating";
import { loadAssemblyGame } from "@/engine/assembly/game-engine";
import { loadAssemblyCabinet } from "@/engine/assembly/cabinet-engine";
import { loadAssemblyVoting } from "@/engine/assembly/voting-engine";
import {
  buildAssemblyNegotiationOverview,
  buildHouseSeating,
  houseWithDeputy,
  loadNegotiationSave,
  recordMajorityWithoutNegotiation,
  type HouseSeating,
} from "@/engine/assembly/negotiation-engine";

/** The House seating button for Assembly pages that only have the finished government: rebuilds the seating for older saves. */
export function AssemblyHouseSeatingAuto() {
  const [house, setHouse] = useState<HouseSeating | null>(null);
  const [stateName, setStateName] = useState<string | undefined>(undefined);
  useEffect(() => {
    try {
      const game = loadAssemblyGame();
      if (!game) return;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reads client-only saved state after mount
      setStateName(game.state);
      let save = loadNegotiationSave(game.gameId, "ASSEMBLY");
      // The Deputy Chief Minister can also be named on the cabinet page, after the House was stored.
      const dcm = (house: HouseSeating) => loadAssemblyCabinet(game.gameId, house.governmentName)?.deputyChiefMinisterPartyId ?? null;
      if (save.outcome?.house) {
        setHouse(houseWithDeputy(save.outcome.house, save, dcm(save.outcome.house)));
        return;
      }
      const voting = loadAssemblyVoting(game.gameId);
      if (!voting) return;
      const overview = buildAssemblyNegotiationOverview(game, voting, 0);
      // A clear majority never opens the talks; record it now so its seating exists.
      if (!save.outcome && !overview.triggerNegotiations) save = recordMajorityWithoutNegotiation(game.gameId, overview) ?? save;
      if (!save.outcome || save.outcome.kind === "HUNG_PARLIAMENT") return;
      const built = save.outcome.house ?? buildHouseSeating(overview, save);
      const found = built ? houseWithDeputy(built, save, dcm(built)) : null;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reads client-only saved state after mount
      setHouse(found);
    } catch {
      setHouse(null);
    }
  }, []);
  // The government is formed on the pages that use this button, so every member is shown seated.
  return <HouseSeatingButton house={house} fillAbsent state={stateName} title="The Assembly" />;
}
