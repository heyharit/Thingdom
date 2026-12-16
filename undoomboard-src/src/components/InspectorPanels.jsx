import React, { useState, useSyncExternalStore } from "react";
import { CaptureUpdateAction, newElementWith } from "@excalidraw/excalidraw";
import { Plus, Minus, X, Check } from "lucide-react";
import { DEFAULT_PEN_PREFS, normalizePenPrefs } from "../lib/storage.js";
import {
  DEFAULT_STROKE_COLORS,
  normalizeHexColor,
  normalizeStrokeColorsList,
  visualHexToCanvasHex,
  resolveActiveVisualHex,
} from "../lib/strokeColors.js";

export const STROKE_WIDTH_PRESETS = [
  { value: 1, label: "1" },
  { value: 2, label: "2" },
  { value: 4, label: "4" },
  { value: 8, label: "8" },
];

export const PRESSURE_MODES = [
  { id: "pen", label: "Pen", hint: "Use stylus hardware pressure sensitivity" },
  { id: "simulated", label: "Auto", hint: "Simulate brush tapering from stroke speed" },
  { id: "uniform", label: "Flat", hint: "Constant-width gel pen without taper" },
];

const STYLUS_BUTTON_OPTIONS = [
  { id: "eraser", label: "Eraser", hint: "Hold pen side button to erase" },
  { id: "laser", label: "Laser", hint: "Hold pen side button for laser pointer" },
  { id: "selection", label: "Select", hint: "Hold pen side button to select" },
  { id: "undo", label: "Undo", hint: "Tap pen side button to undo" },
  { id: "off", label: "Off", hint: "Ignore stylus button" },
];

// Tiny external store so Excalidraw-hosted PanelComponents stay 100% reactive
let currentPenPrefs = { ...DEFAULT_PEN_PREFS };
let onPenPrefsChangeCb = null;
const listeners = new Set();

export function setInspectorPenPrefsStore(nextPrefs, onChangeCb = null) {
  currentPenPrefs = normalizePenPrefs(nextPrefs);
  if (onChangeCb !== undefined && onChangeCb !== null) {
    onPenPrefsChangeCb = onChangeCb;
  }
  listeners.forEach((l) => l());
}

function updatePenPrefsFromPanel(partial) {
  const updated = normalizePenPrefs({ ...currentPenPrefs, ...partial });
  currentPenPrefs = updated;
  listeners.forEach((l) => l());
  onPenPrefsChangeCb?.(updated);
}

function usePenPrefsStore() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => currentPenPrefs
  );
}

let currentStrokeColors = [...DEFAULT_STROKE_COLORS];
let onStrokeColorsChangeCb = null;
const colorListeners = new Set();

export function setInspectorStrokeColorsStore(nextColors, onChangeCb = null) {
  currentStrokeColors = normalizeStrokeColorsList(nextColors);
  if (onChangeCb !== undefined && onChangeCb !== null) {
    onStrokeColorsChangeCb = onChangeCb;
  }
  colorListeners.forEach((l) => l());
}

function updateStrokeColorsStore(nextColors) {
  const updated = normalizeStrokeColorsList(nextColors);
  currentStrokeColors = updated;
  colorListeners.forEach((l) => l());
  onStrokeColorsChangeCb?.(updated);
}

export function useStrokeColorsStore() {
  return useSyncExternalStore(
    (cb) => {
      colorListeners.add(cb);
      return () => colorListeners.delete(cb);
    },
    () => currentStrokeColors
  );
}

function getActiveStrokeWidth(elements, appState) {
  const selected = elements.filter(
    (el) => !el.isDeleted && appState.selectedElementIds?.[el.id] && "strokeWidth" in el
  );
  if (selected.length === 0) {
    return appState.currentItemStrokeWidth ?? 2;
  }
  const first = selected[0].strokeWidth;
  return selected.every((el) => el.strokeWidth === first) ? first : first;
}

export function createStrokeWidthAction() {
  return {
    name: "changeStrokeWidth",
    label: "labels.strokeWidth",
    trackEvent: false,
    perform: (elements, appState, nextWidth) => {
      const clamped = Math.min(24, Math.max(0.5, Number(nextWidth) || 2));
      const updated = elements.map((el) =>
        appState.selectedElementIds?.[el.id] && "strokeWidth" in el && !el.isDeleted
          ? newElementWith(el, { strokeWidth: clamped })
          : el
      );
      return {
        elements: updated,
        appState: {
          ...appState,
          currentItemStrokeWidth: clamped,
        },
        captureUpdate: CaptureUpdateAction.IMMEDIATELY,
      };
    },
    PanelComponent: ({ elements, appState, updateData }) => {
      const val = getActiveStrokeWidth(elements, appState);
      return (
        <fieldset>
          <legend>Stroke width</legend>
          <div className="ud-inspector-row">
            {STROKE_WIDTH_PRESETS.map((preset) => (
              <button
                key={preset.value}
                type="button"
                className={`ud-inspector-chip ${val === preset.value ? "ud-inspector-chip--active" : ""}`}
                onClick={() => updateData(preset.value)}
                title={`Stroke width ${preset.label}px`}
                data-testid={`strokeWidth-preset-${preset.value}`}
              >
                {preset.label}
              </button>
            ))}
            <span className="ud-inspector-val" data-testid="strokeWidth-value">
              {Number(val).toFixed(val % 1 === 0 ? 0 : 1)}px
            </span>
          </div>
          <input
            type="range"
            className="ud-inspector-slider"
            min={0.5}
            max={24}
            step={0.5}
            value={val}
            aria-label="Custom stroke width"
            data-testid="strokeWidth-slider"
            onChange={(e) => updateData(parseFloat(e.target.value))}
          />
        </fieldset>
      );
    },
  };
}

export function createFreeDrawOptionsAction() {
  return {
    name: "changeStrokeShape",
    label: "Pressure & Pen",
    trackEvent: false,
    perform: (elements, appState, payload) => {
      if (!payload || !payload.pressureMode) {
        return { elements, appState, captureUpdate: CaptureUpdateAction.EVENTUALLY };
      }
      const mode = payload.pressureMode;
      const updated = elements.map((el) => {
        if (!appState.selectedElementIds?.[el.id] || el.isDeleted || el.type !== "freedraw") {
          return el;
        }
        if (mode === "simulated") {
          return newElementWith(el, { simulatePressure: true, pressures: [] });
        }
        if (mode === "uniform") {
          return newElementWith(el, {
            simulatePressure: false,
            pressures: (el.points || []).map(() => 0.5),
          });
        }
        // "pen": keep existing hardware pressures if present, else restore simulated
        const hasRealPressures =
          Array.isArray(el.pressures) && el.pressures.length === (el.points || []).length;
        return newElementWith(el, {
          simulatePressure: !hasRealPressures,
          pressures: hasRealPressures ? el.pressures : [],
        });
      });
      return {
        elements: updated,
        appState,
        captureUpdate: CaptureUpdateAction.IMMEDIATELY,
      };
    },
    PanelComponent: function FreeDrawOptionsPanel({ updateData }) {
      const prefs = usePenPrefsStore();

      return (
        <>
          <fieldset>
            <legend>Writing Mode</legend>
            <div className="ud-inspector-row">
              <button
                type="button"
                className={`ud-inspector-chip ud-inspector-chip--grow ${
                  prefs.fastInk ? "ud-inspector-chip--active" : ""
                }`}
                onClick={() => updatePenPrefsFromPanel({ fastInk: true })}
                title="Direct low-latency GPU ink for stylus writing"
                data-testid="ud-ink-fast"
              >
                Fast Ink (0ms)
              </button>
              <button
                type="button"
                className={`ud-inspector-chip ud-inspector-chip--grow ${
                  !prefs.fastInk ? "ud-inspector-chip--active" : ""
                }`}
                onClick={() => updatePenPrefsFromPanel({ fastInk: false })}
                title="Classic Excalidraw live brush stroke"
                data-testid="ud-ink-classic"
              >
                Classic
              </button>
            </div>
          </fieldset>

          <fieldset>
            <legend>Pressure</legend>
            <div className="ud-inspector-row">
              {PRESSURE_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={`ud-inspector-chip ud-inspector-chip--grow ${
                    prefs.pressureMode === m.id ? "ud-inspector-chip--active" : ""
                  }`}
                  onClick={() => {
                    updatePenPrefsFromPanel({ pressureMode: m.id });
                    updateData({ pressureMode: m.id });
                  }}
                  title={m.hint}
                  data-testid={`ud-pressure-${m.id}`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend>Pen Side Button</legend>
            <div className="ud-inspector-row ud-inspector-row--wrap">
              {STYLUS_BUTTON_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`ud-inspector-chip ${
                    prefs.stylusButtonAction === opt.id ? "ud-inspector-chip--active" : ""
                  }`}
                  onClick={() => updatePenPrefsFromPanel({ stylusButtonAction: opt.id })}
                  title={opt.hint}
                  data-testid={`ud-stylus-btn-${opt.id}`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </fieldset>
        </>
      );
    },
  };
}

function getActiveCanvasStrokeColor(elements, appState) {
  const selected = elements.filter(
    (el) => !el.isDeleted && appState.selectedElementIds?.[el.id] && "strokeColor" in el
  );
  if (selected.length > 0) {
    return selected[0].strokeColor || "#1e1e1e";
  }
  return appState.currentItemStrokeColor || (appState.theme === "dark" ? "#000000" : "#1e1e1e");
}

/**
 * True-color Stroke Palette supporting Add (+), Remove (-), native color picker,
 * and automatic Dark-Mode inverse mapping so `#ffffff` draws crisp white ink on dark boards.
 */
export function StrokeColorPalette({
  canvasColor,
  isDark,
  onSelectCanvasColor,
  compact = false,
}) {
  const colors = useStrokeColorsStore();
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState(false);
  const activeVisual = resolveActiveVisualHex(canvasColor, colors, isDark);
  const [hexDraft, setHexDraft] = useState(activeVisual);

  const openAdd = () => {
    setRemoving(false);
    setHexDraft(activeVisual);
    setAdding((prev) => !prev);
  };

  const handleConfirmAdd = (rawInput) => {
    const norm = normalizeHexColor(rawInput ?? hexDraft);
    if (!norm) return;
    if (!colors.includes(norm)) {
      updateStrokeColorsStore([...colors, norm]);
    }
    onSelectCanvasColor?.(visualHexToCanvasHex(norm, isDark));
    setAdding(false);
  };

  const handleRemoveColor = (hexToRemove) => {
    if (colors.length <= 1) return;
    const remaining = colors.filter((c) => c !== hexToRemove);
    updateStrokeColorsStore(remaining);
    if (remaining.length <= 1) {
      setRemoving(false);
    }
    if (hexToRemove === activeVisual) {
      onSelectCanvasColor?.(visualHexToCanvasHex(remaining[0], isDark));
    }
  };

  const pickerValue = normalizeHexColor(hexDraft) || activeVisual || "#ffffff";

  return (
    <div className={`ud-stroke-palette ${compact ? "ud-stroke-palette--compact" : ""}`}>
      <div className="ud-stroke-palette-head">
        <span className="ud-stroke-active-badge" title={`Active ink color ${activeVisual}`}>
          <span
            className="ud-stroke-active-preview"
            style={{ backgroundColor: activeVisual }}
          />
          <span className="ud-stroke-active-hex">{activeVisual}</span>
        </span>
        <div className="ud-stroke-palette-actions">
          <button
            type="button"
            className={`ud-stroke-icon-btn ${adding ? "ud-stroke-icon-btn--active" : ""}`}
            onClick={openAdd}
            title="Add custom stroke color"
            aria-label="Add stroke color"
            data-testid="ud-stroke-add-toggle"
          >
            <Plus size={13} />
          </button>
          <button
            type="button"
            className={`ud-stroke-icon-btn ${removing ? "ud-stroke-icon-btn--danger" : ""}`}
            disabled={colors.length <= 1}
            onClick={() => {
              setAdding(false);
              setRemoving((prev) => !prev);
            }}
            title={removing ? "Done removing colors" : "Remove stroke colors"}
            aria-label={removing ? "Done removing colors" : "Remove stroke colors"}
            data-testid="ud-stroke-edit-toggle"
          >
            {removing ? <Check size={13} /> : <Minus size={13} />}
          </button>
        </div>
      </div>

      <div className="ud-stroke-swatches">
        {colors.map((visualHex) => {
          const isSelected =
            visualHex === activeVisual ||
            visualHexToCanvasHex(visualHex, isDark) === normalizeHexColor(canvasColor);
          return (
            <div key={visualHex} className="ud-stroke-swatch-wrap">
              <button
                type="button"
                className={`ud-stroke-swatch ${isSelected ? "ud-stroke-swatch--active" : ""}`}
                style={{ backgroundColor: visualHex }}
                title={removing ? `Remove ${visualHex}` : visualHex}
                aria-label={removing ? `Remove color ${visualHex}` : `Stroke color ${visualHex}`}
                data-testid={`ud-stroke-swatch-${visualHex.slice(1)}`}
                onClick={() => {
                  if (removing) {
                    handleRemoveColor(visualHex);
                  } else {
                    onSelectCanvasColor?.(visualHexToCanvasHex(visualHex, isDark));
                  }
                }}
              />
              {removing && colors.length > 1 && (
                <button
                  type="button"
                  className="ud-stroke-remove-badge"
                  onClick={() => handleRemoveColor(visualHex)}
                  aria-label={`Delete ${visualHex}`}
                  data-testid={`ud-stroke-remove-${visualHex.slice(1)}`}
                >
                  <X size={9} />
                </button>
              )}
            </div>
          );
        })}
      </div>

      {adding && (
        <div className="ud-stroke-add-bar" data-testid="ud-stroke-add-bar">
          <input
            type="color"
            className="ud-stroke-native-picker"
            value={pickerValue}
            aria-label="Pick stroke color"
            data-testid="ud-stroke-native-picker"
            onChange={(e) => setHexDraft(e.target.value.toLowerCase())}
          />
          <div className="ud-stroke-hex-box">
            <span>#</span>
            <input
              type="text"
              className="ud-stroke-hex-input"
              value={hexDraft.replace(/^#/, "")}
              placeholder="ffffff"
              maxLength={7}
              aria-label="Hex stroke color"
              data-testid="ud-stroke-hex-input"
              onChange={(e) => setHexDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleConfirmAdd();
                } else if (e.key === "Escape") {
                  setAdding(false);
                }
              }}
            />
          </div>
          <button
            type="button"
            className="ud-stroke-add-confirm"
            data-testid="ud-stroke-add-confirm"
            onClick={() => handleConfirmAdd()}
          >
            Add
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * Customizes Excalidraw's built-in Stroke panel so users can add/remove colors
 * and get true `#ffffff` white ink in Dark Mode instead of inverted black.
 */
export function createStrokeColorAction() {
  return {
    name: "changeStrokeColor",
    label: "labels.stroke",
    trackEvent: false,
    perform: (elements, appState, value) => {
      const nextColor =
        typeof value === "string" ? value : value?.currentItemStrokeColor;
      if (!nextColor) {
        return { elements, appState, captureUpdate: CaptureUpdateAction.EVENTUALLY };
      }
      const updated = elements.map((el) => {
        if (!el || el.isDeleted) return el;
        const isSelected =
          Boolean(appState.selectedElementIds?.[el.id]) ||
          (el.type === "text" &&
            el.containerId &&
            Boolean(appState.selectedElementIds?.[el.containerId]));
        return isSelected && "strokeColor" in el
          ? newElementWith(el, { strokeColor: nextColor })
          : el;
      });
      return {
        elements: updated,
        appState: {
          ...appState,
          currentItemStrokeColor: nextColor,
        },
        captureUpdate: CaptureUpdateAction.IMMEDIATELY,
      };
    },
    PanelComponent: function StrokeColorPanel({ elements, appState, updateData }) {
      const isDark = appState?.theme === "dark";
      const canvasColor = getActiveCanvasStrokeColor(elements, appState);
      return (
        <fieldset className="ud-stroke-fieldset">
          <legend>Stroke</legend>
          <StrokeColorPalette
            canvasColor={canvasColor}
            isDark={isDark}
            onSelectCanvasColor={(hex) => updateData(hex)}
          />
        </fieldset>
      );
    },
  };
}
