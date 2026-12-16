import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Excalidraw,
  MainMenu,
  WelcomeScreen,
  CaptureUpdateAction,
  restoreAppState,
  restoreElements,
  newElementWith,
  serializeAsJSON,
  getCommonBounds,
  viewportCoordsToSceneCoords,
  getSceneVersion,
} from "@excalidraw/excalidraw";
import {
  Layers,
  GitBranch,
  Cloud,
  Shapes,
  WifiOff,
  Crosshair,
  Film,
  Dices,
  Globe,
  Copy,
  ArrowLeft,
  Download,
  FolderOpen,
  Image as ImageIcon,
  Maximize2,
  Minimize2,
  Focus,
  ChevronUp,
  ChevronDown,
  Eye,
  StickyNote,
  SlidersHorizontal,
} from "lucide-react";

import { UnDoomingLogo } from "./components/UnDoomingLogo.jsx";
import BoardsDrawer from "./components/BoardsDrawer.jsx";
import ShareBoardModal from "./components/ShareBoardModal.jsx";
import MemeStreamPanel from "./components/MemeStreamPanel.jsx";
import MermaidModal from "./components/MermaidModal.jsx";
import CloudSyncModal from "./components/CloudSyncModal.jsx";
import HoldLaserOverlay from "./components/HoldLaserOverlay.jsx";
import ImageExportModal from "./components/ImageExportModal.jsx";
import CanvasPatternOverlay, {
  CANVAS_PATTERN_OPTIONS,
} from "./components/CanvasPatternOverlay.jsx";
import ToolbarExtrasPortal from "./components/ToolbarExtrasPortal.jsx";
import TabletInkOverlay from "./components/TabletInkOverlay.jsx";
import CleanDockToolbar from "./components/CleanDockToolbar.jsx";
import {
  setInspectorPenPrefsStore,
  setInspectorStrokeColorsStore,
  createStrokeColorAction,
  createStrokeWidthAction,
  createFreeDrawOptionsAction,
} from "./components/InspectorPanels.jsx";
import {
  STICKY_NOTE_PRESETS,
  getStickyPreset,
  createStickyNoteElement,
  computeStickyNoteLayout,
} from "./lib/stickyNotes.js";
import {
  fetchVisualVariants,
  fitVisualSize,
  isDirectMediaUrl,
  parseVisualInput,
} from "./lib/visualSearch.js";
import {
  DEFAULT_PEN_PREFS,
  normalizePenPrefs,
  ensureInitialBoard,
  loadBoardsIndex,
  loadBoardScene,
  saveBoardScene,
  createBoard,
  renameBoard,
  updateBoardShareMeta,
  updateBoardCanvasPattern,
  markBoardDeleted,
  setActiveBoardId,
  loadLibraryItems,
  saveLibraryItems,
  resetStarterLibraryItems,
  getSavedTheme,
  saveTheme,
  getSavedLaserMode,
  saveLaserMode,
  getSavedCanvasPattern,
  saveCanvasPattern,
  getSavedPenPrefs,
  savePenPrefs,
  getSavedStickyColor,
  saveStickyColor,
  DEFAULT_CLEAN_DOCK_CONFIG,
  normalizeCleanDockConfig,
  getSavedCleanDockConfig,
  saveCleanDockConfig,
  getSavedStrokeColors,
  saveStrokeColors,
  normalizeCanvasPattern,
  buildBackupBundle,
  generateBoardId,
  mergeFilesToStore,
} from "./lib/storage.js";
import {
  isFirebaseConfigured,
  subscribeAuth,
  signInWithUsernamePasscode,
  changeUsername,
  getDisplayUsername,
  signOutCloud,
  syncWorkspace,
  pushBoardToCloud,
  pullBoardFromCloud,
  pushLibraryToCloud,
  subscribeCloudBoardsMeta,
  publishPublicBoard,
  unpublishPublicBoard,
  fetchPublicBoard,
} from "./lib/firebaseSync.js";

function compactVariants(variants = []) {
  return variants.slice(0, 20).map((v) => ({
    url: v.url,
    thumbUrl: v.thumbUrl || v.url,
    width: v.width,
    height: v.height,
    title: v.title || "",
  }));
}

function buildVisualEmbedElement({
  id,
  x,
  y,
  visual,
  caption = "",
  query = "",
  variants = [],
  selectedIdx = 0,
  targetWidth = 280,
}) {
  const cleanCaption = (caption || "").trim();
  const { width, height } = fitVisualSize(visual.width, visual.height, targetWidth);
  const [restored] = restoreElements(
    [
      {
        id: id || `ud_gif_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
        type: "embeddable",
        x,
        y,
        width,
        height: cleanCaption ? height + 34 : height,
        link: visual.url,
        strokeColor: "transparent",
        backgroundColor: "transparent",
        fillStyle: "solid",
        strokeWidth: 0,
        roundness: { type: 3 },
        customData: {
          undoomingVisual: true,
          query,
          caption: cleanCaption,
          variants: compactVariants(variants),
          selectedIdx,
        },
      },
    ],
    null
  );
  return restored;
}

function serializeBoardAsUnDoomBoard(elements, appState, files, canvasPattern = "none") {
  const raw = serializeAsJSON(elements || [], appState || {}, files || {}, "local");
  const parsed = JSON.parse(raw);
  parsed.type = "undoomboard";
  parsed.source = "https://thingdoms.web.app/undoomboard";
  parsed.udCanvasPattern = normalizeCanvasPattern(canvasPattern);
  return JSON.stringify(parsed, null, 2);
}

function downloadTextFile(filename, content, mime = "application/json") {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function getInitialShareParam() {
  if (typeof window === "undefined") return null;
  const val = new URLSearchParams(window.location.search).get("share");
  return val && val.trim() ? val.trim() : null;
}

export default function App() {
  const [excalidrawAPI, setExcalidrawAPI] = useState(null);
  const [ready, setReady] = useState(false);
  const [initialData, setInitialData] = useState(null);

  const [boards, setBoards] = useState([]);
  const [activeBoardId, setActiveBoardIdState] = useState(null);
  const [theme, setTheme] = useState("dark");
  const [canvasPattern, setCanvasPattern] = useState("none");
  const [cleanUI, setCleanUI] = useState(false);
  const [toolsCollapsed, setToolsCollapsed] = useState(false);
  const [cleanDockConfig, setCleanDockConfig] = useState(DEFAULT_CLEAN_DOCK_CONFIG);
  const [dockCustomizerOpen, setDockCustomizerOpen] = useState(false);
  const [penModeActive, setPenModeActive] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [sharedSlug, setSharedSlug] = useState(getInitialShareParam);
  const [sharedStatus, setSharedStatus] = useState(() =>
    getInitialShareParam() ? "loading" : "none"
  );
  const [sharedBoardData, setSharedBoardData] = useState(null);

  const [boardsOpen, setBoardsOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareBoardId, setShareBoardId] = useState(null);
  const [memeOpen, setMemeOpen] = useState(false);
  const [mermaidOpen, setMermaidOpen] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);
  const [imageExportOpen, setImageExportOpen] = useState(false);
  const [selectedVisualId, setSelectedVisualId] = useState(null);
  const [selectedStickyId, setSelectedStickyId] = useState(null);
  const [hasSelection, setHasSelection] = useState(false);
  const [stickyMode, setStickyMode] = useState(false);
  const [stickyColorId, setStickyColorId] = useState("yellow");
  const [penPrefs, setPenPrefs] = useState(DEFAULT_PEN_PREFS);
  const [laserMode, setLaserMode] = useState("hold");
  const [laserClearSignal, setLaserClearSignal] = useState(0);
  const [laserTrailCount, setLaserTrailCount] = useState(0);
  const [activeToolType, setActiveToolType] = useState("selection");

  const [isOnline, setIsOnline] = useState(
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const [syncUser, setSyncUser] = useState(null);
  const [, setAuthRevision] = useState(0);
  const [syncStatus, setSyncStatus] = useState("idle"); // idle | syncing | synced | error
  const [syncError, setSyncError] = useState("");
  const [lastSyncedAt, setLastSyncedAt] = useState(null);
  const [installPromptEvent, setInstallPromptEvent] = useState(null);

  const excalidrawAPIRef = useRef(null);
  const canvasShellRef = useRef(null);
  const patternOverlayRef = useRef(null);
  const activeBoardIdRef = useRef(null);
  const boardsRef = useRef([]);
  const syncUserRef = useRef(null);
  const isRenamingAuthRef = useRef(false);
  const sharedBoardDataRef = useRef(null);
  const importInputRef = useRef(null);
  const libraryImportInputRef = useRef(null);
  const handleExportCurrentBoardRef = useRef(null);
  const isShareViewingRef = useRef(Boolean(getInitialShareParam()));
  const suppressSaveRef = useRef(false);
  const lastSavedSignatureRef = useRef("");
  const saveTimerRef = useRef(null);
  const cloudPushTimerRef = useRef(null);
  const themeRef = useRef("dark");
  const canvasPatternRef = useRef("none");
  const penPrefsRef = useRef(DEFAULT_PEN_PREFS);
  const stickyModeRef = useRef(false);
  const stickyColorRef = useRef("yellow");
  const activeToolTypeRef = useRef("selection");
  const penModeActiveRef = useRef(false);
  const hasSelectionRef = useRef(false);
  const selectedVisualIdRef = useRef(null);
  const selectedStickyIdRef = useRef(null);
  const editingTextIdRef = useRef(null);
  const prevNewElementRef = useRef(null);
  const lastToastMsgRef = useRef(null);
  const toastTimerRef = useRef(null);
  const stickyLayoutSigRef = useRef(new Map());
  const processedGifTextIdsRef = useRef(new Set());
  const dropOffsetRef = useRef(0);
  const viewportFastPathRef = useRef(null);

  useEffect(() => {
    isShareViewingRef.current = Boolean(sharedSlug && sharedStatus === "ready" && sharedBoardData);
    sharedBoardDataRef.current = sharedBoardData;
  }, [sharedSlug, sharedStatus, sharedBoardData]);

  useEffect(() => {
    excalidrawAPIRef.current = excalidrawAPI;
  }, [excalidrawAPI]);

  useEffect(() => {
    activeBoardIdRef.current = activeBoardId;
  }, [activeBoardId]);

  useEffect(() => {
    boardsRef.current = boards;
  }, [boards]);

  useEffect(() => {
    syncUserRef.current = syncUser;
  }, [syncUser]);

  useEffect(() => {
    themeRef.current = theme;
    document.documentElement.setAttribute("data-ud-theme", theme);
  }, [theme]);

  useEffect(() => {
    canvasPatternRef.current = canvasPattern;
  }, [canvasPattern]);

  // Keep fullscreen state synchronized with browser / tablet controls
  useEffect(() => {
    const syncFullscreen = () => {
      setIsFullscreen(
        Boolean(document.fullscreenElement || document.webkitFullscreenElement)
      );
    };
    syncFullscreen();
    document.addEventListener("fullscreenchange", syncFullscreen);
    document.addEventListener("webkitfullscreenchange", syncFullscreen);
    return () => {
      document.removeEventListener("fullscreenchange", syncFullscreen);
      document.removeEventListener("webkitfullscreenchange", syncFullscreen);
    };
  }, []);

  // Network & PWA install prompt listeners
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    const onBeforeInstall = (e) => {
      e.preventDefault();
      setInstallPromptEvent(e);
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
    };
  }, []);

  // Boot local IndexedDB workspace & optional shared public board
  useEffect(() => {
    let mounted = true;
    (async () => {
      const [
        { board, index },
        savedTheme,
        libraryItems,
        savedLaserMode,
        savedPattern,
        savedPenPrefs,
        savedStickyColor,
        savedCleanDockConfig,
        savedStrokeColors,
      ] = await Promise.all([
        ensureInitialBoard(),
        getSavedTheme(),
        loadLibraryItems(),
        getSavedLaserMode(),
        getSavedCanvasPattern(),
        getSavedPenPrefs(),
        getSavedStickyColor(),
        getSavedCleanDockConfig(),
        getSavedStrokeColors(),
      ]);
      const scene = await loadBoardScene(board.id);
      if (!mounted) return;

      const effectiveTheme = savedTheme || scene.appState?.theme || "dark";
      const effectivePattern = normalizeCanvasPattern(board.canvasPattern ?? savedPattern);
      const effectivePenPrefs = normalizePenPrefs(savedPenPrefs);
      lastSavedSignatureRef.current = `${board.id}:${getSceneVersion(scene.elements)}`;

      setLaserMode(savedLaserMode);
      setCleanDockConfig(normalizeCleanDockConfig(savedCleanDockConfig));
      setInspectorStrokeColorsStore(savedStrokeColors, (updatedColors) => {
        void saveStrokeColors(updatedColors);
      });
      setPenPrefs(effectivePenPrefs);
      penPrefsRef.current = effectivePenPrefs;
      setInspectorPenPrefsStore(effectivePenPrefs, (updated) => {
        setPenPrefs(updated);
        penPrefsRef.current = updated;
        savePenPrefs(updated);
      });
      setStickyColorId(savedStickyColor);
      stickyColorRef.current = savedStickyColor;
      setBoards(index);
      setActiveBoardIdState(board.id);
      activeBoardIdRef.current = board.id;
      setTheme(effectiveTheme);
      setCanvasPattern(effectivePattern);
      canvasPatternRef.current = effectivePattern;
      setInitialData({
        elements: scene.elements,
        appState: {
          ...scene.appState,
          theme: effectiveTheme,
          name: board.name,
          currentItemStrokeColor:
            scene.appState?.currentItemStrokeColor ||
            (effectiveTheme === "dark" ? "#000000" : "#1e1e1e"),
          ...(effectivePattern !== "none" ? { gridModeEnabled: false } : {}),
        },
        files: scene.files,
        libraryItems,
        scrollToContent: false,
      });
      setReady(true);
    })();
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!sharedSlug) return;
    let mounted = true;
    setSharedStatus("loading");
    fetchPublicBoard(sharedSlug)
      .then((data) => {
        if (!mounted) return;
        if (!data) {
          setSharedBoardData(null);
          setSharedStatus("missing");
        } else {
          setSharedBoardData(data);
          setSharedStatus("ready");
        }
      })
      .catch(() => {
        if (!mounted) return;
        setSharedBoardData(null);
        setSharedStatus("error");
      });
    return () => {
      mounted = false;
    };
  }, [sharedSlug]);

  // Helper to refresh canvas when active board is updated externally (e.g. cloud sync / board switch)
  const applySceneToCanvas = useCallback(
    async (boardId, { clearHistory = false } = {}) => {
      if (!excalidrawAPI) return;
      suppressSaveRef.current = true;
      try {
        const scene = await loadBoardScene(boardId);
        const index = await loadBoardsIndex();
        const meta = index.find((b) => b.id === boardId);
        const currentAppState = excalidrawAPI.getAppState();
        const restoredState = restoreAppState(
          {
            ...scene.appState,
            theme: themeRef.current || scene.appState?.theme || "dark",
            name: meta?.name || "Untitled Board",
          },
          currentAppState
        );
        const nextPattern = normalizeCanvasPattern(meta?.canvasPattern);
        setCanvasPattern(nextPattern);
        canvasPatternRef.current = nextPattern;
        if (nextPattern !== "none") {
          restoredState.gridModeEnabled = false;
        }
        patternOverlayRef.current?.updateViewport(
          restoredState.scrollX || 0,
          restoredState.scrollY || 0,
          restoredState.zoom
        );

        const filesArr = Object.values(scene.files || {});
        if (filesArr.length > 0) {
          excalidrawAPI.addFiles(filesArr);
        }

        const elements = restoreElements(scene.elements || [], null);
        lastSavedSignatureRef.current = `${boardId}:${getSceneVersion(elements)}`;

        excalidrawAPI.updateScene({
          elements,
          appState: restoredState,
          captureUpdate: CaptureUpdateAction.NEVER,
        });

        if (clearHistory) {
          excalidrawAPI.history.clear();
        }
      } finally {
        setTimeout(() => {
          suppressSaveRef.current = false;
        }, 120);
      }
    },
    [excalidrawAPI]
  );

  // Firebase Auth & Bi-directional Sync
  const runFullSync = useCallback(
    async (uid) => {
      if (!uid || !navigator.onLine) return;
      setSyncStatus("syncing");
      setSyncError("");
      try {
        const res = await syncWorkspace(uid, activeBoardIdRef.current);
        setBoards(res.boards);
        const activeMeta = res.boards.find((b) => b.id === activeBoardIdRef.current);
        if (!isShareViewingRef.current) {
          if (res.activeBoardUpdatedFromCloud && activeMeta && !activeMeta.deleted) {
            await applySceneToCanvas(activeBoardIdRef.current, { clearHistory: false });
          } else if (!activeMeta || activeMeta.deleted) {
            const fallback = res.boards.find((b) => !b.deleted);
            if (fallback) {
              await setActiveBoardId(fallback.id);
              setActiveBoardIdState(fallback.id);
              await applySceneToCanvas(fallback.id, { clearHistory: true });
            }
          }
          if (excalidrawAPI) {
            const lib = await loadLibraryItems();
            excalidrawAPI.updateLibrary({ libraryItems: lib, merge: false });
          }
        }
        setSyncStatus("synced");
        setLastSyncedAt(Date.now());
      } catch (err) {
        setSyncStatus("error");
        const msg = err?.message || "";
        setSyncError(
          err?.code === "permission-denied" ||
            msg.includes("PERMISSION_DENIED") ||
            msg.includes("Missing or insufficient permissions")
            ? "Firestore rules missing for undoomUsers / undoomPublic. Add firestore.rules in Firebase Console."
            : msg || "Sync failed."
        );
      }
    },
    [applySceneToCanvas, excalidrawAPI]
  );

  useEffect(() => {
    const unsub = subscribeAuth((u) => {
      if (isRenamingAuthRef.current && !u) return;
      setSyncUser(u);
      syncUserRef.current = u;
      setAuthRevision((n) => n + 1);
      if (u && navigator.onLine && !isRenamingAuthRef.current) {
        runFullSync(u.uid);
      }
    });
    return unsub;
  }, [runFullSync]);

  const handleChangeUsername = async (newUsername, passcode) => {
    isRenamingAuthRef.current = true;
    try {
      const updatedUser = await changeUsername(
        newUsername,
        passcode,
        activeBoardIdRef.current
      );
      setSyncUser(updatedUser);
      syncUserRef.current = updatedUser;
      setAuthRevision((n) => n + 1);
      setSyncStatus("synced");
      setLastSyncedAt(Date.now());
      setSyncError("");
      excalidrawAPIRef.current?.setToast({
        message: `Username changed to @${getDisplayUsername(updatedUser)}`,
        duration: 1800,
      });
      return updatedUser;
    } finally {
      isRenamingAuthRef.current = false;
    }
  };

  // Live RTDB listener for updates coming from your other device (e.g. tablet <-> laptop)
  useEffect(() => {
    if (!syncUser || !ready) return;
    let firstSnapshot = true;
    const unsub = subscribeCloudBoardsMeta(
      syncUser.uid,
      async (cloudMetaMap) => {
        if (firstSnapshot) {
          firstSnapshot = false;
          return;
        }
        const localIndex = await loadBoardsIndex();
        const localMap = new Map(localIndex.map((b) => [b.id, b]));
        let changedAny = false;
        let activeChanged = false;

        for (const [id, cloudMeta] of Object.entries(cloudMetaMap || {})) {
          const localMeta = localMap.get(id);
          const localTs = localMeta?.updatedAt || 0;
          const cloudTs = cloudMeta?.updatedAt || 0;
          if (cloudTs > localTs + 1000) {
            await pullBoardFromCloud(syncUser.uid, cloudMeta);
            changedAny = true;
            if (id === activeBoardIdRef.current) activeChanged = true;
          }
        }

        if (changedAny) {
          const refreshed = await loadBoardsIndex();
          setBoards(refreshed);
          if (activeChanged && !isShareViewingRef.current) {
            await applySceneToCanvas(activeBoardIdRef.current, { clearHistory: false });
          }
          setLastSyncedAt(Date.now());
          setSyncStatus("synced");
        }
      },
      (err) => {
        setSyncStatus("error");
        setSyncError(err?.message || "Realtime sync error.");
      }
    );
    return unsub;
  }, [syncUser, ready, applySceneToCanvas]);

  // Re-sync automatically when tablet comes back online
  useEffect(() => {
    if (isOnline && syncUser) {
      runFullSync(syncUser.uid);
    }
  }, [isOnline, syncUser, runFullSync]);

  const replaceTextWithGifCommand = useCallback(async (textId, commandPayload, fallbackEl) => {
    const api = excalidrawAPIRef.current;
    if (!api) return;

    const parsed = parseVisualInput(commandPayload);
    const searchQuery = parsed.query || commandPayload.trim();
    if (!searchQuery) return;

    const variants = await fetchVisualVariants(searchQuery, "giphy");
    const liveElements = api.getSceneElements();
    const liveText = liveElements.find((el) => el.id === textId && !el.isDeleted) || fallbackEl;
    if (!liveText) return;

    if (!variants.length) {
      api.setToast({ message: `No GIF match found for "${searchQuery}"` });
      return;
    }

    const idx = Math.min(Math.max(0, (parsed.variant || 1) - 1), variants.length - 1);
    const chosen = variants[idx];
    const hasCustomCaption = parsed.text && parsed.text.toLowerCase() !== searchQuery.toLowerCase();
    const gifEl = buildVisualEmbedElement({
      x: Math.round(liveText.x),
      y: Math.round(liveText.y),
      visual: chosen,
      caption: hasCustomCaption ? parsed.text : "",
      query: searchQuery,
      variants,
      selectedIdx: idx,
      targetWidth: 280,
    });

    api.updateScene({
      elements: [...liveElements.filter((el) => el.id !== textId), gifEl],
      appState: {
        selectedElementIds: { [gifEl.id]: true },
      },
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
  }, []);

  const showToast = useCallback((message, duration = 1800) => {
    excalidrawAPIRef.current?.setToast({ message, duration });
  }, []);

  // Intercept Excalidraw dialogs, keep toasts auto-dismissing, and optimize active ink performance
  const handleCanvasChange = useCallback((elements, appState, files) => {
    if (appState?.openDialog?.name === "imageExport") {
      excalidrawAPIRef.current?.updateScene({
        appState: { openDialog: null, theme: themeRef.current },
        captureUpdate: CaptureUpdateAction.NEVER,
      });
      setImageExportOpen(true);
    } else if (appState?.openDialog?.name === "jsonExport") {
      excalidrawAPIRef.current?.updateScene({
        appState: { openDialog: null, theme: themeRef.current },
        captureUpdate: CaptureUpdateAction.NEVER,
      });
      void handleExportCurrentBoardRef.current?.();
    }

    // Reliable toast auto-dismiss timer immune to pointer-move React re-renders on Excalidraw
    const toastMsg = appState?.toast?.message || null;
    if (toastMsg !== lastToastMsgRef.current) {
      lastToastMsgRef.current = toastMsg;
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
      if (toastMsg) {
        const ms = Math.min(2200, Math.max(900, Number(appState.toast?.duration) || 1800));
        toastTimerRef.current = setTimeout(() => {
          lastToastMsgRef.current = null;
          excalidrawAPIRef.current?.setToast(null);
        }, ms);
      }
    }

    const toolType = appState?.activeTool?.type || "selection";
    if (toolType !== activeToolTypeRef.current) {
      activeToolTypeRef.current = toolType;
      setActiveToolType(toolType);
      if (toolType !== "selection" && stickyModeRef.current) {
        stickyModeRef.current = false;
        setStickyMode(false);
      }
    }

    const nextPenMode = Boolean(appState?.penMode);
    if (nextPenMode !== penModeActiveRef.current) {
      penModeActiveRef.current = nextPenMode;
      setPenModeActive(nextPenMode);
    }

    if (appState) {
      patternOverlayRef.current?.updateViewport(
        appState.scrollX || 0,
        appState.scrollY || 0,
        appState.zoom
      );
    }

    if (appState?.theme && appState.theme !== themeRef.current) {
      const nextTheme = appState.theme;
      setTheme(nextTheme);
      saveTheme(nextTheme);

      const curColor = (appState.currentItemStrokeColor || "").toLowerCase();
      if (nextTheme === "light" && ["#ffffff", "#f1f1f1", "#ededed"].includes(curColor)) {
        requestAnimationFrame(() => {
          excalidrawAPIRef.current?.updateScene({
            appState: { currentItemStrokeColor: "#1e1e1e" },
            captureUpdate: CaptureUpdateAction.NEVER,
          });
        });
      } else if (nextTheme === "dark" && curColor === "#ffffff") {
        requestAnimationFrame(() => {
          excalidrawAPIRef.current?.updateScene({
            appState: { currentItemStrokeColor: "#000000" },
            captureUpdate: CaptureUpdateAction.NEVER,
          });
        });
      }
    }

    // Apply selected Pressure mode when finishing a Classic freedraw stroke
    const prevNewEl = prevNewElementRef.current;
    const currNewEl = appState?.newElement || null;
    prevNewElementRef.current = currNewEl;
    if (
      prevNewEl &&
      prevNewEl.type === "freedraw" &&
      !currNewEl &&
      penPrefsRef.current.pressureMode !== "simulated"
    ) {
      const targetEl = elements.find((el) => el.id === prevNewEl.id && !el.isDeleted);
      if (targetEl) {
        const mode = penPrefsRef.current.pressureMode;
        const pts = targetEl.points || [];
        let patched = null;
        if (mode === "uniform" && (targetEl.simulatePressure || !targetEl.pressures?.length)) {
          patched = newElementWith(targetEl, {
            simulatePressure: false,
            pressures: pts.map(() => 0.5),
          });
        } else if (
          mode === "pen" &&
          Array.isArray(targetEl.pressures) &&
          targetEl.pressures.some((p) => Math.abs(p - 0.5) > 0.02) &&
          targetEl.simulatePressure
        ) {
          patched = newElementWith(targetEl, { simulatePressure: false });
        }
        if (patched) {
          const nextElements = elements.map((el) => (el.id === patched.id ? patched : el));
          requestAnimationFrame(() => {
            excalidrawAPIRef.current?.updateScene({
              elements: nextElements,
              captureUpdate: CaptureUpdateAction.NEVER,
            });
          });
        }
      }
    }

    // Skip expensive selection, sticky layout & save checks during pan/zoom or mid-stroke/drag for silky 120fps touch
    if (
      currNewEl ||
      appState?.draggingElement ||
      appState?.resizingElement ||
      appState?.shouldCacheIgnoreZoom
    ) {
      return;
    }

    const prevScene = viewportFastPathRef.current;
    if (
      !prevNewEl &&
      prevScene &&
      prevScene.elements === elements &&
      prevScene.selectedElementIds === appState?.selectedElementIds &&
      prevScene.editingTextElement === appState?.editingTextElement &&
      prevScene.viewBackgroundColor === appState?.viewBackgroundColor &&
      prevScene.gridModeEnabled === appState?.gridModeEnabled &&
      prevScene.theme === appState?.theme
    ) {
      return;
    }
    viewportFastPathRef.current = {
      elements,
      selectedElementIds: appState?.selectedElementIds,
      editingTextElement: appState?.editingTextElement,
      viewBackgroundColor: appState?.viewBackgroundColor,
      gridModeEnabled: appState?.gridModeEnabled,
      theme: appState?.theme,
    };

    const selIds = Object.keys(appState?.selectedElementIds || {}).filter(
      (id) => appState.selectedElementIds[id]
    );
    const nextHasSel = selIds.length > 0;
    if (nextHasSel !== hasSelectionRef.current) {
      hasSelectionRef.current = nextHasSel;
      setHasSelection(nextHasSel);
    }

    let nextSelectedGif = null;
    let nextSelectedSticky = null;
    if (selIds.length === 1) {
      const selEl = elements.find((el) => el.id === selIds[0] && !el.isDeleted);
      if (selEl?.customData?.undoomingVisual) nextSelectedGif = selEl.id;
      if (selEl?.customData?.undoomingSticky) nextSelectedSticky = selEl.id;
    }
    if (nextSelectedGif !== selectedVisualIdRef.current) {
      selectedVisualIdRef.current = nextSelectedGif;
      setSelectedVisualId(nextSelectedGif);
    }
    if (nextSelectedSticky !== selectedStickyIdRef.current) {
      selectedStickyIdRef.current = nextSelectedSticky;
      setSelectedStickyId(nextSelectedSticky);
    }

    const prevEditingId = editingTextIdRef.current;
    const currEditingId = appState?.editingTextElement?.id || null;
    if (currEditingId !== prevEditingId) {
      editingTextIdRef.current = currEditingId;
      if (prevEditingId && !currEditingId && !processedGifTextIdsRef.current.has(prevEditingId)) {
        const finishedTextEl = elements.find(
          (el) => el.id === prevEditingId && !el.isDeleted && el.type === "text"
        );
        const rawText = (finishedTextEl?.text || "").trim();
        const cmdMatch = rawText.match(/^(?:\/gif|gif:)\s+(.+)$/i);
        if (cmdMatch) {
          processedGifTextIdsRef.current.add(prevEditingId);
          void replaceTextWithGifCommand(prevEditingId, cmdMatch[1], finishedTextEl);
        }
      }
    }

    // Auto-fit sticky note text font size & expand container height cleanly if overflowed
    if (!currEditingId && elements.some((el) => !el.isDeleted && el.customData?.undoomingSticky)) {
      const byId = new Map(elements.map((el) => [el.id, el]));
      let layoutChanged = false;
      const adjusted = elements.map((el) => {
        if (!el || el.isDeleted || el.type !== "text" || !el.containerId) return el;
        const container = byId.get(el.containerId);
        if (!container?.customData?.undoomingSticky) return el;
        const raw = el.originalText ?? el.text ?? "";
        const sig = `${container.id}:${Math.round(container.width)}:${Math.round(container.height)}:${raw}:${el.fontSize}`;
        if (stickyLayoutSigRef.current.get(container.id) === sig) return el;
        const nextLayout = computeStickyNoteLayout(container, raw);
        stickyLayoutSigRef.current.set(container.id, sig);
        if (nextLayout.fontSize !== el.fontSize || nextLayout.height > container.height + 2) {
          layoutChanged = true;
          return { el, container, nextLayout };
        }
        return el;
      });

      if (layoutChanged) {
        const patchMap = new Map();
        for (const entry of adjusted) {
          if (entry && entry.nextLayout) {
            const { el, container, nextLayout } = entry;
            if (nextLayout.fontSize !== el.fontSize) {
              patchMap.set(el.id, newElementWith(el, { fontSize: nextLayout.fontSize }));
            }
            if (nextLayout.height > container.height + 2) {
              patchMap.set(
                container.id,
                newElementWith(container, { height: nextLayout.height })
              );
            }
            const nextSig = `${container.id}:${Math.round(container.width)}:${Math.round(nextLayout.height)}:${el.originalText ?? el.text ?? ""}:${nextLayout.fontSize}`;
            stickyLayoutSigRef.current.set(container.id, nextSig);
          }
        }
        if (patchMap.size > 0) {
          const finalElements = elements.map((e) => patchMap.get(e.id) || e);
          requestAnimationFrame(() => {
            excalidrawAPIRef.current?.updateScene({
              elements: finalElements,
              captureUpdate: CaptureUpdateAction.NEVER,
            });
          });
        }
      }
    }

    if (isShareViewingRef.current || suppressSaveRef.current || !activeBoardIdRef.current) return;

    const boardId = activeBoardIdRef.current;
    const versionSig = `${boardId}:${getSceneVersion(elements)}:${appState?.viewBackgroundColor || ""}:${appState?.gridModeEnabled || false}:${appState?.theme || ""}`;
    if (versionSig === lastSavedSignatureRef.current) {
      return;
    }

    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(async () => {
      lastSavedSignatureRef.current = versionSig;
      const meta = await saveBoardScene(boardId, elements, appState, files, {
        canvasPattern: canvasPatternRef.current,
      });
      const updatedIndex = await loadBoardsIndex();
      setBoards(updatedIndex);

      const currentUser = syncUserRef.current;
      if (currentUser && navigator.onLine) {
        if (cloudPushTimerRef.current) clearTimeout(cloudPushTimerRef.current);
        cloudPushTimerRef.current = setTimeout(async () => {
          setSyncStatus("syncing");
          try {
            await pushBoardToCloud(currentUser.uid, meta, {
              elements,
              appState,
              files,
            });
            setSyncStatus("synced");
            setLastSyncedAt(Date.now());
            setSyncError("");
          } catch (err) {
            setSyncStatus("error");
            setSyncError(
              `Saved safely on this device. Cloud sync error: ${err?.message || "Failed to sync board."}`
            );
          }
        }, 1200);
      }
    }, 350);
  }, []);

  const handleLibraryChange = useCallback(async (items) => {
    if (isShareViewingRef.current) return;
    await saveLibraryItems(items);
    if (syncUserRef.current && navigator.onLine) {
      try {
        await pushLibraryToCloud(syncUserRef.current.uid, items);
      } catch {
        // non-blocking
      }
    }
  }, []);

  // Board management handlers
  const handleSelectBoard = async (boardId) => {
    if (boardId === activeBoardIdRef.current) {
      setBoardsOpen(false);
      return;
    }
    await setActiveBoardId(boardId);
    setActiveBoardIdState(boardId);
    activeBoardIdRef.current = boardId;
    await applySceneToCanvas(boardId, { clearHistory: true });
    setBoardsOpen(false);
  };

  const handleCreateBoard = async (customName) => {
    const activeCount = boards.filter((b) => !b.deleted).length;
    const name = customName || `Board ${activeCount + 1}`;
    const meta = await createBoard(
      name,
      {
        elements: [],
        appState: {
          viewBackgroundColor: "#ffffff",
          theme,
          currentItemStrokeColor: theme === "dark" ? "#000000" : "#1e1e1e",
        },
        files: {},
      },
      null,
      canvasPatternRef.current
    );
    await setActiveBoardId(meta.id);
    setActiveBoardIdState(meta.id);
    activeBoardIdRef.current = meta.id;
    setBoards(await loadBoardsIndex());
    await applySceneToCanvas(meta.id, { clearHistory: true });
    setBoardsOpen(false);

    if (syncUser && navigator.onLine) {
      pushBoardToCloud(syncUser.uid, meta).catch(() => {});
    }
  };

  const handleRenameBoard = async (boardId, newName) => {
    const meta = await renameBoard(boardId, newName);
    setBoards(await loadBoardsIndex());
    if (boardId === activeBoardIdRef.current && excalidrawAPI && meta) {
      suppressSaveRef.current = true;
      excalidrawAPI.updateScene({
        appState: { name: meta.name },
        captureUpdate: CaptureUpdateAction.NEVER,
      });
      setTimeout(() => {
        suppressSaveRef.current = false;
      }, 100);
    }
    if (syncUser && navigator.onLine && meta) {
      pushBoardToCloud(syncUser.uid, meta).catch(() => {});
    }
  };

  const handleDuplicateBoard = async (boardId) => {
    const sourceMeta = boards.find((b) => b.id === boardId);
    const sourceScene = await loadBoardScene(boardId);
    const copyMeta = await createBoard(
      `${sourceMeta?.name || "Board"} (Copy)`,
      {
        elements: restoreElements(sourceScene.elements, null),
        appState: sourceScene.appState,
        files: sourceScene.files,
      },
      null,
      sourceMeta?.canvasPattern || "none"
    );
    await setActiveBoardId(copyMeta.id);
    setActiveBoardIdState(copyMeta.id);
    activeBoardIdRef.current = copyMeta.id;
    setBoards(await loadBoardsIndex());
    await applySceneToCanvas(copyMeta.id, { clearHistory: true });
    if (syncUser && navigator.onLine) {
      pushBoardToCloud(syncUser.uid, copyMeta).catch(() => {});
    }
  };

  const handleDeleteBoard = async (boardId) => {
    const activeList = boards.filter((b) => !b.deleted);
    if (activeList.length <= 1) {
      if (!window.confirm("Clear and reset the only remaining board?")) return;
    } else {
      if (!window.confirm("Delete this board?")) return;
    }

    const tombstone = await markBoardDeleted(boardId);
    if (syncUser && navigator.onLine && tombstone) {
      pushBoardToCloud(syncUser.uid, tombstone).catch(() => {});
    }

    let nextIndex = await loadBoardsIndex();
    let remaining = nextIndex.filter((b) => !b.deleted);
    if (remaining.length === 0) {
      const fresh = await createBoard("Main Canvas");
      nextIndex = await loadBoardsIndex();
      remaining = [fresh];
    }

    setBoards(nextIndex);
    if (boardId === activeBoardIdRef.current) {
      const nextBoard = remaining[0];
      await setActiveBoardId(nextBoard.id);
      setActiveBoardIdState(nextBoard.id);
      activeBoardIdRef.current = nextBoard.id;
      await applySceneToCanvas(nextBoard.id, { clearHistory: true });
    }
  };

  const handleToggleBoardPublic = async (boardId, makePublic) => {
    const currentUser = syncUserRef.current;
    if (!currentUser) {
      throw new Error("Unlock your Username + Passcode workspace first.");
    }
    if (!navigator.onLine) {
      throw new Error("Connect to the internet to update public sharing.");
    }

    const meta = boardsRef.current.find((b) => b.id === boardId);
    if (!meta) return;

    let updatedMeta;
    let liveScene = null;

    if (makePublic) {
      if (boardId === activeBoardIdRef.current && excalidrawAPIRef.current) {
        liveScene = {
          elements: excalidrawAPIRef.current.getSceneElements(),
          appState: excalidrawAPIRef.current.getAppState(),
          files: excalidrawAPIRef.current.getFiles(),
        };
      } else {
        liveScene = await loadBoardScene(boardId);
      }
      const publicId = await publishPublicBoard(currentUser.uid, meta, liveScene);
      updatedMeta = await updateBoardShareMeta(boardId, { isPublic: true, publicId });
    } else {
      if (meta.publicId) {
        await unpublishPublicBoard(meta.publicId);
      }
      updatedMeta = await updateBoardShareMeta(boardId, { isPublic: false, publicId: null });
    }

    setBoards(await loadBoardsIndex());
    if (updatedMeta) {
      await pushBoardToCloud(currentUser.uid, updatedMeta, liveScene);
    }
  };

  const handleExitShareMode = () => {
    if (typeof window !== "undefined") {
      window.history.replaceState({}, "", window.location.pathname);
    }
    setSharedSlug(null);
    setSharedStatus("none");
    setSharedBoardData(null);
  };

  const handleCloneSharedBoard = async () => {
    if (!sharedBoardData) return;
    const copyMeta = await createBoard(
      `${sharedBoardData.name || "Shared"} (Copy)`,
      {
        elements: restoreElements(sharedBoardData.elements || [], null),
        appState: sharedBoardData.appState || {},
        files: sharedBoardData.files || {},
      },
      null,
      sharedBoardData.canvasPattern || "none"
    );
    const copyPattern = normalizeCanvasPattern(copyMeta.canvasPattern);
    setCanvasPattern(copyPattern);
    canvasPatternRef.current = copyPattern;
    await setActiveBoardId(copyMeta.id);
    setActiveBoardIdState(copyMeta.id);
    activeBoardIdRef.current = copyMeta.id;

    const [scene, libraryItems, nextIndex] = await Promise.all([
      loadBoardScene(copyMeta.id),
      loadLibraryItems(),
      loadBoardsIndex(),
    ]);

    setBoards(nextIndex);
    setInitialData({
      elements: scene.elements,
      appState: {
        ...scene.appState,
        theme: scene.appState?.theme || themeRef.current,
        name: copyMeta.name,
        viewModeEnabled: false,
      },
      files: scene.files,
      libraryItems,
      scrollToContent: true,
    });

    if (typeof window !== "undefined") {
      window.history.replaceState({}, "", window.location.pathname);
    }
    setSharedSlug(null);
    setSharedStatus("none");
    setSharedBoardData(null);

    if (syncUserRef.current && navigator.onLine) {
      pushBoardToCloud(syncUserRef.current.uid, copyMeta, scene).catch(() => {});
    }
  };

  const handleExportBoard = useCallback(async (boardId) => {
    if (!boardId) return;
    const meta = boardsRef.current.find((b) => b.id === boardId);
    const api = excalidrawAPIRef.current;
    const useLiveScene =
      boardId === activeBoardIdRef.current && api && !isShareViewingRef.current;

    const scene = useLiveScene
      ? {
          elements: api.getSceneElements(),
          appState: api.getAppState(),
          files: api.getFiles(),
        }
      : await loadBoardScene(boardId);

    const json = serializeBoardAsUnDoomBoard(
      scene.elements || [],
      scene.appState || {},
      scene.files || {},
      meta?.canvasPattern || canvasPatternRef.current
    );
    const safeName = (meta?.name || "undoomboard").replace(/[^\w.-]+/g, "_") || "undoomboard";
    downloadTextFile(`${safeName}.undoomboard`, json);
    api?.setToast({ message: `Downloaded ${safeName}.undoomboard` });
  }, []);

  const handleExportCurrentBoard = useCallback(async () => {
    const api = excalidrawAPIRef.current;
    if (isShareViewingRef.current) {
      const shared = sharedBoardDataRef.current;
      const elements = api ? api.getSceneElements() : shared?.elements || [];
      const appState = api ? api.getAppState() : shared?.appState || {};
      const files = api ? api.getFiles() : shared?.files || {};
      const json = serializeBoardAsUnDoomBoard(
        elements,
        appState,
        files,
        shared?.canvasPattern || "none"
      );
      const safeName = (shared?.name || "shared-board").replace(/[^\w.-]+/g, "_") || "undoomboard";
      downloadTextFile(`${safeName}.undoomboard`, json);
      api?.setToast({ message: `Downloaded ${safeName}.undoomboard` });
      return;
    }
    if (activeBoardIdRef.current) {
      await handleExportBoard(activeBoardIdRef.current);
    }
  }, [handleExportBoard]);

  useEffect(() => {
    handleExportCurrentBoardRef.current = handleExportCurrentBoard;
  }, [handleExportCurrentBoard]);

  const handleExportBackup = async () => {
    const bundle = await buildBackupBundle();
    const dateTag = new Date().toISOString().slice(0, 10);
    downloadTextFile(`undoomboard-backup-${dateTag}.json`, JSON.stringify(bundle, null, 2));
  };

  const handleExportLibrary = useCallback(async () => {
    const libraryItems = await loadLibraryItems();
    const dateTag = new Date().toISOString().slice(0, 10);
    downloadTextFile(
      `undoomboard-shapes-${dateTag}.json`,
      JSON.stringify(
        {
          type: "undoomboard-library",
          version: 1,
          source: "https://thingdoms.web.app/undoomboard",
          libraryItems,
        },
        null,
        2
      )
    );
    excalidrawAPIRef.current?.setToast({ message: "Downloaded UnDoomBoard shapes pack" });
  }, []);

  const handleImportFiles = async (fileList) => {
    let lastImportedId = null;
    let importedLibraryCount = 0;
    for (const file of fileList) {
      try {
        const text = await file.text();
        const data = JSON.parse(text);

        if (data?.type === "undooming-backup" && Array.isArray(data.boards)) {
          for (const entry of data.boards) {
            if (!entry?.meta || !entry?.scene) continue;
            const created = await createBoard(
              entry.meta.name || "Restored Board",
              entry.scene,
              generateBoardId(),
              entry.meta.canvasPattern || "none"
            );
            lastImportedId = created.id;
            if (syncUser && navigator.onLine) {
              pushBoardToCloud(syncUser.uid, created).catch(() => {});
            }
          }
          if (Array.isArray(data.library) && data.library.length > 0) {
            const currentLib = await loadLibraryItems();
            const map = new Map(currentLib.map((item) => [item.id, item]));
            for (const item of data.library) map.set(item.id, item);
            const merged = Array.from(map.values());
            await saveLibraryItems(merged);
            excalidrawAPI?.updateLibrary({ libraryItems: merged, merge: false });
          }
          continue;
        }

        if (Array.isArray(data?.libraryItems) || Array.isArray(data?.library)) {
          const incoming = data.libraryItems || data.library;
          const currentLib = await loadLibraryItems();
          const map = new Map(currentLib.map((item) => [item.id, item]));
          for (const item of incoming) {
            if (item && item.id) {
              map.set(item.id, item);
              importedLibraryCount += 1;
            }
          }
          const merged = Array.from(map.values());
          await saveLibraryItems(merged);
          excalidrawAPI?.updateLibrary({ libraryItems: merged, merge: false });
          if (syncUser && navigator.onLine) {
            pushLibraryToCloud(syncUser.uid, merged).catch(() => {});
          }
          continue;
        }

        if (data?.elements) {
          if (data.files) await mergeFilesToStore(data.files);
          const cleanName =
            file.name.replace(/\.(undoomboard|excalidraw|json)$/i, "") || "Imported Board";
          const created = await createBoard(
            cleanName,
            {
              elements: data.elements,
              appState: data.appState || {},
              files: data.files || {},
            },
            null,
            data.udCanvasPattern || "none"
          );
          lastImportedId = created.id;
          if (syncUser && navigator.onLine) {
            pushBoardToCloud(syncUser.uid, created).catch(() => {});
          }
        }
      } catch {
        // skip unreadable file
      }
    }

    setBoards(await loadBoardsIndex());
    if (lastImportedId) {
      await handleSelectBoard(lastImportedId);
    } else if (importedLibraryCount > 0) {
      excalidrawAPIRef.current?.setToast({
        message: `Imported ${importedLibraryCount} shape(s) to UnDoomBoard`,
      });
    }
  };

  // Override Excalidraw's built-in Save/Export/Open actions so shortcuts & Command Palette use .undoomboard
  useEffect(() => {
    if (!excalidrawAPI) return;
    excalidrawAPI.registerAction({
      name: "saveFileToDisk",
      label: "exportDialog.disk_title",
      icon: Download,
      viewMode: true,
      perform: () => {
        void handleExportCurrentBoard();
        return {
          captureUpdate: CaptureUpdateAction.EVENTUALLY,
          appState: { openDialog: null, theme: themeRef.current },
        };
      },
      keyTest: (event) =>
        event.key.toLowerCase() === "s" && event.shiftKey && (event.ctrlKey || event.metaKey),
    });
    excalidrawAPI.registerAction({
      name: "saveToActiveFile",
      label: "buttons.exportJSON",
      icon: Download,
      viewMode: true,
      predicate: () => true,
      perform: () => {
        void handleExportCurrentBoard();
        return { captureUpdate: CaptureUpdateAction.EVENTUALLY };
      },
      keyTest: (event) =>
        event.key.toLowerCase() === "s" && !event.shiftKey && (event.ctrlKey || event.metaKey),
    });
    excalidrawAPI.registerAction({
      name: "loadScene",
      label: "buttons.load",
      icon: FolderOpen,
      predicate: () => !isShareViewingRef.current,
      perform: () => {
        importInputRef.current?.click();
        return { captureUpdate: CaptureUpdateAction.EVENTUALLY };
      },
      keyTest: (event) =>
        event.key.toLowerCase() === "o" && !event.shiftKey && (event.ctrlKey || event.metaKey),
    });
    excalidrawAPI.registerAction(createStrokeColorAction());
    excalidrawAPI.registerAction(createStrokeWidthAction());
    excalidrawAPI.registerAction(createFreeDrawOptionsAction());
  }, [excalidrawAPI, handleExportCurrentBoard]);

  const handleActivateStickyTool = useCallback(() => {
    const api = excalidrawAPIRef.current;
    if (!api) return;
    api.setActiveTool({ type: "selection" });
    stickyModeRef.current = true;
    setStickyMode(true);
    showToast("Tap or drag anywhere to drop a Sticky Note", 1600);
  }, [showToast]);

  const handlePlaceSticky = useCallback(
    ({ x, y, width, height }) => {
      const api = excalidrawAPIRef.current;
      if (!api) return;
      const stickyEl = createStickyNoteElement({
        x,
        y,
        width,
        height,
        colorId: stickyColorRef.current,
      });
      const existing = api.getSceneElements();
      const appState = api.getAppState();
      const preset = getStickyPreset(stickyColorRef.current);

      api.updateScene({
        elements: [...existing, stickyEl],
        appState: {
          selectedElementIds: { [stickyEl.id]: true },
          currentItemStrokeColor: preset.text,
        },
        captureUpdate: CaptureUpdateAction.IMMEDIATELY,
      });

      if (!appState.activeTool?.locked) {
        stickyModeRef.current = false;
        setStickyMode(false);
      }

      requestAnimationFrame(() => {
        const excalEl = canvasShellRef.current?.querySelector(".excalidraw");
        excalEl?.focus?.();
        excalEl?.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "Enter",
            code: "Enter",
            bubbles: true,
            cancelable: true,
          })
        );
      });
    },
    []
  );

  const handleDropCenterSticky = useCallback(() => {
    const api = excalidrawAPIRef.current;
    if (!api) return;
    const appState = api.getAppState();
    const center = viewportCoordsToSceneCoords(
      { clientX: window.innerWidth / 2, clientY: window.innerHeight / 2 },
      appState
    );
    handlePlaceSticky({
      x: Math.round(center.x - 102),
      y: Math.round(center.y - 98),
      width: 204,
      height: 196,
    });
  }, [handlePlaceSticky]);

  const handleSelectStickyColor = useCallback((colorId) => {
    setStickyColorId(colorId);
    stickyColorRef.current = colorId;
    saveStickyColor(colorId);

    const targetId = selectedStickyIdRef.current;
    const api = excalidrawAPIRef.current;
    if (!targetId || !api) return;

    const preset = getStickyPreset(colorId);
    const nextElements = api.getSceneElements().map((el) => {
      if (el.id === targetId && !el.isDeleted) {
        return newElementWith(el, {
          backgroundColor: preset.bg,
          strokeColor: preset.stroke,
          customData: {
            ...(el.customData || {}),
            undoomingSticky: true,
            stickyColorId: preset.id,
          },
        });
      }
      return el;
    });
    api.updateScene({
      elements: nextElements,
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
  }, []);

  const triggerHistoryAction = useCallback((isRedo) => {
    const testId = isRedo ? "button-redo" : "button-undo";
    const btn = canvasShellRef.current?.querySelector(`[data-testid="${testId}"]`);
    if (btn && !btn.disabled) {
      btn.click();
      return;
    }
    const isMac = /Mac|iPhone|iPad|iPod/i.test(navigator.platform || "");
    const targetEl = canvasShellRef.current?.querySelector(".excalidraw") || document;
    targetEl.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: isRedo && !isMac ? "y" : "z",
        code: isRedo && !isMac ? "KeyY" : "KeyZ",
        ctrlKey: !isMac,
        metaKey: isMac,
        shiftKey: isRedo && isMac,
        bubbles: true,
        cancelable: true,
      })
    );
  }, []);

  const handleTriggerUndo = useCallback(() => triggerHistoryAction(false), [triggerHistoryAction]);
  const handleTriggerRedo = useCallback(() => triggerHistoryAction(true), [triggerHistoryAction]);

  const handleClearStickyTool = useCallback(() => {
    stickyModeRef.current = false;
    setStickyMode(false);
  }, []);

  const handleChangePenPrefs = useCallback((nextPrefs) => {
    const normalized = normalizePenPrefs(nextPrefs);
    setPenPrefs(normalized);
    penPrefsRef.current = normalized;
    setInspectorPenPrefsStore(normalized);
    void savePenPrefs(normalized);
  }, []);

  const handleChangeCleanDockConfig = useCallback((nextConfig) => {
    const normalized = normalizeCleanDockConfig(nextConfig);
    setCleanDockConfig(normalized);
    void saveCleanDockConfig(normalized);
  }, []);

  const handleSetCanvasPattern = useCallback(async (nextPattern) => {
    const normalized = normalizeCanvasPattern(nextPattern);
    setCanvasPattern(normalized);
    canvasPatternRef.current = normalized;

    if (isShareViewingRef.current) return;

    await saveCanvasPattern(normalized);
    const boardId = activeBoardIdRef.current;
    if (boardId) {
      const updatedMeta = await updateBoardCanvasPattern(boardId, normalized);
      setBoards(await loadBoardsIndex());
      if (normalized !== "none" && excalidrawAPIRef.current?.getAppState()?.gridModeEnabled) {
        excalidrawAPIRef.current.updateScene({
          appState: { gridModeEnabled: false },
          captureUpdate: CaptureUpdateAction.NEVER,
        });
      }
      if (updatedMeta && syncUserRef.current && navigator.onLine) {
        pushBoardToCloud(syncUserRef.current.uid, updatedMeta).catch(() => {});
      }
    }

    const label = CANVAS_PATTERN_OPTIONS.find((o) => o.id === normalized)?.label || "Plain";
    showToast(`Canvas theme: ${label}`);
  }, [showToast]);

  const handleToggleCleanUI = useCallback((forcedState) => {
    setCleanUI((prev) => {
      const next = typeof forcedState === "boolean" ? forcedState : !prev;
      if (next) {
        setToolsCollapsed(false);
      } else {
        setDockCustomizerOpen(false);
      }
      return next;
    });
  }, []);

  const handleToggleFullscreen = useCallback(async () => {
    const docEl = document.documentElement;
    const activeFs = document.fullscreenElement || document.webkitFullscreenElement;
    try {
      if (activeFs) {
        if (document.exitFullscreen) {
          await document.exitFullscreen();
        } else if (document.webkitExitFullscreen) {
          document.webkitExitFullscreen();
        }
      } else if (docEl.requestFullscreen) {
        await docEl.requestFullscreen({ navigationUI: "hide" });
      } else if (docEl.webkitRequestFullscreen) {
        docEl.webkitRequestFullscreen();
      } else {
        excalidrawAPIRef.current?.setToast({
          message: "Tip: Add to Home Screen on iPad/iOS for fullscreen, or use Clean Interface",
        });
      }
    } catch {
      excalidrawAPIRef.current?.setToast({
        message: "Fullscreen unavailable here — try Clean Interface mode",
      });
    }
  }, []);

  // Global keyboard shortcuts (Alt+B, Alt+G, Alt+Z Clean UI, Alt+F Fullscreen, N Sticky, Ctrl/Cmd+S/Shift+E/O)
  useEffect(() => {
    const handleKey = (e) => {
      const target = e.target;
      const inEditable =
        target instanceof Element &&
        Boolean(target.closest("input, textarea, select, [contenteditable='true']"));
      const key = e.key.toLowerCase();

      if (e.altKey && key === "b") {
        e.preventDefault();
        setBoardsOpen((prev) => !prev);
      } else if (e.altKey && key === "g") {
        e.preventDefault();
        setMemeOpen((prev) => !prev);
      } else if (e.altKey && key === "z") {
        e.preventDefault();
        handleToggleCleanUI();
      } else if (e.altKey && key === "f") {
        e.preventDefault();
        void handleToggleFullscreen();
      } else if (
        !inEditable &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        key === "n" &&
        !isShareViewingRef.current
      ) {
        e.preventDefault();
        handleActivateStickyTool();
      } else if (key === "escape" && stickyModeRef.current) {
        stickyModeRef.current = false;
        setStickyMode(false);
      } else if ((e.ctrlKey || e.metaKey) && !e.altKey && key === "s") {
        e.preventDefault();
        void handleExportCurrentBoard();
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && key === "e") {
        e.preventDefault();
        setImageExportOpen(true);
      } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && key === "o") {
        if (!isShareViewingRef.current) {
          e.preventDefault();
          importInputRef.current?.click();
        }
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [
    handleExportCurrentBoard,
    handleToggleCleanUI,
    handleToggleFullscreen,
    handleActivateStickyTool,
  ]);

  // Intercept Library dropdown Open / Save + Selection tool exit from Sticky mode
  useEffect(() => {
    const onDocClickCapture = (e) => {
      const target = e.target;
      if (!(target instanceof Element)) return;
      if (target.closest('[data-testid="lib-dropdown--export"]')) {
        e.preventDefault();
        e.stopPropagation();
        void handleExportLibrary();
      } else if (target.closest('[data-testid="lib-dropdown--load"]')) {
        e.preventDefault();
        e.stopPropagation();
        libraryImportInputRef.current?.click();
      } else if (stickyModeRef.current && target.closest('[data-testid="toolbar-selection"]')) {
        stickyModeRef.current = false;
        setStickyMode(false);
      }
    };
    document.addEventListener("click", onDocClickCapture, true);
    return () => document.removeEventListener("click", onDocClickCapture, true);
  }, [handleExportLibrary]);

  // Mermaid-to-Diagram insertion centered at current viewport
  const handleInsertMermaid = (newElements, newFiles) => {
    if (!excalidrawAPI || !newElements.length) return;
    const appState = excalidrawAPI.getAppState();
    const existing = excalidrawAPI.getSceneElements();

    const filesArr = Object.values(newFiles || {});
    if (filesArr.length > 0) {
      excalidrawAPI.addFiles(filesArr);
    }

    const [minX, minY, maxX, maxY] = getCommonBounds(newElements);
    const diagCenterX = (minX + maxX) / 2;
    const diagCenterY = (minY + maxY) / 2;

    const viewCenter = viewportCoordsToSceneCoords(
      { clientX: window.innerWidth / 2, clientY: window.innerHeight / 2 },
      appState
    );
    const dx = viewCenter.x - diagCenterX;
    const dy = viewCenter.y - diagCenterY;

    const shifted = newElements.map((el) => ({
      ...el,
      x: el.x + dx,
      y: el.y + dy,
    }));

    const selectedMap = {};
    for (const el of shifted) {
      selectedMap[el.id] = true;
    }

    excalidrawAPI.updateScene({
      elements: [...existing, ...shifted],
      appState: {
        selectedElementIds: selectedMap,
      },
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
  };

  const handleRestoreStarterShapes = async () => {
    const merged = await resetStarterLibraryItems();
    if (excalidrawAPI) {
      await excalidrawAPI.updateLibrary({ libraryItems: merged, merge: false });
      excalidrawAPI.setToast({ message: "Starter UnDooming shape pack restored" });
    }
  };

  const handleSetLaserMode = (mode) => {
    setLaserMode(mode);
    saveLaserMode(mode);
  };

  const getVisibleSceneCenter = useCallback((appState) => {
    const rightReserve = memeOpen && window.innerWidth > 900 ? 410 : 0;
    const clientX = (window.innerWidth - rightReserve) / 2;
    const clientY = window.innerHeight / 2;
    return viewportCoordsToSceneCoords({ clientX, clientY }, appState);
  }, [memeOpen]);

  const handleDropVisualToCanvas = useCallback(
    ({ visual, caption = "", query = "", variants = [], selectedIdx = 0 }) => {
      const api = excalidrawAPIRef.current;
      if (!api || !visual?.url) return null;

      const appState = api.getAppState();
      const existing = api.getSceneElements();
      const center = getVisibleSceneCenter(appState);

      const step = dropOffsetRef.current % 6;
      dropOffsetRef.current += 1;
      const cascade = (step - 2) * 28;

      const { width, height } = fitVisualSize(visual.width, visual.height, 280);
      const totalH = (caption || "").trim() ? height + 34 : height;
      const el = buildVisualEmbedElement({
        x: Math.round(center.x - width / 2 + cascade),
        y: Math.round(center.y - totalH / 2 + cascade),
        visual,
        caption,
        query,
        variants,
        selectedIdx,
        targetWidth: 280,
      });

      api.updateScene({
        elements: [...existing, el],
        appState: {
          selectedElementIds: { [el.id]: true },
        },
        captureUpdate: CaptureUpdateAction.IMMEDIATELY,
      });
      return el.id;
    },
    [getVisibleSceneCenter]
  );

  const handleUpdateCanvasVisual = useCallback(
    (elementId, { visual, caption = "", query = "", variants = [], selectedIdx = 0 }) => {
      const api = excalidrawAPIRef.current;
      if (!api || !elementId || !visual?.url) return;

      const existing = api.getSceneElements();
      const target = existing.find((el) => el.id === elementId && !el.isDeleted);
      if (!target) return;

      const targetW = Math.max(160, Math.round(target.width || 280));
      const { width, height } = fitVisualSize(visual.width, visual.height, targetW);
      const hasCaption = Boolean((caption || "").trim());
      const nextH = hasCaption ? height + 34 : height;

      const nextElements = existing.map((el) => {
        if (el.id !== elementId) return el;
        return {
          ...el,
          x: Math.round(el.x + (el.width - width) / 2),
          y: Math.round(el.y + (el.height - nextH) / 2),
          width,
          height: nextH,
          link: visual.url,
          version: (el.version || 1) + 1,
          versionNonce: Math.floor(Math.random() * 2e9),
          updated: Date.now(),
          customData: {
            ...(el.customData || {}),
            undoomingVisual: true,
            query,
            caption: (caption || "").trim(),
            variants: compactVariants(variants),
            selectedIdx,
          },
        };
      });

      api.updateScene({
        elements: nextElements,
        captureUpdate: CaptureUpdateAction.IMMEDIATELY,
      });
    },
    []
  );

  const handleDropAllToCanvas = useCallback(
    (items = []) => {
      const api = excalidrawAPIRef.current;
      if (!api || !items.length) return {};

      const appState = api.getAppState();
      const existing = api.getSceneElements();
      const center = getVisibleSceneCenter(appState);

      const cols = Math.min(3, Math.max(1, items.length));
      const colPitch = 300;
      const rowPitch = 250;
      const startX = center.x - ((cols - 1) * colPitch) / 2 - 140;
      const rowsTotal = Math.ceil(items.length / cols);
      const startY = center.y - ((rowsTotal - 1) * rowPitch) / 2 - 110;

      const created = [];
      const mappedIds = {};
      const selectedMap = {};

      items.forEach((item, idx) => {
        if (!item?.visual?.url) return;
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const el = buildVisualEmbedElement({
          x: Math.round(startX + col * colPitch),
          y: Math.round(startY + row * rowPitch),
          visual: item.visual,
          caption: item.caption || "",
          query: item.query || "",
          variants: item.variants || [],
          selectedIdx: item.selectedIdx || 0,
          targetWidth: 268,
        });
        created.push(el);
        mappedIds[item.rowId] = el.id;
        selectedMap[el.id] = true;
      });

      if (created.length > 0) {
        api.updateScene({
          elements: [...existing, ...created],
          appState: {
            selectedElementIds: selectedMap,
          },
          captureUpdate: CaptureUpdateAction.IMMEDIATELY,
        });
      }

      return mappedIds;
    },
    [getVisibleSceneCenter]
  );

  const handleCycleSelectedCanvasGif = useCallback(async () => {
    const api = excalidrawAPIRef.current;
    const activeId = selectedVisualIdRef.current;
    if (!api || !activeId) return;

    const target = api
      .getSceneElements()
      .find((el) => el.id === activeId && !el.isDeleted && el.customData?.undoomingVisual);
    if (!target) return;

    let variants = target.customData?.variants || [];
    let selectedIdx = Number(target.customData?.selectedIdx || 0);
    const query = target.customData?.query || "";
    const caption = target.customData?.caption || "";

    if (variants.length <= 1 && query) {
      variants = await fetchVisualVariants(query, "giphy");
      selectedIdx = 0;
    }
    if (!variants.length) return;

    const nextIdx = (selectedIdx + 1) % variants.length;
    handleUpdateCanvasVisual(target.id, {
      visual: variants[nextIdx],
      caption,
      query,
      variants,
      selectedIdx: nextIdx,
    });
  }, [handleUpdateCanvasVisual]);

  const validateEmbeddable = useCallback((link) => {
    if (isDirectMediaUrl(link)) return true;
    return undefined;
  }, []);

  const renderEmbeddable = useCallback((element) => {
    if (!element?.link) return null;
    if (!element.customData?.undoomingVisual && !isDirectMediaUrl(element.link)) {
      return null;
    }
    const caption = element.customData?.caption;
    return (
      <div className="ud-canvas-gif-card" title={element.customData?.query || "GIF"}>
        <img
          key={element.link}
          src={element.link}
          alt={caption || element.customData?.query || "Animated GIF"}
          draggable={false}
        />
        {caption ? <div className="ud-canvas-gif-caption">{caption}</div> : null}
      </div>
    );
  }, []);

  const activeBoardMeta = useMemo(
    () => boards.find((b) => b.id === activeBoardId && !b.deleted),
    [boards, activeBoardId]
  );

  const shareTargetMeta = useMemo(
    () => boards.find((b) => b.id === (shareBoardId || activeBoardId) && !b.deleted) || null,
    [boards, shareBoardId, activeBoardId]
  );

  const buildShareUrl = (publicId) => {
    if (!publicId || typeof window === "undefined") return "";
    const base = import.meta.env.BASE_URL || "/";
    return `${window.location.origin}${base}?share=${encodeURIComponent(publicId)}`;
  };

  const activeBoardCount = useMemo(
    () => boards.filter((b) => !b.deleted).length,
    [boards]
  );

  const isShareViewing = Boolean(sharedSlug && sharedStatus === "ready" && sharedBoardData);
  const effectiveCanvasPattern = isShareViewing
    ? normalizeCanvasPattern(sharedBoardData?.canvasPattern)
    : canvasPattern;

  const handleScrollChange = useCallback((scrollX, scrollY, zoom) => {
    patternOverlayRef.current?.updateViewport(scrollX, scrollY, zoom);
  }, []);

  useEffect(() => {
    if (!excalidrawAPI) return;
    const s = excalidrawAPI.getAppState();
    patternOverlayRef.current?.updateViewport(s?.scrollX || 0, s?.scrollY || 0, s?.zoom);
  }, [excalidrawAPI, effectiveCanvasPattern]);

  const renderTopRightUI = () => {
    if (isShareViewing) {
      return (
        <div className="ud-topright-bar">
          <span
            className="ud-pill-btn"
            style={{ cursor: "default", fontWeight: 700 }}
            title="Public Read-Only Showcase"
          >
            <Globe size={15} style={{ color: "var(--ud-accent)" }} />
            <span className="ud-hide-md">
              {sharedBoardData?.name || "Shared Board"} (Read-Only)
            </span>
          </span>
          <button
            type="button"
            className="ud-pill-btn ud-pill-btn--accent"
            onClick={handleCloneSharedBoard}
            title="Save an editable copy into your local UnDoomBoard workspace"
          >
            <Copy size={15} />
            <span>Copy to My Boards</span>
          </button>
          <button
            type="button"
            className="ud-pill-btn ud-pill-icon-only"
            onClick={handleToggleFullscreen}
            title={isFullscreen ? "Exit Fullscreen (Alt+F)" : "Fullscreen (Alt+F)"}
            aria-label={isFullscreen ? "Exit Fullscreen" : "Enter Fullscreen"}
          >
            {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
          </button>
          <button
            type="button"
            className="ud-pill-btn"
            onClick={handleExitShareMode}
            title="Open your own UnDoomBoard workspace"
          >
            <ArrowLeft size={15} />
            <span className="ud-hide-sm">My Boards</span>
          </button>
        </div>
      );
    }

    const dotClass = !isOnline
      ? "ud-sync-dot--offline"
      : syncStatus === "syncing"
      ? "ud-sync-dot--syncing"
      : syncStatus === "synced"
      ? "ud-sync-dot--synced"
      : syncStatus === "error"
      ? "ud-sync-dot--error"
      : "";

    const usernameLabel = getDisplayUsername(syncUser);

    return (
      <div className="ud-topright-bar">
        {!isOnline && (
          <span
            className="ud-pill-btn"
            style={{ cursor: "default", color: "#f59f00" }}
            title="Working offline — changes saved locally"
          >
            <WifiOff size={15} />
            <span className="ud-hide-md">Offline</span>
          </span>
        )}
        <button
          type="button"
          className="ud-pill-btn"
          onClick={() => setBoardsOpen(true)}
          title="Manage saved boards (Alt+B)"
        >
          <Layers size={15} />
          <span className="ud-hide-md">
            {activeBoardMeta?.name || "Boards"} ({activeBoardCount})
          </span>
        </button>
        <button
          type="button"
          className={`ud-pill-btn ${memeOpen ? "ud-pill-btn--accent" : ""}`}
          onClick={() => setMemeOpen((prev) => !prev)}
          title="Type to stream animated GIFs & visuals onto canvas (Alt+G)"
        >
          <Film size={15} />
          <span className="ud-hide-md">Giphy</span>
        </button>
        <button
          type="button"
          className="ud-pill-btn ud-pill-btn--accent"
          onClick={() => setMermaidOpen(true)}
          title="Text to visual Flow ($0 offline)"
        >
          <GitBranch size={15} />
          <span className="ud-hide-md">Flow</span>
        </button>
        <button
          type="button"
          className={`ud-pill-btn ud-pill-icon-only ${cleanUI ? "ud-pill-btn--accent" : ""}`}
          onClick={() => handleToggleCleanUI()}
          title="Clean Interface — tools only (Alt+Z)"
          aria-label="Clean Interface"
          data-testid="ud-clean-ui-btn"
        >
          <Focus size={15} />
        </button>
        <button
          type="button"
          className={`ud-pill-btn ud-pill-icon-only ${isFullscreen ? "ud-pill-btn--accent" : ""}`}
          onClick={handleToggleFullscreen}
          title={isFullscreen ? "Exit Fullscreen (Alt+F)" : "Fullscreen (Alt+F)"}
          aria-label={isFullscreen ? "Exit Fullscreen" : "Fullscreen"}
          data-testid="ud-fullscreen-btn"
        >
          {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
        </button>
        <button
          type="button"
          className={`ud-pill-btn ud-pill-icon-only ${activeBoardMeta?.isPublic ? "ud-pill-btn--accent" : ""}`}
          onClick={() => {
            setShareBoardId(activeBoardId);
            setShareOpen(true);
          }}
          title={
            activeBoardMeta?.isPublic
              ? "Public link active — click to manage share link"
              : "Share / make public link"
          }
          aria-label={activeBoardMeta?.isPublic ? "Public Share Link Active" : "Share Board"}
          data-testid="ud-share-btn"
        >
          <Globe size={15} />
        </button>
        <button
          type="button"
          className="ud-pill-btn"
          onClick={() => setSyncOpen(true)}
          title="Username + Passcode Sync & Offline App"
        >
          <span className={`ud-sync-dot ${dotClass}`} />
          <Cloud size={15} />
          <span className="ud-hide-md">{usernameLabel ? `@${usernameLabel}` : "Sync"}</span>
        </button>
      </div>
    );
  };

  if (sharedSlug && (sharedStatus === "missing" || sharedStatus === "error")) {
    return (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flexDirection: "column",
          gap: 16,
          padding: 24,
          background: "var(--ud-bg)",
          color: "var(--ud-text)",
          textAlign: "center",
        }}
      >
        <UnDoomingLogo />
        <div
          style={{
            maxWidth: 400,
            padding: 18,
            borderRadius: 14,
            border: "1px solid var(--ud-border)",
            background: "var(--ud-surface-elevated)",
          }}
        >
          <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 6 }}>
            {sharedStatus === "error"
              ? "Could not load shared board"
              : "This board is private or no longer shared"}
          </div>
          <div style={{ fontSize: 13.5, color: "var(--ud-text-muted)", marginBottom: 14 }}>
            Only boards explicitly marked public by their owner can be viewed via a share link.
          </div>
          <button
            type="button"
            className="ud-btn ud-btn--primary"
            style={{ width: "100%" }}
            onClick={handleExitShareMode}
          >
            Open My UnDoomBoard Workspace
          </button>
        </div>
      </div>
    );
  }

  if (!ready || (!initialData && !sharedBoardData) || (sharedSlug && sharedStatus === "loading")) {
    return (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flexDirection: "column",
          gap: 14,
          background: "var(--ud-bg)",
          color: "var(--ud-text)",
        }}
      >
        <UnDoomingLogo />
      </div>
    );
  }

  const effectiveInitialData = isShareViewing
    ? {
        elements: sharedBoardData.elements,
        appState: {
          ...sharedBoardData.appState,
          theme: sharedBoardData.theme || theme,
          name: sharedBoardData.name || "Shared Board",
          viewModeEnabled: true,
        },
        files: sharedBoardData.files || {},
        scrollToContent: true,
      }
    : initialData;

  const modKey =
    typeof navigator !== "undefined" && /Mac|iPhone|iPad|iPod/i.test(navigator.platform || "")
      ? "Cmd"
      : "Ctrl";

  const shellClasses = [
    "ud-canvas-shell",
    laserMode !== "live" ? "ud-laser-hold-active" : "",
    activeToolType === "frame" ? "ud-frame-active" : "",
    stickyMode ? "ud-sticky-mode" : "",
    !isShareViewing && activeToolType === "freedraw" && !hasSelection ? "ud-freedraw-panel" : "",
    cleanUI ? "ud-clean-ui" : "",
    cleanUI ? `ud-dock-side-${cleanDockConfig.side}` : "",
    cleanUI && toolsCollapsed ? "ud-tools-collapsed" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      ref={canvasShellRef}
      className={shellClasses}
      onDropCapture={(e) => {
        if (isShareViewing) return;
        const files = Array.from(e.dataTransfer?.files || []);
        const boardFiles = files.filter((f) => /\.(undoomboard|json)$/i.test(f.name));
        if (boardFiles.length > 0) {
          e.preventDefault();
          e.stopPropagation();
          void handleImportFiles(boardFiles);
        }
      }}
    >
      {!isShareViewing && (
        <HoldLaserOverlay
          excalidrawAPI={excalidrawAPI}
          mode={laserMode}
          clearSignal={laserClearSignal}
          onTrailsCountChange={setLaserTrailCount}
        />
      )}
      <TabletInkOverlay
        containerRef={canvasShellRef}
        excalidrawAPI={excalidrawAPI}
        theme={theme}
        fastInk={penPrefs.fastInk}
        pressureMode={penPrefs.pressureMode}
        stylusButtonAction={penPrefs.stylusButtonAction}
        stickyMode={stickyMode}
        onPlaceSticky={handlePlaceSticky}
        onPinchViewport={handleScrollChange}
        onUndo={handleTriggerUndo}
        isShareViewing={isShareViewing}
      />
      <Excalidraw
        key={isShareViewing ? `share-${sharedSlug}` : "workspace"}
        excalidrawAPI={(api) => setExcalidrawAPI(api)}
        initialData={effectiveInitialData}
        theme={theme}
        zenModeEnabled={cleanUI}
        viewModeEnabled={isShareViewing}
        onChange={handleCanvasChange}
        onScrollChange={handleScrollChange}
        onLibraryChange={handleLibraryChange}
        renderTopRightUI={renderTopRightUI}
        validateEmbeddable={validateEmbeddable}
        renderEmbeddable={renderEmbeddable}
        name={isShareViewing ? sharedBoardData.name || "Shared Board" : activeBoardMeta?.name || "UnDoomBoard"}
        aiEnabled={false}
        isCollaborating={false}
        handleKeyboardGlobally={
          !(boardsOpen || mermaidOpen || syncOpen || memeOpen || shareOpen || imageExportOpen)
        }
        UIOptions={{
          canvasActions: {
            changeViewBackgroundColor: !isShareViewing,
            clearCanvas: !isShareViewing,
            export: false,
            loadScene: false,
            saveToActiveFile: false,
            toggleTheme: true,
            saveAsImage: false,
          },
          tools: {
            image: !isShareViewing,
          },
        }}
      >
        {!isShareViewing && (
          <WelcomeScreen>
            <WelcomeScreen.Hints.MenuHint>
              Menu, exports &amp; UnDoomBoard tools
            </WelcomeScreen.Hints.MenuHint>
            <WelcomeScreen.Hints.ToolbarHint>
              Pick a shape or pen &amp; sketch freely
            </WelcomeScreen.Hints.ToolbarHint>
            <WelcomeScreen.Hints.HelpHint>
              Keyboard &amp; touch shortcuts
            </WelcomeScreen.Hints.HelpHint>
            <WelcomeScreen.Center>
              <WelcomeScreen.Center.Logo>
                <UnDoomingLogo />
              </WelcomeScreen.Center.Logo>
              <WelcomeScreen.Center.Menu>
                <WelcomeScreen.Center.MenuItem
                  onSelect={() => setBoardsOpen(true)}
                  icon={<Layers size={16} />}
                  shortcut="Alt+B"
                >
                  Open Boards ({activeBoardCount})
                </WelcomeScreen.Center.MenuItem>
                <WelcomeScreen.Center.MenuItem
                  onSelect={() => importInputRef.current?.click()}
                  icon={<FolderOpen size={16} />}
                  shortcut={`${modKey}+O`}
                >
                  Open Board (.undoomboard)
                </WelcomeScreen.Center.MenuItem>
                <WelcomeScreen.Center.MenuItem
                  onSelect={() => setMemeOpen(true)}
                  icon={<Film size={16} />}
                  shortcut="Alt+G"
                >
                  Giphy Stream
                </WelcomeScreen.Center.MenuItem>
                <WelcomeScreen.Center.MenuItem
                  onSelect={() => setMermaidOpen(true)}
                  icon={<GitBranch size={16} />}
                >
                  Text to Flow
                </WelcomeScreen.Center.MenuItem>
                <WelcomeScreen.Center.MenuItem
                  onSelect={() => setSyncOpen(true)}
                  icon={<Cloud size={16} />}
                >
                  {syncUser ? `Synced (@${getDisplayUsername(syncUser)})` : "Unlock Passcode Sync"}
                </WelcomeScreen.Center.MenuItem>
                <WelcomeScreen.Center.MenuItemHelp />
              </WelcomeScreen.Center.Menu>
            </WelcomeScreen.Center>
          </WelcomeScreen>
        )}

        <MainMenu>
          {!isShareViewing && (
            <>
              <MainMenu.Item
                icon={<Layers size={16} />}
                shortcut="Alt+B"
                onSelect={() => setBoardsOpen(true)}
              >
                Boards ({activeBoardCount})
              </MainMenu.Item>
              <MainMenu.Item
                icon={<StickyNote size={16} />}
                shortcut="N"
                onSelect={handleActivateStickyTool}
              >
                New Sticky Note
              </MainMenu.Item>
              <MainMenu.Item
                icon={<Film size={16} />}
                shortcut="Alt+G"
                onSelect={() => setMemeOpen(true)}
              >
                Giphy Stream
              </MainMenu.Item>
              <MainMenu.Item
                icon={<GitBranch size={16} />}
                onSelect={() => setMermaidOpen(true)}
              >
                Text to Flow
              </MainMenu.Item>
              <MainMenu.Item
                icon={<Crosshair size={16} />}
                onSelect={() => {
                  const order = ["hold", "pin", "live"];
                  const next = order[(order.indexOf(laserMode) + 1) % order.length];
                  handleSetLaserMode(next);
                }}
              >
                Laser: {laserMode === "hold" ? "Hold + Grace" : laserMode === "pin" ? "Pin Until Clear" : "Live Fade"}
              </MainMenu.Item>
              <MainMenu.Item
                icon={<Globe size={16} />}
                onSelect={() => {
                  setShareBoardId(activeBoardId);
                  setShareOpen(true);
                }}
              >
                {activeBoardMeta?.isPublic ? "Share: Public Link Active" : "Share / Make Public"}
              </MainMenu.Item>
              <MainMenu.Item
                icon={<Cloud size={16} />}
                onSelect={() => setSyncOpen(true)}
              >
                Username &amp; Passcode Sync
              </MainMenu.Item>
              <MainMenu.Separator />
              <MainMenu.Item
                icon={<FolderOpen size={16} />}
                shortcut={`${modKey}+O`}
                onSelect={() => importInputRef.current?.click()}
              >
                Open Board (.undoomboard)
              </MainMenu.Item>
              <MainMenu.DefaultItems.ClearCanvas />
            </>
          )}
          <MainMenu.Item
            icon={<Download size={16} />}
            shortcut={`${modKey}+S`}
            onSelect={() => void handleExportCurrentBoard()}
          >
            Download Board (.undoomboard)
          </MainMenu.Item>
          <MainMenu.Item
            icon={<ImageIcon size={16} />}
            shortcut={`${modKey}+Shift+E`}
            onSelect={() => setImageExportOpen(true)}
          >
            Export Image (PNG / SVG)
          </MainMenu.Item>
          <MainMenu.DefaultItems.SearchMenu />
          <MainMenu.DefaultItems.Help />
          {!isShareViewing && (
            <>
              <MainMenu.Separator />
              <MainMenu.Item
                icon={<Shapes size={16} />}
                onSelect={handleRestoreStarterShapes}
              >
                Restore Starter Shapes
              </MainMenu.Item>
            </>
          )}
          <MainMenu.Separator />
          <MainMenu.Item
            icon={<Focus size={16} />}
            shortcut="Alt+Z"
            onSelect={() => handleToggleCleanUI()}
          >
            {cleanUI ? "Exit Clean Interface" : "Clean Interface (Tools Only)"}
          </MainMenu.Item>
          <MainMenu.Item
            icon={isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
            shortcut="Alt+F"
            onSelect={() => void handleToggleFullscreen()}
          >
            {isFullscreen ? "Exit Fullscreen" : "Fullscreen Mode"}
          </MainMenu.Item>
          <MainMenu.DefaultItems.ToggleTheme />
          {!isShareViewing && (
            <MainMenu.ItemCustom>
              <div className="ud-menu-pattern" data-testid="ud-menu-pattern">
                <div className="ud-menu-pattern-label">Canvas Theme</div>
                <div className="ud-pattern-grid">
                  {CANVAS_PATTERN_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={canvasPattern === opt.id}
                      data-testid={`ud-pattern-${opt.id}`}
                      className={`ud-pattern-card ${
                        canvasPattern === opt.id ? "ud-pattern-card--active" : ""
                      }`}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleSetCanvasPattern(opt.id);
                      }}
                      title={opt.hint}
                    >
                      <div className={`ud-pattern-thumb ud-pattern-thumb--${opt.id}`} />
                      <span>{opt.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </MainMenu.ItemCustom>
          )}
          <MainMenu.DefaultItems.ChangeCanvasBackground />
        </MainMenu>
      </Excalidraw>

      <CanvasPatternOverlay
        ref={patternOverlayRef}
        pattern={effectiveCanvasPattern}
        theme={theme}
        initialViewport={effectiveInitialData?.appState}
      />

      <ToolbarExtrasPortal
        containerRef={canvasShellRef}
        excalidrawAPI={excalidrawAPI}
        activeToolType={activeToolType}
        stickyActive={stickyMode}
        onSelectSticky={handleActivateStickyTool}
        disabled={isShareViewing || cleanUI}
      />

      <input
        ref={importInputRef}
        type="file"
        accept=".undoomboard,.json,application/json"
        multiple
        style={{ display: "none" }}
        onChange={(e) => {
          if (e.target.files?.length) {
            void handleImportFiles(Array.from(e.target.files));
          }
          e.target.value = "";
        }}
      />
      <input
        ref={libraryImportInputRef}
        type="file"
        accept=".json,.undoomboard,application/json"
        multiple
        style={{ display: "none" }}
        onChange={(e) => {
          if (e.target.files?.length) {
            void handleImportFiles(Array.from(e.target.files));
          }
          e.target.value = "";
        }}
      />

      <ImageExportModal
        open={imageExportOpen}
        onClose={() => setImageExportOpen(false)}
        excalidrawAPI={excalidrawAPI}
        boardName={
          isShareViewing
            ? sharedBoardData?.name || "Shared Board"
            : activeBoardMeta?.name || "UnDoomBoard"
        }
        onNotify={(msg) => showToast(msg)}
      />

      <BoardsDrawer
        open={boardsOpen && !isShareViewing}
        onClose={() => setBoardsOpen(false)}
        boards={boards}
        activeBoardId={activeBoardId}
        onSelectBoard={handleSelectBoard}
        onCreateBoard={handleCreateBoard}
        onRenameBoard={handleRenameBoard}
        onDuplicateBoard={handleDuplicateBoard}
        onDeleteBoard={handleDeleteBoard}
        onExportBoard={handleExportBoard}
        onImportFiles={handleImportFiles}
        onExportBackup={handleExportBackup}
        onShareBoard={(id) => {
          setShareBoardId(id);
          setShareOpen(true);
        }}
        syncUser={syncUser}
      />

      <ShareBoardModal
        open={shareOpen && !isShareViewing}
        onClose={() => setShareOpen(false)}
        board={shareTargetMeta}
        syncUser={syncUser}
        isOnline={isOnline}
        shareUrl={shareTargetMeta?.publicId ? buildShareUrl(shareTargetMeta.publicId) : ""}
        onTogglePublic={handleToggleBoardPublic}
        onOpenSync={() => setSyncOpen(true)}
      />

      <MemeStreamPanel
        open={memeOpen && !isShareViewing}
        onClose={() => setMemeOpen(false)}
        onDropVisualToCanvas={handleDropVisualToCanvas}
        onUpdateCanvasVisual={handleUpdateCanvasVisual}
        onDropAllToCanvas={handleDropAllToCanvas}
      />

      <MermaidModal
        open={mermaidOpen && !isShareViewing}
        onClose={() => setMermaidOpen(false)}
        onInsert={handleInsertMermaid}
      />

      <CloudSyncModal
        open={syncOpen}
        onClose={() => setSyncOpen(false)}
        firebaseReady={isFirebaseConfigured()}
        user={syncUser}
        syncStatus={syncStatus}
        syncError={syncError}
        lastSyncedAt={lastSyncedAt}
        isOnline={isOnline}
        onPasscodeSignIn={signInWithUsernamePasscode}
        onChangeUsername={handleChangeUsername}
        onSignOut={async () => {
          await signOutCloud();
          setSyncStatus("idle");
        }}
        onManualSync={() => syncUser && runFullSync(syncUser.uid)}
        canInstallPWA={Boolean(installPromptEvent)}
        onInstallPWA={async () => {
          if (!installPromptEvent) return;
          installPromptEvent.prompt();
          await installPromptEvent.userChoice;
          setInstallPromptEvent(null);
        }}
      />

      {!isShareViewing && selectedVisualId && activeToolType !== "laser" && (
        <div className="ud-gif-selection-bar" role="group" aria-label="Selected GIF controls">
          <button
            type="button"
            className="ud-laser-seg ud-gif-seg--primary"
            onClick={handleCycleSelectedCanvasGif}
            title="Cycle to the next matching Giphy GIF"
          >
            <Dices size={14} style={{ marginRight: 5, verticalAlign: "-2px" }} />
            Next GIF
          </button>
          <button
            type="button"
            className="ud-laser-seg"
            onClick={() => setMemeOpen(true)}
            title="Open Giphy Stream panel (Alt+G)"
          >
            Stream
          </button>
        </div>
      )}

      {!isShareViewing && (stickyMode || selectedStickyId) && activeToolType !== "laser" && (
        <div
          className="ud-laser-bar ud-sticky-bar"
          role="group"
          aria-label="Sticky note options"
          data-testid="ud-sticky-bar"
        >
          {STICKY_NOTE_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className={`ud-sticky-swatch ${
                stickyColorId === preset.id ? "ud-sticky-swatch--active" : ""
              }`}
              style={{ backgroundColor: preset.bg, borderColor: preset.stroke }}
              onClick={() => handleSelectStickyColor(preset.id)}
              title={`${preset.label} sticky`}
              aria-label={`${preset.label} sticky color`}
              data-testid={`ud-sticky-color-${preset.id}`}
            />
          ))}
          {stickyMode && (
            <button
              type="button"
              className="ud-laser-seg ud-gif-seg--primary"
              onClick={handleDropCenterSticky}
              title="Drop a Sticky Note at the center of the board"
              data-testid="ud-sticky-drop-center"
            >
              Drop Note
            </button>
          )}
        </div>
      )}

      {!isShareViewing && activeToolType === "laser" && (
        <div className="ud-laser-bar" role="group" aria-label="Laser fade mode">
          <button
            type="button"
            className={`ud-laser-seg ${laserMode === "hold" ? "ud-laser-seg--active" : ""}`}
            onClick={() => handleSetLaserMode("hold")}
            title="Stays while drawing and waits 1.2s after your final lift so you can finish multi-stroke arrows"
          >
            Hold + Grace
          </button>
          <button
            type="button"
            className={`ud-laser-seg ${laserMode === "pin" ? "ud-laser-seg--active" : ""}`}
            onClick={() => handleSetLaserMode("pin")}
            title="Keep all laser strokes visible until you tap Clear or press Esc"
          >
            Pin
          </button>
          <button
            type="button"
            className={`ud-laser-seg ${laserMode === "live" ? "ud-laser-seg--active" : ""}`}
            onClick={() => handleSetLaserMode("live")}
            title="Tail begins fading while you keep drawing"
          >
            Live Fade
          </button>
          {laserTrailCount > 0 && laserMode !== "live" && (
            <button
              type="button"
              className="ud-laser-seg ud-laser-clear"
              onClick={() => setLaserClearSignal((n) => n + 1)}
              title="Clear visible laser strokes (or press Esc)"
            >
              Clear
            </button>
          )}
        </div>
      )}

      {cleanUI && (
        <>
          <CleanDockToolbar
            visible={cleanUI}
            collapsed={toolsCollapsed}
            config={cleanDockConfig}
            onChangeConfig={handleChangeCleanDockConfig}
            customizerOpen={dockCustomizerOpen}
            onToggleCustomizer={setDockCustomizerOpen}
            excalidrawAPI={excalidrawAPI}
            activeToolType={activeToolType}
            stickyMode={stickyMode}
            penMode={penModeActive}
            penPrefs={penPrefs}
            theme={theme}
            onChangePenPrefs={handleChangePenPrefs}
            onSelectSticky={handleActivateStickyTool}
            onClearSticky={handleClearStickyTool}
            onUndo={handleTriggerUndo}
            onRedo={handleTriggerRedo}
            isShareViewing={isShareViewing}
          />
          <div className="ud-clean-controls" role="toolbar" aria-label="Clean interface controls">
            <button
              type="button"
              className={`ud-clean-btn ${!toolsCollapsed ? "ud-clean-btn--accent" : ""}`}
              onClick={() => setToolsCollapsed((prev) => !prev)}
              title={toolsCollapsed ? "Show custom toolbar" : "Collapse custom toolbar"}
              aria-label={toolsCollapsed ? "Expand tools" : "Collapse tools"}
              data-testid="ud-clean-collapse-tools"
            >
              {toolsCollapsed ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
              <span>{toolsCollapsed ? "Tools" : "Hide tools"}</span>
            </button>
            <button
              type="button"
              className={`ud-clean-btn ${dockCustomizerOpen ? "ud-clean-btn--accent" : ""}`}
              onClick={() => setDockCustomizerOpen((prev) => !prev)}
              title="Customize toolbar edge & tools"
              aria-label="Customize toolbar"
              data-testid="ud-clean-customize"
            >
              <SlidersHorizontal size={15} />
            </button>
            {!isShareViewing && activeToolType === "laser" && laserTrailCount > 0 && laserMode !== "live" && (
              <button
                type="button"
                className="ud-clean-btn ud-clean-btn--danger"
                onClick={() => setLaserClearSignal((n) => n + 1)}
                title="Clear visible laser strokes (or press Esc)"
              >
                Clear ({laserTrailCount})
              </button>
            )}
            <button
              type="button"
              className="ud-clean-btn"
              onClick={handleToggleFullscreen}
              title={isFullscreen ? "Exit Fullscreen (Alt+F)" : "Fullscreen (Alt+F)"}
              aria-label={isFullscreen ? "Exit Fullscreen" : "Fullscreen"}
              data-testid="ud-clean-fullscreen"
            >
              {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
            </button>
            <button
              type="button"
              className="ud-clean-btn"
              onClick={() => handleToggleCleanUI(false)}
              title="Restore full UnDoomBoard workspace (Alt+Z)"
              aria-label="Exit Clean Interface"
              data-testid="ud-clean-exit"
            >
              <Eye size={15} />
              <span>Exit</span>
            </button>
          </div>
        </>
      )}
    </div>
  );
}
