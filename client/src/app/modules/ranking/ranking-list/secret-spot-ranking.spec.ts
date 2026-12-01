import { rankingOpenedOnSecretSpot } from './secret-spot-ranking';

describe('rankingOpenedOnSecretSpot', () => {
  it('locks the toggle for a secret crag', () => {
    expect(rankingOpenedOnSecretSpot({ secret: true }, null)).toBe(true);
  });

  it('locks the toggle for a secret sector', () => {
    expect(rankingOpenedOnSecretSpot(null, { secret: true })).toBe(true);
  });

  it('leaves the toggle free on a public spot and on the global ranking', () => {
    expect(rankingOpenedOnSecretSpot({ secret: false }, null)).toBe(false);
    expect(rankingOpenedOnSecretSpot(null, { secret: false })).toBe(false);
    expect(rankingOpenedOnSecretSpot(null, null)).toBe(false);
    expect(rankingOpenedOnSecretSpot(undefined, undefined)).toBe(false);
  });
});
