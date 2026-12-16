export const DEFAULT_STROKE_COLORS = [
  "#ffffff",
  "#1e1e1e",
  "#e03131",
  "#1971c2",
  "#2f9e44",
  "#f08c00",
];

/**
 * Normalizes a 3-digit or 6-digit hex color string to lowercase `#rrggbb`.
 * Returns `null` for non-hex values (such as `"transparent"`).
 */
export function normalizeHexColor(raw) {
  if (typeof raw !== "string") return null;
  const cleaned = raw.trim().replace(/^#/, "").toLowerCase();
  if (/^[0-9a-f]{3}$/.test(cleaned)) {
    return `#${cleaned[0]}${cleaned[0]}${cleaned[1]}${cleaned[1]}${cleaned[2]}${cleaned[2]}`;
  }
  if (/^[0-9a-f]{6}$/.test(cleaned)) {
    return `#${cleaned}`;
  }
  return null;
}

function rgbToHex(r, g, b) {
  const clamp = (n) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    "#" +
    [clamp(r), clamp(g), clamp(b)]
      .map((n) => n.toString(16).padStart(2, "0"))
      .join("")
  );
}

function hexToRgb(hex) {
  const norm = normalizeHexColor(hex);
  if (!norm) return null;
  return [
    parseInt(norm.slice(1, 3), 16),
    parseInt(norm.slice(3, 5), 16),
    parseInt(norm.slice(5, 7), 16),
  ];
}

// W3C Filter Effects 180deg hue rotation linear RGB matrix
function hueRotate180(r, g, b) {
  return [
    -0.574 * r + 1.43 * g + 0.144 * b,
    0.426 * r + 0.43 * g + 0.144 * b,
    0.426 * r + 1.43 * g - 0.856 * b,
  ];
}

/**
 * Converts a user-facing visual hex (e.g. `#ffffff` for white ink) into the
 * Excalidraw canvas color required so CSS `invert(93%) hue-rotate(180deg)`
 * renders that visual color accurately in Dark Mode.
 */
export function visualHexToCanvasHex(visualHex, isDark) {
  const norm = normalizeHexColor(visualHex);
  if (!norm) return visualHex || "#1e1e1e";
  if (!isDark) return norm;
  if (norm === "#ffffff") return "#000000";
  if (norm === "#000000") return "#ffffff";
  const rgb = hexToRgb(norm);
  if (!rgb) return norm;
  const [hr, hg, hb] = hueRotate180(rgb[0], rgb[1], rgb[2]);
  return rgbToHex((237.15 - hr) / 0.86, (237.15 - hg) / 0.86, (237.15 - hb) / 0.86);
}

/**
 * Converts an Excalidraw stored `strokeColor` back to its visual on-screen hex
 * for swatch highlights and hex readouts under Dark or Light Mode.
 */
export function canvasHexToVisualHex(canvasHex, isDark) {
  const norm = normalizeHexColor(canvasHex);
  if (!norm) return isDark ? "#ffffff" : "#1e1e1e";
  if (!isDark) return norm;
  if (norm === "#000000") return "#ffffff";
  if (norm === "#ffffff") return "#000000";
  const rgb = hexToRgb(norm);
  if (!rgb) return norm;
  const ir = 237.15 - 0.86 * rgb[0];
  const ig = 237.15 - 0.86 * rgb[1];
  const ib = 237.15 - 0.86 * rgb[2];
  const [vr, vg, vb] = hueRotate180(ir, ig, ib);
  return rgbToHex(vr, vg, vb);
}

/**
 * Validates and deduplicates custom stroke color palettes.
 */
export function normalizeStrokeColorsList(colors) {
  const list = Array.isArray(colors) ? colors : DEFAULT_STROKE_COLORS;
  const out = [];
  const seen = new Set();
  for (const c of list) {
    const norm = normalizeHexColor(c);
    if (norm && !seen.has(norm)) {
      seen.add(norm);
      out.push(norm);
    }
  }
  return out.length > 0 ? out : [...DEFAULT_STROKE_COLORS];
}

/**
 * Resolves the canonical visual hex matching an active Excalidraw canvas color,
 * preferring any exact palette swatch match so `#ff4d6d` or `#ffffff` retains its exact hex label.
 */
export function resolveActiveVisualHex(canvasHex, paletteColors, isDark) {
  const normCanvas = normalizeHexColor(canvasHex);
  if (normCanvas && Array.isArray(paletteColors)) {
    const exactMatch = paletteColors.find(
      (c) => visualHexToCanvasHex(c, isDark) === normCanvas
    );
    if (exactMatch) return exactMatch;
  }
  return canvasHexToVisualHex(canvasHex, isDark);
}
