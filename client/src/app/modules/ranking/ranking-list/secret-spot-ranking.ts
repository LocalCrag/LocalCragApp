/**
 * Rankings for a secret crag or sector only include secret lines.
 * The "include secret spots" switch has to stay on there.
 */
export function rankingOpenedOnSecretSpot(
  crag: { secret?: boolean } | null | undefined,
  sector: { secret?: boolean } | null | undefined,
): boolean {
  return crag?.secret === true || sector?.secret === true;
}
