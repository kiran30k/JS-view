import * as XLSX from 'xlsx';
import OBSWebSocket from 'obs-websocket-js';
import { CURATED_OBS_BACKGROUNDS } from '../data/obsBackgrounds';
import { getObsSyncUrl } from './obsSyncConfig';
import type {
  Announcement,
  AppSettings,
  BackgroundItem,
  BibleBook,
  BibleTranslation,
  BibleVerificationReport,
  BibleVerse,
  CollectionStatus,
  MediaFile,
  ObsConfig,
  OutputId,
  OutputState,
  OutputStyle,
  Presentation,
  ServicePlan,
  SlideContent,
  Song,
  Songbook,
  SongStanza,
  SyncMode,
} from '../types/jsview';

const BIBLE_BOOKS_META: { number: number; en: string; te: string; testament: 'OT' | 'NT'; chapters: number }[] = [
  { number: 1, en: 'Genesis', te: 'ఆదికాండము', testament: 'OT', chapters: 50 },
  { number: 2, en: 'Exodus', te: 'నిర్గమకాండము', testament: 'OT', chapters: 40 },
  { number: 3, en: 'Leviticus', te: 'లేవీయకాండము', testament: 'OT', chapters: 27 },
  { number: 4, en: 'Numbers', te: 'సంఖ్యాకాండము', testament: 'OT', chapters: 36 },
  { number: 5, en: 'Deuteronomy', te: 'ద్వితీయోపదేశకాండము', testament: 'OT', chapters: 34 },
  { number: 6, en: 'Joshua', te: 'యెహోషువ', testament: 'OT', chapters: 24 },
  { number: 7, en: 'Judges', te: 'న్యాయాధిపతులు', testament: 'OT', chapters: 21 },
  { number: 8, en: 'Ruth', te: 'రూతు', testament: 'OT', chapters: 4 },
  { number: 9, en: '1 Samuel', te: '1 సమూయేలు', testament: 'OT', chapters: 31 },
  { number: 10, en: '2 Samuel', te: '2 సమూయేలు', testament: 'OT', chapters: 24 },
  { number: 11, en: '1 Kings', te: '1 రాజులు', testament: 'OT', chapters: 22 },
  { number: 12, en: '2 Kings', te: '2 రాజులు', testament: 'OT', chapters: 25 },
  { number: 13, en: '1 Chronicles', te: '1 దినవృత్తాంతములు', testament: 'OT', chapters: 29 },
  { number: 14, en: '2 Chronicles', te: '2 దినవృత్తాంతములు', testament: 'OT', chapters: 36 },
  { number: 15, en: 'Ezra', te: 'ఎజ్రా', testament: 'OT', chapters: 10 },
  { number: 16, en: 'Nehemiah', te: 'నెహెమ్యా', testament: 'OT', chapters: 13 },
  { number: 17, en: 'Esther', te: 'ఎస్తేరు', testament: 'OT', chapters: 10 },
  { number: 18, en: 'Job', te: 'యోబు', testament: 'OT', chapters: 42 },
  { number: 19, en: 'Psalms', te: 'కీర్తనలు', testament: 'OT', chapters: 150 },
  { number: 20, en: 'Proverbs', te: 'సామెతలు', testament: 'OT', chapters: 31 },
  { number: 21, en: 'Ecclesiastes', te: 'ప్రసంగి', testament: 'OT', chapters: 12 },
  { number: 22, en: 'Song of Solomon', te: 'పరమగీతము', testament: 'OT', chapters: 8 },
  { number: 23, en: 'Isaiah', te: 'యెషయా', testament: 'OT', chapters: 66 },
  { number: 24, en: 'Jeremiah', te: 'యిర్మీయా', testament: 'OT', chapters: 52 },
  { number: 25, en: 'Lamentations', te: 'విలాపవాక్యములు', testament: 'OT', chapters: 5 },
  { number: 26, en: 'Ezekiel', te: 'యెహెజ్కేలు', testament: 'OT', chapters: 48 },
  { number: 27, en: 'Daniel', te: 'దానియేలు', testament: 'OT', chapters: 12 },
  { number: 28, en: 'Hosea', te: 'హోషేయ', testament: 'OT', chapters: 14 },
  { number: 29, en: 'Joel', te: 'యోవేలు', testament: 'OT', chapters: 3 },
  { number: 30, en: 'Amos', te: 'ఆమోసు', testament: 'OT', chapters: 9 },
  { number: 31, en: 'Obadiah', te: 'ఓబద్యా', testament: 'OT', chapters: 1 },
  { number: 32, en: 'Jonah', te: 'యోనా', testament: 'OT', chapters: 4 },
  { number: 33, en: 'Micah', te: 'మీకా', testament: 'OT', chapters: 7 },
  { number: 34, en: 'Nahum', te: 'నహూము', testament: 'OT', chapters: 3 },
  { number: 35, en: 'Habakkuk', te: 'హబక్కూకు', testament: 'OT', chapters: 3 },
  { number: 36, en: 'Zephaniah', te: 'జెఫన్యా', testament: 'OT', chapters: 3 },
  { number: 37, en: 'Haggai', te: 'హగ్గయి', testament: 'OT', chapters: 2 },
  { number: 38, en: 'Zechariah', te: 'జెకర్యా', testament: 'OT', chapters: 14 },
  { number: 39, en: 'Malachi', te: 'మలాకీ', testament: 'OT', chapters: 4 },
  { number: 40, en: 'Matthew', te: 'మత్తయి', testament: 'NT', chapters: 28 },
  { number: 41, en: 'Mark', te: 'మార్కు', testament: 'NT', chapters: 16 },
  { number: 42, en: 'Luke', te: 'లూకా', testament: 'NT', chapters: 24 },
  { number: 43, en: 'John', te: 'యోహాను', testament: 'NT', chapters: 21 },
  { number: 44, en: 'Acts', te: 'అపొస్తలుల కార్యములు', testament: 'NT', chapters: 28 },
  { number: 45, en: 'Romans', te: 'రోమీయులకు', testament: 'NT', chapters: 16 },
  { number: 46, en: '1 Corinthians', te: '1 కొరింథీయులకు', testament: 'NT', chapters: 16 },
  { number: 47, en: '2 Corinthians', te: '2 కొరింథీయులకు', testament: 'NT', chapters: 13 },
  { number: 48, en: 'Galatians', te: 'గలతీయులకు', testament: 'NT', chapters: 6 },
  { number: 49, en: 'Ephesians', te: 'ఎఫెసీయులకు', testament: 'NT', chapters: 6 },
  { number: 50, en: 'Philippians', te: 'ఫిలిప్పీయులకు', testament: 'NT', chapters: 4 },
  { number: 51, en: 'Colossians', te: 'కొలొస్సయులకు', testament: 'NT', chapters: 4 },
  { number: 52, en: '1 Thessalonians', te: '1 థెస్సలొనీకయులకు', testament: 'NT', chapters: 5 },
  { number: 53, en: '2 Thessalonians', te: '2 థెస్సలొనీకయులకు', testament: 'NT', chapters: 3 },
  { number: 54, en: '1 Timothy', te: '1 తిమోతికి', testament: 'NT', chapters: 6 },
  { number: 55, en: '2 Timothy', te: '2 తిమోతికి', testament: 'NT', chapters: 4 },
  { number: 56, en: 'Titus', te: 'తీతుకు', testament: 'NT', chapters: 3 },
  { number: 57, en: 'Philemon', te: 'ఫిలేమోనుకు', testament: 'NT', chapters: 1 },
  { number: 58, en: 'Hebrews', te: 'హెబ్రీయులకు', testament: 'NT', chapters: 13 },
  { number: 59, en: 'James', te: 'యాకోబు', testament: 'NT', chapters: 5 },
  { number: 60, en: '1 Peter', te: '1 పేతురు', testament: 'NT', chapters: 5 },
  { number: 61, en: '2 Peter', te: '2 పేతురు', testament: 'NT', chapters: 3 },
  { number: 62, en: '1 John', te: '1 యోహాను', testament: 'NT', chapters: 5 },
  { number: 63, en: '2 John', te: '2 యోహాను', testament: 'NT', chapters: 1 },
  { number: 64, en: '3 John', te: '3 యోహాను', testament: 'NT', chapters: 1 },
  { number: 65, en: 'Jude', te: 'యూదా', testament: 'NT', chapters: 1 },
  { number: 66, en: 'Revelation', te: 'ప్రకటన గ్రంథము', testament: 'NT', chapters: 22 },
];

function lsGet<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(`jsview:${key}`);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function lsSet(key: string, val: unknown): void {
  localStorage.setItem(`jsview:${key}`, JSON.stringify(val));
}

// IndexedDB helper for persistent Media Library in Browser Mode
function openMediaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('jsview-media-db', 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('media')) {
        db.createObjectStore('media', { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

interface StoredMediaRecord extends MediaFile {
  blob?: Blob;
}

const mediaUrlCache = new Map<number, string>();

async function saveMediaBlob(record: StoredMediaRecord): Promise<void> {
  const db = await openMediaDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('media', 'readwrite');
    tx.objectStore('media').put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function listMediaFromIdb(): Promise<MediaFile[]> {
  const db = await openMediaDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('media', 'readonly');
    const req = tx.objectStore('media').getAll();
    req.onsuccess = () => {
      const rows = (req.result as StoredMediaRecord[]).map((r) => {
        let url = r.file_path;
        if (r.blob) {
          if (!mediaUrlCache.has(r.id)) {
            mediaUrlCache.set(r.id, URL.createObjectURL(r.blob));
          }
          url = mediaUrlCache.get(r.id)!;
        }
        return {
          id: r.id,
          name: r.name,
          file_path: url,
          media_type: r.media_type,
          extension: r.extension,
          folder: r.folder,
          size_bytes: r.size_bytes,
          created_at: r.created_at,
        };
      });
      resolve(rows.reverse());
    };
    req.onerror = () => reject(req.error);
  });
}

async function deleteMediaFromIdb(id: number): Promise<void> {
  const db = await openMediaDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('media', 'readwrite');
    tx.objectStore('media').delete(id);
    tx.oncomplete = () => {
      const cached = mediaUrlCache.get(id);
      if (cached) {
        URL.revokeObjectURL(cached);
        mediaUrlCache.delete(id);
      }
      resolve();
    };
    tx.onerror = () => reject(tx.error);
  });
}

function parseLyricsStanzasWeb(raw: string): SongStanza[] {
  const normalized = raw.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];
  const blocks = normalized.split(/\n{2,}/);
  let stanzaNum = 1;
  return blocks.map((block, idx) => {
    const lines = block.split('\n');
    const first = lines[0]?.trim() || '';
    let stanzaType: SongStanza['stanza_type'] = 'stanza';
    let label = `Stanza ${stanzaNum}`;
    let body = block.trim();
    if (/^(chorus|పల్లవి|pallavi|refrain)[:\s-]*/i.test(first)) {
      stanzaType = 'chorus';
      label = 'Chorus (పల్లవి)';
      body = lines.slice(1).join('\n').trim() || first;
    } else if (/^(bridge|బ్రిడ్జ్)[:\s-]*/i.test(first)) {
      stanzaType = 'bridge';
      label = 'Bridge';
      body = lines.slice(1).join('\n').trim() || first;
    } else {
      stanzaNum++;
    }
    return { stanza_type: stanzaType, stanza_number: stanzaType === 'stanza' ? stanzaNum - 1 : 0, label, lyrics: body, sort_order: idx };
  });
}

export function initWebFallbackIfNeeded(): void {
  if (typeof window === 'undefined' || window.jsview) return;

  const defaultStyle: OutputStyle = {
    fontFamily: 'Inter, Noto Sans Telugu, sans-serif',
    fontSize: 48,
    textColor: '#FFFFFF',
    accentColor: '#D4A853',
    backgroundColor: '#0A1020',
    backgroundType: 'gradient',
    backgroundValue: 'linear-gradient(135deg, #090D16 0%, #162447 50%, #1F122B 100%)',
    textAlign: 'center',
    verticalAlign: 'middle',
    lineSpacing: 1.4,
    showReference: true,
    textShadow: true,
    obsPosition: 'center',
    obsBoxBg: 'rgba(0,0,0,0)',
  };

  const savedSnapshot = lsGet<{ outputs?: Record<OutputId, OutputState>; syncMode?: SyncMode }>('outputSnapshot', {});
  let syncMode: SyncMode = savedSnapshot.syncMode || 'independent';
  const outputs: Record<OutputId, OutputState> = savedSnapshot.outputs || {
    projector1: {
      id: 'projector1',
      label: 'Projector 1',
      isLive: true,
      isBlack: false,
      isClear: false,
      isPaused: false,
      isFullscreen: false,
      monitorId: 'web-1',
      currentSlide: null,
      nextSlide: null,
      slideQueue: [],
      queueIndex: 0,
      style: { ...defaultStyle },
    },
    projector2: {
      id: 'projector2',
      label: 'Projector 2',
      isLive: false,
      isBlack: false,
      isClear: false,
      isPaused: false,
      isFullscreen: false,
      monitorId: null,
      currentSlide: null,
      nextSlide: null,
      slideQueue: [],
      queueIndex: 0,
      style: { ...defaultStyle },
    },
    obs: {
      id: 'obs',
      label: 'OBS View',
      isLive: true,
      isBlack: false,
      isClear: false,
      isPaused: false,
      isFullscreen: false,
      monitorId: null,
      currentSlide: null,
      nextSlide: null,
      slideQueue: [],
      queueIndex: 0,
      style: {
        ...defaultStyle,
        fontSize: 38,
        backgroundColor: 'transparent',
        backgroundType: 'transparent',
        backgroundValue: 'transparent',
        verticalAlign: 'bottom',
        obsPosition: 'lower-third',
        obsBoxBg: 'rgba(11, 15, 23, 0.78)',
      },
    },
  };

  const bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('jsview-outputs') : null;
  const outListeners = new Set<(d: { outputs: Record<OutputId, OutputState>; syncMode: SyncMode }) => void>();
  const singleListeners = new Set<(s: OutputState) => void>();

  if (bc) {
    bc.onmessage = (ev) => {
      const data = ev.data as { outputs: Record<OutputId, OutputState>; syncMode: SyncMode };
      if (!data?.outputs) return;
      Object.assign(outputs, data.outputs);
      syncMode = data.syncMode;
      outListeners.forEach((cb) => cb(data));
      singleListeners.forEach((cb) => {
        cb(data.outputs.projector1);
        cb(data.outputs.projector2);
        cb(data.outputs.obs);
      });
    };
  }

  const emitOut = () => {
    const snap = { outputs: structuredClone(outputs), syncMode };
    lsSet('outputSnapshot', snap);
    outListeners.forEach((cb) => cb(snap));
    bc?.postMessage(snap);
    if (window.location.protocol.startsWith('http')) {
      const room = lsGet<string>('obsRoom', '').replace(/[^a-zA-Z0-9_-]/g, '');
      const token = lsGet<string>('obsSyncToken', '');
      const syncUrl = getObsSyncUrl();
      if (room && token && syncUrl) {
        fetch(`${syncUrl}?room=${encodeURIComponent(room)}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ obs: snap.outputs.obs, updatedAt: Date.now() }),
          keepalive: true,
        })
          .then(async (res) => {
            if (!res.ok) {
              const data = await res.json().catch(() => ({}));
              window.dispatchEvent(
                new CustomEvent('jsview:sync-status', {
                  detail: { ok: false, status: res.status, error: data.error || `Sync failed (${res.status})` },
                })
              );
            } else {
              window.dispatchEvent(new CustomEvent('jsview:sync-status', { detail: { ok: true, status: 200 } }));
            }
          })
          .catch(() => {
            window.dispatchEvent(
              new CustomEvent('jsview:sync-status', {
                detail: { ok: false, status: 0, error: 'Cannot reach sync server' },
              })
            );
          });
      }
    }
  };

  const resolveTargets = (t: OutputId): OutputId[] => {
    if (syncMode === 'full_sync') return ['projector1', 'projector2', 'obs'];
    if (syncMode === 'projector_sync' && (t === 'projector1' || t === 'projector2')) return ['projector1', 'projector2'];
    return [t];
  };

  const bibleCache: Partial<Record<BibleTranslation, { chapters: string[][] }[]>> = {};
  async function loadBibleData(trans: BibleTranslation) {
    if (bibleCache[trans]) return bibleCache[trans]!;
    const file = trans === 'KJV' ? 'en_kjv.json' : 'te_ov.json';
    const slowTimer = window.setTimeout(() => {
      window.dispatchEvent(
        new CustomEvent('jsview:slow-connection', {
          detail: { active: true, message: `Slow connection detected — downloading ${trans} Bible dataset...` },
        })
      );
    }, 2500);
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}assets/bibles/${file}`);
      const text = (await res.text()).replace(/^\uFEFF/, '');
      bibleCache[trans] = JSON.parse(text);
      return bibleCache[trans]!;
    } finally {
      window.clearTimeout(slowTimer);
      window.dispatchEvent(new CustomEvent('jsview:slow-connection', { detail: { active: false } }));
    }
  }

  const defaultSongbooks: Songbook[] = [
    { id: 1, code: 'WORSHIP_TE', name: 'Telugu Worship Songs (తెలుగు ఆరాధన పాటలు)', language: 'te', expected_count: null, imported_count: 0, authorization_status: 'Partially Imported', source_notes: 'Church Telugu songbook', created_at: '' },
    { id: 2, code: 'WORSHIP_EN', name: 'English Worship Songs', language: 'en', expected_count: null, imported_count: 0, authorization_status: 'Partially Imported', source_notes: 'Church English songbook', created_at: '' },
    { id: 3, code: 'YOUTH_SONGS', name: 'Youth Worship Songs', language: 'te', expected_count: null, imported_count: 0, authorization_status: 'Partially Imported', source_notes: 'Youth fellowship songs', created_at: '' },
    { id: 4, code: 'CHOIR_SPECIAL', name: 'Choir & Special Songs', language: 'en', expected_count: null, imported_count: 0, authorization_status: 'Partially Imported', source_notes: 'Special programme & choir songs', created_at: '' },
  ];

  const defaultBackgrounds: BackgroundItem[] = CURATED_OBS_BACKGROUNDS;

  const obsCfg: ObsConfig = lsGet<ObsConfig>('obsConfig', {
    host: '127.0.0.1',
    port: 4455,
    password: '',
    overlayPort: 3948,
    autoConnect: false,
    connected: false,
    currentScene: '',
    scenes: [],
  });

  const obsClient = new OBSWebSocket();
  const obsListeners = new Set<(cfg: ObsConfig) => void>();
  const emitObs = () => {
    const snap = { ...obsCfg };
    obsListeners.forEach((cb) => cb(snap));
  };

  obsClient.on('ConnectionClosed', () => {
    obsCfg.connected = false;
    emitObs();
  });

  obsClient.on('CurrentProgramSceneChanged', (data) => {
    obsCfg.currentScene = data.sceneName;
    emitObs();
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (window as any).jsview = {
    getOutputState: async () => ({ outputs, syncMode }),
    getDisplays: async () => [
      { id: 'web-1', label: 'Browser Window / Popout', isPrimary: true, bounds: { x: 0, y: 0, width: window.innerWidth, height: window.innerHeight }, scaleFactor: 1, connected: true },
    ],
    identifyDisplays: async () => ({ ok: false, count: 0 }),
    sendTestPattern: async (id: 'projector1' | 'projector2') => {
      outputs[id].currentSlide = {
        id: `test-pattern-${id}`,
        sourceType: 'custom',
        title: `${outputs[id].label} — Test Pattern`,
        body: `Display Alignment & Contrast Check\n${outputs[id].label} Active • JS VIEW`,
        reference: 'TEST PATTERN',
        language: 'en',
      };
      outputs[id].nextSlide = null;
      outputs[id].isClear = false;
      outputs[id].isBlack = false;
      emitOut();
      return { ok: true };
    },
    getDisplayNotice: async () => null,
    onDisplayNotice: () => () => {},
    assignMonitor: async () => ({ outputs, syncMode }),
    openProjector: async (id: 'projector1' | 'projector2') => {
      outputs[id].isLive = true;
      emitOut();
      const num = id === 'projector1' ? '1' : '2';
      window.open(`${window.location.origin}${window.location.pathname}#/projector/${num}`, `jsview-${id}`, 'width=1280,height=720');
      return { ok: true };
    },
    closeProjector: async (id: 'projector1' | 'projector2') => {
      outputs[id].isLive = false;
      emitOut();
    },
    toggleFullscreen: async () => {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen?.().catch(() => {});
      } else {
        document.exitFullscreen?.().catch(() => {});
      }
    },
    setSyncMode: async (m: SyncMode) => {
      syncMode = m;
      emitOut();
      return { outputs, syncMode };
    },
    sendSlide: async (target: OutputId, slide: SlideContent, queue?: SlideContent[], index?: number) => {
      for (const id of resolveTargets(target)) {
        if (outputs[id].isPaused) continue;
        outputs[id].currentSlide = slide;
        outputs[id].isClear = false;
        outputs[id].isBlack = false;
        outputs[id].slideQueue = queue || [slide];
        outputs[id].queueIndex = index ?? 0;
        outputs[id].nextSlide = outputs[id].slideQueue[(index ?? 0) + 1] || null;
      }
      emitOut();
      return { outputs, syncMode };
    },
    stepSlide: async (target: OutputId, delta: 1 | -1) => {
      for (const id of resolveTargets(target)) {
        const q = outputs[id].slideQueue;
        if (!q.length) continue;
        const nextIdx = Math.max(0, Math.min(q.length - 1, outputs[id].queueIndex + delta));
        outputs[id].queueIndex = nextIdx;
        outputs[id].currentSlide = q[nextIdx];
        outputs[id].nextSlide = q[nextIdx + 1] || null;
        outputs[id].isClear = false;
        outputs[id].isBlack = false;
      }
      emitOut();
      return { outputs, syncMode };
    },
    controlOutput: async (target: OutputId, ctrl: 'black' | 'clear' | 'pause' | 'live', val?: boolean) => {
      for (const id of resolveTargets(target)) {
        const o = outputs[id];
        if (ctrl === 'black') {
          o.isBlack = val ?? !o.isBlack;
          if (o.isBlack) o.isClear = false;
        }
        if (ctrl === 'clear') {
          o.isClear = val ?? !o.isClear;
          if (o.isClear) o.isBlack = false;
        }
        if (ctrl === 'pause') o.isPaused = val ?? !o.isPaused;
        if (ctrl === 'live') o.isLive = val ?? !o.isLive;
      }
      emitOut();
      return { outputs, syncMode };
    },
    updateOutputStyle: async (id: OutputId, style: Partial<OutputStyle>) => {
      outputs[id].style = { ...outputs[id].style, ...style };
      emitOut();
      return { outputs, syncMode };
    },
    onOutputsUpdate: (cb: (d: { outputs: Record<OutputId, OutputState>; syncMode: SyncMode }) => void) => {
      outListeners.add(cb);
      return () => outListeners.delete(cb);
    },
    onSingleOutputUpdate: (cb: (s: OutputState) => void) => {
      singleListeners.add(cb);
      return () => singleListeners.delete(cb);
    },

    getSongbooks: async () => {
      const songs = lsGet<Song[]>('songs', []);
      return defaultSongbooks.map((sb) => {
        const inBook = songs.filter((s) => s.songbook_id === sb.id);
        const status: CollectionStatus = inBook.length > 0 ? 'Partially Imported' : 'Awaiting Authorization';
        return { ...sb, imported_count: inBook.length, authorization_status: status };
      });
    },
    listSongs: async (f: { songbookId?: number; language?: string; query?: string; onlyFavs?: boolean }) => {
      let list = lsGet<Song[]>('songs', []);
      if (f.songbookId) list = list.filter((s) => s.songbook_id === f.songbookId);
      if (f.language && f.language !== 'all') list = list.filter((s) => s.language === f.language);
      if (f.onlyFavs) list = list.filter((s) => s.is_favourite === 1);
      if (f.query?.trim()) {
        const q = f.query.toLowerCase();
        list = list.filter((s) => s.song_number.toLowerCase().includes(q) || s.title.toLowerCase().includes(q) || s.full_lyrics.toLowerCase().includes(q));
      }
      return list;
    },
    getSong: async (id: number) => lsGet<Song[]>('songs', []).find((s) => s.id === id) || null,
    saveSong: async (song: Song) => {
      const list = lsGet<Song[]>('songs', []);
      const id = song.id && song.id > 0 ? song.id : Date.now();
      const full_lyrics = (song.stanzas || []).map((st) => `${st.label}\n${st.lyrics}`).join('\n\n');
      const sbName = defaultSongbooks.find((b) => b.id === song.songbook_id)?.name || '';
      const saved: Song = { ...song, id, full_lyrics, songbook_name: sbName };
      const idx = list.findIndex((s) => s.id === id);
      if (idx >= 0) list[idx] = saved;
      else list.push(saved);
      lsSet('songs', list);
      return { id };
    },
    deleteSong: async (id: number) => {
      lsSet('songs', lsGet<Song[]>('songs', []).filter((s) => s.id !== id));
      return { ok: true };
    },
    toggleSongFav: async (id: number) => {
      const list = lsGet<Song[]>('songs', []).map((s) => (s.id === id ? { ...s, is_favourite: s.is_favourite ? 0 : 1 } : s));
      lsSet('songs', list);
      return { ok: true };
    },
    importSongFile: async (file: File | string, songbookId: number, sourceName: string) => {
      if (typeof file === 'string') {
        return { imported: 0, skipped: 0, flaggedForOcr: 0, errors: ['Use file picker to import in browser mode'] };
      }
      const ext = file.name.split('.').pop()?.toLowerCase() || '';
      const book = defaultSongbooks.find((b) => b.id === songbookId);
      const existing = lsGet<Song[]>('songs', []);
      let rows: { song_number: string; title: string; lyrics: string }[] = [];

      if (ext === 'json') {
        const raw = JSON.parse(await file.text());
        const arr = Array.isArray(raw) ? raw : raw.songs || [];
        rows = arr.map((item: Record<string, unknown>) => ({
          song_number: String(item.song_number ?? item.number ?? item.no ?? '').trim(),
          title: String(item.title ?? item.name ?? '').trim(),
          lyrics: String(item.lyrics ?? item.full_lyrics ?? item.text ?? '').trim(),
        }));
      } else if (ext === 'csv' || ext === 'xlsx' || ext === 'xls') {
        const buf = await file.arrayBuffer();
        const wb = XLSX.read(buf);
        const sheet = wb.Sheets[wb.SheetNames[0]];
        const recs = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);
        rows = recs.map((r) => ({
          song_number: String(r.song_number ?? r.number ?? r.no ?? r.SongNumber ?? '').trim(),
          title: String(r.title ?? r.Title ?? r.name ?? '').trim(),
          lyrics: String(r.lyrics ?? r.Lyrics ?? r.full_lyrics ?? '').trim(),
        }));
      } else if (ext === 'txt') {
        const text = await file.text();
        const chunks = text.split(/(?=^(?:#|Song\s+|పాట\s*)?\d{1,4}[.:\s-]+)/m).map((c) => c.trim()).filter(Boolean);
        rows = chunks.map((chunk) => {
          const lines = chunk.split('\n');
          const m = lines[0].trim().match(/^(?:#|Song\s+|పాట\s*)?(\d{1,4})[.:\s-]+(.*)$/i);
          return {
            song_number: m ? m[1] : '',
            title: m ? m[2].trim() : lines[0].trim(),
            lyrics: lines.slice(1).join('\n').trim(),
          };
        });
      } else {
        return { imported: 0, skipped: 0, flaggedForOcr: 0, errors: ['PDF/OCR import requires the Windows desktop app; CSV/XLSX/JSON/TXT work in browser.'] };
      }

      let imported = 0;
      let skipped = 0;
      for (const r of rows) {
        if (!r.title && !r.lyrics) {
          skipped++;
          continue;
        }
        const id = Date.now() + imported;
        existing.push({
          id,
          songbook_id: songbookId,
          songbook_name: book?.name,
          song_number: r.song_number || 'UNNUMBERED',
          title: r.title || 'Untitled (Verify)',
          language: book?.language || 'te',
          full_lyrics: r.lyrics,
          source_info: sourceName || file.name,
          verification_status: 'Awaiting Verification',
          needs_ocr_review: 0,
          stanzas: parseLyricsStanzasWeb(r.lyrics),
        });
        imported++;
      }
      lsSet('songs', existing);
      return { imported, skipped, flaggedForOcr: 0, errors: [] };
    },
    getCompletenessReport: async () => {
      const songs = lsGet<Song[]>('songs', []);
      return defaultSongbooks.map((sb) => {
        const inBook = songs.filter((s) => s.songbook_id === sb.id);
        const seen = new Set<string>();
        const dups = new Set<string>();
        for (const s of inBook) {
          if (seen.has(s.song_number)) dups.add(s.song_number);
          seen.add(s.song_number);
        }
        return {
          songbook_id: sb.id,
          songbook_name: sb.name,
          language: sb.language,
          expected_count: sb.expected_count,
          found_in_source: inBook.length,
          imported_count: inBook.length,
          missing_numbers: [],
          duplicate_numbers: Array.from(dups),
          missing_titles: inBook.filter((s) => !s.title || s.title.includes('Untitled')).length,
          incomplete_lyrics: inBook.filter((s) => !s.full_lyrics || s.full_lyrics.length < 15).length,
          ocr_awaiting_review: inBook.filter((s) => s.needs_ocr_review === 1).length,
          authorization_status: (inBook.length > 0 ? 'Partially Imported' : 'Awaiting Authorization') as CollectionStatus,
        };
      });
    },
    updateSongbookStatus: async () => ({ ok: true }),

    getBibleBooks: async (trans: BibleTranslation): Promise<BibleBook[]> =>
      BIBLE_BOOKS_META.map((b) => ({
        id: b.number,
        translation: trans,
        book_number: b.number,
        name: trans === 'KJV' ? b.en : b.te,
        testament: b.testament,
        chapters_count: b.chapters,
      })),
    getBibleChapter: async (trans: BibleTranslation, bookNum: number, chapter: number): Promise<BibleVerse[]> => {
      const data = await loadBibleData(trans);
      const book = data[bookNum - 1];
      const meta = BIBLE_BOOKS_META[bookNum - 1];
      const favIds = new Set(lsGet<number[]>('favVersesIds', []));
      const verses = book?.chapters?.[chapter - 1] || [];
      return verses.map((text, idx) => {
        const id = bookNum * 100000 + chapter * 1000 + idx + 1;
        return {
          id,
          translation: trans,
          book_number: bookNum,
          book_name: trans === 'KJV' ? meta.en : meta.te,
          chapter,
          verse: idx + 1,
          text,
          is_favourite: favIds.has(id) ? 1 : 0,
        };
      });
    },
    searchBible: async (trans: BibleTranslation, query: string): Promise<BibleVerse[]> => {
      const data = await loadBibleData(trans);
      const q = query.trim();
      if (!q || data.length === 0) return [];
      const favIds = new Set(lsGet<number[]>('favVersesIds', []));

      // Reference pattern e.g. "Matthew 17:8" or "John 3"
      const refMatch = q.match(/^(\d?\s*[A-Za-z\u0C00-\u0C7F]+)\s+(\d+)(?::(\d+))?$/i);
      if (refMatch) {
        const bookQ = refMatch[1].trim().toLowerCase();
        const ch = parseInt(refMatch[2], 10);
        const vs = refMatch[3] ? parseInt(refMatch[3], 10) : null;
        const meta = BIBLE_BOOKS_META.find(
          (b) => b.en.toLowerCase().includes(bookQ) || b.te.toLowerCase().includes(bookQ)
        );
        if (meta) {
          const verses = data[meta.number - 1]?.chapters?.[ch - 1] || [];
          const mapped = verses.map((text, idx) => {
            const id = meta.number * 100000 + ch * 1000 + idx + 1;
            return {
              id,
              translation: trans,
              book_number: meta.number,
              book_name: trans === 'KJV' ? meta.en : meta.te,
              chapter: ch,
              verse: idx + 1,
              text,
              is_favourite: favIds.has(id) ? 1 : 0,
            };
          });
          return vs !== null ? mapped.filter((m) => m.verse === vs) : mapped;
        }
      }

      const lower = q.toLowerCase();
      const results: BibleVerse[] = [];
      for (let b = 0; b < data.length && results.length < 80; b++) {
        const meta = BIBLE_BOOKS_META[b];
        const chapters = data[b]?.chapters || [];
        for (let c = 0; c < chapters.length && results.length < 80; c++) {
          const verses = chapters[c] || [];
          for (let v = 0; v < verses.length && results.length < 80; v++) {
            if (verses[v].toLowerCase().includes(lower)) {
              const id = (b + 1) * 100000 + (c + 1) * 1000 + v + 1;
              results.push({
                id,
                translation: trans,
                book_number: b + 1,
                book_name: trans === 'KJV' ? meta.en : meta.te,
                chapter: c + 1,
                verse: v + 1,
                text: verses[v],
                is_favourite: favIds.has(id) ? 1 : 0,
              });
            }
          }
        }
      }
      return results;
    },
    importBibleJson: async (fileOrPath: File | string, translation: BibleTranslation) => {
      if (typeof fileOrPath === 'string') return { imported: 0 };
      const text = (await fileOrPath.text()).replace(/^\uFEFF/, '');
      let parsed: { chapters: string[][] }[] = [];
      if (fileOrPath.name.toLowerCase().endsWith('.json')) {
        const raw = JSON.parse(text);
        if (Array.isArray(raw) && raw[0]?.chapters) {
          parsed = raw;
        } else {
          // Flat array [{ book_number, chapter, verse, text }]
          const list = Array.isArray(raw) ? raw : raw.verses || [];
          parsed = BIBLE_BOOKS_META.map(() => ({ chapters: [] }));
          for (const item of list) {
            const bIdx = Number(item.book_number || item.book || 1) - 1;
            const cIdx = Number(item.chapter || 1) - 1;
            const vIdx = Number(item.verse || 1) - 1;
            if (!parsed[bIdx]) continue;
            if (!parsed[bIdx].chapters[cIdx]) parsed[bIdx].chapters[cIdx] = [];
            parsed[bIdx].chapters[cIdx][vIdx] = String(item.text || '');
          }
        }
      } else {
        // CSV import via XLSX
        const buf = await fileOrPath.arrayBuffer();
        const wb = XLSX.read(buf);
        const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[wb.SheetNames[0]]);
        parsed = BIBLE_BOOKS_META.map(() => ({ chapters: [] }));
        for (const r of rows) {
          const bIdx = Number(r.book_number ?? r.book ?? 1) - 1;
          const cIdx = Number(r.chapter ?? 1) - 1;
          const vIdx = Number(r.verse ?? 1) - 1;
          if (!parsed[bIdx]) continue;
          if (!parsed[bIdx].chapters[cIdx]) parsed[bIdx].chapters[cIdx] = [];
          parsed[bIdx].chapters[cIdx][vIdx] = String(r.text ?? '');
        }
      }
      const imported = parsed.reduce((acc, b) => acc + (b.chapters?.reduce((a, c) => a + (c?.length || 0), 0) || 0), 0);
      return { imported };
    },
    getBibleStats: async () => [
      { translation: 'KJV', versesCount: 31102 },
      { translation: 'TE_OV', versesCount: 31102 },
    ],
    getBibleVerificationReport: async (): Promise<BibleVerificationReport[]> => [
      {
        translation: 'KJV',
        translationName: 'English Bible — King James Version (KJV)',
        source: 'Public Domain KJV Dataset (en_kjv.json)',
        authorizationStatus: 'Authorized',
        booksImported: 66,
        chaptersImported: 1189,
        versesImported: 31102,
        missingBooks: 0,
        verificationStatus: 'Verified',
      },
      {
        translation: 'TE_OV',
        translationName: 'Telugu Bible — Old Version (O.V.)',
        source: 'Open-Source Unicode Telugu O.V. Dataset (te_ov.json)',
        authorizationStatus: 'Authorized',
        booksImported: 66,
        chaptersImported: 1189,
        versesImported: 31102,
        missingBooks: 0,
        verificationStatus: 'Verified',
      },
    ],
    toggleBibleFav: async (id: number, verseObj?: BibleVerse) => {
      const favIds = new Set(lsGet<number[]>('favVersesIds', []));
      const favVerses = lsGet<BibleVerse[]>('favVersesList', []);
      if (favIds.has(id)) {
        favIds.delete(id);
        lsSet('favVersesList', favVerses.filter((v) => v.id !== id));
      } else {
        favIds.add(id);
        if (verseObj) lsSet('favVersesList', [verseObj, ...favVerses.filter((v) => v.id !== id)].slice(0, 30));
      }
      lsSet('favVersesIds', Array.from(favIds));
      return { ok: true };
    },

    listPresentations: async () => lsGet<Presentation[]>('presentations', []),
    getPresentation: async (id: number) => lsGet<Presentation[]>('presentations', []).find((p) => p.id === id) || null,
    savePresentation: async (p: Presentation) => {
      const list = lsGet<Presentation[]>('presentations', []);
      const id = p.id && p.id > 0 ? p.id : Date.now();
      const saved = { ...p, id, updated_at: new Date().toISOString() };
      const idx = list.findIndex((x) => x.id === id);
      if (idx >= 0) list[idx] = saved;
      else list.unshift(saved);
      lsSet('presentations', list);
      return { id };
    },
    deletePresentation: async (id: number) => {
      lsSet('presentations', lsGet<Presentation[]>('presentations', []).filter((p) => p.id !== id));
      return { ok: true };
    },

    listMedia: async (folder?: string, query?: string) => {
      let rows = await listMediaFromIdb();
      if (folder && folder !== 'All') rows = rows.filter((m) => m.folder === folder);
      if (query?.trim()) {
        const q = query.trim().toLowerCase();
        rows = rows.filter((m) => m.name.toLowerCase().includes(q));
      }
      return rows;
    },
    importMediaFiles: async (files: File[] | string[], folder: string) => {
      let added = 0;
      for (const f of files) {
        if (typeof f === 'string') continue;
        const ext = '.' + (f.name.split('.').pop()?.toLowerCase() || '');
        const mediaType: MediaFile['media_type'] = ['.mp4', '.webm', '.mov'].includes(ext)
          ? 'video'
          : ['.mp3', '.wav', '.aac', '.ogg'].includes(ext)
          ? 'audio'
          : 'image';
        const id = Date.now() + added;
        await saveMediaBlob({
          id,
          name: f.name,
          file_path: '',
          media_type: mediaType,
          extension: ext,
          folder: folder || 'General',
          size_bytes: f.size,
          created_at: new Date().toISOString(),
          blob: f,
        });
        added++;
      }
      return { added };
    },
    deleteMediaRecord: async (id: number) => {
      await deleteMediaFromIdb(id);
      return { ok: true };
    },

    listAnnouncements: async () => lsGet<Announcement[]>('announcements', []),
    saveAnnouncement: async (a: Announcement) => {
      const list = lsGet<Announcement[]>('announcements', []);
      const id = a.id && a.id > 0 ? a.id : Date.now();
      const idx = list.findIndex((x) => x.id === id);
      const saved = { ...a, id };
      if (idx >= 0) list[idx] = saved;
      else list.unshift(saved);
      lsSet('announcements', list);
      return { id };
    },
    deleteAnnouncement: async (id: number) => {
      lsSet('announcements', lsGet<Announcement[]>('announcements', []).filter((a) => a.id !== id));
      return { ok: true };
    },

    listBackgrounds: async () => [...lsGet<BackgroundItem[]>('customBackgrounds', []), ...defaultBackgrounds],
    addBackground: async (bg: { name: string; category: BackgroundItem['category']; value: string }) => {
      const custom = lsGet<BackgroundItem[]>('customBackgrounds', []);
      const id = Date.now();
      custom.unshift({ id, name: bg.name, category: bg.category, value: bg.value, is_builtin: 0 });
      lsSet('customBackgrounds', custom);
      return { id };
    },
    deleteBackground: async (id: number) => {
      lsSet('customBackgrounds', lsGet<BackgroundItem[]>('customBackgrounds', []).filter((b) => b.id !== id));
      return { ok: true };
    },

    listServicePlans: async () => lsGet<ServicePlan[]>('plans', []),
    saveServicePlan: async (p: ServicePlan) => {
      const list = lsGet<ServicePlan[]>('plans', []);
      const id = p.id && p.id > 0 ? p.id : Date.now();
      const saved = { ...p, id, updated_at: new Date().toISOString() };
      const idx = list.findIndex((x) => x.id === id);
      if (idx >= 0) list[idx] = saved;
      else list.unshift(saved);
      lsSet('plans', list);
      return { id };
    },
    deleteServicePlan: async (id: number) => {
      lsSet('plans', lsGet<ServicePlan[]>('plans', []).filter((p) => p.id !== id));
      return { ok: true };
    },

    getObsConfig: async () => obsCfg,
    saveObsConfig: async (cfg: Partial<ObsConfig>) => {
      Object.assign(obsCfg, cfg);
      lsSet('obsConfig', obsCfg);
      emitObs();
      return obsCfg;
    },
    connectObs: async () => {
      try {
        const url = `ws://${obsCfg.host}:${obsCfg.port}`;
        await obsClient.connect(url, obsCfg.password || undefined);
        obsCfg.connected = true;
        obsCfg.lastError = undefined;
        const res = await obsClient.call('GetSceneList');
        obsCfg.scenes = (res.scenes as { sceneName: string }[]).map((s) => s.sceneName).reverse();
        obsCfg.currentScene = res.currentProgramSceneName || '';
        emitObs();
        return { ok: true };
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Failed to connect to OBS WebSocket';
        obsCfg.connected = false;
        obsCfg.lastError = `${msg}. Ensure OBS Studio → Tools → WebSocket Server Settings is enabled on ${obsCfg.host}:${obsCfg.port} (use Chrome/Edge for ws://127.0.0.1).`;
        emitObs();
        return { ok: false, error: obsCfg.lastError };
      }
    },
    disconnectObs: async () => {
      try {
        await obsClient.disconnect();
      } catch {
        // ignore
      }
      obsCfg.connected = false;
      emitObs();
    },
    refreshObsScenes: async () => {
      if (!obsCfg.connected) return [];
      const res = await obsClient.call('GetSceneList');
      obsCfg.scenes = (res.scenes as { sceneName: string }[]).map((s) => s.sceneName).reverse();
      obsCfg.currentScene = res.currentProgramSceneName || '';
      emitObs();
      return obsCfg.scenes;
    },
    setObsScene: async (sceneName: string) => {
      if (!obsCfg.connected) return;
      await obsClient.call('SetCurrentProgramScene', { sceneName });
      obsCfg.currentScene = sceneName;
      emitObs();
    },
    getObsSceneItems: async (sceneName: string) => {
      if (!obsCfg.connected) return [];
      const res = await obsClient.call('GetSceneItemList', { sceneName });
      return (res.sceneItems as unknown as { sceneItemId: number; sourceName: string; sceneItemEnabled: boolean }[]) || [];
    },
    toggleObsSceneItem: async (sceneName: string, sceneItemId: number, enabled: boolean) => {
      if (!obsCfg.connected) return;
      await obsClient.call('SetSceneItemEnabled', { sceneName, sceneItemId, sceneItemEnabled: enabled });
    },
    restartOverlayServer: async (port: number) => {
      obsCfg.overlayPort = port;
      lsSet('obsConfig', obsCfg);
      emitObs();
      return { port };
    },
    onObsUpdate: (cb: (cfg: unknown) => void) => {
      obsListeners.add(cb as (c: ObsConfig) => void);
      return () => obsListeners.delete(cb as (c: ObsConfig) => void);
    },

    getSettings: async (): Promise<AppSettings> =>
      lsGet<AppSettings>('settings', {
        language: 'en',
        theme: 'dark',
        autoSave: true,
        defaultSyncMode: 'independent',
        teluguFont: 'Noto Sans Telugu',
        englishFont: 'Inter',
        shortcuts: { nextSlide: 'Space', prevSlide: 'ArrowLeft', blackScreen: 'b', exitFullscreen: 'Escape', search: 'Control+f', save: 'Control+s' },
      }),
    saveSettings: async (s: AppSettings) => {
      lsSet('settings', s);
      if (s?.animations) {
        outputs.projector1.animations = s.animations;
        outputs.projector2.animations = s.animations;
        outputs.obs.animations = s.animations;
        emitOut();
      }
      return { ok: true };
    },
    addRecentHistory: async (entry: { item_type: string; item_id: string; title: string; subtitle?: string }) => {
      const list = lsGet<{ id: number; item_type: string; item_id: string; title: string; subtitle: string }[]>('recentHistory', []);
      list.unshift({ id: Date.now(), item_type: entry.item_type, item_id: entry.item_id, title: entry.title, subtitle: entry.subtitle || '' });
      lsSet('recentHistory', list.slice(0, 25));
      return { ok: true };
    },
    listRecentHistory: async () => lsGet('recentHistory', []),
    listFavourites: async () => ({
      songs: lsGet<Song[]>('songs', []).filter((s) => s.is_favourite === 1),
      verses: lsGet<BibleVerse[]>('favVersesList', []),
    }),
    exportBackup: async () => {
      const payload = {
        app: 'JS VIEW',
        exportedAt: new Date().toISOString(),
        songs: lsGet('songs', []),
        presentations: lsGet('presentations', []),
        announcements: lsGet('announcements', []),
        plans: lsGet('plans', []),
        favVersesIds: lsGet('favVersesIds', []),
        favVersesList: lsGet('favVersesList', []),
        settings: lsGet('settings', {}),
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `jsview-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      return { ok: true, path: a.download, sizeBytes: blob.size };
    },
    restoreBackup: async (file: File | string) => {
      if (typeof file === 'string') return { ok: false, error: 'Select a JSON backup file' };
      if (file.name.toLowerCase().endsWith('.zip')) {
        return {
          ok: false,
          error: 'ZIP database backups can only be restored in the Desktop app. In web mode, select a .json backup.',
        };
      }
      try {
        const data = JSON.parse(await file.text());
        if (data.songs) lsSet('songs', data.songs);
        if (data.presentations) lsSet('presentations', data.presentations);
        if (data.announcements) lsSet('announcements', data.announcements);
        if (data.plans) lsSet('plans', data.plans);
        if (data.favVersesIds) lsSet('favVersesIds', data.favVersesIds);
        if (data.favVersesList) lsSet('favVersesList', data.favVersesList);
        if (data.settings) lsSet('settings', data.settings);
        return { ok: true };
      } catch (err: unknown) {
        return { ok: false, error: err instanceof Error ? err.message : 'Invalid backup file' };
      }
    },
    openFileDialog: async () => [],
    saveFileDialog: async () => null,
    listAutoBackups: async () => [],
    openBackupsFolder: async () => '',
    logRendererError: () => {},
    exportDiagnostics: async () => ({ ok: false, error: 'Diagnostics export is available in the Desktop app only.' }),
    onPersistNotice: () => () => {},
    getLastSession: async () => {
      try {
        const raw = localStorage.getItem('jsview:last_session');
        return raw ? JSON.parse(raw) : null;
      } catch {
        return null;
      }
    },
    saveSession: async (snapshot: unknown) => {
      try {
        localStorage.setItem('jsview:last_session', JSON.stringify(snapshot));
      } catch {
        // ignore
      }
      return { ok: true };
    },
    clearSession: async () => {
      try {
        localStorage.removeItem('jsview:last_session');
      } catch {
        // ignore
      }
      return { ok: true };
    },
    restoreSessionOutput: async (outputId: OutputId, slide: SlideContent | null, queue: SlideContent[], index: number) => {
      outputs[outputId].currentSlide = slide;
      outputs[outputId].slideQueue = Array.isArray(queue) ? queue : [];
      outputs[outputId].queueIndex = index ?? 0;
      outputs[outputId].nextSlide = outputs[outputId].slideQueue[outputs[outputId].queueIndex + 1] || null;
      outputs[outputId].isClear = false;
      outputs[outputId].isBlack = false;
      emitOut();
      return { outputs, syncMode };
    },
  };
}
