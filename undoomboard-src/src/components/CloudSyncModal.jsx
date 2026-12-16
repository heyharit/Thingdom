import React, { useState, useEffect } from "react";
import {
  Cloud,
  CloudOff,
  RefreshCw,
  LogOut,
  X,
  ShieldCheck,
  Smartphone,
  Eye,
  EyeOff,
  Lock,
  UserPlus,
  Edit3,
} from "lucide-react";
import { getDisplayUsername } from "../lib/firebaseSync.js";

export default function CloudSyncModal({
  open,
  onClose,
  firebaseReady,
  user,
  syncStatus,
  syncError,
  lastSyncedAt,
  isOnline,
  onPasscodeSignIn,
  onChangeUsername,
  onSignOut,
  onManualSync,
  onInstallPWA,
  canInstallPWA,
}) {
  const [isSignUp, setIsSignUp] = useState(false);
  const [username, setUsername] = useState("");
  const [passcode, setPasscode] = useState("");
  const [showPasscode, setShowPasscode] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [localError, setLocalError] = useState("");
  const [renameOpen, setRenameOpen] = useState(false);
  const [newUsername, setNewUsername] = useState("");
  const [renamePasscode, setRenamePasscode] = useState("");
  const [showRenamePasscode, setShowRenamePasscode] = useState(false);
  const [renameBusy, setRenameBusy] = useState(false);
  const [renameSuccess, setRenameSuccess] = useState("");

  const resetTransientState = () => {
    setLocalError("");
    setRenameSuccess("");
    setRenameOpen(false);
    setNewUsername("");
    setRenamePasscode("");
    setShowRenamePasscode(false);
  };

  useEffect(() => {
    if (!open) {
      resetTransientState();
    }
  }, [open]);

  if (!open) return null;

  const handleClose = () => {
    resetTransientState();
    onClose();
  };

  const handleSignOut = async () => {
    resetTransientState();
    await onSignOut();
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLocalError("");
    setRenameSuccess("");
    setAuthBusy(true);
    try {
      await onPasscodeSignIn(username.trim(), passcode, isSignUp);
      setPasscode("");
    } catch (err) {
      setLocalError(err?.message || "Workspace unlock failed.");
    } finally {
      setAuthBusy(false);
    }
  };

  const handleRenameSubmit = async (e) => {
    e.preventDefault();
    if (!onChangeUsername) return;
    setLocalError("");
    setRenameSuccess("");
    setRenameBusy(true);
    try {
      const updated = await onChangeUsername(newUsername.trim(), renamePasscode);
      const nextLabel = getDisplayUsername(updated) || newUsername.trim();
      setRenameSuccess(`Username changed to @${nextLabel}`);
      setNewUsername("");
      setRenamePasscode("");
      setRenameOpen(false);
    } catch (err) {
      setLocalError(err?.message || "Could not change username.");
    } finally {
      setRenameBusy(false);
    }
  };

  const displayUsername = getDisplayUsername(user);

  return (
    <div
      className="ud-backdrop"
      onClick={handleClose}
      role="dialog"
      aria-label="UnDoomBoard Cloud Sync and Offline Access"
    >
      <div className="ud-modal ud-modal--narrow" onClick={(e) => e.stopPropagation()}>
        <div className="ud-panel-header">
          <h2 className="ud-panel-title">
            {user ? <Cloud size={18} /> : <CloudOff size={18} />}
            <span>Workspace Sync &amp; Passcode</span>
          </h2>
          <button
            className="ud-icon-btn"
            onClick={handleClose}
            aria-label="Close sync modal"
          >
            <X size={18} />
          </button>
        </div>

        <div className="ud-panel-body">
          <div className="ud-alert ud-alert--info" style={{ display: "flex", gap: 10 }}>
            <ShieldCheck size={18} style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <strong>Private Sync Vault:</strong> Every stroke, board, and GIF is saved
              locally offline first. Sign in with your <strong>Username + Passcode</strong> on
              any phone, tablet, or laptop to pull only your private boards (unless you choose
              to make one public).
            </div>
          </div>

          {canInstallPWA && (
            <button className="ud-btn ud-btn--primary" onClick={onInstallPWA}>
              <Smartphone size={16} />
              <span>Install UnDoomBoard App on Device (Offline PWA)</span>
            </button>
          )}

          {!firebaseReady && (
            <div className="ud-alert ud-alert--error">
              Firebase environment variables are missing in <code>.env</code>. Local IndexedDB
              offline saving still works normally.
            </div>
          )}

          {firebaseReady && user && (
            <div
              style={{
                border: "1px solid var(--ud-border)",
                borderRadius: 12,
                padding: 14,
                background: "var(--ud-surface)",
                display: "flex",
                flexDirection: "column",
                gap: 10,
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, fontSize: 15 }}>@{displayUsername}</div>
                  <div style={{ fontSize: 12, color: "var(--ud-text-muted)" }}>
                    Synced privately to thingdoms Cloud Firestore
                  </div>
                </div>
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    padding: "4px 10px",
                    borderRadius: 999,
                    background: "var(--ud-accent-soft)",
                    color: "var(--ud-accent)",
                  }}
                >
                  {isOnline ? syncStatus.toUpperCase() : "OFFLINE QUEUED"}
                </span>
              </div>

              {lastSyncedAt && (
                <div style={{ fontSize: 12, color: "var(--ud-text-muted)" }}>
                  Last synced: {new Date(lastSyncedAt).toLocaleTimeString()}
                </div>
              )}

              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  className="ud-btn ud-btn--primary"
                  style={{ flex: 1 }}
                  onClick={onManualSync}
                  disabled={!isOnline || syncStatus === "syncing" || renameBusy}
                >
                  <RefreshCw size={15} />
                  <span>{syncStatus === "syncing" ? "Syncing..." : "Sync Now"}</span>
                </button>
                <button
                  type="button"
                  className="ud-btn"
                  onClick={() => {
                    setRenameOpen((v) => !v);
                    setLocalError("");
                    setRenameSuccess("");
                  }}
                  disabled={!isOnline || renameBusy}
                >
                  <Edit3 size={15} />
                  <span>Change Username</span>
                </button>
                <button
                  className="ud-btn ud-btn--danger"
                  onClick={handleSignOut}
                  disabled={renameBusy}
                >
                  <LogOut size={15} />
                  <span>Lock / Sign Out</span>
                </button>
              </div>

              {renameOpen && (
                <form
                  onSubmit={handleRenameSubmit}
                  style={{
                    marginTop: 4,
                    paddingTop: 12,
                    borderTop: "1px solid var(--ud-border)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                  }}
                >
                  <div style={{ fontSize: 12.5, color: "var(--ud-text-muted)" }}>
                    Usernames are unique. If available, your boards, cloud sync, and public links
                    stay intact under the new username.
                  </div>
                  <input
                    className="ud-input"
                    type="text"
                    required
                    minLength={3}
                    autoComplete="username"
                    placeholder="New username (min 3 characters)"
                    value={newUsername}
                    onChange={(e) => setNewUsername(e.target.value)}
                  />
                  <div style={{ position: "relative" }}>
                    <input
                      className="ud-input"
                      type={showRenamePasscode ? "text" : "password"}
                      required
                      minLength={6}
                      style={{ paddingRight: 40 }}
                      autoComplete="current-password"
                      placeholder="Confirm current passcode"
                      value={renamePasscode}
                      onChange={(e) => setRenamePasscode(e.target.value)}
                    />
                    <button
                      type="button"
                      className="ud-icon-btn"
                      style={{
                        position: "absolute",
                        right: 4,
                        top: "50%",
                        transform: "translateY(-50%)",
                        minWidth: 32,
                        minHeight: 32,
                      }}
                      onClick={() => setShowRenamePasscode((v) => !v)}
                      aria-label={showRenamePasscode ? "Hide passcode" : "Show passcode"}
                    >
                      {showRenamePasscode ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                  <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                    <button
                      type="button"
                      className="ud-btn"
                      onClick={() => {
                        setRenameOpen(false);
                        setLocalError("");
                      }}
                      disabled={renameBusy}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="ud-btn ud-btn--primary"
                      disabled={renameBusy || !isOnline}
                    >
                      {renameBusy ? "Checking & Updating..." : "Update Username"}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {firebaseReady && !user && (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div className="ud-seg-group" style={{ width: "100%" }}>
                <button
                  type="button"
                  className={`ud-seg-btn ${!isSignUp ? "ud-seg-btn--active" : ""}`}
                  style={{ flex: 1, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6 }}
                  onClick={() => {
                    setIsSignUp(false);
                    setLocalError("");
                  }}
                >
                  <Lock size={13} />
                  <span>Unlock Existing</span>
                </button>
                <button
                  type="button"
                  className={`ud-seg-btn ${isSignUp ? "ud-seg-btn--active" : ""}`}
                  style={{ flex: 1, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6 }}
                  onClick={() => {
                    setIsSignUp(true);
                    setLocalError("");
                  }}
                >
                  <UserPlus size={13} />
                  <span>Create Username</span>
                </button>
              </div>

              <form
                onSubmit={handleSubmit}
                style={{ display: "flex", flexDirection: "column", gap: 10 }}
              >
                <input
                  className="ud-input"
                  type="text"
                  required
                  minLength={3}
                  autoComplete="username"
                  placeholder="Username (e.g. yourname)"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                />

                <div style={{ position: "relative" }}>
                  <input
                    className="ud-input"
                    type={showPasscode ? "text" : "password"}
                    required
                    minLength={6}
                    style={{ paddingRight: 40 }}
                    autoComplete={isSignUp ? "new-password" : "current-password"}
                    placeholder="Passcode (min 6 characters or digits)"
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                  />
                  <button
                    type="button"
                    className="ud-icon-btn"
                    style={{
                      position: "absolute",
                      right: 4,
                      top: "50%",
                      transform: "translateY(-50%)",
                      minWidth: 32,
                      minHeight: 32,
                    }}
                    onClick={() => setShowPasscode((v) => !v)}
                    aria-label={showPasscode ? "Hide passcode" : "Show passcode"}
                  >
                    {showPasscode ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>

                <button
                  type="submit"
                  className="ud-btn ud-btn--primary"
                  disabled={authBusy}
                >
                  {authBusy
                    ? "Connecting..."
                    : isSignUp
                    ? "Create Private Vault & Sync"
                    : "Unlock & Sync Boards"}
                </button>
              </form>
            </div>
          )}

          {renameSuccess && (
            <div className="ud-alert ud-alert--success">
              {renameSuccess}
            </div>
          )}

          {(localError || syncError) && (
            <div className="ud-alert ud-alert--error">
              {localError || syncError}
            </div>
          )}
        </div>

        <div className="ud-panel-footer">
          <span style={{ fontSize: 12, color: "var(--ud-text-muted)" }}>
            Network: {isOnline ? "Online" : "Offline mode active"}
          </span>
          <button className="ud-btn" onClick={handleClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
