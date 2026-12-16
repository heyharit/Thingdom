import React, { useState } from "react";
import { Globe, Lock, Copy, Check, ExternalLink, X, KeyRound } from "lucide-react";

export default function ShareBoardModal({
  open,
  onClose,
  board,
  syncUser,
  isOnline,
  shareUrl,
  onTogglePublic,
  onOpenSync,
}) {
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");

  if (!open || !board) return null;

  const isPublic = Boolean(board.isPublic && board.publicId);

  const handleToggle = async () => {
    setError("");
    setBusy(true);
    try {
      await onTogglePublic(board.id, !isPublic);
    } catch (err) {
      setError(err?.message || "Failed to update sharing status.");
    } finally {
      setBusy(false);
    }
  };

  const handleCopy = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <div
      className="ud-backdrop"
      onClick={onClose}
      role="dialog"
      aria-label="Share Board Visibility"
    >
      <div className="ud-modal ud-modal--narrow" onClick={(e) => e.stopPropagation()}>
        <div className="ud-panel-header">
          <h2 className="ud-panel-title">
            {isPublic ? <Globe size={18} /> : <Lock size={18} />}
            <span>Share Board</span>
          </h2>
          <button
            className="ud-icon-btn"
            onClick={onClose}
            aria-label="Close share dialog"
          >
            <X size={18} />
          </button>
        </div>

        <div className="ud-panel-body">
          <div
            style={{
              padding: 12,
              borderRadius: 12,
              border: "1px solid var(--ud-border)",
              background: "var(--ud-surface)",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
            }}
          >
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontWeight: 700,
                  fontSize: 14.5,
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {board.name || "Untitled Board"}
              </div>
              <div style={{ fontSize: 12, color: "var(--ud-text-muted)", marginTop: 2 }}>
                {isPublic
                  ? "Anyone with the link can view (read-only)"
                  : "Private — only your unlocked devices can see this board"}
              </div>
            </div>
            <span
              style={{
                fontSize: 11.5,
                fontWeight: 700,
                padding: "4px 10px",
                borderRadius: 999,
                flexShrink: 0,
                background: isPublic ? "var(--ud-accent-soft)" : "var(--ud-surface-elevated)",
                color: isPublic ? "var(--ud-accent)" : "var(--ud-text-muted)",
                border: "1px solid var(--ud-border)",
              }}
            >
              {isPublic ? "PUBLIC" : "PRIVATE"}
            </span>
          </div>

          {!syncUser ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div className="ud-alert ud-alert--info">
                Unlock your <strong>Username + Passcode</strong> workspace first so UnDoomBoard
                can host and revoke public links cleanly.
              </div>
              <button
                type="button"
                className="ud-btn ud-btn--primary"
                onClick={() => {
                  onClose();
                  onOpenSync();
                }}
              >
                <KeyRound size={16} />
                <span>Unlock with Username + Passcode</span>
              </button>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <button
                type="button"
                className={`ud-btn ${isPublic ? "ud-btn--danger" : "ud-btn--primary"}`}
                onClick={handleToggle}
                disabled={busy || !isOnline}
              >
                {isPublic ? <Lock size={16} /> : <Globe size={16} />}
                <span>
                  {busy
                    ? "Updating..."
                    : isPublic
                    ? "Make Private (Revoke Public Link)"
                    : "Make Public (Create Share Link)"}
                </span>
              </button>

              {isPublic && shareUrl && (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <div style={{ display: "flex", gap: 8 }}>
                    <input
                      className="ud-input"
                      readOnly
                      value={shareUrl}
                      onFocus={(e) => e.target.select()}
                    />
                    <button
                      type="button"
                      className="ud-btn ud-btn--primary"
                      onClick={handleCopy}
                    >
                      {copied ? <Check size={15} /> : <Copy size={15} />}
                      <span>{copied ? "Copied" : "Copy"}</span>
                    </button>
                  </div>
                  <button
                    type="button"
                    className="ud-btn"
                    onClick={() => window.open(shareUrl, "_blank", "noopener,noreferrer")}
                  >
                    <ExternalLink size={15} />
                    <span>Open Public Read-Only Preview</span>
                  </button>
                </div>
              )}

              <div style={{ fontSize: 12, color: "var(--ud-text-muted)", lineHeight: 1.45 }}>
                Only this single board snapshot is shared. Visitors can view or clone a copy to
                their own local browser, and cannot see your other private boards or edit yours.
              </div>
            </div>
          )}

          {error && <div className="ud-alert ud-alert--error">{error}</div>}
        </div>

        <div className="ud-panel-footer">
          <span style={{ fontSize: 12, color: "var(--ud-text-muted)" }}>
            {isOnline ? "Ready to sync changes" : "Connect online to update sharing"}
          </span>
          <button className="ud-btn" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
