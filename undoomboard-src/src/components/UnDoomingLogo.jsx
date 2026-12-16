import React from "react";

const BRAND_ICON_SRC = `${import.meta.env.BASE_URL}brand-icon.jpg`;

/**
 * UnDoomBoard brand icon backed by the user's official icon artwork.
 */
export function UnDoomingMark({ size = 44 }) {
  return (
    <span
      className="ud-brand-mark"
      style={{ width: size, height: size }}
    >
      <img
        src={BRAND_ICON_SRC}
        alt="UnDoomBoard logo"
        width={size}
        height={size}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
          display: "block",
        }}
      />
    </span>
  );
}

/**
 * Full UnDoomBoard Welcome Screen wordmark & lockup.
 */
export function UnDoomingLogo() {
  return (
    <div style={{ textAlign: "center" }}>
      <div className="ud-welcome-logo">
        <UnDoomingMark size={48} />
        <span className="ud-welcome-title">UnDoomBoard</span>
      </div>
      <div className="ud-welcome-sub">
        Quiet the feed. Map your mind.
      </div>
    </div>
  );
}
