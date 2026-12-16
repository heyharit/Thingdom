import React, { useEffect, useRef } from "react";
import { CaptureUpdateAction, restoreElements } from "@excalidraw/excalidraw";

const FAST_INK_STROKE_SCALE = 0.32;
const FAST_INK_THINNING = 0.6;

/**
 * Maps toolbar strokeWidth (1, 2, 4, 8 / slider) into Excalidraw's freedraw
 * strokeWidth so fine handwriting stays natural on tablet and never jumps
 * thicker after pen lift (`Excalidraw` multiplies strokeWidth * 4.25 internally).
 */
export function getFastInkCommittedStrokeWidth(uiStrokeWidth) {
  const raw = Number.isFinite(uiStrokeWidth) && uiStrokeWidth > 0 ? uiStrokeWidth : 2;
  return Math.max(0.16, Number((raw * FAST_INK_STROKE_SCALE).toFixed(3)));
}

/**
 * Exact Excalidraw + perfect-freehand stroke diameter in scene coordinates:
 * `size = strokeWidth * 4.25`, `thinning = 0.6`, `easing = sin(r * PI / 2)`.
 */
export function getFreehandDiameter(committedStrokeWidth, pressure) {
  const p = Math.min(1, Math.max(0.05, Number.isFinite(pressure) ? pressure : 0.5));
  const size = committedStrokeWidth * 4.25;
  const radius = size * Math.sin((Math.PI / 2) * (0.5 - FAST_INK_THINNING * (0.5 - p)));
  return 2 * radius;
}

/**
 * Generates an Excalidraw-compatible freedraw element from captured scene points.
 */
function buildFreeDrawElement({
  samples,
  appState,
}) {
  if (!samples.length) return null;

  const round2 = (n) => Math.round(n * 100) / 100;
  const round3 = (n) => Math.round(n * 1000) / 1000;

  const first = samples[0];
  let minX = first.sx;
  let minY = first.sy;
  let maxX = first.sx;
  let maxY = first.sy;

  const points = [];
  const pressures = [];
  for (let i = 0; i < samples.length; i += 1) {
    const pt = samples[i];
    if (pt.sx < minX) minX = pt.sx;
    if (pt.sy < minY) minY = pt.sy;
    if (pt.sx > maxX) maxX = pt.sx;
    if (pt.sy > maxY) maxY = pt.sy;
    points.push([round2(pt.sx - first.sx), round2(pt.sy - first.sy)]);
    pressures.push(round3(Math.min(1, Math.max(0.05, pt.effP ?? 0.5))));
  }

  // Ensure crisp dots (e.g., dotting an "i" or period) stay visible
  if (points.length === 1) {
    points.push([0.5, 0.5]);
    pressures.push(pressures[0] ?? 0.5);
  }

  const committedStrokeWidth =
    appState.committedStrokeWidth ??
    getFastInkCommittedStrokeWidth(appState.currentItemStrokeWidth);

  const [restored] = restoreElements(
    [
      {
        type: "freedraw",
        x: round2(first.sx),
        y: round2(first.sy),
        width: round2(Math.max(1, maxX - minX)),
        height: round2(Math.max(1, maxY - minY)),
        points,
        pressures,
        simulatePressure: false,
        lastCommittedPoint: points[points.length - 1],
        strokeColor: appState.currentItemStrokeColor || "#1e1e1e",
        backgroundColor: "transparent",
        fillStyle: appState.currentItemFillStyle || "solid",
        strokeWidth: committedStrokeWidth,
        strokeStyle: appState.currentItemStrokeStyle || "solid",
        roughness: 0,
        opacity: appState.currentItemOpacity ?? 100,
        roundness: null,
      },
    ],
    null
  );

  return restored;
}

/**
 * Hardware-accelerated zero-latency Fast Ink overlay + Tablet Pen controller:
 *  - Desynchronized 2D GPU canvas drawing using coalesced stylus samples
 *  - Fixes Excalidraw Pen Mode blocking 2-finger pinch-to-zoom while keeping palm/1-finger touch ignored
 *  - Maps hardware stylus barrel buttons (side button / eraser tail) to customizable actions
 *  - Handles 1-tap / drag Sticky Note creation
 */
export default function TabletInkOverlay({
  containerRef,
  excalidrawAPI,
  theme = "dark",
  fastInk = true,
  pressureMode = "pen",
  stylusButtonAction = "eraser",
  stickyMode = false,
  onPlaceSticky,
  onPinchViewport,
  onUndo,
  isShareViewing = false,
}) {
  const canvasRef = useRef(null);
  const ctxRef = useRef(null);
  const propsRef = useRef({
    excalidrawAPI,
    theme,
    fastInk,
    pressureMode,
    stylusButtonAction,
    stickyMode,
    onPlaceSticky,
    onPinchViewport,
    onUndo,
    isShareViewing,
  });

  useEffect(() => {
    propsRef.current = {
      excalidrawAPI,
      theme,
      fastInk,
      pressureMode,
      stylusButtonAction,
      stickyMode,
      onPlaceSticky,
      onPinchViewport,
      onUndo,
      isShareViewing,
    };
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const resizeCanvas = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      const w = Math.max(1, window.innerWidth);
      const h = Math.max(1, window.innerHeight);
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;

      let ctx = ctxRef.current;
      if (!ctx) {
        try {
          ctx = canvas.getContext("2d", { desynchronized: true, alpha: true });
        } catch {
          ctx = null;
        }
        if (!ctx) {
          ctx = canvas.getContext("2d", { alpha: true });
        }
        ctxRef.current = ctx;
      }
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    };

    resizeCanvas();
    window.addEventListener("resize", resizeCanvas);
    return () => window.removeEventListener("resize", resizeCanvas);
  }, []);

  useEffect(() => {
    const root = containerRef?.current;
    if (!root) return;

    const activeTouches = new Map();
    const activePenPointers = new Set();
    const syntheticPassthrough = new WeakSet();
    let panState = null;
    let pinchState = null;
    let stickyDrag = null;
    let fastStroke = null;
    let barrelHold = null; // { pointerId, targetEl, prevTool }
    let lastBarrelTime = 0;
    let strokeGen = 0;
    let viewportRafId = 0;
    let pendingViewport = null;
    let cacheResetTimer = null;

    const clearCacheResetTimer = () => {
      if (cacheResetTimer) {
        clearTimeout(cacheResetTimer);
        cacheResetTimer = null;
      }
    };

    const scheduleCacheReset = (api) => {
      clearCacheResetTimer();
      cacheResetTimer = setTimeout(() => {
        cacheResetTimer = null;
        if (!pinchState && api) {
          api.updateScene({
            appState: { shouldCacheIgnoreZoom: false },
            captureUpdate: CaptureUpdateAction.NEVER,
          });
        }
      }, 140);
    };

    const flushViewport = () => {
      if (viewportRafId) {
        cancelAnimationFrame(viewportRafId);
        viewportRafId = 0;
      }
      const payload = pendingViewport;
      if (!payload) return;
      pendingViewport = null;
      const { api, notifyPinch, scrollX, scrollY, zoomVal, zoomChanged, ignoreCache } = payload;
      if (!api) return;
      const appPatch = { scrollX, scrollY };
      if (zoomChanged) {
        appPatch.zoom = { value: zoomVal };
      }
      if (ignoreCache) {
        appPatch.shouldCacheIgnoreZoom = true;
      }
      api.updateScene({
        appState: appPatch,
        captureUpdate: CaptureUpdateAction.NEVER,
      });
      notifyPinch?.(scrollX, scrollY, { value: zoomVal });
    };

    const queueViewportUpdate = (
      api,
      notifyPinch,
      scrollX,
      scrollY,
      zoomVal,
      zoomChanged,
      ignoreCache
    ) => {
      pendingViewport = {
        api,
        notifyPinch,
        scrollX,
        scrollY,
        zoomVal,
        zoomChanged,
        ignoreCache,
      };
      if (!viewportRafId) {
        viewportRafId = requestAnimationFrame(flushViewport);
      }
    };

    const shouldFingerPanInPenMode = (appState, isStickyTool) => {
      if (!appState?.penMode || appState?.editingTextElement) return false;
      if (isStickyTool) return true;
      const toolType = appState.activeTool?.type || "freedraw";
      return !["selection", "text", "image"].includes(toolType);
    };

    const getLiveViewport = (appState) => {
      if (pendingViewport) {
        return {
          scrollX: pendingViewport.scrollX,
          scrollY: pendingViewport.scrollY,
          zoomVal: pendingViewport.zoomVal,
        };
      }
      if (pinchState) {
        return {
          scrollX: pinchState.lastScrollX,
          scrollY: pinchState.lastScrollY,
          zoomVal: pinchState.lastZoom,
        };
      }
      if (panState) {
        return {
          scrollX: panState.lastScrollX,
          scrollY: panState.lastScrollY,
          zoomVal: panState.zoomVal,
        };
      }
      return {
        scrollX: appState?.scrollX || 0,
        scrollY: appState?.scrollY || 0,
        zoomVal: appState?.zoom?.value || 1,
      };
    };

    const beginPanGesture = (pointerId, x, y, view) => {
      panState = {
        pointerId,
        startX: x,
        startY: y,
        startScrollX: view.scrollX,
        startScrollY: view.scrollY,
        lastScrollX: view.scrollX,
        lastScrollY: view.scrollY,
        zoomVal: view.zoomVal,
        moved: false,
      };
    };

    const beginPinchGesture = (pts, appState) => {
      const cx = (pts[0].x + pts[1].x) * 0.5;
      const cy = (pts[0].y + pts[1].y) * 0.5;
      const offsetLeft = appState?.offsetLeft || 0;
      const offsetTop = appState?.offsetTop || 0;
      const startDist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const view = getLiveViewport(appState);
      clearCacheResetTimer();
      pinchState = {
        startDist,
        startZoom: view.zoomVal,
        startVx: cx - offsetLeft,
        startVy: cy - offsetTop,
        startScrollX: view.scrollX,
        startScrollY: view.scrollY,
        startOffsetLeft: offsetLeft,
        startOffsetTop: offsetTop,
        lastScrollX: view.scrollX,
        lastScrollY: view.scrollY,
        lastZoom: view.zoomVal,
      };
    };

    const clearWetCanvas = () => {
      const canvas = canvasRef.current;
      const ctx = ctxRef.current;
      if (!canvas || !ctx) return;
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.restore();
    };

    const drawInkSegment = (ctx, prevPt, currPt, midPrev, midCurr, strokeCfg) => {
      const { color, opacity, committedStrokeWidth, zoomVal } = strokeCfg;
      const pAvg = (prevPt.effP + currPt.effP) * 0.5;
      const lineWidth = Math.max(0.35, getFreehandDiameter(committedStrokeWidth, pAvg) * zoomVal);

      ctx.save();
      ctx.globalAlpha = opacity;
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.lineWidth = lineWidth;

      ctx.beginPath();
      ctx.moveTo(midPrev.vx, midPrev.vy);
      ctx.quadraticCurveTo(prevPt.vx, prevPt.vy, midCurr.vx, midCurr.vy);
      ctx.stroke();
      ctx.restore();
    };

    const drawStickyPreview = (rect) => {
      const ctx = ctxRef.current;
      clearWetCanvas();
      if (!ctx || !rect) return;
      ctx.save();
      ctx.strokeStyle = "#f08c00";
      ctx.fillStyle = "rgba(255, 243, 191, 0.35)";
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.roundRect?.(rect.x, rect.y, rect.w, rect.h, 8);
      if (!ctx.roundRect) {
        ctx.rect(rect.x, rect.y, rect.w, rect.h);
      }
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };

    const computeEffectivePressure = (ev, vx, vy, prevSample, pressureModeVal) => {
      if (pressureModeVal === "uniform") return 0.5;
      if (pressureModeVal === "pen" && ev.pointerType === "pen") {
        const raw = typeof ev.pressure === "number" && ev.pressure > 0 ? ev.pressure : 0.5;
        return Math.min(1, Math.max(0.05, raw));
      }
      // Simulated velocity taper (also used for mouse fallback when Pen mode is selected)
      if (!prevSample) return 0.52;
      const dt = Math.max(1, ev.timeStamp - prevSample.t);
      const dist = Math.hypot(vx - prevSample.vx, vy - prevSample.vy);
      const speed = dist / dt; // px / ms
      const target = Math.max(0.22, Math.min(0.64, 0.6 - speed * 0.11));
      return prevSample.effP * 0.65 + target * 0.35;
    };

    const isCanvasTarget = (target) =>
      target instanceof Element &&
      Boolean(target.closest(".excalidraw__canvas-wrapper, .excalidraw canvas.interactive"));

    const safeSetPointerCapture = (target, pointerId) => {
      try {
        target?.setPointerCapture?.(pointerId);
      } catch {
        // Ignore when pointer has already lifted or originates outside OS pointer table
      }
    };

    const dispatchSyntheticPrimary = (origEvent, type, button, buttons) => {
      const target = origEvent.target;
      if (!target) return;
      const cloned = new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: origEvent.pointerId,
        pointerType: origEvent.pointerType,
        isPrimary: origEvent.isPrimary,
        clientX: origEvent.clientX,
        clientY: origEvent.clientY,
        screenX: origEvent.screenX,
        screenY: origEvent.screenY,
        pressure: origEvent.pressure,
        tiltX: origEvent.tiltX,
        tiltY: origEvent.tiltY,
        width: origEvent.width,
        height: origEvent.height,
        button,
        buttons,
        ctrlKey: origEvent.ctrlKey,
        shiftKey: origEvent.shiftKey,
        altKey: origEvent.altKey,
        metaKey: origEvent.metaKey,
      });
      syntheticPassthrough.add(cloned);
      target.dispatchEvent(cloned);
    };

    const restoreBarrelTool = () => {
      const api = propsRef.current.excalidrawAPI;
      if (barrelHold && api && barrelHold.prevTool) {
        api.setActiveTool(barrelHold.prevTool);
      }
      barrelHold = null;
    };

    const autoEnablePenDetected = (api, appState, ev) => {
      if (ev.pointerType === "pen" && !appState.penDetected) {
        api.updateScene({
          appState: { penDetected: true, penMode: true },
          captureUpdate: CaptureUpdateAction.NEVER,
        });
      }
    };

    const commitFastStroke = () => {
      const stroke = fastStroke;
      fastStroke = null;
      if (!stroke) return;

      const committedGen = strokeGen;
      const api = propsRef.current.excalidrawAPI;
      if (!api) {
        clearWetCanvas();
        return;
      }

      const el = buildFreeDrawElement({
        samples: stroke.samples,
        appState: stroke.appStateSnapshot,
      });

      if (el) {
        const existing = api.getSceneElements();
        api.updateScene({
          elements: [...existing, el],
          captureUpdate: CaptureUpdateAction.IMMEDIATELY,
        });
      }

      // Wait two animation frames so Excalidraw paints the static stroke cleanly before clearing wet ink
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          if (strokeGen === committedGen && !fastStroke && !stickyDrag) {
            clearWetCanvas();
          }
        });
      });
    };

    const onPointerDownCapture = (e) => {
      if (syntheticPassthrough.has(e)) return;
      const {
        excalidrawAPI: api,
        fastInk: fastInkEnabled,
        pressureMode: pMode,
        stylusButtonAction: btnAction,
        stickyMode: isStickyTool,
        isShareViewing: readOnly,
      } = propsRef.current;

      if (!api || readOnly) return;
      if (!isCanvasTarget(e.target)) return;

      const appState = api.getAppState();

      if (e.pointerType === "pen") {
        activePenPointers.add(e.pointerId);
        // Cancel stationary palm touch if stylus lands cleanly
        if (panState && !panState.moved) {
          panState = null;
        }
      }

      // 1. Tablet Touch Gestures:
      //    - Pen Mode ON: 1-finger moves (pans) canvas 1:1; 2-finger pinches to zoom
      //    - Pen Mode OFF: 1-finger writes/uses active tool; 2-finger pinches to zoom
      if (e.pointerType === "touch") {
        activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });

        // Ignore resting palm touches while the stylus tip is actively touching the screen
        if (activePenPointers.size > 0 || barrelHold) {
          e.stopPropagation();
          e.preventDefault();
          return;
        }

        if (activeTouches.size === 2) {
          // Abort any wet stroke started cleanly before 2nd finger landed
          if (fastStroke) {
            fastStroke = null;
            clearWetCanvas();
          }
          panState = null;
          safeSetPointerCapture(e.target, e.pointerId);
          beginPinchGesture(Array.from(activeTouches.values()), appState);
          e.stopPropagation();
          e.preventDefault();
          return;
        }

        if (activeTouches.size === 1 && shouldFingerPanInPenMode(appState, isStickyTool)) {
          safeSetPointerCapture(e.target, e.pointerId);
          beginPanGesture(e.pointerId, e.clientX, e.clientY, getLiveViewport(appState));
          e.stopPropagation();
          e.preventDefault();
          return;
        }
      }

      // 2. Stylus Barrel Button handling (button === 2 secondary barrel or button === 5 eraser tail)
      const isBarrelBtn =
        e.pointerType === "pen" &&
        btnAction !== "off" &&
        (e.button === 2 || e.button === 5 || (e.buttons & 2) !== 0 || (e.buttons & 32) !== 0);

      if (isBarrelBtn) {
        lastBarrelTime = performance.now();
        e.preventDefault();
        e.stopPropagation();

        if (btnAction === "undo") {
          propsRef.current.onUndo?.();
          return;
        }

        const prevTool = { ...(appState.activeTool || { type: "freedraw" }) };
        const targetType =
          btnAction === "laser"
            ? "laser"
            : btnAction === "selection"
            ? "selection"
            : "eraser";

        if (prevTool.type !== targetType) {
          api.setActiveTool({ type: targetType });
        }
        const holdState = {
          pointerId: e.pointerId,
          targetEl: e.target,
          prevTool,
          ready: false,
          pendingMoves: [],
          pendingEnd: null,
        };
        barrelHold = holdState;
        requestAnimationFrame(() => {
          if (barrelHold !== holdState) return;
          holdState.ready = true;
          dispatchSyntheticPrimary(e, "pointerdown", 0, 1);
          for (const mv of holdState.pendingMoves) {
            dispatchSyntheticPrimary(mv, "pointermove", 0, 1);
          }
          holdState.pendingMoves = [];
          if (holdState.pendingEnd) {
            dispatchSyntheticPrimary(holdState.pendingEnd, holdState.pendingEnd.type, 0, 0);
            requestAnimationFrame(() => restoreBarrelTool());
          }
        });
        return;
      }

      autoEnablePenDetected(api, appState, e);

      // 3. Sticky Note tool placement (tap or drag-to-size)
      if (isStickyTool && (e.button === 0 || e.pointerType === "touch" || e.pointerType === "pen")) {
        e.preventDefault();
        e.stopPropagation();
        safeSetPointerCapture(e.target, e.pointerId);
        stickyDrag = {
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          currX: e.clientX,
          currY: e.clientY,
        };
        return;
      }

      // 4. Zero-Latency Fast Ink for active Draw (freedraw) tool
      if (
        fastInkEnabled &&
        appState.activeTool?.type === "freedraw" &&
        !appState.viewModeEnabled &&
        activeTouches.size <= 1
      ) {
        // Respect Pen Mode palm/touch rejection (only block touch writing, pen draws cleanly)
        if (appState.penMode && e.pointerType === "touch") {
          return;
        }
        if (e.pointerType === "mouse" && e.button !== 0) {
          return;
        }

        e.stopPropagation();
        e.preventDefault();
        safeSetPointerCapture(e.target, e.pointerId);

        const zoomVal = appState.zoom?.value || 1;
        const offsetLeft = appState.offsetLeft || 0;
        const offsetTop = appState.offsetTop || 0;
        const scrollX = appState.scrollX || 0;
        const scrollY = appState.scrollY || 0;

        const vx = e.clientX - offsetLeft;
        const vy = e.clientY - offsetTop;
        const sx = vx / zoomVal - scrollX;
        const sy = vy / zoomVal - scrollY;
        const effP = computeEffectivePressure(e, vx, vy, null, pMode);
        const firstPt = {
          vx,
          vy,
          sx,
          sy,
          effP,
          t: e.timeStamp,
        };

        strokeGen += 1;
        const uiStrokeWidth = appState.currentItemStrokeWidth || 2;
        const committedStrokeWidth = getFastInkCommittedStrokeWidth(uiStrokeWidth);

        fastStroke = {
          pointerId: e.pointerId,
          pointerType: e.pointerType,
          pressureMode: pMode,
          zoomVal,
          offsetLeft,
          offsetTop,
          scrollX,
          scrollY,
          samples: [firstPt],
          lastMid: { vx, vy },
          appStateSnapshot: {
            currentItemStrokeColor: appState.currentItemStrokeColor,
            currentItemFillStyle: appState.currentItemFillStyle,
            currentItemStrokeWidth: uiStrokeWidth,
            committedStrokeWidth,
            currentItemStrokeStyle: appState.currentItemStrokeStyle,
            currentItemOpacity: appState.currentItemOpacity,
          },
          strokeCfg: {
            color: appState.currentItemStrokeColor || "#1e1e1e",
            opacity: (appState.currentItemOpacity ?? 100) / 100,
            committedStrokeWidth,
            zoomVal,
          },
        };

        const ctx = ctxRef.current;
        if (ctx) {
          const r = Math.max(0.35, getFreehandDiameter(committedStrokeWidth, effP) * zoomVal * 0.5);
          ctx.save();
          ctx.globalAlpha = fastStroke.strokeCfg.opacity;
          ctx.fillStyle = fastStroke.strokeCfg.color;
          ctx.beginPath();
          ctx.arc(vx, vy, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    };

    const onPointerMoveCapture = (e) => {
      if (syntheticPassthrough.has(e)) return;
      const { excalidrawAPI: api, onPinchViewport: notifyPinch } = propsRef.current;
      if (!api) return;

      // Update tracked touch pan / pinch gestures with RAF-coalesced viewport updates
      if (e.pointerType === "touch" && activeTouches.has(e.pointerId)) {
        activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });

        if (pinchState && activeTouches.size >= 2) {
          e.stopPropagation();
          e.preventDefault();
          const pts = Array.from(activeTouches.values());
          const cx = (pts[0].x + pts[1].x) * 0.5;
          const cy = (pts[0].y + pts[1].y) * 0.5;
          const dist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
          const nextZoom = Math.min(
            30,
            Math.max(0.1, pinchState.startZoom * (dist / pinchState.startDist))
          );

          const vx = cx - pinchState.startOffsetLeft;
          const vy = cy - pinchState.startOffsetTop;
          const anchorSceneX = pinchState.startVx / pinchState.startZoom - pinchState.startScrollX;
          const anchorSceneY = pinchState.startVy / pinchState.startZoom - pinchState.startScrollY;
          const scrollX = vx / nextZoom - anchorSceneX;
          const scrollY = vy / nextZoom - anchorSceneY;

          pinchState.lastScrollX = scrollX;
          pinchState.lastScrollY = scrollY;
          pinchState.lastZoom = nextZoom;
          queueViewportUpdate(api, notifyPinch, scrollX, scrollY, nextZoom, true, true);
          return;
        }

        if (panState && e.pointerId === panState.pointerId && !pinchState) {
          e.stopPropagation();
          e.preventDefault();
          const dx = e.clientX - panState.startX;
          const dy = e.clientY - panState.startY;
          if (!panState.moved && Math.hypot(dx, dy) >= 2) {
            panState.moved = true;
          }
          const scrollX = panState.startScrollX + dx / panState.zoomVal;
          const scrollY = panState.startScrollY + dy / panState.zoomVal;
          panState.lastScrollX = scrollX;
          panState.lastScrollY = scrollY;
          queueViewportUpdate(api, notifyPinch, scrollX, scrollY, panState.zoomVal, false, false);
          return;
        }
      }

      // Held barrel button forwarder
      if (barrelHold && e.pointerId === barrelHold.pointerId) {
        lastBarrelTime = performance.now();
        e.stopPropagation();
        e.preventDefault();
        if (!barrelHold.ready) {
          barrelHold.pendingMoves.push(e);
        } else {
          dispatchSyntheticPrimary(e, "pointermove", 0, 1);
        }
        return;
      }

      // Sticky drag preview
      if (stickyDrag && e.pointerId === stickyDrag.pointerId) {
        e.stopPropagation();
        e.preventDefault();
        stickyDrag.currX = e.clientX;
        stickyDrag.currY = e.clientY;
        const x = Math.min(stickyDrag.startX, stickyDrag.currX);
        const y = Math.min(stickyDrag.startY, stickyDrag.currY);
        const w = Math.abs(stickyDrag.currX - stickyDrag.startX);
        const h = Math.abs(stickyDrag.currY - stickyDrag.startY);
        if (w > 18 || h > 18) {
          drawStickyPreview({ x, y, w: Math.max(80, w), h: Math.max(80, h) });
        }
        return;
      }

      // Fast Ink O(1) incremental drawing using coalesced events
      if (fastStroke && e.pointerId === fastStroke.pointerId) {
        e.stopPropagation();
        e.preventDefault();
        const ctx = ctxRef.current;
        const coalesced =
          typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : null;
        const events = coalesced && coalesced.length > 0 ? coalesced : [e];

        for (let i = 0; i < events.length; i += 1) {
          const ev = events[i];
          const vx = ev.clientX - fastStroke.offsetLeft;
          const vy = ev.clientY - fastStroke.offsetTop;
          const prev = fastStroke.samples[fastStroke.samples.length - 1];
          if (Math.hypot(vx - prev.vx, vy - prev.vy) < 0.45) continue;

          const sx = vx / fastStroke.zoomVal - fastStroke.scrollX;
          const sy = vy / fastStroke.zoomVal - fastStroke.scrollY;
          const effP = computeEffectivePressure(ev, vx, vy, prev, fastStroke.pressureMode);
          const nextPt = { vx, vy, sx, sy, effP, t: ev.timeStamp };

          const midCurr = {
            vx: (prev.vx + nextPt.vx) * 0.5,
            vy: (prev.vy + nextPt.vy) * 0.5,
          };

          if (ctx) {
            drawInkSegment(
              ctx,
              prev,
              nextPt,
              fastStroke.lastMid,
              midCurr,
              fastStroke.strokeCfg
            );
          }
          fastStroke.samples.push(nextPt);
          fastStroke.lastMid = midCurr;
        }
      }
    };

    const onPointerEndCapture = (e) => {
      if (syntheticPassthrough.has(e)) return;

      if (e.pointerType === "pen") {
        activePenPointers.delete(e.pointerId);
      }

      if (e.pointerType === "touch") {
        const wasTracked = activeTouches.has(e.pointerId);
        activeTouches.delete(e.pointerId);
        const api = propsRef.current.excalidrawAPI;

        if (pinchState && activeTouches.size < 2) {
          flushViewport();
          const lastView = {
            scrollX: pinchState.lastScrollX,
            scrollY: pinchState.lastScrollY,
            zoomVal: pinchState.lastZoom,
          };
          pinchState = null;
          if (api) {
            scheduleCacheReset(api);
            if (
              activeTouches.size === 1 &&
              activePenPointers.size === 0 &&
              shouldFingerPanInPenMode(api.getAppState(), propsRef.current.stickyMode)
            ) {
              const [remId, remPt] = activeTouches.entries().next().value;
              beginPanGesture(remId, remPt.x, remPt.y, lastView);
            }
          }
          e.stopPropagation();
          e.preventDefault();
          return;
        }

        if (panState && e.pointerId === panState.pointerId) {
          flushViewport();
          panState = null;
          e.stopPropagation();
          e.preventDefault();
          return;
        }

        if (wasTracked && activeTouches.size === 0 && !fastStroke && !stickyDrag) {
          return;
        }
      }

      if (barrelHold && e.pointerId === barrelHold.pointerId) {
        lastBarrelTime = performance.now();
        e.stopPropagation();
        e.preventDefault();
        if (!barrelHold.ready) {
          barrelHold.pendingEnd = e;
        } else {
          dispatchSyntheticPrimary(e, e.type, 0, 0);
          requestAnimationFrame(() => restoreBarrelTool());
        }
        return;
      }

      if (stickyDrag && e.pointerId === stickyDrag.pointerId) {
        e.stopPropagation();
        e.preventDefault();
        const api = propsRef.current.excalidrawAPI;
        const drag = stickyDrag;
        stickyDrag = null;
        clearWetCanvas();
        if (api) {
          const appState = api.getAppState();
          const z = appState.zoom?.value || 1;
          const wPx = Math.abs(drag.currX - drag.startX);
          const hPx = Math.abs(drag.currY - drag.startY);
          const isDragBox = wPx > 26 || hPx > 26;
          const width = isDragBox ? Math.max(120, wPx / z) : 204;
          const height = isDragBox ? Math.max(110, hPx / z) : 196;
          const clientX = isDragBox ? Math.min(drag.startX, drag.currX) : drag.startX - (width * z) / 2;
          const clientY = isDragBox ? Math.min(drag.startY, drag.currY) : drag.startY - (height * z) / 2;
          const sceneX = (clientX - (appState.offsetLeft || 0)) / z - (appState.scrollX || 0);
          const sceneY = (clientY - (appState.offsetTop || 0)) / z - (appState.scrollY || 0);
          propsRef.current.onPlaceSticky?.({ x: sceneX, y: sceneY, width, height });
        }
        return;
      }

      if (fastStroke && e.pointerId === fastStroke.pointerId) {
        e.stopPropagation();
        e.preventDefault();
        const ctx = ctxRef.current;
        if (ctx && fastStroke.samples.length >= 2) {
          const lastPt = fastStroke.samples[fastStroke.samples.length - 1];
          drawInkSegment(
            ctx,
            lastPt,
            lastPt,
            fastStroke.lastMid,
            lastPt,
            fastStroke.strokeCfg
          );
        }
        commitFastStroke();
      }
    };

    const onContextMenuCapture = (e) => {
      if (
        propsRef.current.stylusButtonAction !== "off" &&
        (e.pointerType === "pen" || performance.now() - lastBarrelTime < 650)
      ) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    const onWindowBlur = () => {
      activeTouches.clear();
      activePenPointers.clear();
      panState = null;
      pinchState = null;
      if (viewportRafId) {
        cancelAnimationFrame(viewportRafId);
        viewportRafId = 0;
      }
      pendingViewport = null;
      clearCacheResetTimer();
    };

    root.addEventListener("pointerdown", onPointerDownCapture, true);
    root.addEventListener("pointermove", onPointerMoveCapture, true);
    root.addEventListener("pointerup", onPointerEndCapture, true);
    root.addEventListener("pointercancel", onPointerEndCapture, true);
    root.addEventListener("contextmenu", onContextMenuCapture, true);
    window.addEventListener("blur", onWindowBlur);

    return () => {
      root.removeEventListener("pointerdown", onPointerDownCapture, true);
      root.removeEventListener("pointermove", onPointerMoveCapture, true);
      root.removeEventListener("pointerup", onPointerEndCapture, true);
      root.removeEventListener("pointercancel", onPointerEndCapture, true);
      root.removeEventListener("contextmenu", onContextMenuCapture, true);
      window.removeEventListener("blur", onWindowBlur);
      if (viewportRafId) {
        cancelAnimationFrame(viewportRafId);
        viewportRafId = 0;
      }
      clearCacheResetTimer();
    };
  }, [containerRef]);

  return (
    <canvas
      ref={canvasRef}
      className="ud-fast-ink-canvas"
      data-testid="ud-fast-ink-canvas"
      style={{
        filter: theme === "dark" ? "invert(93%) hue-rotate(180deg)" : "none",
      }}
      aria-hidden="true"
    />
  );
}
