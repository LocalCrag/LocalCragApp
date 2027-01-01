export function getRgbObject(raw: string): any {
  if (!raw) {
    return {
      r: 0,
      g: 0,
      b: 0,
    };
  }
  const matches = raw.match(/rgb\((\d+), ?(\d+), ?(\d+)\)/);
  return {
    r: Number(matches[1]),
    g: Number(matches[2]),
    b: Number(matches[3]),
  };
}

type ExtractedColor = { r: number; g: number; b: number; brightness: number };

const HEX_COLOR = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const NUMBER = '(\\d*\\.?\\d+)';
const SEPARATOR = '\\s*[,\\s]\\s*';
const RGB_COLOR = new RegExp(
  `^rgba?\\(\\s*${NUMBER}${SEPARATOR}${NUMBER}${SEPARATOR}${NUMBER}\\b`,
  'i',
);
const HSL_COLOR = new RegExp(
  `^hsla?\\(\\s*${NUMBER}(?:deg)?${SEPARATOR}${NUMBER}%${SEPARATOR}${NUMBER}%`,
  'i',
);

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const chroma = s * Math.min(l, 1 - l);
  const channel = (n: number) => {
    const k = (n + h / 30) % 12;
    return Math.round(
      255 * (l - chroma * Math.max(-1, Math.min(k - 3, 9 - k, 1))),
    );
  };
  return [channel(0), channel(8), channel(4)];
}

/**
 * Reads the CSS color formats the color pickers produce: hex with 3, 4, 6 or
 * 8 digits, `rgb()`/`rgba()` and `hsl()`/`hsla()`. Alpha is ignored.
 *
 * @return The channels, or null for a value in another format.
 */
function extractColor(color: string): ExtractedColor | null {
  const value = color.trim();
  let rgb: number[] | null = null;

  const hex = HEX_COLOR.exec(value)?.[1];
  const rgbMatch = RGB_COLOR.exec(value);
  const hslMatch = HSL_COLOR.exec(value);
  if (hex) {
    const digits = hex.length <= 4 ? 1 : 2;
    rgb = [0, 1, 2].map((i) => {
      const part = hex.slice(i * digits, (i + 1) * digits);
      return parseInt(digits === 1 ? part + part : part, 16);
    });
  } else if (rgbMatch) {
    rgb = rgbMatch
      .slice(1, 4)
      .map((part) => Math.min(255, Math.round(Number(part))));
  } else if (hslMatch) {
    rgb = hslToRgb(
      Number(hslMatch[1]) % 360,
      Math.min(1, Number(hslMatch[2]) / 100),
      Math.min(1, Number(hslMatch[3]) / 100),
    );
  }
  if (!rgb) {
    return null;
  }

  const [r, g, b] = rgb;
  return { r, g, b, brightness: (r * 299 + g * 587 + b * 114) / 1000 };
}

/**
 * Given a color, calculate an accented variant so an object looks highlighted
 *
 * @param color Color as hex, rgb() or hsl() string, e.g., #abba42. May be undefined
 * @return Hex color string, or undefined if color is undefined or cannot be read
 */
export function highlightColor(color?: string): string | undefined {
  const extracted = color ? extractColor(color) : null;
  if (extracted) {
    const { r, g, b, brightness } = extracted;

    const adjust = brightness < 128 ? 60 : -60;
    const lighten = (value) => Math.min(255, Math.max(0, value + adjust));

    return `#${[lighten(r), lighten(g), lighten(b)]
      .map((c) => c.toString(16).padStart(2, '0'))
      .join('')}`;
  }
  return undefined;
}

/**
 * Given a color, return black or white as text color, depending on what has the better contrast
 *
 * @param color Color as hex, rgb() or hsl() string, e.g., #abba42. May be undefined
 * @param blackOverwrite Optional color to use as black (#000000 if not given)
 * @param whiteOverwrite Optional color to use as white (#ffffff if not given)
 * @return Hex color string, or undefined if color is undefined or cannot be read
 */
export function textColor(
  color?: string,
  blackOverwrite?: string,
  whiteOverwrite?: string,
): string | undefined {
  const black = blackOverwrite || '#000000';
  const white = whiteOverwrite || '#ffffff';
  const extracted = color ? extractColor(color) : null;
  if (extracted) {
    return extracted.brightness < 128 ? white : black;
  }
  return undefined;
}
