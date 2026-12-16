import React, { useEffect, useMemo, useRef, useState } from "react";
import { Image as ImageIcon, Download, Copy, Check, X } from "lucide-react";
import { exportToCanvas, exportToBlob, exportToSvg } from "@excalidraw/excalidraw";

const EXPORT_SCALES = [1, 2, 3];

function sanitizeExportFilename(name) {
  const cleaned = (name || "undoomboard").trim().replace(/[^\w.-]+/g, "_");
  return cleaned || "undoomboard";
}

function triggerBlobDownload(filename, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function resolveElementsForExport(allElements = [], selectedIds = {}, onlySelected = false) {
  const nonDeleted = (allElements || []).filter((el) => el && !el.isDeleted);
  if (!onlySelected) {
    return { elements: nonDeleted, exportingFrame: null };
  }

  const chosenIds = new Set(
    Object.keys(selectedIds || {}).filter((id) => selectedIds[id])
  );
  if (chosenIds.size === 0) {
    return { elements: nonDeleted, exportingFrame: null };
  }

  const selectedTop = nonDeleted.filter((el) => chosenIds.has(el.id));
  const singleFrame =
    selectedTop.length === 1 &&
    (selectedTop[0].type === "frame" || selectedTop[0].type === "magicframe")
      ? selectedTop[0]
      : null;

  // Include bound text or children of selected frames so labels stay intact
  const includedIds = new Set(chosenIds);
  for (const el of nonDeleted) {
    if (el.frameId && chosenIds.has(el.frameId)) {
      includedIds.add(el.id);
    }
    if (el.containerId && chosenIds.has(el.containerId)) {
      includedIds.add(el.id);
    }
    if (el.boundElements?.length && chosenIds.has(el.id)) {
      for (const bound of el.boundElements) {
        if (bound?.id) includedIds.add(bound.id);
      }
    }
  }

  return {
    elements: nonDeleted.filter((el) => includedIds.has(el.id)),
    exportingFrame: singleFrame,
  };
}

export default function ImageExportModal({
  open,
  onClose,
  excalidrawAPI,
  boardName,
  onNotify,
}) {
  const [fileName, setFileName] = useState("undoomboard");
  const [onlySelected, setOnlySelected] = useState(false);
  const [withBackground, setWithBackground] = useState(true);
  const [darkMode, setDarkMode] = useState(false);
  const [scale, setScale] = useState(2);
  const [hasSelection, setHasSelection] = useState(false);
  const [hasElements, setHasElements] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");

  const previewHostRef = useRef(null);

  // Sync defaults from current canvas snapshot whenever modal opens
  useEffect(() => {
    if (!open || !excalidrawAPI) return;
    const appState = excalidrawAPI.getAppState() || {};
    const elements = (excalidrawAPI.getSceneElements() || []).filter(
      (el) => el && !el.isDeleted
    );
    const selIds = appState.selectedElementIds || {};
    const selectedCount = elements.filter((el) => selIds[el.id]).length;

    setFileName(boardName || appState.name || "UnDoomBoard");
    setHasElements(elements.length > 0);
    setHasSelection(selectedCount > 0);
    setOnlySelected(selectedCount > 0);
    setWithBackground(appState.exportBackground !== false);
    setDarkMode(
      typeof appState.exportWithDarkMode === "boolean"
        ? appState.exportWithDarkMode
        : appState.theme === "dark"
    );
    setScale(EXPORT_SCALES.includes(appState.exportScale) ? appState.exportScale : 2);
    setError("");
    setCopied(false);
  }, [open, excalidrawAPI, boardName]);

  const snapshot = useMemo(() => {
    if (!open || !excalidrawAPI) return null;
    const allElements = excalidrawAPI.getSceneElements() || [];
    const appState = excalidrawAPI.getAppState() || {};
    const files = excalidrawAPI.getFiles() || {};
    const { elements, exportingFrame } = resolveElementsForExport(
      allElements,
      appState.selectedElementIds,
      onlySelected && hasSelection
    );
    return {
      elements,
      exportingFrame,
      files,
      exportAppState: {
        ...appState,
        exportBackground: withBackground,
        exportWithDarkMode: darkMode,
        exportScale: scale,
        exportEmbedScene: false,
      },
    };
  }, [open, excalidrawAPI, onlySelected, hasSelection, withBackground, darkMode, scale]);

  useEffect(() => {
    if (!open || !snapshot) return;
    const host = previewHostRef.current;
    if (!host) return;
    if (!snapshot.elements.length) {
      host.replaceChildren();
      return;
    }

    let cancelled = false;
    exportToCanvas({
      elements: snapshot.elements,
      appState: snapshot.exportAppState,
      files: snapshot.files,
      exportPadding: 16,
      maxWidthOrHeight: 420,
      exportingFrame: snapshot.exportingFrame,
    })
      .then((canvas) => {
        if (cancelled || !previewHostRef.current) return;
        previewHostRef.current.replaceChildren(canvas);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err?.message || "Could not render export preview.");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [open, snapshot]);

  if (!open) return null;

  const canClipboardPng =
    typeof navigator !== "undefined" &&
    "clipboard" in navigator &&
    typeof window !== "undefined" &&
    "ClipboardItem" in window;

  const buildPngBlob = () =>
    exportToBlob({
      elements: snapshot.elements,
      appState: snapshot.exportAppState,
      files: snapshot.files,
      mimeType: "image/png",
      exportPadding: 16,
      exportingFrame: snapshot.exportingFrame,
    });

  const handleDownloadPng = async () => {
    if (!snapshot?.elements.length) return;
    setBusy(true);
    setError("");
    try {
      const blob = await buildPngBlob();
      triggerBlobDownload(`${sanitizeExportFilename(fileName)}.png`, blob);
      onNotify?.("Exported PNG image");
      onClose();
    } catch (err) {
      setError(err?.message || "Failed to export PNG.");
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadSvg = async () => {
    if (!snapshot?.elements.length) return;
    setBusy(true);
    setError("");
    try {
      const svgEl = await exportToSvg({
        elements: snapshot.elements,
        appState: snapshot.exportAppState,
        files: snapshot.files,
        exportPadding: 16,
        exportingFrame: snapshot.exportingFrame,
      });
      const cleanSvg = svgEl.outerHTML.replace(
        /<!--\s*svg-source:excalidraw\s*-->/gi,
        "<!-- svg-source:undoomboard -->"
      );
      triggerBlobDownload(
        `${sanitizeExportFilename(fileName)}.svg`,
        new Blob([cleanSvg], { type: "image/svg+xml;charset=utf-8" })
      );
      onNotify?.("Exported SVG image");
      onClose();
    } catch (err) {
      setError(err?.message || "Failed to export SVG.");
    } finally {
      setBusy(false);
    }
  };

  const handleCopyPng = async () => {
    if (!snapshot?.elements.length || !canClipboardPng) return;
    setBusy(true);
    setError("");
    try {
      const blob = await buildPngBlob();
      await navigator.clipboard.write([new window.ClipboardItem({ "image/png": blob })]);
      setCopied(true);
      onNotify?.("Copied PNG to clipboard");
      setTimeout(() => setCopied(false), 1800);
    } catch (err) {
      setError(err?.message || "Could not copy PNG to clipboard.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="ud-backdrop"
      onClick={onClose}
      role="dialog"
      aria-label="Export Board Image"
    >
      <div className="ud-modal" onClick={(e) => e.stopPropagation()}>
        <div className="ud-panel-header">
          <h2 className="ud-panel-title">
            <ImageIcon size={18} />
            <span>Export Image</span>
          </h2>
          <button
            type="button"
            className="ud-icon-btn"
            onClick={onClose}
            aria-label="Close export image dialog"
          >
            <X size={18} />
          </button>
        </div>

        <div className="ud-panel-body">
          {!hasElements ? (
            <div className="ud-alert ud-alert--info">
              This board has no strokes or shapes yet. Draw something on the canvas to export an image.
            </div>
          ) : (
            <>
              <div
                className={`ud-export-preview ${withBackground ? "" : "ud-export-preview--transparent"}`}
              >
                <div ref={previewHostRef} className="ud-export-preview-canvas" />
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <label
                  htmlFor="ud-export-filename"
                  style={{ fontSize: 12.5, fontWeight: 600, color: "var(--ud-text-muted)" }}
                >
                  File name
                </label>
                <input
                  id="ud-export-filename"
                  className="ud-input"
                  value={fileName}
                  onChange={(e) => setFileName(e.target.value)}
                  placeholder="UnDoomBoard"
                />
              </div>

              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: 12,
                  fontSize: 13.5,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 14 }}>
                  {hasSelection && (
                    <label
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 7,
                        cursor: "pointer",
                        fontWeight: 600,
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={onlySelected}
                        onChange={(e) => setOnlySelected(e.target.checked)}
                      />
                      <span>Only selected</span>
                    </label>
                  )}

                  <label
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 7,
                      cursor: "pointer",
                      fontWeight: 600,
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={withBackground}
                      onChange={(e) => setWithBackground(e.target.checked)}
                    />
                    <span>Background</span>
                  </label>

                  <label
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 7,
                      cursor: "pointer",
                      fontWeight: 600,
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={darkMode}
                      onChange={(e) => setDarkMode(e.target.checked)}
                    />
                    <span>Dark mode</span>
                  </label>
                </div>

                <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                  <span style={{ fontSize: 12.5, fontWeight: 600, color: "var(--ud-text-muted)" }}>
                    Scale
                  </span>
                  <div className="ud-seg-group">
                    {EXPORT_SCALES.map((s) => (
                      <button
                        key={s}
                        type="button"
                        className={`ud-seg-btn ${scale === s ? "ud-seg-btn--active" : ""}`}
                        onClick={() => setScale(s)}
                      >
                        {s}×
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}

          {error && <div className="ud-alert ud-alert--error">{error}</div>}
        </div>

        <div className="ud-panel-footer">
          <button type="button" className="ud-btn" onClick={onClose}>
            Cancel
          </button>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {canClipboardPng && (
              <button
                type="button"
                className="ud-btn"
                disabled={!hasElements || busy}
                onClick={handleCopyPng}
              >
                {copied ? <Check size={15} /> : <Copy size={15} />}
                <span>{copied ? "Copied" : "Copy PNG"}</span>
              </button>
            )}
            <button
              type="button"
              className="ud-btn"
              disabled={!hasElements || busy}
              onClick={handleDownloadSvg}
            >
              <Download size={15} />
              <span>SVG</span>
            </button>
            <button
              type="button"
              className="ud-btn ud-btn--primary"
              disabled={!hasElements || busy}
              onClick={handleDownloadPng}
            >
              <Download size={15} />
              <span>PNG</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
