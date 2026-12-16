import { get, set, del } from "idb-keyval";
import { buildDefaultLibraryItems } from "./defaultLibraries.js";
import { DEFAULT_STROKE_COLORS, normalizeStrokeColorsList } from "./strokeColors.js";

const KEYS = {
  BOARDS_INDEX: "undooming:boards_index",
  ACTIVE_BOARD_ID: "undooming:active_board_id",
  BOARD_PREFIX: "undooming:board:",
  FILES: "undooming:files",
  LIBRARY: "undooming:library",
  LIBRARY_INIT: "undooming:library_initialized",
  THEME: "undooming:theme",
  LASER_MODE: "undooming:laser_mode",
  CANVAS_PATTERN: "undooming:canvas_pattern",
  PEN_PREFS: "undooming:pen_prefs",
  STICKY_COLOR: "undooming:sticky_color",
  CLEAN_DOCK_CONFIG: "undooming:clean_dock_config",
  STROKE_COLORS: "undooming:stroke_colors",
};

export const VALID_DOCK_SIDES = new Set(["left", "top", "bottom", "right"]);
export const VALID_DOCK_TOOLS = new Set([
  "selection",
  "hand",
  "freedraw",
  "eraser",
  "laser",
  "sticky",
  "text",
  "rectangle",
  "ellipse",
  "diamond",
  "arrow",
  "line",
  "style",
  "penMode",
  "undo",
  "redo",
]);

export const DEFAULT_CLEAN_DOCK_CONFIG = {
  side: "left",
  tools: ["selection", "freedraw", "eraser", "laser", "sticky", "style", "undo", "redo"],
};

export function normalizeCleanDockConfig(config = {}) {
  const side = VALID_DOCK_SIDES.has(config?.side)
    ? config.side
    : DEFAULT_CLEAN_DOCK_CONFIG.side;
  const rawTools = Array.isArray(config?.tools)
    ? config.tools
    : DEFAULT_CLEAN_DOCK_CONFIG.tools;
  const deduped = [];
  const seen = new Set();
  for (const id of rawTools) {
    if (VALID_DOCK_TOOLS.has(id) && !seen.has(id)) {
      seen.add(id);
      deduped.push(id);
    }
  }
  return {
    side,
    tools: deduped.length > 0 ? deduped : ["freedraw"],
  };
}

export const DEFAULT_PEN_PREFS = {
  fastInk: true,
  pressureMode: "pen", // "pen" | "simulated" | "uniform"
  stylusButtonAction: "eraser", // "eraser" | "laser" | "selection" | "undo" | "off"
};

export function normalizePenPrefs(prefs = {}) {
  const validPressure = new Set(["pen", "simulated", "uniform"]);
  const validButton = new Set(["eraser", "laser", "selection", "undo", "off"]);
  return {
    fastInk: typeof prefs?.fastInk === "boolean" ? prefs.fastInk : DEFAULT_PEN_PREFS.fastInk,
    pressureMode: validPressure.has(prefs?.pressureMode)
      ? prefs.pressureMode
      : DEFAULT_PEN_PREFS.pressureMode,
    stylusButtonAction: validButton.has(prefs?.stylusButtonAction)
      ? prefs.stylusButtonAction
      : DEFAULT_PEN_PREFS.stylusButtonAction,
  };
}

const VALID_CANVAS_PATTERNS = new Set(["none", "grid", "dotted", "lined"]);

/**
 * Normalize an incoming canvas pattern identifier to a supported theme.
 */
export function normalizeCanvasPattern(pattern) {
  return VALID_CANVAS_PATTERNS.has(pattern) ? pattern : "none";
}

const PERSISTENT_APP_STATE_KEYS = [
  "viewBackgroundColor",
  "theme",
  "name",
  "scrollX",
  "scrollY",
  "zoom",
  "gridSize",
  "gridStep",
  "gridModeEnabled",
  "objectsSnapModeEnabled",
  "zenModeEnabled",
  "viewModeEnabled",
  "penMode",
  "currentItemStrokeColor",
  "currentItemBackgroundColor",
  "currentItemFillStyle",
  "currentItemStrokeWidth",
  "currentItemStrokeStyle",
  "currentItemRoughness",
  "currentItemOpacity",
  "currentItemFontFamily",
  "currentItemFontSize",
  "currentItemTextAlign",
  "currentItemStartArrowhead",
  "currentItemEndArrowhead",
  "currentItemRoundness",
  "currentItemArrowType",
];

export function generateBoardId() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return "b_" + crypto.randomUUID().replace(/-/g, "").slice(0, 14);
  }
  return `b_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function sanitizeAppState(appState = {}) {
  const clean = {};
  for (const key of PERSISTENT_APP_STATE_KEYS) {
    if (appState[key] !== undefined) {
      clean[key] = appState[key];
    }
  }
  return clean;
}

export function extractReferencedFileIds(elements = []) {
  const ids = new Set();
  for (const el of elements) {
    if (el && !el.isDeleted && el.type === "image" && el.fileId) {
      ids.add(el.fileId);
    }
  }
  return ids;
}

export async function loadBoardsIndex() {
  const list = (await get(KEYS.BOARDS_INDEX)) || [];
  return Array.isArray(list) ? list : [];
}

export async function saveBoardsIndex(list) {
  await set(KEYS.BOARDS_INDEX, list);
}

export async function getActiveBoardId() {
  return (await get(KEYS.ACTIVE_BOARD_ID)) || null;
}

export async function setActiveBoardId(boardId) {
  await set(KEYS.ACTIVE_BOARD_ID, boardId);
}

export async function getSavedTheme() {
  return (await get(KEYS.THEME)) || "dark";
}

export async function saveTheme(theme) {
  await set(KEYS.THEME, theme);
}

export async function getSavedLaserMode() {
  return (await get(KEYS.LASER_MODE)) || "hold";
}

export async function saveLaserMode(mode) {
  await set(KEYS.LASER_MODE, mode);
}

export async function getSavedCanvasPattern() {
  return normalizeCanvasPattern(await get(KEYS.CANVAS_PATTERN));
}

export async function saveCanvasPattern(pattern) {
  await set(KEYS.CANVAS_PATTERN, normalizeCanvasPattern(pattern));
}

export async function getSavedPenPrefs() {
  return normalizePenPrefs((await get(KEYS.PEN_PREFS)) || {});
}

export async function savePenPrefs(prefs) {
  await set(KEYS.PEN_PREFS, normalizePenPrefs(prefs));
}

export async function getSavedStickyColor() {
  return (await get(KEYS.STICKY_COLOR)) || "yellow";
}

export async function saveStickyColor(colorId) {
  await set(KEYS.STICKY_COLOR, colorId || "yellow");
}

export async function getSavedCleanDockConfig() {
  return normalizeCleanDockConfig((await get(KEYS.CLEAN_DOCK_CONFIG)) || {});
}

export async function saveCleanDockConfig(config) {
  const normalized = normalizeCleanDockConfig(config);
  await set(KEYS.CLEAN_DOCK_CONFIG, normalized);
  return normalized;
}

export async function getSavedStrokeColors() {
  const saved = await get(KEYS.STROKE_COLORS);
  return normalizeStrokeColorsList(saved || DEFAULT_STROKE_COLORS);
}

export async function saveStrokeColors(colors) {
  const normalized = normalizeStrokeColorsList(colors);
  await set(KEYS.STROKE_COLORS, normalized);
  return normalized;
}

export async function loadAllFilesMap() {
  return (await get(KEYS.FILES)) || {};
}

export async function mergeFilesToStore(filesMap = {}) {
  const entries = Object.entries(filesMap);
  if (entries.length === 0) return [];
  const stored = await loadAllFilesMap();
  const newlyAdded = [];
  for (const [id, fileData] of entries) {
    if (fileData && !stored[id]) {
      stored[id] = fileData;
      newlyAdded.push(fileData);
    }
  }
  if (newlyAdded.length > 0) {
    await set(KEYS.FILES, stored);
  }
  return newlyAdded;
}

export async function loadBoardScene(boardId) {
  const data = await get(`${KEYS.BOARD_PREFIX}${boardId}`);
  const allFiles = await loadAllFilesMap();
  if (!data) {
    return {
      elements: [],
      appState: { viewBackgroundColor: "#ffffff" },
      files: {},
    };
  }
  const cleanElements = (data.elements || []).filter((el) => el && !el.isDeleted);
  const refIds = extractReferencedFileIds(cleanElements);
  const files = {};
  for (const id of refIds) {
    if (allFiles[id]) {
      files[id] = allFiles[id];
    }
  }
  return {
    elements: cleanElements,
    appState: data.appState || { viewBackgroundColor: "#ffffff" },
    files,
  };
}

export async function saveBoardScene(boardId, elements, appState, files, opts = {}) {
  const cleanElements = (elements || []).filter((el) => el && !el.isDeleted);
  const cleanState = sanitizeAppState(appState);

  if (files && Object.keys(files).length > 0) {
    await mergeFilesToStore(files);
  }

  await set(`${KEYS.BOARD_PREFIX}${boardId}`, {
    id: boardId,
    elements: cleanElements,
    appState: cleanState,
  });

  const now = opts.updatedAt || Date.now();
  const index = await loadBoardsIndex();
  const existingIdx = index.findIndex((b) => b.id === boardId);
  const boardName = opts.name || (existingIdx >= 0 ? index[existingIdx].name : "Untitled Board");

  const meta = {
    ...(existingIdx >= 0 ? index[existingIdx] : { createdAt: now }),
    id: boardId,
    name: boardName,
    updatedAt: now,
    elementCount: cleanElements.length,
    theme: cleanState.theme || (existingIdx >= 0 ? index[existingIdx].theme : "dark"),
    canvasPattern: normalizeCanvasPattern(
      opts.canvasPattern ?? (existingIdx >= 0 ? index[existingIdx].canvasPattern : "none")
    ),
    deleted: false,
  };

  if (existingIdx >= 0) {
    index[existingIdx] = meta;
  } else {
    index.unshift(meta);
  }
  await saveBoardsIndex(index);
  return meta;
}

export async function createBoard(
  name = "Untitled Board",
  initialScene = null,
  customId = null,
  canvasPattern = null
) {
  const id = customId || generateBoardId();
  const now = Date.now();
  const elements = (initialScene?.elements || []).filter((el) => el && !el.isDeleted);
  const appState = sanitizeAppState(initialScene?.appState || { viewBackgroundColor: "#ffffff" });
  const files = initialScene?.files || {};
  const resolvedPattern = normalizeCanvasPattern(
    canvasPattern ?? initialScene?.canvasPattern ?? initialScene?.appState?.udCanvasPattern
  );

  if (Object.keys(files).length > 0) {
    await mergeFilesToStore(files);
  }

  await set(`${KEYS.BOARD_PREFIX}${id}`, {
    id,
    elements,
    appState,
  });

  const index = await loadBoardsIndex();
  const existingIdx = index.findIndex((b) => b.id === id);
  const meta = {
    id,
    name,
    createdAt: now,
    updatedAt: now,
    elementCount: elements.length,
    theme: appState.theme || "dark",
    canvasPattern: resolvedPattern,
    deleted: false,
  };
  if (existingIdx >= 0) {
    index[existingIdx] = meta;
  } else {
    index.unshift(meta);
  }
  await saveBoardsIndex(index);
  return meta;
}

export async function renameBoard(boardId, newName) {
  const index = await loadBoardsIndex();
  const idx = index.findIndex((b) => b.id === boardId);
  if (idx < 0) return null;
  index[idx] = {
    ...index[idx],
    name: newName.trim() || "Untitled Board",
    updatedAt: Date.now(),
  };
  await saveBoardsIndex(index);
  return index[idx];
}

export async function updateBoardCanvasPattern(boardId, canvasPattern) {
  const index = await loadBoardsIndex();
  const idx = index.findIndex((b) => b.id === boardId);
  if (idx < 0) return null;
  index[idx] = {
    ...index[idx],
    canvasPattern: normalizeCanvasPattern(canvasPattern),
    updatedAt: Date.now(),
  };
  await saveBoardsIndex(index);
  return index[idx];
}

export async function updateBoardShareMeta(boardId, { isPublic, publicId }) {
  const index = await loadBoardsIndex();
  const idx = index.findIndex((b) => b.id === boardId);
  if (idx < 0) return null;
  index[idx] = {
    ...index[idx],
    isPublic: Boolean(isPublic),
    publicId: isPublic ? publicId || index[idx].publicId || null : null,
    updatedAt: Date.now(),
  };
  await saveBoardsIndex(index);
  return index[idx];
}

export async function markBoardDeleted(boardId) {
  const index = await loadBoardsIndex();
  const now = Date.now();
  const updated = index.map((b) =>
    b.id === boardId ? { ...b, deleted: true, updatedAt: now } : b
  );
  await saveBoardsIndex(updated);
  await del(`${KEYS.BOARD_PREFIX}${boardId}`);
  return updated.find((b) => b.id === boardId) || null;
}

export async function ensureInitialBoard() {
  const index = await loadBoardsIndex();
  const activeBoards = index.filter((b) => !b.deleted);
  let activeId = await getActiveBoardId();

  if (activeBoards.length === 0) {
    const first = await createBoard("Main Canvas");
    await setActiveBoardId(first.id);
    return { board: first, index: await loadBoardsIndex() };
  }

  if (!activeId || !activeBoards.some((b) => b.id === activeId)) {
    activeId = activeBoards[0].id;
    await setActiveBoardId(activeId);
  }

  const board = activeBoards.find((b) => b.id === activeId);
  return { board, index };
}

export async function loadLibraryItems() {
  const initialized = await get(KEYS.LIBRARY_INIT);
  const saved = await get(KEYS.LIBRARY);
  if (!initialized && (!saved || saved.length === 0)) {
    const starter = buildDefaultLibraryItems();
    await set(KEYS.LIBRARY, starter);
    await set(KEYS.LIBRARY_INIT, true);
    return starter;
  }
  return Array.isArray(saved) ? saved : [];
}

export async function saveLibraryItems(items) {
  await set(KEYS.LIBRARY, items || []);
  await set(KEYS.LIBRARY_INIT, true);
}

export async function resetStarterLibraryItems() {
  const current = (await get(KEYS.LIBRARY)) || [];
  const starter = buildDefaultLibraryItems();
  const byId = new Map(current.map((item) => [item.id, item]));
  for (const item of starter) {
    byId.set(item.id, item);
  }
  const merged = Array.from(byId.values());
  await saveLibraryItems(merged);
  return merged;
}

export async function buildBackupBundle() {
  const index = (await loadBoardsIndex()).filter((b) => !b.deleted);
  const boards = [];
  for (const meta of index) {
    const scene = await loadBoardScene(meta.id);
    boards.push({ meta, scene });
  }
  const library = await loadLibraryItems();
  return {
    type: "undooming-backup",
    version: 1,
    exportedAt: new Date().toISOString(),
    boards,
    library,
  };
}
