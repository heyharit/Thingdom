import React, { useMemo, useRef, useState } from "react";
import {
  Plus,
  Search,
  Trash2,
  Edit3,
  Copy,
  Download,
  Upload,
  X,
  Check,
  Layers,
  Cloud,
  HardDrive,
  Globe,
} from "lucide-react";

function formatRelativeTime(ts) {
  if (!ts) return "Just now";
  const diff = Math.max(0, Date.now() - ts);
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(ts).toLocaleDateString();
}

export default function BoardsDrawer({
  open,
  onClose,
  boards,
  activeBoardId,
  onSelectBoard,
  onCreateBoard,
  onRenameBoard,
  onDuplicateBoard,
  onDeleteBoard,
  onExportBoard,
  onImportFiles,
  onExportBackup,
  onShareBoard,
  syncUser,
}) {
  const [query, setQuery] = useState("");
  const [editingId, setEditingId] = useState(null);
  const [draftName, setDraftName] = useState("");
  const fileInputRef = useRef(null);

  const visibleBoards = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (boards || [])
      .filter((b) => !b.deleted)
      .filter((b) => !q || (b.name || "").toLowerCase().includes(q))
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  }, [boards, query]);

  if (!open) return null;

  const startRename = (e, board) => {
    e.stopPropagation();
    setEditingId(board.id);
    setDraftName(board.name || "Untitled Board");
  };

  const commitRename = (e, boardId) => {
    e.stopPropagation();
    if (draftName.trim()) {
      onRenameBoard(boardId, draftName.trim());
    }
    setEditingId(null);
  };

  return (
    <div
      className="ud-backdrop ud-drawer-backdrop"
      onClick={onClose}
      role="dialog"
      aria-label="UnDooming Boards"
    >
      <div className="ud-drawer" onClick={(e) => e.stopPropagation()}>
        <div className="ud-panel-header">
          <h2 className="ud-panel-title">
            <Layers size={18} />
            <span>Boards ({visibleBoards.length})</span>
          </h2>
          <button
            className="ud-icon-btn"
            onClick={onClose}
            aria-label="Close boards drawer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="ud-panel-body">
          <div style={{ display: "flex", gap: 8 }}>
            <button
              className="ud-btn ud-btn--primary"
              style={{ flex: 1 }}
              onClick={() => onCreateBoard()}
            >
              <Plus size={16} />
              <span>New Board</span>
            </button>
            <button
              className="ud-btn"
              onClick={() => fileInputRef.current?.click()}
              title="Import .undoomboard or UnDooming backup"
            >
              <Upload size={16} />
              <span>Import</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".undoomboard,.json,application/json"
              multiple
              style={{ display: "none" }}
              onChange={(e) => {
                if (e.target.files?.length) {
                  onImportFiles(Array.from(e.target.files));
                }
                e.target.value = "";
              }}
            />
          </div>

          <div style={{ position: "relative" }}>
            <Search
              size={15}
              style={{
                position: "absolute",
                left: 12,
                top: "50%",
                transform: "translateY(-50%)",
                color: "var(--ud-text-muted)",
              }}
            />
            <input
              className="ud-input"
              style={{ paddingLeft: 34 }}
              placeholder="Filter boards..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {visibleBoards.length === 0 && (
              <div
                style={{
                  textAlign: "center",
                  padding: "28px 12px",
                  color: "var(--ud-text-muted)",
                  fontSize: 13.5,
                }}
              >
                No matching boards found.
              </div>
            )}

            {visibleBoards.map((board) => {
              const isActive = board.id === activeBoardId;
              const isEditing = editingId === board.id;

              return (
                <div
                  key={board.id}
                  className={`ud-board-card ${isActive ? "ud-board-card--active" : ""}`}
                  onClick={() => {
                    if (!isEditing) onSelectBoard(board.id);
                  }}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    {isEditing ? (
                      <div
                        style={{ display: "flex", alignItems: "center", gap: 6 }}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          className="ud-input"
                          style={{ padding: "6px 8px", fontSize: 13.5 }}
                          value={draftName}
                          autoFocus
                          onChange={(e) => setDraftName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") commitRename(e, board.id);
                            if (e.key === "Escape") setEditingId(null);
                          }}
                        />
                        <button
                          className="ud-icon-btn"
                          onClick={(e) => commitRename(e, board.id)}
                          aria-label="Confirm rename"
                        >
                          <Check size={16} />
                        </button>
                      </div>
                    ) : (
                      <>
                        <div
                          style={{
                            fontWeight: 700,
                            fontSize: 14,
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          }}
                        >
                          {board.name || "Untitled Board"}
                        </div>
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            flexWrap: "wrap",
                            gap: "4px 6px",
                            marginTop: 4,
                            fontSize: 11.5,
                            color: "var(--ud-text-muted)",
                            whiteSpace: "nowrap",
                          }}
                        >
                          <span>{board.elementCount ?? 0} items</span>
                          <span>•</span>
                          <span>{formatRelativeTime(board.updatedAt)}</span>
                          <span>•</span>
                          {syncUser ? (
                            <span
                              style={{ display: "inline-flex", alignItems: "center", gap: 3 }}
                              title="Synced with thingdoms Cloud Firestore"
                            >
                              <Cloud size={11} /> Cloud
                            </span>
                          ) : (
                            <span
                              style={{ display: "inline-flex", alignItems: "center", gap: 3 }}
                              title="Saved offline in browser IndexedDB"
                            >
                              <HardDrive size={11} /> Local
                            </span>
                          )}
                          {board.isPublic && board.publicId && (
                            <>
                              <span>•</span>
                              <span
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: 3,
                                  color: "var(--ud-accent)",
                                  fontWeight: 700,
                                }}
                                title="Publicly shared read-only link"
                              >
                                <Globe size={11} /> Public
                              </span>
                            </>
                          )}
                        </div>
                      </>
                    )}
                  </div>

                  {!isEditing && (
                    <div
                      style={{ display: "flex", alignItems: "center", gap: 0, flexShrink: 0 }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      {onShareBoard && (
                        <button
                          className="ud-icon-btn"
                          style={{
                            minWidth: 32,
                            minHeight: 34,
                            color: board.isPublic ? "var(--ud-accent)" : undefined,
                          }}
                          title={board.isPublic ? "Manage public link" : "Share / make public"}
                          onClick={() => onShareBoard(board.id)}
                        >
                          <Globe size={14} />
                        </button>
                      )}
                      <button
                        className="ud-icon-btn"
                        style={{ minWidth: 32, minHeight: 34 }}
                        title="Rename board"
                        onClick={(e) => startRename(e, board)}
                      >
                        <Edit3 size={14} />
                      </button>
                      <button
                        className="ud-icon-btn"
                        style={{ minWidth: 32, minHeight: 34 }}
                        title="Duplicate board"
                        onClick={() => onDuplicateBoard(board.id)}
                      >
                        <Copy size={14} />
                      </button>
                      <button
                        className="ud-icon-btn"
                        style={{ minWidth: 32, minHeight: 34 }}
                        title="Download .undoomboard file"
                        onClick={() => onExportBoard(board.id)}
                      >
                        <Download size={14} />
                      </button>
                      <button
                        className="ud-icon-btn ud-icon-btn--danger"
                        style={{ minWidth: 32, minHeight: 34 }}
                        title="Delete board"
                        onClick={() => onDeleteBoard(board.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="ud-panel-footer">
          <button
            className="ud-btn"
            style={{ width: "100%" }}
            onClick={onExportBackup}
          >
            <Download size={15} />
            <span>Export Full UnDooming Backup (.json)</span>
          </button>
        </div>
      </div>
    </div>
  );
}
