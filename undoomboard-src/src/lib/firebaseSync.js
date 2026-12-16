import { initializeApp, getApps, deleteApp } from "firebase/app";
import {
  getAuth,
  initializeAuth,
  inMemoryPersistence,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  updateEmail,
  reauthenticateWithCredential,
  EmailAuthProvider,
  deleteUser,
  signOut,
  onAuthStateChanged,
} from "firebase/auth";
import {
  getFirestore,
  doc,
  collection,
  getDoc,
  getDocs,
  setDoc,
  deleteDoc,
  onSnapshot,
} from "firebase/firestore";
import {
  loadBoardsIndex,
  saveBoardsIndex,
  loadBoardScene,
  saveBoardScene,
  loadAllFilesMap,
  mergeFilesToStore,
  extractReferencedFileIds,
  markBoardDeleted,
  loadLibraryItems,
  saveLibraryItems,
  normalizeCanvasPattern,
} from "./storage.js";

const USERNAME_DOMAIN = "@undoomboard.app";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

export function isFirebaseConfigured() {
  return Boolean(
    firebaseConfig.apiKey &&
      firebaseConfig.authDomain &&
      firebaseConfig.projectId
  );
}

let app = null;
let auth = null;
let db = null;

if (isFirebaseConfigured()) {
  const existing = getApps().find((a) => a.name === "undoomboard");
  app = existing || initializeApp(firebaseConfig, "undoomboard");
  auth = getAuth(app);
  db = getFirestore(app);
}

export function normalizeUsername(rawUsername) {
  const displayName = (rawUsername || "").trim();
  const slug = displayName.toLowerCase().replace(/[^a-z0-9._-]/g, "");
  if (slug.length < 3) {
    throw new Error(
      "Username must be at least 3 characters (letters, numbers, ., _, or -)."
    );
  }
  return {
    displayName,
    slug,
    authEmail: `${slug}${USERNAME_DOMAIN}`,
  };
}

export function getDisplayUsername(user) {
  if (!user) return "";
  if (user.displayName) return user.displayName;
  if (user.email) return user.email.replace(/@undoomboard\.app$/i, "");
  return "Workspace";
}

function mapAuthError(err) {
  const code = err?.code || "";
  if (code === "auth/email-already-in-use") {
    return "That username is already taken. Switch to Unlock Workspace or try a different username.";
  }
  if (
    code === "auth/invalid-credential" ||
    code === "auth/wrong-password" ||
    code === "auth/user-not-found"
  ) {
    return "Incorrect username or passcode.";
  }
  if (code === "auth/weak-password") {
    return "Passcode must be at least 6 characters.";
  }
  if (code === "auth/operation-not-allowed") {
    return "Enable Email/Password sign-in inside Firebase Console -> Authentication -> Sign-in method.";
  }
  return err?.message || "Authentication failed.";
}

export function subscribeAuth(callback) {
  if (!auth) {
    callback(null);
    return () => {};
  }
  return onAuthStateChanged(auth, callback);
}

export async function signInWithUsernamePasscode(
  username,
  passcode,
  createAccount = false
) {
  if (!auth) throw new Error("Firebase is not configured.");
  const { displayName, authEmail } = normalizeUsername(username);
  if (!passcode || passcode.length < 6) {
    throw new Error("Passcode must be at least 6 characters.");
  }

  try {
    if (createAccount) {
      const res = await createUserWithEmailAndPassword(auth, authEmail, passcode);
      await updateProfile(res.user, { displayName });
      return res.user;
    }
    const res = await signInWithEmailAndPassword(auth, authEmail, passcode);
    return res.user;
  } catch (err) {
    throw new Error(mapAuthError(err));
  }
}

export async function signOutCloud() {
  if (!auth) return;
  await signOut(auth);
}

function boardsMetaCol(uid, dbInstance = db) {
  return collection(dbInstance, "undoomUsers", uid, "boardsMeta");
}

function boardMetaDoc(uid, boardId, dbInstance = db) {
  return doc(dbInstance, "undoomUsers", uid, "boardsMeta", boardId);
}

function boardDataDoc(uid, boardId, dbInstance = db) {
  return doc(dbInstance, "undoomUsers", uid, "boardsData", boardId);
}

function boardDataChunksCol(uid, boardId, dbInstance = db) {
  return collection(dbInstance, "undoomUsers", uid, "boardsData", boardId, "chunks");
}

function boardDataChunkDoc(uid, boardId, chunkId, dbInstance = db) {
  return doc(dbInstance, "undoomUsers", uid, "boardsData", boardId, "chunks", String(chunkId));
}

const SAFE_CLOUD_FIELD_BYTES = 720000;
const SCENE_CHUNK_CHAR_LIMIT = 650000;
const PUBLIC_CHUNK_PREFIX = "__scene_chunk_";

function uint8ToBase64(bytes) {
  let binary = "";
  const sliceSize = 16384;
  for (let i = 0; i < bytes.length; i += sliceSize) {
    const slice = bytes.subarray(i, i + sliceSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToUint8(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function gzipTextToBase64(text) {
  if (typeof CompressionStream !== "function") return null;
  const rawBytes = new TextEncoder().encode(text);
  const stream = new Blob([rawBytes]).stream().pipeThrough(new CompressionStream("gzip"));
  const compressedBuffer = await new Response(stream).arrayBuffer();
  return uint8ToBase64(new Uint8Array(compressedBuffer));
}

async function gunzipBase64ToText(base64) {
  if (typeof DecompressionStream !== "function") {
    throw new Error("This browser cannot decompress cloud-compressed boards.");
  }
  const bytes = base64ToUint8(base64);
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  const decompressedBuffer = await new Response(stream).arrayBuffer();
  return new TextDecoder().decode(decompressedBuffer);
}

function splitStringChunks(str, maxChars = SCENE_CHUNK_CHAR_LIMIT) {
  const chunks = [];
  for (let i = 0; i < str.length; i += maxChars) {
    chunks.push(str.slice(i, i + maxChars));
  }
  return chunks;
}

/**
 * Encodes a board scene JSON payload to fit well under Firestore's 1,048,487-byte field limit
 * using transparent gzip compression and multi-document chunking when needed.
 */
export async function encodeCloudScenePayload(sceneObj) {
  const rawJson = JSON.stringify(sceneObj || {});
  const utf8Bytes = new TextEncoder().encode(rawJson);
  if (utf8Bytes.byteLength <= SAFE_CLOUD_FIELD_BYTES) {
    return { mode: "inline", sceneJson: rawJson };
  }

  const gzB64 = await gzipTextToBase64(rawJson).catch(() => null);
  if (gzB64 && gzB64.length <= SAFE_CLOUD_FIELD_BYTES) {
    return { mode: "gzip", sceneGzip: gzB64 };
  }

  if (gzB64) {
    return {
      mode: "chunks",
      encoding: "gzip",
      chunks: splitStringChunks(gzB64, SCENE_CHUNK_CHAR_LIMIT),
    };
  }

  // Fallback for environments without CompressionStream: split at conservative UTF-8-safe char limit
  return {
    mode: "chunks",
    encoding: "utf8",
    chunks: splitStringChunks(rawJson, 300000),
  };
}

/**
 * Reassembles and parses a Firestore scene payload (inline JSON, gzipped field, or chunked docs).
 */
export async function decodeCloudScenePayload(docData, loadChunksFn = null) {
  if (!docData) return { elements: [], appState: {} };

  try {
    if ((docData.sceneChunksCount || 0) > 0 && typeof loadChunksFn === "function") {
      const chunkDocs = await loadChunksFn();
      const sorted = [...chunkDocs].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
      const joined = sorted.map((c) => c.data || "").join("");
      if (!joined) return { elements: [], appState: {} };
      const jsonText =
        docData.sceneChunkEncoding === "gzip"
          ? await gunzipBase64ToText(joined)
          : joined;
      return JSON.parse(jsonText);
    }

    if (docData.sceneGzip) {
      const jsonText = await gunzipBase64ToText(docData.sceneGzip);
      return JSON.parse(jsonText);
    }

    return JSON.parse(docData.sceneJson || "{}");
  } catch {
    return { elements: [], appState: {} };
  }
}

function userFileDoc(uid, fileId, dbInstance = db) {
  return doc(dbInstance, "undoomUsers", uid, "files", fileId);
}

function userFilesCol(uid, dbInstance = db) {
  return collection(dbInstance, "undoomUsers", uid, "files");
}

function userBoardsDataCol(uid, dbInstance = db) {
  return collection(dbInstance, "undoomUsers", uid, "boardsData");
}

function userLibraryDoc(uid, dbInstance = db) {
  return doc(dbInstance, "undoomUsers", uid, "meta", "library");
}

function publicBoardDoc(publicId, dbInstance = db) {
  return doc(dbInstance, "undoomPublic", publicId);
}

function publicBoardFilesCol(publicId, dbInstance = db) {
  return collection(dbInstance, "undoomPublic", publicId, "files");
}

function publicBoardFileDoc(publicId, fileId, dbInstance = db) {
  return doc(dbInstance, "undoomPublic", publicId, "files", fileId);
}

export function generatePublicId(boardName) {
  const prefix =
    (boardName || "board")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 20) || "board";
  const suffix = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${suffix}`;
}

/**
 * Publish or refresh a read-only public snapshot of a single board in Firestore.
 */
export async function publishPublicBoard(
  uid,
  meta,
  sceneOverride = null,
  dbInstance = db
) {
  if (!dbInstance || !uid || !meta?.id) {
    throw new Error("Sign in to your sync workspace to share publicly.");
  }

  const publicId = meta.publicId || generatePublicId(meta.name);
  const scene = sceneOverride || (await loadBoardScene(meta.id));
  const cleanElements = (scene.elements || []).filter((el) => el && !el.isDeleted);
  const fileIds = extractReferencedFileIds(cleanElements);
  const encoded = await encodeCloudScenePayload({
    elements: cleanElements,
    appState: scene.appState || {},
  });

  const basePublicDoc = {
    publicId,
    ownerUid: uid,
    boardId: meta.id,
    name: meta.name || "Shared Board",
    updatedAt: meta.updatedAt || Date.now(),
    theme: meta.theme || scene.appState?.theme || "dark",
    canvasPattern: normalizeCanvasPattern(meta.canvasPattern),
  };

  // Create/update parent document first so file/chunk write rules verify ownerUid
  await setDoc(publicBoardDoc(publicId, dbInstance), {
    ...basePublicDoc,
    sceneJson: encoded.mode === "inline" ? encoded.sceneJson : "",
    sceneGzip: encoded.mode === "gzip" ? encoded.sceneGzip : "",
    sceneChunksCount: 0,
    sceneChunkEncoding: encoded.mode === "chunks" ? encoded.encoding : "",
  });

  if (encoded.mode === "chunks") {
    for (let i = 0; i < encoded.chunks.length; i += 1) {
      await setDoc(
        publicBoardFileDoc(publicId, `${PUBLIC_CHUNK_PREFIX}${i}`, dbInstance),
        { index: i, data: encoded.chunks[i] }
      );
    }
    await setDoc(publicBoardDoc(publicId, dbInstance), {
      ...basePublicDoc,
      sceneJson: "",
      sceneGzip: "",
      sceneChunksCount: encoded.chunks.length,
      sceneChunkEncoding: encoded.encoding,
    });
  }

  // Clean up any stale public scene chunks beyond active range
  try {
    const existingPublicFiles = await getDocs(publicBoardFilesCol(publicId, dbInstance));
    const keepChunkCount = encoded.mode === "chunks" ? encoded.chunks.length : 0;
    for (const fileSnap of existingPublicFiles.docs) {
      if (!fileSnap.id.startsWith(PUBLIC_CHUNK_PREFIX)) continue;
      const idx = Number(fileSnap.id.slice(PUBLIC_CHUNK_PREFIX.length));
      if (!Number.isFinite(idx) || idx >= keepChunkCount) {
        await deleteDoc(fileSnap.ref).catch(() => {});
      }
    }
  } catch {
    // non-blocking
  }

  if (fileIds.size > 0) {
    const allFiles = await loadAllFilesMap();
    for (const fileId of fileIds) {
      const fileData = scene.files?.[fileId] || allFiles[fileId];
      if (!fileData) continue;
      const serialized = JSON.stringify(fileData);
      if (serialized.length > 920000) continue;
      await setDoc(publicBoardFileDoc(publicId, fileId, dbInstance), fileData);
    }
  }

  return publicId;
}

/**
 * Revoke a public board snapshot cleanly (subcollection files deleted before parent doc).
 */
export async function unpublishPublicBoard(publicId, dbInstance = db) {
  if (!dbInstance || !publicId) return;
  try {
    const fileSnaps = await getDocs(publicBoardFilesCol(publicId, dbInstance));
    for (const fileDoc of fileSnaps.docs) {
      await deleteDoc(fileDoc.ref);
    }
  } catch {
    // ignore missing subcollection
  }
  await deleteDoc(publicBoardDoc(publicId, dbInstance));
}

/**
 * Fetch a publicly shared board snapshot without signing in.
 */
export async function fetchPublicBoard(publicId) {
  if (!db || !publicId) return null;
  const snap = await getDoc(publicBoardDoc(publicId));
  if (!snap.exists()) return null;

  const data = snap.data();
  const filesSnap = await getDocs(publicBoardFilesCol(publicId));
  const files = {};
  const chunkDocs = [];
  filesSnap.forEach((docSnap) => {
    if (docSnap.id.startsWith(PUBLIC_CHUNK_PREFIX)) {
      chunkDocs.push(docSnap.data());
    } else {
      files[docSnap.id] = docSnap.data();
    }
  });

  const parsed = await decodeCloudScenePayload(data, async () => chunkDocs);

  return {
    publicId: data.publicId || publicId,
    name: data.name || "Shared Board",
    updatedAt: data.updatedAt || Date.now(),
    theme: data.theme || "dark",
    canvasPattern: normalizeCanvasPattern(data.canvasPattern),
    elements: (parsed.elements || []).filter((el) => el && !el.isDeleted),
    appState: parsed.appState || {},
    files,
  };
}

/**
 * Push a single local board & any missing binary image files to Cloud Firestore.
 */
export async function pushBoardToCloud(
  uid,
  meta,
  sceneOverride = null,
  dbInstance = db
) {
  if (!dbInstance || !uid || !meta?.id) return;

  if (meta.deleted) {
    if (meta.publicId) {
      await unpublishPublicBoard(meta.publicId, dbInstance).catch(() => {});
    }
    await setDoc(boardMetaDoc(uid, meta.id, dbInstance), {
      id: meta.id,
      name: meta.name,
      createdAt: meta.createdAt || meta.updatedAt,
      updatedAt: meta.updatedAt,
      elementCount: 0,
      theme: meta.theme || "dark",
      deleted: true,
      isPublic: false,
      publicId: null,
    });
    await deleteCollectionDocs(boardDataChunksCol(uid, meta.id, dbInstance)).catch(() => {});
    await deleteDoc(boardDataDoc(uid, meta.id, dbInstance)).catch(() => {});
    return;
  }

  const scene = sceneOverride || (await loadBoardScene(meta.id));
  const cleanElements = (scene.elements || []).filter((el) => el && !el.isDeleted);
  const fileIds = extractReferencedFileIds(cleanElements);

  if (fileIds.size > 0) {
    const allFiles = await loadAllFilesMap();
    for (const fileId of fileIds) {
      const fileData = scene.files?.[fileId] || allFiles[fileId];
      if (!fileData) continue;
      if (JSON.stringify(fileData).length > 920000) continue;
      const cloudFileRef = userFileDoc(uid, fileId, dbInstance);
      const snap = await getDoc(cloudFileRef);
      if (!snap.exists()) {
        await setDoc(cloudFileRef, fileData);
      }
    }
  }

  const encoded = await encodeCloudScenePayload({
    elements: cleanElements,
    appState: scene.appState || {},
  });

  if (encoded.mode === "chunks") {
    for (let i = 0; i < encoded.chunks.length; i += 1) {
      await setDoc(boardDataChunkDoc(uid, meta.id, i, dbInstance), {
        index: i,
        data: encoded.chunks[i],
      });
    }
  }

  // Prune any leftover chunk docs beyond current chunk count (or all chunks if inline/gzip)
  try {
    const existingChunks = await getDocs(boardDataChunksCol(uid, meta.id, dbInstance));
    const keepCount = encoded.mode === "chunks" ? encoded.chunks.length : 0;
    for (const chunkSnap of existingChunks.docs) {
      const idx = Number(chunkSnap.id);
      if (!Number.isFinite(idx) || idx >= keepCount) {
        await deleteDoc(chunkSnap.ref).catch(() => {});
      }
    }
  } catch {
    // non-blocking
  }

  await setDoc(boardDataDoc(uid, meta.id, dbInstance), {
    updatedAt: meta.updatedAt,
    sceneJson: encoded.mode === "inline" ? encoded.sceneJson : "",
    sceneGzip: encoded.mode === "gzip" ? encoded.sceneGzip : "",
    sceneChunksCount: encoded.mode === "chunks" ? encoded.chunks.length : 0,
    sceneChunkEncoding: encoded.mode === "chunks" ? encoded.encoding : "",
  });

  await setDoc(boardMetaDoc(uid, meta.id, dbInstance), {
    id: meta.id,
    name: meta.name,
    createdAt: meta.createdAt || meta.updatedAt,
    updatedAt: meta.updatedAt,
    elementCount: cleanElements.length,
    theme: meta.theme || "dark",
    canvasPattern: normalizeCanvasPattern(meta.canvasPattern),
    deleted: false,
    isPublic: Boolean(meta.isPublic),
    publicId: meta.isPublic ? meta.publicId || null : null,
  });

  if (meta.isPublic && meta.publicId) {
    await publishPublicBoard(
      uid,
      meta,
      {
        elements: cleanElements,
        appState: scene.appState || {},
        files: scene.files || {},
      },
      dbInstance
    );
  }
}

/**
 * Pull a single board & any missing referenced binary image files from Cloud Firestore.
 */
export async function pullBoardFromCloud(uid, cloudMeta) {
  if (!db || !uid || !cloudMeta?.id) return null;

  if (cloudMeta.deleted) {
    await markBoardDeleted(cloudMeta.id);
    return null;
  }

  const dataSnap = await getDoc(boardDataDoc(uid, cloudMeta.id));
  if (!dataSnap.exists()) return null;

  const payload = dataSnap.data();
  const parsed = await decodeCloudScenePayload(payload, async () => {
    const chunkSnaps = await getDocs(boardDataChunksCol(uid, cloudMeta.id));
    const list = [];
    chunkSnaps.forEach((docSnap) => list.push(docSnap.data()));
    return list;
  });

  const elements = (parsed.elements || []).filter((el) => el && !el.isDeleted);
  const fileIds = extractReferencedFileIds(elements);
  const localFiles = await loadAllFilesMap();
  const downloadedFiles = {};

  for (const fileId of fileIds) {
    if (!localFiles[fileId]) {
      const fSnap = await getDoc(userFileDoc(uid, fileId));
      if (fSnap.exists()) {
        downloadedFiles[fileId] = fSnap.data();
      }
    }
  }

  if (Object.keys(downloadedFiles).length > 0) {
    await mergeFilesToStore(downloadedFiles);
  }

  const savedMeta = await saveBoardScene(
    cloudMeta.id,
    elements,
    parsed.appState || {},
    downloadedFiles,
    {
      name: cloudMeta.name,
      updatedAt: cloudMeta.updatedAt,
      canvasPattern: normalizeCanvasPattern(cloudMeta.canvasPattern),
    }
  );

  const index = await loadBoardsIndex();
  const idx = index.findIndex((b) => b.id === cloudMeta.id);
  if (idx >= 0) {
    index[idx] = {
      ...index[idx],
      createdAt: cloudMeta.createdAt || index[idx].createdAt,
      updatedAt: cloudMeta.updatedAt,
      canvasPattern: normalizeCanvasPattern(cloudMeta.canvasPattern),
      isPublic: Boolean(cloudMeta.isPublic),
      publicId: cloudMeta.isPublic ? cloudMeta.publicId || null : null,
      cloudSyncedAt: Date.now(),
    };
    await saveBoardsIndex(index);
    return index[idx];
  }
  return savedMeta;
}

export async function pushLibraryToCloud(uid, libraryItems, dbInstance = db) {
  if (!dbInstance || !uid) return;
  const raw = JSON.stringify(libraryItems || []);
  if (new TextEncoder().encode(raw).byteLength <= SAFE_CLOUD_FIELD_BYTES) {
    await setDoc(userLibraryDoc(uid, dbInstance), {
      updatedAt: Date.now(),
      libraryJson: raw,
      libraryGzip: "",
    });
    return;
  }
  const gz = await gzipTextToBase64(raw).catch(() => null);
  await setDoc(userLibraryDoc(uid, dbInstance), {
    updatedAt: Date.now(),
    libraryJson: gz ? "" : raw.slice(0, SAFE_CLOUD_FIELD_BYTES),
    libraryGzip: gz || "",
  });
}

async function deleteCollectionDocs(colRef) {
  const snaps = await getDocs(colRef);
  for (const docSnap of snaps.docs) {
    await deleteDoc(docSnap.ref);
  }
}

async function cleanupOldUserCloudData(uid, dbInstance = db) {
  if (!dbInstance || !uid) return;
  try {
    const dataSnaps = await getDocs(userBoardsDataCol(uid, dbInstance));
    for (const docSnap of dataSnaps.docs) {
      await deleteCollectionDocs(boardDataChunksCol(uid, docSnap.id, dbInstance)).catch(() => {});
    }
  } catch {
    // non-blocking
  }
  await Promise.all([
    deleteCollectionDocs(boardsMetaCol(uid, dbInstance)).catch(() => {}),
    deleteCollectionDocs(userBoardsDataCol(uid, dbInstance)).catch(() => {}),
    deleteCollectionDocs(userFilesCol(uid, dbInstance)).catch(() => {}),
    deleteDoc(userLibraryDoc(uid, dbInstance)).catch(() => {}),
  ]);
}

/**
 * Change the signed-in account's unique username if available (verified with current passcode).
 * Uses in-place updateEmail when permitted; falls back to an atomic secondary-app migration
 * when Firebase Email Enumeration Protection restricts updateEmail.
 */
export async function changeUsername(newUsername, passcode, activeBoardId = null) {
  if (!auth?.currentUser || !db) {
    throw new Error("Unlock your workspace first.");
  }
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    throw new Error("Connect to the internet to change your username.");
  }
  if (!passcode || passcode.length < 6) {
    throw new Error("Enter your current passcode (min 6 characters) to confirm.");
  }

  const user = auth.currentUser;
  const { displayName, authEmail: newAuthEmail } = normalizeUsername(newUsername);
  const currentEmail = (user.email || "").toLowerCase();
  const currentDisplay = getDisplayUsername(user);

  if (newAuthEmail === currentEmail && displayName === currentDisplay) {
    throw new Error("That is already your current username.");
  }

  try {
    await reauthenticateWithCredential(
      user,
      EmailAuthProvider.credential(user.email, passcode)
    );
  } catch (err) {
    const code = err?.code || "";
    if (
      code === "auth/invalid-credential" ||
      code === "auth/wrong-password" ||
      code === "auth/user-mismatch"
    ) {
      throw new Error("Incorrect passcode.");
    }
    throw new Error(mapAuthError(err));
  }

  // Case-only / punctuation display update on the same normalized slug
  if (newAuthEmail === currentEmail) {
    await updateProfile(user, { displayName });
    return user;
  }

  // Fast path: in-place email update (preserves same UID & public URLs directly)
  try {
    await updateEmail(user, newAuthEmail);
    await updateProfile(user, { displayName });
    return user;
  } catch (err) {
    const code = err?.code || "";
    if (code === "auth/email-already-in-use") {
      throw new Error("That username is already taken. Try a different username.");
    }
    if (
      code !== "auth/operation-not-allowed" &&
      code !== "auth/admin-restricted-operation"
    ) {
      throw new Error(mapAuthError(err));
    }
  }

  // Fallback path when Firebase Email Enumeration Protection restricts updateEmail:
  // Claim new username on an ephemeral in-memory Firebase app first (atomic uniqueness check).
  const oldUid = user.uid;
  const tempApp = initializeApp(firebaseConfig, `ud-rename-${Date.now()}`);
  const tempAuth = initializeAuth(tempApp, { persistence: inMemoryPersistence });
  const tempDb = getFirestore(tempApp);

  let newUid = null;
  let newUser = null;
  let migratedOld = false;

  try {
    let newCred;
    try {
      newCred = await createUserWithEmailAndPassword(tempAuth, newAuthEmail, passcode);
    } catch (err) {
      if (err?.code === "auth/email-already-in-use") {
        throw new Error("That username is already taken. Try a different username.");
      }
      throw new Error(mapAuthError(err));
    }

    newUser = newCred.user;
    newUid = newUser.uid;
    await updateProfile(newUser, { displayName });

    // Ensure local IndexedDB has every board/file/library from the old vault before migrating
    const { boards } = await syncWorkspace(oldUid, activeBoardId);
    const localLibrary = await loadLibraryItems();

    // Unpublish old public snapshots first so newUid can reclaim the exact same publicIds
    for (const meta of boards) {
      if (!meta.deleted && meta.isPublic && meta.publicId) {
        await unpublishPublicBoard(meta.publicId, db).catch(() => {});
      }
    }

    for (const meta of boards) {
      await pushBoardToCloud(newUid, meta, null, tempDb);
    }
    if (localLibrary.length > 0) {
      await pushLibraryToCloud(newUid, localLibrary, tempDb);
    }

    await cleanupOldUserCloudData(oldUid, db);
    migratedOld = true;
    await deleteUser(user);

    const signedIn = await signInWithEmailAndPassword(auth, newAuthEmail, passcode);
    return signedIn.user;
  } catch (err) {
    if (!migratedOld && newUser) {
      if (newUid) {
        await cleanupOldUserCloudData(newUid, tempDb).catch(() => {});
      }
      await deleteUser(newUser).catch(() => {});
    }
    throw err;
  } finally {
    await signOut(tempAuth).catch(() => {});
    await deleteApp(tempApp).catch(() => {});
  }
}

/**
 * Full bi-directional reconciliation between local IndexedDB and Cloud Firestore.
 */
export async function syncWorkspace(uid, activeBoardId) {
  if (!db || !uid) {
    throw new Error("Cloud sync unavailable.");
  }

  const metaSnaps = await getDocs(boardsMetaCol(uid));
  const cloudMetaMap = {};
  metaSnaps.forEach((docSnap) => {
    cloudMetaMap[docSnap.id] = docSnap.data();
  });

  const localIndex = await loadBoardsIndex();
  const localMap = new Map(localIndex.map((b) => [b.id, b]));
  const allIds = new Set([...Object.keys(cloudMetaMap), ...localMap.keys()]);

  let activeBoardUpdatedFromCloud = false;

  for (const id of allIds) {
    const localMeta = localMap.get(id);
    const cloudMeta = cloudMetaMap[id];

    if (cloudMeta && !localMeta) {
      if (!cloudMeta.deleted) {
        await pullBoardFromCloud(uid, cloudMeta);
        if (id === activeBoardId) activeBoardUpdatedFromCloud = true;
      }
      continue;
    }

    if (localMeta && !cloudMeta) {
      const hasOtherCloudBoards = Object.values(cloudMetaMap).some(
        (m) => m && !m.deleted
      );
      if (
        hasOtherCloudBoards &&
        !localMeta.deleted &&
        (localMeta.elementCount || 0) === 0 &&
        localMeta.name === "Main Canvas"
      ) {
        continue;
      }
      await pushBoardToCloud(uid, localMeta);
      continue;
    }

    if (localMeta && cloudMeta) {
      const localTs = localMeta.updatedAt || 0;
      const cloudTs = cloudMeta.updatedAt || 0;

      if (cloudTs > localTs + 500) {
        await pullBoardFromCloud(uid, cloudMeta);
        if (id === activeBoardId) activeBoardUpdatedFromCloud = true;
      } else if (localTs > cloudTs + 500) {
        await pushBoardToCloud(uid, localMeta);
      }
    }
  }

  // Merge custom shape library
  const libSnap = await getDoc(userLibraryDoc(uid));
  const localLib = await loadLibraryItems();
  if (libSnap.exists()) {
    try {
      const libData = libSnap.data();
      const rawLibJson = libData.libraryGzip
        ? await gunzipBase64ToText(libData.libraryGzip)
        : libData.libraryJson || "[]";
      const cloudLibData = JSON.parse(rawLibJson);
      const mergedMap = new Map();
      for (const item of cloudLibData) mergedMap.set(item.id, item);
      for (const item of localLib) mergedMap.set(item.id, item);
      const merged = Array.from(mergedMap.values());
      await saveLibraryItems(merged);
      if (merged.length > cloudLibData.length) {
        await pushLibraryToCloud(uid, merged);
      }
    } catch {
      // ignore malformed cloud library
    }
  } else if (localLib.length > 0) {
    await pushLibraryToCloud(uid, localLib);
  }

  const finalIndex = await loadBoardsIndex();
  return {
    boards: finalIndex,
    activeBoardUpdatedFromCloud,
  };
}

export function subscribeCloudBoardsMeta(uid, onUpdate, onError) {
  if (!db || !uid) return () => {};
  return onSnapshot(
    boardsMetaCol(uid),
    (snapshot) => {
      const map = {};
      snapshot.forEach((docSnap) => {
        map[docSnap.id] = docSnap.data();
      });
      onUpdate(map);
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}
