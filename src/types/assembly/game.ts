export type AssemblyAllianceChoice = "NDA" | "INDIA" | "Independent" | "CUSTOM";
export type SeatAllocationStatus = "UNALLOCATED" | "ALLOCATED";

export interface SeatContestantAllocation {
  partyId: string;
  allianceId: string;
  allianceName: string;
}

export interface AssemblyGameAlliance {
  id: string | null;
  name: string;
  type: "PREDEFINED" | "CUSTOM" | "INDEPENDENT";
  memberPartyIds: string[];
  /** Hex colour the player chose for their own front; absent means derive it from the members. */
  color?: string;
}

export type StateAllianceGroupType = "PLAYER" | "PREDEFINED" | "AI_CUSTOM" | "INDEPENDENT";

export interface StateAllianceGroup {
  id: string;
  name: string;
  type: StateAllianceGroupType;
  memberPartyIds: string[];
  isPlayerAlliance: boolean;
}

export interface StateSeatSharePlan {
  /** Party IDs and exact constituency counts for one alliance in one state. */
  [partyId: string]: number;
}
