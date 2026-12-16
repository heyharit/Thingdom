import React, { useEffect, useMemo, useState } from "react";
import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import {
  MousePointer2,
  Hand,
  Pencil,
  Eraser,
  Crosshair,
  StickyNote,
  Type,
  Square,
  Circle,
  Diamond,
  ArrowUpRight,
  Minus,
  PenTool,
  Undo2,
  Redo2,
  SlidersHorizontal,
  Check,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowDown,
  X,
} from "lucide-react";
import {
  STROKE_WIDTH_PRESETS,
  PRESSURE_MODES,
  StrokeColorPalette,
  useStrokeColorsStore,
} from "./InspectorPanels.jsx";
import { resolveActiveVisualHex } from "../lib/strokeColors.js";

export const DOCK_SIDE_OPTIONS = [
  { id: "left", label: "Left", Icon: ArrowLeft },
  { id: "top", label: "Top", Icon: ArrowUp },
  { id: "bottom", label: "Bottom", Icon: ArrowDown },
  { id: "right", label: "Right", Icon: ArrowRight },
];

export const DOCK_TOOL_CATALOG = [
  { id: "selection", label: "Select", hint: "V", kind: "tool", Icon: MousePointer2 },
  { id: "hand", label: "Hand / Pan", hint: "H", kind: "tool", Icon: Hand },
  { id: "freedraw", label: "Draw", hint: "P", kind: "tool", Icon: Pencil },
  { id: "eraser", label: "Eraser", hint: "E", kind: "tool", Icon: Eraser },
  { id: "laser", label: "Laser", hint: "K", kind: "tool", Icon: Crosshair },
  { id: "sticky", label: "Sticky Note", hint: "N", kind: "sticky", Icon: StickyNote },
  { id: "text", label: "Text", hint: "T", kind: "tool", Icon: Type },
  { id: "rectangle", label: "Rectangle", hint: "R", kind: "tool", Icon: Square },
  { id: "ellipse", label: "Circle", hint: "O", kind: "tool", Icon: Circle },
  { id: "diamond", label: "Diamond", hint: "D", kind: "tool", Icon: Diamond },
  { id: "arrow", label: "Arrow", hint: "A", kind: "tool", Icon: ArrowUpRight },
  { id: "line", label: "Line", hint: "L", kind: "tool", Icon: Minus },
  { id: "style", label: "Ink Style", hint: "Color & Width", kind: "style", Icon: Pencil },
  { id: "penMode", label: "Pen Mode", hint: "Palm Reject", kind: "penMode", Icon: PenTool },
  { id: "undo", label: "Undo", hint: "Ctrl+Z", kind: "action", Icon: Undo2 },
  { id: "redo", label: "Redo", hint: "Ctrl+Y", kind: "action", Icon: Redo2 },
];

/**
 * Edge-dockable customizable Clean Interface toolbar (Left / Top / Bottom / Right)
 * letting users pick exactly which drawing tools and actions appear in focus mode.
 */
export default function CleanDockToolbar({
  visible,
  collapsed,
  config,
  onChangeConfig,
  customizerOpen,
  onToggleCustomizer,
  excalidrawAPI,
  activeToolType,
  stickyMode,
  penMode,
  penPrefs,
  theme,
  onChangePenPrefs,
  onSelectSticky,
  onClearSticky,
  onUndo,
  onRedo,
  isShareViewing = false,
}) {
  const [styleOpen, setStyleOpen] = useState(false);
  const paletteColors = useStrokeColorsStore();

  const side = config?.side || "left";
  const selectedToolIds = config?.tools || [];

  const activeItems = useMemo(() => {
    const enabled = new Set(selectedToolIds);
    return DOCK_TOOL_CATALOG.filter((item) => {
      if (!enabled.has(item.id)) return false;
      if (isShareViewing && item.kind !== "action" && item.id !== "hand" && item.id !== "laser") {
        return item.id === "selection";
      }
      return true;
    });
  }, [selectedToolIds, isShareViewing]);

  useEffect(() => {
    if (!visible || collapsed) {
      setStyleOpen(false);
    }
  }, [visible, collapsed]);

  useEffect(() => {
    if (!visible) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        if (styleOpen) setStyleOpen(false);
        if (customizerOpen) onToggleCustomizer?.(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [visible, styleOpen, customizerOpen, onToggleCustomizer]);

  const [, setInkRevision] = useState(0);

  if (!visible) return null;

  const appState = excalidrawAPI?.getAppState?.();
  const currentStrokeColor = appState?.currentItemStrokeColor || "#1e1e1e";
  const currentStrokeWidth = Number(appState?.currentItemStrokeWidth) || 2;

  const isToolActive = (item) => {
    if (item.kind === "sticky") return stickyMode;
    if (item.kind === "style") return styleOpen;
    if (item.kind === "penMode") return Boolean(penMode);
    if (item.kind === "tool") return !stickyMode && activeToolType === item.id;
    return false;
  };

  const handleItemClick = (item) => {
    if (item.id === "undo") {
      onUndo?.();
      return;
    }
    if (item.id === "redo") {
      onRedo?.();
      return;
    }
    if (item.id === "penMode") {
      if (!excalidrawAPI) return;
      excalidrawAPI.updateScene({
        appState: { penMode: !penMode, penDetected: true },
        captureUpdate: CaptureUpdateAction.NEVER,
      });
      return;
    }
    if (item.id === "style") {
      setStyleOpen((prev) => !prev);
      onToggleCustomizer?.(false);
      return;
    }
    setStyleOpen(false);
    if (item.id === "sticky") {
      onSelectSticky?.();
      return;
    }
    onClearSticky?.();
    excalidrawAPI?.setActiveTool({ type: item.id });
  };

  const handleToggleToolId = (toolId) => {
    const exists = selectedToolIds.includes(toolId);
    if (exists && selectedToolIds.length <= 1) return;
    const nextTools = exists
      ? selectedToolIds.filter((id) => id !== toolId)
      : [...selectedToolIds, toolId];
    onChangeConfig?.({ side, tools: nextTools });
  };

  const handleUpdateInkState = (patch) => {
    if (!excalidrawAPI) return;
    excalidrawAPI.updateScene({
      appState: patch,
      captureUpdate: CaptureUpdateAction.NEVER,
    });
    setInkRevision((v) => v + 1);
    requestAnimationFrame(() => setInkRevision((v) => v + 1));
  };

  const isDark = theme === "dark";
  const visualDotColor = resolveActiveVisualHex(currentStrokeColor, paletteColors, isDark);

  return (
    <>
      <div
        className={`ud-clean-dock ud-clean-dock--${side}`}
        data-testid="ud-clean-dock"
        data-side={side}
        role="toolbar"
        aria-label="Custom Clean Interface Toolbar"
        onPointerDown={(e) => e.stopPropagation()}
      >
        {activeItems.map((item) => {
          const Icon = item.Icon;
          const active = isToolActive(item);
          const isLaserActive = item.id === "laser" && active;
          return (
            <button
              key={item.id}
              type="button"
              className={`ud-clean-dock-btn ${active ? "ud-clean-dock-btn--active" : ""} ${
                isLaserActive ? "ud-clean-dock-btn--laser" : ""
              }`}
              data-testid={`ud-dock-btn-${item.id}`}
              aria-label={item.label}
              aria-pressed={item.kind !== "action" ? active : undefined}
              title={`${item.label} (${item.hint})`}
              onClick={() => handleItemClick(item)}
            >
              {item.id === "style" ? (
                <span
                  className="ud-dock-color-dot"
                  style={{ backgroundColor: visualDotColor }}
                />
              ) : (
                <Icon size={18} />
              )}
            </button>
          );
        })}

        <div className="ud-clean-dock-divider" aria-hidden="true" />

        <button
          type="button"
          className={`ud-clean-dock-btn ${customizerOpen ? "ud-clean-dock-btn--active" : ""}`}
          data-testid="ud-dock-customize"
          aria-label="Customize toolbar"
          aria-expanded={customizerOpen}
          title="Customize toolbar position & tools"
          onClick={() => {
            setStyleOpen(false);
            onToggleCustomizer?.((prev) => !prev);
          }}
        >
          <SlidersHorizontal size={17} />
        </button>
      </div>

      {styleOpen && !collapsed && (
        <div
          className={`ud-dock-popover ud-dock-popover--style ud-dock-popover--from-${side}`}
          data-testid="ud-dock-style-popover"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="ud-dock-popover-head">
            <span>Ink & Pen Style</span>
            <button
              type="button"
              className="ud-dock-close-btn"
              onClick={() => setStyleOpen(false)}
              aria-label="Close ink style"
            >
              <X size={14} />
            </button>
          </div>

          <div className="ud-dock-style-section">
            <div className="ud-dock-style-label">Stroke Color</div>
            <StrokeColorPalette
              canvasColor={currentStrokeColor}
              isDark={isDark}
              compact
              onSelectCanvasColor={(hex) => handleUpdateInkState({ currentItemStrokeColor: hex })}
            />
          </div>

          <div className="ud-dock-style-section">
            <div className="ud-dock-style-label">
              <span>Stroke Width</span>
              <strong>{currentStrokeWidth}px</strong>
            </div>
            <div className="ud-dock-chip-row">
              {STROKE_WIDTH_PRESETS.map(({ value: w, label }) => (
                <button
                  key={w}
                  type="button"
                  className={`ud-dock-mini-btn ${
                    Math.abs(currentStrokeWidth - w) < 0.05 ? "ud-dock-mini-btn--active" : ""
                  }`}
                  onClick={() => handleUpdateInkState({ currentItemStrokeWidth: w })}
                >
                  {label}
                </button>
              ))}
            </div>
            <input
              type="range"
              min="0.5"
              max="24"
              step="0.5"
              value={currentStrokeWidth}
              className="ud-stroke-slider"
              aria-label="Custom stroke width"
              onChange={(e) =>
                handleUpdateInkState({ currentItemStrokeWidth: parseFloat(e.target.value) })
              }
            />
          </div>

          <div className="ud-dock-style-section">
            <div className="ud-dock-style-label">Writing & Pressure</div>
            <div className="ud-dock-chip-row">
              <button
                type="button"
                className={`ud-dock-mini-btn ${penPrefs?.fastInk ? "ud-dock-mini-btn--active" : ""}`}
                onClick={() => onChangePenPrefs?.({ ...penPrefs, fastInk: !penPrefs?.fastInk })}
              >
                {penPrefs?.fastInk ? "Fast Ink (0ms)" : "Classic Ink"}
              </button>
              {PRESSURE_MODES.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  title={opt.hint}
                  className={`ud-dock-mini-btn ${
                    penPrefs?.pressureMode === opt.id ? "ud-dock-mini-btn--active" : ""
                  }`}
                  onClick={() => onChangePenPrefs?.({ ...penPrefs, pressureMode: opt.id })}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {customizerOpen && (
        <div
          className="ud-dock-popover ud-dock-popover--customizer"
          data-testid="ud-dock-customizer"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="ud-dock-popover-head">
            <span>Customize Clean Toolbar</span>
            <button
              type="button"
              className="ud-dock-close-btn"
              onClick={() => onToggleCustomizer?.(false)}
              aria-label="Close toolbar customizer"
            >
              <X size={15} />
            </button>
          </div>

          <div className="ud-dock-style-section">
            <div className="ud-dock-style-label">Dock Position</div>
            <div className="ud-dock-side-grid">
              {DOCK_SIDE_OPTIONS.map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  className={`ud-dock-side-btn ${side === id ? "ud-dock-side-btn--active" : ""}`}
                  data-testid={`ud-dock-side-${id}`}
                  aria-pressed={side === id}
                  onClick={() => onChangeConfig?.({ side: id, tools: selectedToolIds })}
                >
                  <Icon size={15} />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="ud-dock-style-section">
            <div className="ud-dock-style-label">
              <span>Quick Presets</span>
            </div>
            <div className="ud-dock-chip-row">
              <button
                type="button"
                className="ud-dock-mini-btn"
                data-testid="ud-dock-preset-minimal"
                onClick={() =>
                  onChangeConfig?.({ side, tools: ["freedraw", "eraser", "laser", "undo"] })
                }
              >
                Minimal Ink (Draw, Eraser, Laser, Undo)
              </button>
              <button
                type="button"
                className="ud-dock-mini-btn"
                data-testid="ud-dock-preset-standard"
                onClick={() =>
                  onChangeConfig?.({
                    side,
                    tools: ["selection", "freedraw", "eraser", "laser", "sticky", "style", "undo", "redo"],
                  })
                }
              >
                Standard Set
              </button>
            </div>
          </div>

          <div className="ud-dock-style-section">
            <div className="ud-dock-style-label">
              <span>Select Tools</span>
              <strong>{selectedToolIds.length} active</strong>
            </div>
            <div className="ud-dock-tool-picker-grid">
              {DOCK_TOOL_CATALOG.map((item) => {
                const Icon = item.Icon;
                const checked = selectedToolIds.includes(item.id);
                const disableRemove = checked && selectedToolIds.length <= 1;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`ud-dock-tool-opt ${checked ? "ud-dock-tool-opt--active" : ""}`}
                    data-testid={`ud-dock-opt-${item.id}`}
                    aria-pressed={checked}
                    disabled={disableRemove}
                    onClick={() => handleToggleToolId(item.id)}
                  >
                    <Icon size={15} />
                    <span className="ud-dock-tool-opt-label">{item.label}</span>
                    {checked && <Check size={13} className="ud-dock-tool-opt-check" />}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            className="ud-dock-done-btn"
            data-testid="ud-dock-customizer-done"
            onClick={() => onToggleCustomizer?.(false)}
          >
            Done
          </button>
        </div>
      )}
    </>
  );
}
