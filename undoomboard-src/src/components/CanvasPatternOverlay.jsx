import React, {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useRef,
} from "react";

export const CANVAS_PATTERN_OPTIONS = [
  { id: "none", label: "Plain", hint: "Clean solid canvas" },
  { id: "grid", label: "Grid", hint: "Graph squares" },
  { id: "dotted", label: "Dotted", hint: "Bullet dot grid" },
  { id: "lined", label: "Lined", hint: "Notebook rules" },
];

/**
 * Computes wrapped screen-space tile offset in [0, tile) so the pattern stays
 * locked to scene coordinates during infinite panning without precision drift.
 */
function wrapTileOffset(scrollCoord, zoomVal, tileSize, centerShift = 0) {
  const raw = scrollCoord * zoomVal - centerShift;
  return ((raw % tileSize) + tileSize) % tileSize;
}

/**
 * Hardware-accelerated SVG background theme overlay (Grid / Dotted / Lined)
 * synchronized imperatively with Excalidraw pan/zoom for zero-re-render 60fps interaction.
 */
const CanvasPatternOverlay = forwardRef(function CanvasPatternOverlay(
  { pattern = "none", theme = "dark", initialViewport = null },
  ref
) {
  const uid = useId().replace(/:/g, "");
  const minorGridRef = useRef(null);
  const minorPathRef = useRef(null);
  const majorGridRef = useRef(null);
  const majorPathRef = useRef(null);
  const dottedRef = useRef(null);
  const dottedCircleRef = useRef(null);
  const linedRef = useRef(null);
  const linedLineRef = useRef(null);

  const viewportRef = useRef({
    scrollX: initialViewport?.scrollX || 0,
    scrollY: initialViewport?.scrollY || 0,
    zoom: initialViewport?.zoom?.value || initialViewport?.zoom || 1,
  });

  const applyViewportToDom = useCallback((scrollX, scrollY, zoom) => {
    const z = Math.max(0.05, Number(zoom?.value ?? zoom ?? 1) || 1);
    viewportRef.current = { scrollX: scrollX || 0, scrollY: scrollY || 0, zoom: z };

    // Grid (minor 24px scene units; major 120px scene units)
    if (minorGridRef.current && minorPathRef.current && majorGridRef.current && majorPathRef.current) {
      let minorStep = 24;
      if (minorStep * z < 10) minorStep = 48;
      if (minorStep * z < 10) minorStep = 120;
      const minorTile = minorStep * z;
      const majorTile = minorTile * 5;

      const minX = wrapTileOffset(scrollX, z, minorTile);
      const minY = wrapTileOffset(scrollY, z, minorTile);
      minorGridRef.current.setAttribute("width", minorTile.toFixed(3));
      minorGridRef.current.setAttribute("height", minorTile.toFixed(3));
      minorGridRef.current.setAttribute("x", minX.toFixed(3));
      minorGridRef.current.setAttribute("y", minY.toFixed(3));
      minorPathRef.current.setAttribute(
        "d",
        `M ${minorTile.toFixed(3)} 0 L 0 0 0 ${minorTile.toFixed(3)}`
      );
      minorGridRef.current.style.opacity = minorTile < 12 ? "0" : "1";

      const majX = wrapTileOffset(scrollX, z, majorTile);
      const majY = wrapTileOffset(scrollY, z, majorTile);
      majorGridRef.current.setAttribute("width", majorTile.toFixed(3));
      majorGridRef.current.setAttribute("height", majorTile.toFixed(3));
      majorGridRef.current.setAttribute("x", majX.toFixed(3));
      majorGridRef.current.setAttribute("y", majY.toFixed(3));
      majorPathRef.current.setAttribute(
        "d",
        `M ${majorTile.toFixed(3)} 0 L 0 0 0 ${majorTile.toFixed(3)}`
      );
    }

    // Dotted (24px scene intervals, centered within tile to prevent SVG boundary clipping)
    if (dottedRef.current && dottedCircleRef.current) {
      let dotStep = 24;
      if (dotStep * z < 11) dotStep = 48;
      if (dotStep * z < 11) dotStep = 96;
      const tile = dotStep * z;
      const half = tile / 2;
      const dx = wrapTileOffset(scrollX, z, tile, half);
      const dy = wrapTileOffset(scrollY, z, tile, half);
      const radius = Math.min(2.2, Math.max(1.05, 1.35 * Math.sqrt(z)));

      dottedRef.current.setAttribute("width", tile.toFixed(3));
      dottedRef.current.setAttribute("height", tile.toFixed(3));
      dottedRef.current.setAttribute("x", dx.toFixed(3));
      dottedRef.current.setAttribute("y", dy.toFixed(3));
      dottedCircleRef.current.setAttribute("cx", half.toFixed(3));
      dottedCircleRef.current.setAttribute("cy", half.toFixed(3));
      dottedCircleRef.current.setAttribute("r", radius.toFixed(2));
    }

    // Lined (32px horizontal notebook rules, centered within tile height)
    if (linedRef.current && linedLineRef.current) {
      let lineStep = 32;
      if (lineStep * z < 14) lineStep = 64;
      if (lineStep * z < 14) lineStep = 128;
      const tileH = lineStep * z;
      const halfY = tileH / 2;
      const ly = wrapTileOffset(scrollY, z, tileH, halfY);

      linedRef.current.setAttribute("height", tileH.toFixed(3));
      linedRef.current.setAttribute("y", ly.toFixed(3));
      linedLineRef.current.setAttribute("y1", halfY.toFixed(3));
      linedLineRef.current.setAttribute("y2", halfY.toFixed(3));
    }
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      updateViewport(scrollX, scrollY, zoom) {
        applyViewportToDom(scrollX, scrollY, zoom);
      },
    }),
    [applyViewportToDom]
  );

  useEffect(() => {
    if (pattern === "none") return;
    const { scrollX, scrollY, zoom } = viewportRef.current;
    applyViewportToDom(scrollX, scrollY, zoom);
  }, [pattern, theme, applyViewportToDom]);

  if (!pattern || pattern === "none") return null;

  const isDark = theme !== "light";
  const gridMinorColor = isDark ? "rgba(210, 220, 255, 0.085)" : "rgba(30, 41, 59, 0.08)";
  const gridMajorColor = isDark ? "rgba(210, 220, 255, 0.175)" : "rgba(30, 41, 59, 0.16)";
  const dotColor = isDark ? "rgba(215, 225, 255, 0.28)" : "rgba(30, 41, 59, 0.26)";
  const lineColor = isDark ? "rgba(138, 168, 255, 0.19)" : "rgba(59, 102, 212, 0.2)";

  const minorId = `ud-grid-minor-${uid}`;
  const majorId = `ud-grid-major-${uid}`;
  const dotId = `ud-dot-${uid}`;
  const lineId = `ud-line-${uid}`;

  return (
    <svg
      className={`ud-canvas-pattern ud-canvas-pattern--${pattern}`}
      data-testid={`canvas-pattern-${pattern}`}
      aria-hidden="true"
      style={{ mixBlendMode: isDark ? "screen" : "multiply" }}
    >
      <defs>
        {pattern === "grid" && (
          <>
            <pattern
              ref={minorGridRef}
              id={minorId}
              width="24"
              height="24"
              patternUnits="userSpaceOnUse"
            >
              <path
                ref={minorPathRef}
                d="M 24 0 L 0 0 0 24"
                fill="none"
                stroke={gridMinorColor}
                strokeWidth="1"
              />
            </pattern>
            <pattern
              ref={majorGridRef}
              id={majorId}
              width="120"
              height="120"
              patternUnits="userSpaceOnUse"
            >
              <path
                ref={majorPathRef}
                d="M 120 0 L 0 0 0 120"
                fill="none"
                stroke={gridMajorColor}
                strokeWidth="1"
              />
            </pattern>
          </>
        )}

        {pattern === "dotted" && (
          <pattern
            ref={dottedRef}
            id={dotId}
            width="24"
            height="24"
            patternUnits="userSpaceOnUse"
          >
            <circle ref={dottedCircleRef} cx="12" cy="12" r="1.35" fill={dotColor} />
          </pattern>
        )}

        {pattern === "lined" && (
          <pattern
            ref={linedRef}
            id={lineId}
            width="64"
            height="32"
            patternUnits="userSpaceOnUse"
          >
            <line
              ref={linedLineRef}
              x1="0"
              y1="16"
              x2="64"
              y2="16"
              stroke={lineColor}
              strokeWidth="1"
            />
          </pattern>
        )}
      </defs>

      {pattern === "grid" && (
        <>
          <rect width="100%" height="100%" fill={`url(#${minorId})`} />
          <rect width="100%" height="100%" fill={`url(#${majorId})`} />
        </>
      )}
      {pattern === "dotted" && <rect width="100%" height="100%" fill={`url(#${dotId})`} />}
      {pattern === "lined" && <rect width="100%" height="100%" fill={`url(#${lineId})`} />}
    </svg>
  );
});

export default CanvasPatternOverlay;
