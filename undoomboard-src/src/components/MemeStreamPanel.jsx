import React, { useEffect, useRef, useState } from "react";
import {
  Sparkles,
  X,
  Dices,
  Grid,
  PlusCircle,
  Trash2,
  CornerDownLeft,
  ArrowLeft,
  Image as ImageIcon,
} from "lucide-react";
import { fetchVisualVariants, parseVisualInput } from "../lib/visualSearch.js";

const QUICK_IDEAS = [
  "mind blown",
  "pure chaos",
  "slow clap",
  "locked in",
  "eureka",
  "confused math",
  "mic drop",
  "focus",
];

function makeRowId() {
  return `vr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export default function MemeStreamPanel({
  open,
  onClose,
  onDropVisualToCanvas,
  onUpdateCanvasVisual,
  onDropAllToCanvas,
}) {
  const [engine, setEngine] = useState("giphy"); // giphy | wiki
  const [autoDrop, setAutoDrop] = useState(true);
  const [withCaption, setWithCaption] = useState(true);
  const [rows, setRows] = useState([]);
  const [inputText, setInputText] = useState("");
  const [pickerRowId, setPickerRowId] = useState(null);

  const rowsRef = useRef(rows);
  const liveInputRef = useRef(null);
  const rowTextRefs = useRef({});
  const listBottomRef = useRef(null);

  useEffect(() => {
    rowsRef.current = rows;
  }, [rows]);

  useEffect(() => {
    if (open && !pickerRowId) {
      setTimeout(() => liveInputRef.current?.focus(), 60);
    }
  }, [open, pickerRowId]);

  if (!open) return null;

  const pickerRow = rows.find((r) => r.id === pickerRowId) || null;

  const applyVisualSideEffect = (row, visual, selectedIdx, variants, allowDrop) => {
    if (!visual) return row.canvasElementId;

    if (row.canvasElementId && onUpdateCanvasVisual) {
      onUpdateCanvasVisual(row.canvasElementId, {
        visual,
        caption: withCaption ? row.text : "",
        query: row.query,
        variants,
        selectedIdx,
      });
      return row.canvasElementId;
    }

    if (allowDrop && onDropVisualToCanvas) {
      return onDropVisualToCanvas({
        visual,
        caption: withCaption ? row.text : "",
        query: row.query,
        variants,
        selectedIdx,
      });
    }

    return row.canvasElementId;
  };

  const resolveRowVisual = async (rowId, query, eng, targetVariant = 1, shouldDrop = false) => {
    const variants = await fetchVisualVariants(query, eng);
    const targetRow = rowsRef.current.find((r) => r.id === rowId);
    if (!targetRow) return;

    if (variants.length === 0) {
      setRows((prev) =>
        prev.map((r) =>
          r.id === rowId ? { ...r, loading: false, variants: [], selectedIdx: 0 } : r
        )
      );
      return;
    }

    const idx = Math.max(0, (targetVariant - 1) % variants.length);
    const chosen = variants[idx];
    const nextCanvasId = applyVisualSideEffect(targetRow, chosen, idx, variants, shouldDrop);

    setRows((prev) =>
      prev.map((r) =>
        r.id === rowId
          ? {
              ...r,
              loading: false,
              variants,
              selectedIdx: idx,
              canvasElementId: nextCanvasId,
            }
          : r
      )
    );
  };

  const submitLine = (rawText) => {
    const clean = (rawText || "").trim();
    if (!clean) return;
    const parsed = parseVisualInput(clean);
    const id = makeRowId();

    const newRow = {
      id,
      text: parsed.text,
      query: parsed.query,
      engine,
      variants: [],
      selectedIdx: 0,
      loading: true,
      canvasElementId: null,
    };

    rowsRef.current = [...rowsRef.current, newRow];
    setRows(rowsRef.current);
    setInputText("");
    setTimeout(() => listBottomRef.current?.scrollIntoView({ behavior: "smooth" }), 50);

    resolveRowVisual(id, parsed.query, engine, parsed.variant, autoDrop);
  };

  const handleRerollRow = (rowId, e) => {
    e?.stopPropagation();
    const targetRow = rowsRef.current.find((r) => r.id === rowId);
    if (!targetRow || !targetRow.variants?.length) return;

    const nextIdx = (targetRow.selectedIdx + 1) % targetRow.variants.length;
    const chosen = targetRow.variants[nextIdx];
    const nextCanvasId = applyVisualSideEffect(
      targetRow,
      chosen,
      nextIdx,
      targetRow.variants,
      false
    );

    setRows((prev) =>
      prev.map((r) =>
        r.id === rowId
          ? { ...r, selectedIdx: nextIdx, canvasElementId: nextCanvasId }
          : r
      )
    );
  };

  const handleSelectVariant = (rowId, idx) => {
    const targetRow = rowsRef.current.find((r) => r.id === rowId);
    if (!targetRow || !targetRow.variants?.[idx]) return;

    const chosen = targetRow.variants[idx];
    const nextCanvasId = applyVisualSideEffect(
      targetRow,
      chosen,
      idx,
      targetRow.variants,
      autoDrop
    );

    setRows((prev) =>
      prev.map((r) =>
        r.id === rowId ? { ...r, selectedIdx: idx, canvasElementId: nextCanvasId } : r
      )
    );
    setPickerRowId(null);
  };

  const handleDropSingleRow = (row) => {
    const chosen = row.variants?.[row.selectedIdx];
    if (!chosen || !onDropVisualToCanvas) return;
    const placedId = onDropVisualToCanvas({
      visual: chosen,
      caption: withCaption ? row.text : "",
      query: row.query,
      variants: row.variants,
      selectedIdx: row.selectedIdx,
    });
    setRows((prev) =>
      prev.map((r) => (r.id === row.id ? { ...r, canvasElementId: placedId } : r))
    );
  };

  const handleRowRefresh = (rowId, rawEdited) => {
    const parsed = parseVisualInput(rawEdited);
    if (!parsed.query) return;
    setRows((prev) =>
      prev.map((r) =>
        r.id === rowId
          ? { ...r, text: parsed.text, query: parsed.query, loading: true }
          : r
      )
    );
    rowsRef.current = rowsRef.current.map((r) =>
      r.id === rowId ? { ...r, text: parsed.text, query: parsed.query, loading: true } : r
    );
    resolveRowVisual(rowId, parsed.query, engine, parsed.variant, false);
  };

  const handleDropStream = () => {
    const readyRows = rows.filter((r) => r.variants?.[r.selectedIdx]);
    if (readyRows.length === 0 || !onDropAllToCanvas) return;
    const mappedIds = onDropAllToCanvas(
      readyRows.map((r) => ({
        rowId: r.id,
        visual: r.variants[r.selectedIdx],
        caption: withCaption ? r.text : "",
        query: r.query,
        variants: r.variants,
        selectedIdx: r.selectedIdx,
      }))
    );
    setRows((prev) =>
      prev.map((r) => (mappedIds[r.id] ? { ...r, canvasElementId: mappedIds[r.id] } : r))
    );
  };

  return (
    <div
      className="ud-backdrop ud-drawer-backdrop ud-drawer-backdrop--right"
      onClick={onClose}
      role="dialog"
      aria-label="Giphy and Visual Stream"
    >
      <div className="ud-drawer ud-drawer--right" onClick={(e) => e.stopPropagation()}>
        <div className="ud-panel-header">
          <h2 className="ud-panel-title">
            {pickerRow ? (
              <button
                type="button"
                className="ud-icon-btn"
                onClick={() => setPickerRowId(null)}
                aria-label="Back to stream"
              >
                <ArrowLeft size={18} />
              </button>
            ) : (
              <Sparkles size={18} />
            )}
            <span>{pickerRow ? `Pick: "${pickerRow.query}"` : "Giphy Stream"}</span>
          </h2>
          <button
            className="ud-icon-btn"
            onClick={onClose}
            aria-label="Close Giphy stream"
          >
            <X size={18} />
          </button>
        </div>

        {pickerRow ? (
          <div className="ud-panel-body">
            <div style={{ fontSize: 12.5, color: "var(--ud-text-muted)" }}>
              Tap any GIF to apply it immediately {pickerRow.canvasElementId ? "(updates canvas live)" : ""}.
            </div>
            <div className="ud-gif-grid">
              {(pickerRow.variants || []).map((v, idx) => (
                <button
                  key={`${v.url}_${idx}`}
                  type="button"
                  className={`ud-gif-tile ${idx === pickerRow.selectedIdx ? "ud-gif-tile--selected" : ""}`}
                  onClick={() => handleSelectVariant(pickerRow.id, idx)}
                >
                  <img src={v.thumbUrl || v.url} alt={v.title || pickerRow.query} loading="lazy" />
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            <div className="ud-panel-body" style={{ gap: 12 }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  flexWrap: "wrap",
                }}
              >
                <div className="ud-seg-group">
                  <button
                    type="button"
                    className={`ud-seg-btn ${engine === "giphy" ? "ud-seg-btn--active" : ""}`}
                    onClick={() => setEngine("giphy")}
                  >
                    GIFs (Giphy)
                  </button>
                  <button
                    type="button"
                    className={`ud-seg-btn ${engine === "wiki" ? "ud-seg-btn--active" : ""}`}
                    onClick={() => setEngine("wiki")}
                  >
                    Photos (Wiki)
                  </button>
                </div>

                <label
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                  title="Drop each typed GIF directly onto the whiteboard when pressing Enter"
                >
                  <input
                    type="checkbox"
                    checked={autoDrop}
                    onChange={(e) => setAutoDrop(e.target.checked)}
                  />
                  <span>Auto-Drop</span>
                </label>

                <label
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                  title="Include typed line as caption text below dropped GIF"
                >
                  <input
                    type="checkbox"
                    checked={withCaption}
                    onChange={(e) => setWithCaption(e.target.checked)}
                  />
                  <span>Caption</span>
                </label>
              </div>

              <div className="ud-chip-row">
                {QUICK_IDEAS.map((idea) => (
                  <button
                    key={idea}
                    type="button"
                    className="ud-chip"
                    style={{ minHeight: 28, fontSize: 11.5 }}
                    onClick={() => submitLine(idea)}
                  >
                    {idea}
                  </button>
                ))}
              </div>

              {rows.length === 0 ? (
                <div
                  style={{
                    padding: "24px 12px",
                    textAlign: "center",
                    borderRadius: 12,
                    border: "1px dashed var(--ud-border)",
                    color: "var(--ud-text-muted)",
                    fontSize: 13,
                    lineHeight: 1.5,
                  }}
                >
                  Type anything below and press <strong>Enter</strong> — a matching animated GIF
                  locks in instantly {autoDrop ? "and pops onto your whiteboard" : ""}.
                  <div style={{ marginTop: 8, fontSize: 11.5 }}>
                    Canvas shortcut: type <code>/gif mind blown</code> directly in any text box,
                    or use <code>mouse (computer mouse)</code> / <code>chaos_3</code> syntax.
                  </div>
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {rows.map((row, idx) => {
                    const activeVar = row.variants?.[row.selectedIdx];
                    return (
                      <div key={row.id} className="ud-meme-row">
                        <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 6 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                            <span className="ud-meme-index">#{idx + 1}</span>
                            <input
                              ref={(el) => {
                                rowTextRefs.current[row.id] = el;
                              }}
                              className="ud-input"
                              style={{ padding: "6px 8px", fontSize: 13 }}
                              value={row.text}
                              onChange={(e) => {
                                const val = e.target.value;
                                setRows((prev) =>
                                  prev.map((r) => (r.id === row.id ? { ...r, text: val } : r))
                                );
                              }}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  handleRowRefresh(row.id, row.text);
                                  liveInputRef.current?.focus();
                                } else if (e.key === "Backspace" && row.text === "") {
                                  e.preventDefault();
                                  setRows((prev) => prev.filter((r) => r.id !== row.id));
                                  liveInputRef.current?.focus();
                                }
                              }}
                            />
                          </div>

                          <div style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
                            {activeVar && (
                              <>
                                <button
                                  type="button"
                                  className="ud-mini-btn"
                                  onClick={(e) => handleRerollRow(row.id, e)}
                                  title="Next GIF variant"
                                >
                                  <Dices size={13} />
                                  <span>Next</span>
                                </button>
                                <button
                                  type="button"
                                  className="ud-mini-btn"
                                  onClick={() => setPickerRowId(row.id)}
                                  title="Pick from grid"
                                >
                                  <Grid size={13} />
                                  <span>Pick ({row.variants.length})</span>
                                </button>
                                <button
                                  type="button"
                                  className="ud-mini-btn ud-mini-btn--accent"
                                  onClick={() => handleDropSingleRow(row)}
                                  title="Insert onto whiteboard"
                                >
                                  <PlusCircle size={13} />
                                  <span>{row.canvasElementId ? "Add Copy" : "To Canvas"}</span>
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              className="ud-mini-btn ud-mini-btn--danger"
                              onClick={() => setRows((prev) => prev.filter((r) => r.id !== row.id))}
                              title="Remove line"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>

                        <div
                          className="ud-meme-thumb"
                          onClick={(e) => activeVar && handleRerollRow(row.id, e)}
                          title={activeVar ? "Click to cycle next GIF" : "Loading..."}
                        >
                          {row.loading ? (
                            <span style={{ fontSize: 11, color: "var(--ud-text-muted)" }}>Loading...</span>
                          ) : activeVar ? (
                            <img src={activeVar.thumbUrl || activeVar.url} alt={row.text} />
                          ) : (
                            <span style={{ fontSize: 11, color: "var(--ud-text-muted)" }}>No hit</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  <div ref={listBottomRef} />
                </div>
              )}
            </div>

            <div className="ud-panel-footer" style={{ flexDirection: "column", alignItems: "stretch", gap: 8 }}>
              <div style={{ display: "flex", gap: 8 }}>
                <input
                  ref={liveInputRef}
                  className="ud-input"
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  placeholder={`#${rows.length + 1} Type an idea & hit Enter...`}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      submitLine(inputText);
                    } else if (e.key === "Backspace" && inputText === "" && rows.length > 0) {
                      e.preventDefault();
                      const last = rows[rows.length - 1];
                      const el = rowTextRefs.current[last.id];
                      if (el) {
                        el.focus();
                        el.setSelectionRange(el.value.length, el.value.length);
                      }
                    }
                  }}
                />
                <button
                  type="button"
                  className="ud-btn ud-btn--primary"
                  onClick={() => submitLine(inputText)}
                  title="Add & fetch GIF"
                >
                  <CornerDownLeft size={16} />
                </button>
              </div>

              {rows.length > 0 && (
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <button
                    type="button"
                    className="ud-btn"
                    style={{ minHeight: 34, fontSize: 12 }}
                    onClick={() => setRows([])}
                  >
                    Clear Stream
                  </button>
                  <button
                    type="button"
                    className="ud-btn ud-btn--primary"
                    style={{ minHeight: 34, fontSize: 12 }}
                    onClick={handleDropStream}
                  >
                    <ImageIcon size={14} />
                    <span>Drop Stream onto Canvas</span>
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
