import React, { useState } from "react";
import { GitBranch, X, Sparkles, CornerDownRight } from "lucide-react";
import { parseMermaidToExcalidraw } from "@excalidraw/mermaid-to-excalidraw";
import { convertToExcalidrawElements } from "@excalidraw/excalidraw";

const FLOW_PRESETS = [
  {
    label: "Flowchart",
    code: `flowchart TD
  A[Open UnDooming on Tablet] --> B{Offline or Online?}
  B -->|Offline| C[Save to IndexedDB]
  B -->|Online| D[Sync via Firebase]
  C --> E[Keep Sketching]
  D --> E`,
  },
  {
    label: "Sequence",
    code: `sequenceDiagram
  participant Tablet
  participant LocalVault
  participant CloudSync
  Tablet->>LocalVault: Instant auto-save
  LocalVault-->>CloudSync: Push diff when online
  CloudSync-->>Laptop: Live update ready`,
  },
  {
    label: "System Map",
    code: `flowchart LR
  Canvas[Canvas UI] --> Store[(Local Vault)]
  Canvas --> Flow[Flow Engine]
  Store <--> Sync[Cloud Bridge]`,
  },
  {
    label: "State Loop",
    code: `stateDiagram-v2
  [*] --> Draft
  Draft --> Sketching : Draw strokes
  Sketching --> Saved : Auto-save 350ms
  Saved --> Synced : Cloud push`,
  },
  {
    label: "ER Map",
    code: `erDiagram
  USER ||--o{ SPACE : owns
  SPACE ||--o{ SHAPE : contains
  SPACE {
    string id
    string name
    number updatedAt
  }`,
  },
];

export default function MermaidModal({ open, onClose, onInsert }) {
  const [definition, setDefinition] = useState(FLOW_PRESETS[0].code);
  const [elbowArrows, setElbowArrows] = useState(false);
  const [fontSize, setFontSize] = useState(18);
  const [error, setError] = useState("");
  const [converting, setConverting] = useState(false);

  if (!open) return null;

  const handleInsert = async () => {
    const trimmed = definition.trim();
    if (!trimmed) {
      setError("Enter flow syntax to generate shapes.");
      return;
    }
    setError("");
    setConverting(true);
    try {
      const { elements: skeletonElements, files } = await parseMermaidToExcalidraw(
        trimmed,
        {
          elbow: elbowArrows,
          themeVariables: { fontSize: `${fontSize}px` },
        }
      );

      if (!skeletonElements || skeletonElements.length === 0) {
        setError("No shapes could be generated from that flow syntax.");
        setConverting(false);
        return;
      }

      const elements = convertToExcalidrawElements(skeletonElements, {
        regenerateIds: true,
      });

      onInsert(elements, files || {});
      onClose();
    } catch (err) {
      setError(err?.message || "Invalid flow diagram syntax.");
    } finally {
      setConverting(false);
    }
  };

  return (
    <div
      className="ud-backdrop"
      onClick={onClose}
      role="dialog"
      aria-label="Text to Flow Generator"
    >
      <div className="ud-modal" onClick={(e) => e.stopPropagation()}>
        <div className="ud-panel-header">
          <h2 className="ud-panel-title">
            <GitBranch size={18} />
            <span>Flow (100% Free &amp; Offline)</span>
          </h2>
          <button
            className="ud-icon-btn"
            onClick={onClose}
            aria-label="Close Flow modal"
          >
            <X size={18} />
          </button>
        </div>

        <div className="ud-panel-body">
          <div style={{ fontSize: 13, color: "var(--ud-text-muted)" }}>
            Convert text syntax directly into editable hand-drawn flows in your
            browser — zero API keys or AI credits needed.
          </div>

          <div className="ud-chip-row">
            {FLOW_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                className="ud-chip"
                onClick={() => {
                  setDefinition(preset.code);
                  setError("");
                }}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <textarea
            className="ud-textarea"
            value={definition}
            onChange={(e) => {
              setDefinition(e.target.value);
              if (error) setError("");
            }}
            spellCheck={false}
            placeholder="Write or paste flow syntax (flowchart TD, sequenceDiagram, stateDiagram-v2, erDiagram...)"
          />

          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: 12,
              fontSize: 13,
            }}
          >
            <label
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                cursor: "pointer",
              }}
            >
              <input
                type="checkbox"
                checked={elbowArrows}
                onChange={(e) => setElbowArrows(e.target.checked)}
              />
              <span>Orthogonal (elbow) connectors</span>
            </label>

            <label style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
              <span>Label size:</span>
              <select
                className="ud-input"
                style={{ width: "auto", padding: "6px 10px" }}
                value={fontSize}
                onChange={(e) => setFontSize(Number(e.target.value))}
              >
                <option value={14}>Compact (14px)</option>
                <option value={18}>Standard (18px)</option>
                <option value={22}>Large (22px)</option>
              </select>
            </label>
          </div>

          {error && <div className="ud-alert ud-alert--error">{error}</div>}
        </div>

        <div className="ud-panel-footer">
          <div
            style={{
              fontSize: 12,
              color: "var(--ud-text-muted)",
              display: "flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            <Sparkles size={14} />
            <span>Editable shapes, arrows &amp; text</span>
          </div>
          <div style={{ display: "flex", gap: 10 }}>
            <button className="ud-btn" onClick={onClose}>
              Cancel
            </button>
            <button
              className="ud-btn ud-btn--primary"
              onClick={handleInsert}
              disabled={converting}
            >
              <CornerDownRight size={16} />
              <span>{converting ? "Generating..." : "Insert Flow"}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
