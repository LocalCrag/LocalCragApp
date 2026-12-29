import { condiDaySky, condiSky, CondiSkyDay, CondiSkyHour } from './condi-sky';

const day: CondiSkyDay = {
  local_date: '2026-06-15',
  sunrise_at: '2026-06-15T05:00:00Z',
  sunset_at: '2026-06-15T21:00:00Z',
};

function hour(patch: Partial<CondiSkyHour> = {}): CondiSkyHour {
  return {
    valid_at: '2026-06-15T12:00:00Z',
    temperature_c: 15,
    rain_mm: 0,
    rain_probability_pct: 0,
    cloud_cover_pct: 0,
    solar_radiation_pct: 50,
    ...patch,
  };
}

describe('condiSky', () => {
  it('shows rain from amount or probability', () => {
    expect(condiSky(hour({ rain_mm: 0.1 }), day)).toBe('rain');
    expect(condiSky(hour({ rain_probability_pct: 55 }), day)).toBe('rain');
    expect(
      condiSky(hour({ rain_mm: 0.09, rain_probability_pct: 54 }), day),
    ).toBe('clear');
  });

  it('turns precipitation at or below 0 °C into snow', () => {
    expect(condiSky(hour({ rain_mm: 1, temperature_c: 0 }), day)).toBe('snow');
    expect(condiSky(hour({ rain_mm: 1, temperature_c: null }), day)).toBe(
      'rain',
    );
  });

  it.each([
    [0, 'clear'],
    [24, 'clear'],
    [25, 'partlyCloudy'],
    [69, 'partlyCloudy'],
    [70, 'cloudy'],
    [null, 'clear'],
  ])('daytime clouds %s → %s', (clouds, expected) => {
    expect(condiSky(hour({ cloud_cover_pct: clouds }), day)).toBe(expected);
  });

  it.each([
    [0, 'night'],
    [25, 'nightCloudy'],
    [70, 'cloudy'],
  ])('night clouds %s → %s', (clouds, expected) => {
    expect(
      condiSky(
        hour({ valid_at: '2026-06-15T22:00:00Z', cloud_cover_pct: clouds }),
        day,
      ),
    ).toBe(expected);
  });

  it('treats sunrise as day and sunset as night', () => {
    expect(condiSky(hour({ valid_at: day.sunrise_at! }), day)).toBe('clear');
    expect(condiSky(hour({ valid_at: day.sunset_at! }), day)).toBe('night');
  });

  it('uses solar radiation without sun times', () => {
    expect(condiSky(hour({ solar_radiation_pct: 0 }), undefined)).toBe('night');
    expect(condiSky(hour({ solar_radiation_pct: 10 }), undefined)).toBe(
      'clear',
    );
    expect(condiSky(hour({ solar_radiation_pct: null }), undefined)).toBe(
      'night',
    );
  });
});

describe('condiDaySky', () => {
  it('uses the most common daytime sky and ignores night hours', () => {
    const hours = [
      hour({ valid_at: '2026-06-15T02:00:00Z', rain_mm: 5 }),
      hour({ valid_at: '2026-06-15T03:00:00Z', rain_mm: 5 }),
      hour({ valid_at: '2026-06-15T10:00:00Z', cloud_cover_pct: 50 }),
      hour({ valid_at: '2026-06-15T11:00:00Z', cloud_cover_pct: 50 }),
      hour({ valid_at: '2026-06-15T12:00:00Z' }),
    ];
    expect(condiDaySky(day, hours)).toBe('partlyCloudy');
  });

  it('breaks ties by severity', () => {
    const hours = [
      hour({ valid_at: '2026-06-15T10:00:00Z' }),
      hour({ valid_at: '2026-06-15T11:00:00Z', rain_mm: 2 }),
    ];
    expect(condiDaySky(day, hours)).toBe('rain');
  });

  it('falls back to night hours when there are no daytime hours', () => {
    expect(condiDaySky(day, [hour({ valid_at: '2026-06-15T23:00:00Z' })])).toBe(
      'night',
    );
  });

  it('maps explanation factors when no hours exist', () => {
    expect(
      condiDaySky(
        { ...day, explanation: { factors: ['snow', 'showers'] } },
        [],
      ),
    ).toBe('snow');
    expect(
      condiDaySky({ ...day, explanation: { factors: ['showers'] } }, []),
    ).toBe('rain');
    expect(condiDaySky({ ...day, explanation: null }, [])).toBe('cloudy');
  });
});
