import React, { useEffect, useRef } from "react";
import { LaserPointer } from "@excalidraw/laser-pointer";
import {
  DEFAULT_LASER_COLOR,
  sceneCoordsToViewportCoords,
  viewportCoordsToSceneCoords,
} from "@excalidraw/excalidraw";

const GRACE_AFTER_LIFT_MS = 1200;
const FADE_DURATION_MS = 900;
const DOT_FADE_MS = 550;
const TAIL_WIPE_WINDOW = 0.25;

/**
 * Convert polygon points returned by LaserPointer.getStrokeOutline into a closed SVG path.
 */
function pointsToSvgPath(points) {
  if (!points || points.length === 0) return "";
  if (points.length === 1) {
    const [x, y] = points[0];
    return `M ${x.toFixed(2)} ${y.toFixed(2)} Z`;
  }
  const mid = (a, b) => ((a + b) / 2).toFixed(2);
  let d = `M ${points[0][0].toFixed(2)} ${points[0][1].toFixed(2)} Q `;
  for (let i = 0; i < points.length; i++) {
    const p0 = points[i];
    const p1 = points[(i + 1) % points.length];
    d += `${p0[0].toFixed(2)} ${p0[1].toFixed(2)} ${mid(p0[0], p1[0])} ${mid(p0[1], p1[1])} `;
  }
  return d + "Z";
}

function createHoldLaserEntry(pointerId) {
  const entry = {
    pointerId,
    // null = hold indefinitely (while drawing, waiting during multi-stroke, or pinned)
    // number = timestamp when fade begins
    fadeStartsAt: null,
    laser: null,
  };

  entry.laser = new LaserPointer({
    size: 2.2,
    streamline: 0.4,
    simplify: 0,
    keepHead: false,
    sizeMapping: ({ currentIndex, totalLength }) => {
      if (entry.fadeStartsAt === null) {
        return 1;
      }

      const now = performance.now();
      if (now < entry.fadeStartsAt) {
        return 1;
      }

      const elapsed = now - entry.fadeStartsAt;
      if (totalLength <= 2) {
        return Math.max(0, 1 - elapsed / DOT_FADE_MS);
      }

      const wipeRatio = Math.min(1 + TAIL_WIPE_WINDOW, elapsed / FADE_DURATION_MS);
      const pointRatio = currentIndex / Math.max(1, totalLength - 1);
      const raw = (pointRatio + TAIL_WIPE_WINDOW - wipeRatio) / TAIL_WIPE_WINDOW;
      return Math.max(0, Math.min(1, raw));
    },
  });

  return entry;
}

/**
 * Custom SVG laser trail overlay supporting:
 * - "hold": stays visible across multi-stroke drawings (e.g. arrow shaft + arrowhead),
 *           waits GRACE_AFTER_LIFT_MS after your final lift, then wipes from start.
 * - "pin": keeps all laser strokes visible indefinitely until cleared or Esc pressed.
 */
export default function HoldLaserOverlay({
  excalidrawAPI,
  mode,
  clearSignal,
  onTrailsCountChange,
}) {
  const pathRef = useRef(null);
  const rafRef = useRef(null);
  const graceTimerRef = useRef(null);
  const activeEntryRef = useRef(null);
  const entriesRef = useRef([]);
  const activeTouchIdsRef = useRef(new Set());
  const modeRef = useRef(mode);
  const lastCountRef = useRef(0);
  const scheduleRenderRef = useRef(null);

  const enabled = mode === "hold" || mode === "pin";

  const notifyCount = () => {
    const count = entriesRef.current.length + (activeEntryRef.current ? 1 : 0);
    if (count !== lastCountRef.current) {
      lastCountRef.current = count;
      if (onTrailsCountChange) onTrailsCountChange(count);
    }
  };

  const clearTimers = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (graceTimerRef.current !== null) {
      clearTimeout(graceTimerRef.current);
      graceTimerRef.current = null;
    }
  };

  // Clear all trails on explicit clearSignal or when switching back to Live Fade
  useEffect(() => {
    const prevMode = modeRef.current;
    modeRef.current = mode;

    if (mode === "live") {
      activeEntryRef.current = null;
      entriesRef.current = [];
      clearTimers();
      if (pathRef.current) pathRef.current.setAttribute("d", "");
      notifyCount();
      return;
    }

    if (mode === "pin") {
      if (graceTimerRef.current !== null) {
        clearTimeout(graceTimerRef.current);
        graceTimerRef.current = null;
      }
      const now = performance.now();
      for (const e of entriesRef.current) {
        if (e.fadeStartsAt === null || e.fadeStartsAt > now) {
          e.fadeStartsAt = null;
        }
      }
    } else if (mode === "hold" && prevMode === "pin") {
      const fadeAt = performance.now() + GRACE_AFTER_LIFT_MS;
      for (const e of entriesRef.current) {
        if (e.fadeStartsAt === null) {
          e.fadeStartsAt = fadeAt;
        }
      }
      if (entriesRef.current.length > 0) {
        scheduleRenderRef.current?.();
      }
    }
  }, [mode]);

  useEffect(() => {
    if (clearSignal === 0) return;
    activeEntryRef.current = null;
    entriesRef.current = [];
    clearTimers();
    if (pathRef.current) pathRef.current.setAttribute("d", "");
    notifyCount();
  }, [clearSignal]);

  useEffect(() => {
    if (!excalidrawAPI) return;

    const renderFrame = () => {
      rafRef.current = null;
      const now = performance.now();
      const appState = excalidrawAPI.getAppState();
      const zoom = appState?.zoom?.value || 1;
      const paths = [];
      const surviving = [];

      let needsRaf = Boolean(activeEntryRef.current);
      let earliestPendingFade = Infinity;

      for (const entry of entriesRef.current) {
        const outline = entry.laser.getStrokeOutline(entry.laser.options.size / zoom);
        if (outline.length > 0) {
          surviving.push(entry);
          const viewportPts = outline.map(([sx, sy]) => {
            const vp = sceneCoordsToViewportCoords({ sceneX: sx, sceneY: sy }, appState);
            return [vp.x, vp.y];
          });
          paths.push(pointsToSvgPath(viewportPts));

          if (entry.fadeStartsAt !== null) {
            if (now >= entry.fadeStartsAt) {
              needsRaf = true;
            } else if (entry.fadeStartsAt < earliestPendingFade) {
              earliestPendingFade = entry.fadeStartsAt;
            }
          }
        }
      }
      entriesRef.current = surviving;

      if (activeEntryRef.current) {
        const outline = activeEntryRef.current.laser.getStrokeOutline(
          activeEntryRef.current.laser.options.size / zoom
        );
        if (outline.length > 0) {
          const viewportPts = outline.map(([sx, sy]) => {
            const vp = sceneCoordsToViewportCoords({ sceneX: sx, sceneY: sy }, appState);
            return [vp.x, vp.y];
          });
          paths.push(pointsToSvgPath(viewportPts));
        }
      }

      if (pathRef.current) {
        pathRef.current.setAttribute("d", paths.join(" ").trim());
      }
      notifyCount();

      if (needsRaf) {
        rafRef.current = requestAnimationFrame(renderFrame);
      } else if (earliestPendingFade < Infinity) {
        if (graceTimerRef.current !== null) clearTimeout(graceTimerRef.current);
        const waitMs = Math.max(16, Math.ceil(earliestPendingFade - now) + 4);
        graceTimerRef.current = setTimeout(() => {
          graceTimerRef.current = null;
          scheduleRender();
        }, waitMs);
      }
    };

    const scheduleRender = () => {
      if (rafRef.current === null) {
        rafRef.current = requestAnimationFrame(renderFrame);
      }
    };
    scheduleRenderRef.current = scheduleRender;

    const finishActiveTrail = () => {
      const current = activeEntryRef.current;
      if (!current) return;
      current.laser.close();
      activeEntryRef.current = null;

      const now = performance.now();
      entriesRef.current.push(current);

      if (modeRef.current === "pin") {
        // Keep pinned until user explicitly clears or switches mode
        current.fadeStartsAt = null;
      } else {
        // All currently grouped waiting strokes stay solid for GRACE_AFTER_LIFT_MS
        const fadeAt = now + GRACE_AFTER_LIFT_MS;
        for (const e of entriesRef.current) {
          if (e.fadeStartsAt === null || e.fadeStartsAt > now) {
            e.fadeStartsAt = fadeAt;
          }
        }
      }
      scheduleRender();
    };

    const handleExcalidrawPointerDown = (activeTool, pointerDownState, event) => {
      if (modeRef.current === "live" || activeTool?.type !== "laser") return;
      if (event?.pointerType === "mouse" && event.button !== 0) return;
      if (event?.pointerType === "touch" && activeTouchIdsRef.current.size > 1) return;

      if (activeEntryRef.current) {
        finishActiveTrail();
      }

      // Pause fade timer on any waiting strokes from the same multi-stroke sequence
      const now = performance.now();
      for (const e of entriesRef.current) {
        if (e.fadeStartsAt !== null && e.fadeStartsAt > now) {
          e.fadeStartsAt = null;
        }
      }
      if (graceTimerRef.current !== null) {
        clearTimeout(graceTimerRef.current);
        graceTimerRef.current = null;
      }

      const entry = createHoldLaserEntry(event?.pointerId ?? null);
      entry.laser.addPoint([
        pointerDownState.origin.x,
        pointerDownState.origin.y,
        now,
      ]);
      activeEntryRef.current = entry;
      scheduleRender();
    };

    const handleExcalidrawPointerUp = () => {
      if (activeEntryRef.current) {
        finishActiveTrail();
      }
    };

    const onWindowPointerDown = (e) => {
      if (e.pointerType === "touch") {
        activeTouchIdsRef.current.add(e.pointerId);
        if (activeTouchIdsRef.current.size > 1 && activeEntryRef.current) {
          activeEntryRef.current = null;
          scheduleRender();
        }
      }
    };

    const onWindowPointerMove = (e) => {
      const current = activeEntryRef.current;
      if (!current) return;
      if (current.pointerId !== null && e.pointerId !== current.pointerId) return;
      if (e.pointerType === "touch" && activeTouchIdsRef.current.size > 1) return;

      const appState = excalidrawAPI.getAppState();
      if (appState?.activeTool?.type !== "laser") {
        finishActiveTrail();
        return;
      }

      const events = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : [e];
      const list = events.length > 0 ? events : [e];
      for (const ev of list) {
        const pt = viewportCoordsToSceneCoords(
          { clientX: ev.clientX, clientY: ev.clientY },
          appState
        );
        current.laser.addPoint([pt.x, pt.y, performance.now()]);
      }
      scheduleRender();
    };

    const onWindowPointerEnd = (e) => {
      if (e.pointerType === "touch") {
        activeTouchIdsRef.current.delete(e.pointerId);
      }
      const current = activeEntryRef.current;
      if (!current) return;
      if (current.pointerId === null || e.pointerId === current.pointerId) {
        finishActiveTrail();
      }
    };

    const onWindowKeyDown = (e) => {
      if (e.key === "Escape" && (entriesRef.current.length > 0 || activeEntryRef.current)) {
        activeEntryRef.current = null;
        entriesRef.current = [];
        clearTimers();
        if (pathRef.current) pathRef.current.setAttribute("d", "");
        notifyCount();
      }
    };

    const onWindowBlur = () => {
      activeTouchIdsRef.current.clear();
      finishActiveTrail();
    };

    const unsubDown = excalidrawAPI.onPointerDown(handleExcalidrawPointerDown);
    const unsubUp = excalidrawAPI.onPointerUp(handleExcalidrawPointerUp);
    const unsubScroll = excalidrawAPI.onScrollChange(() => {
      if (entriesRef.current.length > 0 || activeEntryRef.current) {
        scheduleRender();
      }
    });
    window.addEventListener("pointerdown", onWindowPointerDown, { passive: true, capture: true });
    window.addEventListener("pointermove", onWindowPointerMove, { passive: true, capture: true });
    window.addEventListener("pointerup", onWindowPointerEnd, { passive: true, capture: true });
    window.addEventListener("pointercancel", onWindowPointerEnd, { passive: true, capture: true });
    window.addEventListener("keydown", onWindowKeyDown);
    window.addEventListener("blur", onWindowBlur);

    return () => {
      unsubDown();
      unsubUp();
      unsubScroll();
      window.removeEventListener("pointerdown", onWindowPointerDown, { capture: true });
      window.removeEventListener("pointermove", onWindowPointerMove, { capture: true });
      window.removeEventListener("pointerup", onWindowPointerEnd, { capture: true });
      window.removeEventListener("pointercancel", onWindowPointerEnd, { capture: true });
      window.removeEventListener("keydown", onWindowKeyDown);
      window.removeEventListener("blur", onWindowBlur);
      clearTimers();
    };
  }, [excalidrawAPI]);

  if (!enabled) return null;

  return (
    <svg className="ud-hold-laser-svg" aria-hidden="true">
      <path ref={pathRef} fill={DEFAULT_LASER_COLOR} d="" />
    </svg>
  );
}
