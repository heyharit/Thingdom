import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";

/**
 * Portals Sticky Note (N) and Laser Pointer (K) buttons directly inside Excalidraw's
 * main toolbar right alongside Text / Eraser so tablet & desktop users reach them in 1 tap.
 */
export default function ToolbarExtrasPortal({
  containerRef,
  excalidrawAPI,
  activeToolType,
  stickyActive,
  onSelectSticky,
  disabled = false,
}) {
  const [stickySlotEl, setStickySlotEl] = useState(null);
  const [laserSlotEl, setLaserSlotEl] = useState(null);

  useEffect(() => {
    const root = containerRef?.current;
    if (!root || disabled) {
      setStickySlotEl(null);
      setLaserSlotEl(null);
      return;
    }

    let currentStickySlot = null;
    let currentLaserSlot = null;

    const ensureSlots = () => {
      const toolbarRoot = root.querySelector(".excalidraw .App-toolbar");
      if (!toolbarRoot) {
        if (currentStickySlot && !currentStickySlot.isConnected) {
          currentStickySlot = null;
          setStickySlotEl(null);
        }
        if (currentLaserSlot && !currentLaserSlot.isConnected) {
          currentLaserSlot = null;
          setLaserSlotEl(null);
        }
        return;
      }

      const textLabel = toolbarRoot
        .querySelector('[data-testid="toolbar-text"]')
        ?.closest("label.ToolIcon");
      if (textLabel && textLabel.parentNode) {
        if (
          !currentStickySlot ||
          !currentStickySlot.isConnected ||
          currentStickySlot.previousElementSibling !== textLabel
        ) {
          root.querySelectorAll(".ud-sticky-tool-slot").forEach((el) => el.remove());
          const slot = document.createElement("span");
          slot.className = "ud-sticky-tool-slot";
          slot.style.display = "contents";
          textLabel.after(slot);
          currentStickySlot = slot;
          setStickySlotEl(slot);
        }
      }

      const eraserLabel = toolbarRoot
        .querySelector('[data-testid="toolbar-eraser"]')
        ?.closest("label.ToolIcon");
      if (eraserLabel && eraserLabel.parentNode) {
        if (
          !currentLaserSlot ||
          !currentLaserSlot.isConnected ||
          currentLaserSlot.previousElementSibling !== eraserLabel
        ) {
          root.querySelectorAll(".ud-laser-tool-slot").forEach((el) => el.remove());
          const slot = document.createElement("span");
          slot.className = "ud-laser-tool-slot";
          slot.style.display = "contents";
          eraserLabel.after(slot);
          currentLaserSlot = slot;
          setLaserSlotEl(slot);
        }
      }
    };

    ensureSlots();
    const observer = new MutationObserver(() => ensureSlots());
    observer.observe(root, { childList: true, subtree: true });

    return () => {
      observer.disconnect();
      if (currentStickySlot?.isConnected) currentStickySlot.remove();
      if (currentLaserSlot?.isConnected) currentLaserSlot.remove();
      root.querySelectorAll(".ud-sticky-tool-slot, .ud-laser-tool-slot").forEach((el) =>
        el.remove()
      );
      setStickySlotEl(null);
      setLaserSlotEl(null);
    };
  }, [containerRef, disabled, excalidrawAPI]);

  if (disabled) return null;

  const isLaser = activeToolType === "laser" && !stickyActive;

  return (
    <>
      {stickySlotEl &&
        createPortal(
          <label
            className={`ToolIcon Shape ud-sticky-toolbar-btn ${
              stickyActive ? "ud-sticky-toolbar-btn--active" : ""
            }`}
            title="Sticky Note — N"
          >
            <input
              className="ToolIcon_type_radio ToolIcon_size_medium"
              type="checkbox"
              name="ud-toolbar-sticky"
              aria-label="Sticky Note"
              aria-keyshortcuts="N"
              data-testid="ud-toolbar-sticky"
              checked={stickyActive}
              onChange={() => onSelectSticky?.()}
            />
            <div className="ToolIcon__icon" aria-hidden="true">
              <svg
                aria-hidden="true"
                focusable="false"
                role="img"
                viewBox="0 0 24 24"
                fill="none"
                strokeWidth="1.9"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M16 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8Z" />
                <path d="M15 3v4a2 2 0 0 0 2 2h4" />
                <path d="M7.5 11h7" />
                <path d="M7.5 15h4.5" />
              </svg>
              <span className="ToolIcon__keybinding">N</span>
            </div>
          </label>,
          stickySlotEl
        )}

      {laserSlotEl &&
        createPortal(
          <label
            className={`ToolIcon Shape ud-laser-toolbar-btn ${
              isLaser ? "ud-laser-toolbar-btn--active" : ""
            }`}
            title="Laser pointer — K"
          >
            <input
              className="ToolIcon_type_radio ToolIcon_size_medium"
              type="checkbox"
              name="ud-toolbar-laser"
              aria-label="Laser pointer"
              aria-keyshortcuts="K"
              data-testid="ud-toolbar-laser"
              checked={isLaser}
              onChange={() => excalidrawAPI?.setActiveTool({ type: "laser" })}
            />
            <div className="ToolIcon__icon" aria-hidden="true">
              <svg
                aria-hidden="true"
                focusable="false"
                role="img"
                viewBox="0 0 24 24"
                fill="none"
                strokeWidth="2"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="m12 12-9 9" />
                <path d="M15 9l1.5-1.5" />
                <path d="M12 5V3" />
                <path d="M19 12h2" />
                <path d="M17.5 6.5 19 5" />
                <circle cx="14" cy="10" r="1.6" fill="currentColor" stroke="none" />
              </svg>
              <span className="ToolIcon__keybinding">K</span>
            </div>
          </label>,
          laserSlotEl
        )}
    </>
  );
}
