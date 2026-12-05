import { allianceShort } from "@/lib/party-style";

/** Names a lone BJP or INC always carries in a State election, even when it contests without partners. */
export const RESERVED_SOLO_NAMES = ["NDA", "INDIA Alliance"];

export const isReservedSoloName = (name: string) => RESERVED_SOLO_NAMES.includes(name.trim());

/** A group that is shown as an alliance: a real alliance, or a lone BJP/INC under its reserved name. */
export function isShownAsAlliance(g: { type: string; name: string }): boolean {
  if (g.name.trim().toLowerCase() === "independent") return false;
  return g.type !== "INDEPENDENT" || isReservedSoloName(g.name);
}

/** Label for setup headers: a lone BJP is NDA, a lone INC is INDIA Alliance, otherwise the stored name. */
export function setupAllianceLabel(partyId: string, allianceName: string): string {
  if (allianceName.trim().toLowerCase() !== "independent") return allianceShort(allianceName);
  return partyId === "BJP" ? "N.D.A" : partyId === "INC" ? "I.N.D.I.A" : allianceName;
}
