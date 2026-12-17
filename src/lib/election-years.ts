/**
 * The next election each state or union territory goes to, counting five-year terms from its latest election
 * (the 2026 round: Assam, Kerala, Tamil Nadu, West Bengal and Puducherry; Bihar and Delhi voted in 2025;
 * Jammu and Kashmir, Haryana, Maharashtra, Jharkhand and the 2024 round voted in 2024, and so on).
 */
export const ASSEMBLY_NEXT_ELECTION_YEAR: Record<string, number> = {
  "Goa": 2027, "Gujarat": 2027, "Himachal Pradesh": 2027, "Manipur": 2027, "Punjab": 2027, "Uttar Pradesh": 2027, "Uttarakhand": 2027,
  "Chhattisgarh": 2028, "Karnataka": 2028, "Madhya Pradesh": 2028, "Meghalaya": 2028, "Mizoram": 2028, "Nagaland": 2028, "Rajasthan": 2028, "Telangana": 2028, "Tripura": 2028,
  "Andhra Pradesh": 2029, "Arunachal Pradesh": 2029, "Haryana": 2029, "Jammu and Kashmir": 2029, "Jharkhand": 2029, "Maharashtra": 2029, "Odisha": 2029, "Sikkim": 2029,
  "Bihar": 2030, "Delhi": 2030,
  "Assam": 2031, "Kerala": 2031, "Puducherry": 2031, "Tamil Nadu": 2031, "West Bengal": 2031,
};

export const LOK_SABHA_ELECTION_YEAR = 2029;

export function assemblyElectionYear(state: string): number {
  return ASSEMBLY_NEXT_ELECTION_YEAR[state] ?? 2029;
}
