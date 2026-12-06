/** Support ("Saya juga kena") thresholds that mark a report as a citizen priority. */
export const PRIORITY_THRESHOLDS = [25, 100, 250] as const;

export function priorityLevel(count: number): 0 | 1 | 2 | 3 {
  if (count >= PRIORITY_THRESHOLDS[2]) return 3;
  if (count >= PRIORITY_THRESHOLDS[1]) return 2;
  if (count >= PRIORITY_THRESHOLDS[0]) return 1;
  return 0;
}
