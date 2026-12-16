import { convertToExcalidrawElements } from "@excalidraw/excalidraw";

export const STICKY_NOTE_PRESETS = [
  { id: "yellow", label: "Yellow", bg: "#fff3bf", stroke: "#e67700", text: "#1e1e1e" },
  { id: "orange", label: "Peach", bg: "#ffe8cc", stroke: "#d9480f", text: "#1e1e1e" },
  { id: "pink", label: "Pink", bg: "#ffdeeb", stroke: "#c2255c", text: "#1e1e1e" },
  { id: "blue", label: "Sky", bg: "#d0ebff", stroke: "#1971c2", text: "#1e1e1e" },
  { id: "green", label: "Mint", bg: "#d3f9d8", stroke: "#2b8a3e", text: "#1e1e1e" },
  { id: "purple", label: "Lilac", bg: "#e5dbff", stroke: "#6741d9", text: "#1e1e1e" },
];

export function getStickyPreset(colorId) {
  return STICKY_NOTE_PRESETS.find((p) => p.id === colorId) || STICKY_NOTE_PRESETS[0];
}

let measureCtx = null;
function getMeasureCtx() {
  if (!measureCtx && typeof document !== "undefined") {
    const c = document.createElement("canvas");
    measureCtx = c.getContext("2d");
  }
  return measureCtx;
}

function estimateWrappedLines(text, maxWidth, fontSize) {
  const ctx = getMeasureCtx();
  const paragraphs = (text || "").split("\n");
  if (!ctx || maxWidth <= 20) return paragraphs.length;
  ctx.font = `500 ${fontSize}px Assistant, system-ui, sans-serif`;

  let lines = 0;
  for (const para of paragraphs) {
    if (!para) {
      lines += 1;
      continue;
    }
    const words = para.split(/\s+/);
    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else if (!current) {
        // Single long token wraps across multiple lines
        lines += Math.max(1, Math.ceil(ctx.measureText(word).width / maxWidth));
      } else {
        lines += 1;
        current = word;
      }
    }
    if (current) lines += 1;
  }
  return Math.max(1, lines);
}

/**
 * Computes auto-fitted fontSize (stepping down from fontSizeMax to 15px floor)
 * and expands container height if text continues to overflow at minimum font size.
 */
export function computeStickyNoteLayout(container, textContent) {
  const paddingX = 28;
  const paddingY = 28;
  const maxWidth = Math.max(60, (container.width || 200) - paddingX);
  const ceiling = container.customData?.fontSizeMax || 22;
  const floor = 15;
  const stepSizes = [];
  for (let fs = ceiling; fs >= floor; fs -= 2) {
    stepSizes.push(fs);
  }
  if (stepSizes[stepSizes.length - 1] !== floor) {
    stepSizes.push(floor);
  }

  for (const fs of stepSizes) {
    const lines = estimateWrappedLines(textContent, maxWidth, fs);
    const neededHeight = lines * fs * 1.28 + paddingY;
    if (neededHeight <= (container.height || 200)) {
      return { fontSize: fs, height: container.height };
    }
  }

  const floorLines = estimateWrappedLines(textContent, maxWidth, floor);
  const expandedHeight = Math.max(
    container.height || 200,
    Math.ceil(floorLines * floor * 1.28 + paddingY)
  );
  return { fontSize: floor, height: expandedHeight };
}

/**
 * Creates a rounded flat-filled Sticky Note element compatible with Excalidraw's
 * bound text editing, selection, export, and cloud sync.
 */
export function createStickyNoteElement({
  x,
  y,
  width = 204,
  height = 196,
  colorId = "yellow",
}) {
  const preset = getStickyPreset(colorId);
  const [rect] = convertToExcalidrawElements(
    [
      {
        type: "rectangle",
        x,
        y,
        width: Math.max(120, width),
        height: Math.max(110, height),
        backgroundColor: preset.bg,
        strokeColor: preset.stroke,
        fillStyle: "solid",
        strokeWidth: 1.5,
        roughness: 0,
        roundness: { type: 3 },
        customData: {
          undoomingSticky: true,
          stickyColorId: preset.id,
          fontSizeMax: 22,
        },
      },
    ],
    { regenerateIds: true }
  );
  return rect;
}
