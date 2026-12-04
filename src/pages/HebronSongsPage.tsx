import React, { useEffect, useRef, useState } from 'react';
import {
  Music,
  Search,
  Plus,
  Upload,
  FileBarChart,
  Star,
  Edit3,
  Trash2,
  Send,
  AlertCircle,
  CheckCircle2,
  ArrowUp,
  ArrowDown,
  Save,
  ShieldCheck,
  Repeat,
} from 'lucide-react';
import type {
  CollectionStatus,
  OutputId,
  SlideContent,
  Song,
  Songbook,
  SongCompletenessReport,
  SongStanza,
} from '../types/jsview';
import { useUi } from '../components/ToastContext';
import { ListItemsSkeleton } from '../components/Skeleton';
import { isWebRuntime } from '../utils/obsSyncConfig';

interface HebronSongsPageProps {
  selectedOutput: OutputId;
  onSendQueue: (slides: SlideContent[], index: number) => void;
}

type TabMode = 'library' | 'editor' | 'import' | 'report';

export const HebronSongsPage: React.FC<HebronSongsPageProps> = ({ selectedOutput, onSendQueue }) => {
  const { notify, confirmAction } = useUi();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [tab, setTab] = useState<TabMode>('library');
  const [songbooks, setSongbooks] = useState<Songbook[]>([]);
  const [selectedBookId, setSelectedBookId] = useState<number | undefined>(undefined);
  const [langFilter, setLangFilter] = useState<string>('all');
  const [onlyFavs, setOnlyFavs] = useState(false);
  const [query, setQuery] = useState('');
  const [songs, setSongs] = useState<Song[]>([]);
  const [loadingSongs, setLoadingSongs] = useState(true);
  const initialStaggerDoneRef = useRef(false);
  const songsCount = songs.length;
  const shouldStaggerSongs = !initialStaggerDoneRef.current;
  useEffect(() => {
    if (songsCount > 0 && !initialStaggerDoneRef.current) {
      initialStaggerDoneRef.current = true;
    }
  }, [songsCount]);
  const [activeSong, setActiveSong] = useState<Song | null>(null);
  const [ocrLanguage, setOcrLanguage] = useState<'eng+tel' | 'tel'>('eng+tel');
  const [reports, setReports] = useState<SongCompletenessReport[]>([]);

  // Editor state
  const [editId, setEditId] = useState<number | undefined>(undefined);
  const [editBookId, setEditBookId] = useState<number>(1);
  const [editNumber, setEditNumber] = useState('');
  const [editTitle, setEditTitle] = useState('');
  const [editLang, setEditLang] = useState<'te' | 'en' | 'roman-te'>('te');
  const [editSource, setEditSource] = useState('Authorized Church Songbook');
  const [editStatus, setEditStatus] = useState<CollectionStatus>('Complete');
  const [editStanzas, setEditStanzas] = useState<SongStanza[]>([]);

  // Import state
  const [importBookId, setImportBookId] = useState<number>(1);
  const [importSourceName, setImportSourceName] = useState('Church Songbook Import');
  const [importStatus, setImportStatus] = useState<string>('');
  const [importing, setImporting] = useState(false);

  const loadSongbooks = async () => {
    const books = await window.jsview.getSongbooks();
    setSongbooks(books);
    if (books.length > 0 && !editBookId) setEditBookId(books[0].id);
  };

  const loadSongs = async () => {
    setLoadingSongs(true);
    try {
      const list = await window.jsview.listSongs({
        songbookId: selectedBookId,
        language: langFilter,
        query,
        onlyFavs,
      });
      setSongs(list);
    } finally {
      setLoadingSongs(false);
    }
  };

  const loadReports = async () => {
    const rep = await window.jsview.getCompletenessReport();
    setReports(rep);
  };

  useEffect(() => {
    loadSongbooks();
  }, []);

  useEffect(() => {
    loadSongs();
  }, [selectedBookId, langFilter, query, onlyFavs]);

  useEffect(() => {
    if (tab === 'report') loadReports();
  }, [tab]);

  const openSong = async (id: number) => {
    const full = await window.jsview.getSong(id);
    setActiveSong(full);
  };

  const startNewSong = () => {
    setEditId(undefined);
    setEditBookId(selectedBookId || songbooks[0]?.id || 1);
    setEditNumber('');
    setEditTitle('');
    setEditLang('te');
    setEditSource('Manual Authorized Entry');
    setEditStatus('Complete');
    setEditStanzas([
      { stanza_type: 'chorus', stanza_number: 0, label: 'Chorus (పల్లవి)', lyrics: '', sort_order: 0 },
      { stanza_type: 'stanza', stanza_number: 1, label: 'Stanza 1', lyrics: '', sort_order: 1 },
    ]);
    setTab('editor');
  };

  const startEditSong = (song: Song) => {
    setEditId(song.id);
    setEditBookId(song.songbook_id);
    setEditNumber(song.song_number);
    setEditTitle(song.title);
    setEditLang(song.language);
    setEditSource(song.source_info || '');
    setEditStatus(song.verification_status);
    setEditStanzas(song.stanzas && song.stanzas.length > 0 ? song.stanzas : []);
    setTab('editor');
  };

  const handleSaveSong = async () => {
    if (!editTitle.trim()) {
      notify('Please enter a song title.', 'error');
      return;
    }
    const res = await window.jsview.saveSong({
      id: editId,
      songbook_id: editBookId,
      song_number: editNumber.trim() || 'UNNUMBERED',
      title: editTitle.trim(),
      language: editLang,
      source_info: editSource,
      verification_status: editStatus,
      needs_ocr_review: editStatus === 'Awaiting OCR Review',
      stanzas: editStanzas,
    });
    await loadSongbooks();
    await loadSongs();
    await openSong(res.id);
    setTab('library');
    notify('Song saved successfully!', 'success');
  };

  const handleDeleteSong = async (song: Song) => {
    const ok = await confirmAction({
      title: 'Delete Song',
      message: `Are you sure you want to delete "#${song.song_number} ${song.title}"?`,
      confirmLabel: 'Delete Song',
    });
    if (!ok) return;
    await window.jsview.deleteSong(song.id);
    setActiveSong(null);
    await loadSongbooks();
    await loadSongs();
    notify('Song deleted.', 'info');
  };

  const runImport = async (fileOrPath: string | File) => {
    setImporting(true);
    setImportStatus('Importing and parsing songbook...');
    try {
      const res = await (
        window.jsview.importSongFile as (
          f: string | File,
          id: number,
          s: string,
          ocrLang?: 'eng+tel' | 'tel'
        ) => Promise<{
          imported: number;
          skipped: number;
          duplicatesSkipped?: number;
          flaggedForOcr: number;
          errors: string[];
        }>
      )(fileOrPath, importBookId, importSourceName, ocrLanguage);
      setImportStatus(
        `Imported: ${res.imported} | Skipped: ${res.skipped}${
          res.duplicatesSkipped !== undefined ? ` (Duplicates: ${res.duplicatesSkipped})` : ''
        } | Flagged for OCR Review: ${res.flaggedForOcr}${
          res.errors.length ? ` | Notes: ${res.errors.join('; ')}` : ''
        }`
      );
      await loadSongbooks();
      await loadSongs();
      if (res.imported > 0) notify(`Imported ${res.imported} songs!`, 'success');
    } catch (err: unknown) {
      setImportStatus(`Import error: ${err instanceof Error ? err.message : 'Unknown error'}`);
      notify('Import failed', 'error');
    } finally {
      setImporting(false);
    }
  };

  const handleImportFile = async () => {
    const files = await window.jsview.openFileDialog({
      filters: [
        { name: 'Songbook Files', extensions: ['csv', 'xlsx', 'xls', 'json', 'txt', 'pdf', 'png', 'jpg', 'jpeg'] },
      ],
    });
    if (files && files.length > 0) {
      await runImport(files[0]);
    } else {
      // Web browser fallback: trigger hidden <input type="file">
      fileInputRef.current?.click();
    }
  };

  const presentSongStanza = (song: Song, stanzaIndex: number) => {
    const stanzas = song.stanzas || [];
    const slides: SlideContent[] = stanzas.map((st, idx) => ({
      id: `song-${song.id}-st-${idx}`,
      sourceType: 'song',
      sourceId: song.id,
      title: song.title,
      subtitle: `${song.songbook_name || 'Worship Songs'} • #${song.song_number} (${st.label})`,
      body: st.lyrics,
      reference: `#${song.song_number} — ${song.title}`,
      language: song.language,
    }));
    onSendQueue(slides, stanzaIndex);
    window.jsview.addRecentHistory({
      item_type: 'song',
      item_id: String(song.id),
      title: `#${song.song_number} ${song.title}`,
      subtitle: song.songbook_name,
    });
  };

  const chorusIndex = activeSong?.stanzas?.findIndex((s) => s.stanza_type === 'chorus') ?? -1;

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <input
        ref={fileInputRef}
        type="file"
        accept=".csv,.xlsx,.xls,.json,.txt"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f) await runImport(f);
          e.target.value = '';
        }}
      />

      {/* Top Sub-Navigation */}
      <div className="px-4 md:px-6 py-3 border-b border-[#1E293B] bg-[#0F1522]/60 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Music className="w-5 h-5 text-rose-400" />
          <h2 className="text-base font-bold text-white">Worship Songs</h2>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'library' as TabMode, label: 'Song Library', icon: <Search className="w-3.5 h-3.5" /> },
            { id: 'editor' as TabMode, label: 'Song Editor', icon: <Edit3 className="w-3.5 h-3.5" /> },
            { id: 'import' as TabMode, label: 'Import & OCR', icon: <Upload className="w-3.5 h-3.5" /> },
            { id: 'report' as TabMode, label: 'Completeness Report', icon: <FileBarChart className="w-3.5 h-3.5" /> },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 ${
                tab === t.id ? 'bg-[#9E3424] text-white' : 'bg-[#161F30] text-slate-300 hover:bg-[#1E293B]'
              }`}
            >
              {t.icon} {t.label}
            </button>
          ))}
          <button
            onClick={startNewSong}
            className="ml-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" /> Add Song
          </button>
        </div>
      </div>

      {/* TAB 1: LIBRARY */}
      {tab === 'library' && (
        <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
          <div className="w-full md:w-80 lg:w-96 border-b md:border-b-0 md:border-r border-[#1E293B] flex flex-col bg-[#0E1420] max-h-[45%] md:max-h-full">
            <div className="p-3 space-y-2 border-b border-[#1E293B]">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search #, title, Telugu or English lyrics..."
                  className="w-full bg-[#161F30] border border-[#232F46] rounded-lg pl-8 pr-3 py-1.5 text-xs text-white focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                <select
                  value={selectedBookId ?? ''}
                  onChange={(e) => setSelectedBookId(e.target.value ? Number(e.target.value) : undefined)}
                  className="flex-1 min-w-0 bg-[#161F30] border border-[#232F46] rounded-lg px-2 py-1.5 text-[11px] text-slate-200 truncate"
                >
                  <option value="">All Collections</option>
                  {songbooks.map((sb) => (
                    <option key={sb.id} value={sb.id}>
                      {sb.name} ({sb.imported_count})
                    </option>
                  ))}
                </select>
                <select
                  value={langFilter}
                  onChange={(e) => setLangFilter(e.target.value)}
                  className="w-24 shrink-0 bg-[#161F30] border border-[#232F46] rounded-lg px-2 py-1.5 text-[11px] text-slate-200"
                >
                  <option value="all">All Lang</option>
                  <option value="te">Telugu</option>
                  <option value="en">English</option>
                  <option value="roman-te">Roman</option>
                </select>
                <button
                  onClick={() => setOnlyFavs(!onlyFavs)}
                  className={`px-2 py-1.5 shrink-0 rounded-lg border ${onlyFavs ? 'bg-amber-500/20 border-amber-500 text-amber-300' : 'bg-[#161F30] border-[#232F46] text-slate-400'}`}
                  title="Filter Favourites"
                >
                  <Star className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[#1E293B]">
              {loadingSongs ? (
                <ListItemsSkeleton count={6} />
              ) : songs.length === 0 ? (
                <div className="p-6 text-center space-y-3">
                  <AlertCircle className="w-8 h-8 text-amber-400 mx-auto" />
                  <div className="text-xs font-semibold text-slate-200">No Songs Added Yet</div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    Use <strong>Import &amp; OCR</strong> to load your church CSV/JSON/Excel/TXT/PDF songbook, or click <strong>Add Song</strong> to enter songs manually.
                  </p>
                </div>
              ) : (
                songs.map((s, idx) => (
                  <button
                    key={s.id}
                    onClick={() => openSong(s.id)}
                    style={shouldStaggerSongs && idx < 12 ? ({ '--stagger-index': idx } as React.CSSProperties) : undefined}
                    className={`w-full text-left px-3.5 py-2.5 hover:bg-[#161F30] transition-colors flex items-center justify-between anim-btn-press ${
                      shouldStaggerSongs && idx < 12 ? 'anim-list-stagger' : ''
                    } ${
                      activeSong?.id === s.id ? 'bg-[#161F30] border-l-2 border-amber-500' : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white truncate font-telugu">
                        <span className="text-amber-400 mr-1.5">#{s.song_number}</span>
                        {s.title}
                      </div>
                      <div className="text-[10px] text-slate-400 truncate">
                        {s.songbook_name} • {s.verification_status}
                      </div>
                    </div>
                    {s.is_favourite === 1 && <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400 shrink-0" />}
                  </button>
                ))
              )}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4 md:p-6">
            {!activeSong ? (
              <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto space-y-3">
                <Music className="w-10 h-10 text-slate-600" />
                <h3 className="text-sm font-semibold text-slate-300">Select a Song to Present</h3>
                <p className="text-xs text-slate-500">
                  Choose a song from the list to view stanzas, repeat chorus, edit line breaks, or send slides to {selectedOutput}.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#1E293B] pb-4">
                  <div>
                    <div className="text-xs text-amber-400 font-semibold">
                      {activeSong.songbook_name} • Song #{activeSong.song_number}
                    </div>
                    <h3 className="text-xl font-bold text-white font-telugu mt-0.5">{activeSong.title}</h3>
                    <div className="text-[11px] text-slate-400 mt-1">
                      Status: <span className="text-slate-200">{activeSong.verification_status}</span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {chorusIndex >= 0 && (
                      <button
                        onClick={() => presentSongStanza(activeSong, chorusIndex)}
                        className="px-3 py-2 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-300 text-xs font-semibold flex items-center gap-1.5"
                      >
                        <Repeat className="w-3.5 h-3.5" /> Repeat Chorus
                      </button>
                    )}
                    <button
                      onClick={async () => {
                        await window.jsview.toggleSongFav(activeSong.id);
                        await openSong(activeSong.id);
                        await loadSongs();
                      }}
                      className="p-2 rounded-lg bg-[#161F30] border border-[#232F46] text-amber-400 hover:bg-[#1E293B]"
                      title="Toggle Favourite"
                    >
                      <Star className={`w-4 h-4 ${activeSong.is_favourite ? 'fill-amber-400' : ''}`} />
                    </button>
                    <button
                      onClick={() => startEditSong(activeSong)}
                      className="px-3 py-2 rounded-lg bg-[#161F30] border border-[#232F46] text-xs text-slate-200 hover:bg-[#1E293B] flex items-center gap-1"
                    >
                      <Edit3 className="w-3.5 h-3.5" /> Edit
                    </button>
                    <button
                      onClick={() => handleDeleteSong(activeSong)}
                      className="p-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-400 hover:bg-rose-500/20"
                      title="Delete Song"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {(activeSong.stanzas || []).map((st, idx) => (
                    <div
                      key={idx}
                      className="bg-[#111827] border border-[#232F46] hover:border-amber-500/60 rounded-xl p-4 flex flex-col justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
                            {st.label}
                          </span>
                          {st.needs_ocr_review === 1 && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300">
                              OCR Review
                            </span>
                          )}
                        </div>
                        <p className="text-sm text-slate-100 whitespace-pre-wrap font-telugu leading-relaxed">
                          {st.lyrics}
                        </p>
                      </div>
                      <button
                        onClick={() => presentSongStanza(activeSong, idx)}
                        className="w-full py-2 rounded-lg bg-[#9E3424] hover:bg-[#b53c2a] text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                      >
                        <Send className="w-3.5 h-3.5" /> Send to {selectedOutput.toUpperCase()}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: SONG EDITOR */}
      {tab === 'editor' && (
        <div className="flex-1 overflow-y-auto p-6 space-y-4 max-w-4xl">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div className="md:col-span-2">
              <label className="block text-[11px] text-slate-400 mb-1">Songbook Collection</label>
              <select
                value={editBookId}
                onChange={(e) => setEditBookId(Number(e.target.value))}
                className="w-full bg-[#111827] border border-[#232F46] rounded-lg px-3 py-2 text-xs text-white"
              >
                {songbooks.map((sb) => (
                  <option key={sb.id} value={sb.id}>{sb.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Song Number</label>
              <input
                value={editNumber}
                onChange={(e) => setEditNumber(e.target.value)}
                placeholder="e.g. 142"
                className="w-full bg-[#111827] border border-[#232F46] rounded-lg px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Language</label>
              <select
                value={editLang}
                onChange={(e) => setEditLang(e.target.value as 'te' | 'en' | 'roman-te')}
                className="w-full bg-[#111827] border border-[#232F46] rounded-lg px-3 py-2 text-xs text-white"
              >
                <option value="te">Telugu</option>
                <option value="en">English</option>
                <option value="roman-te">Roman Telugu</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="md:col-span-2">
              <label className="block text-[11px] text-slate-400 mb-1">Song Title</label>
              <input
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                placeholder="Enter song title in Telugu or English..."
                className="w-full bg-[#111827] border border-[#232F46] rounded-lg px-3 py-2 text-xs text-white font-telugu"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Verification Status</label>
              <select
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value as CollectionStatus)}
                className="w-full bg-[#111827] border border-[#232F46] rounded-lg px-3 py-2 text-xs text-white"
              >
                <option value="Complete">Complete</option>
                <option value="Awaiting Verification">Awaiting Verification</option>
                <option value="Awaiting OCR Review">Awaiting OCR Review</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2">
            {(['stanza', 'chorus', 'bridge', 'ending'] as const).map((type) => (
              <button
                key={type}
                onClick={() => {
                  const num = type === 'stanza' ? editStanzas.filter((s) => s.stanza_type === 'stanza').length + 1 : 0;
                  const label =
                    type === 'chorus'
                      ? 'Chorus (పల్లవి)'
                      : type === 'bridge'
                      ? 'Bridge'
                      : type === 'ending'
                      ? 'Ending'
                      : `Stanza ${num}`;
                  setEditStanzas([
                    ...editStanzas,
                    { stanza_type: type, stanza_number: num, label, lyrics: '', sort_order: editStanzas.length },
                  ]);
                }}
                className="px-3 py-1.5 rounded-lg bg-[#161F30] hover:bg-[#1E293B] border border-[#232F46] text-xs text-slate-200 capitalize"
              >
                + Add {type}
              </button>
            ))}
          </div>

          <div className="space-y-3">
            {editStanzas.map((st, idx) => (
              <div key={idx} className="bg-[#111827] border border-[#232F46] rounded-xl p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <input
                    value={st.label}
                    onChange={(e) => {
                      const copy = [...editStanzas];
                      copy[idx].label = e.target.value;
                      setEditStanzas(copy);
                    }}
                    className="bg-[#0B0F17] border border-[#232F46] rounded px-2 py-1 text-xs font-semibold text-amber-400"
                  />
                  <div className="flex items-center gap-1">
                    <button
                      disabled={idx === 0}
                      onClick={() => {
                        const copy = [...editStanzas];
                        [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                        setEditStanzas(copy);
                      }}
                      className="p-1 text-slate-400 hover:text-white disabled:opacity-30"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      disabled={idx === editStanzas.length - 1}
                      onClick={() => {
                        const copy = [...editStanzas];
                        [copy[idx + 1], copy[idx]] = [copy[idx], copy[idx + 1]];
                        setEditStanzas(copy);
                      }}
                      className="p-1 text-slate-400 hover:text-white disabled:opacity-30"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => setEditStanzas(editStanzas.filter((_, i) => i !== idx))}
                      className="p-1 text-rose-400 hover:text-rose-300"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <textarea
                  rows={4}
                  value={st.lyrics}
                  onChange={(e) => {
                    const copy = [...editStanzas];
                    copy[idx].lyrics = e.target.value;
                    setEditStanzas(copy);
                  }}
                  placeholder="Enter lyrics with exact line breaks..."
                  className="w-full bg-[#0B0F17] border border-[#232F46] rounded-lg p-2.5 text-sm text-white font-telugu"
                />
              </div>
            ))}
          </div>

          <button
            onClick={handleSaveSong}
            className="px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-2"
          >
            <Save className="w-4 h-4" /> Save Song
          </button>
        </div>
      )}

      {/* TAB 3: IMPORT & OCR */}
      {tab === 'import' && (
        <div className="flex-1 overflow-y-auto p-6 space-y-6 max-w-4xl">
          <div className="bg-[#111827] border border-[#232F46] rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-white">Import Church Songbook (CSV, Excel, JSON, TXT, PDF/OCR)</h3>
              {isWebRuntime() && (
                <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-semibold">
                  PDF &amp; OCR: Desktop app only
                </span>
              )}
            </div>
            {isWebRuntime() && (
              <p className="text-[11px] text-slate-400 bg-[#0B0F17] border border-[#1E293B] rounded-lg px-3 py-2">
                Browser mode supports CSV, Excel (.xlsx), JSON, and TXT imports. PDF text extraction and offline Tesseract OCR require the JS VIEW Windows desktop app.
              </p>
            )}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Target Collection</label>
                <select
                  value={importBookId}
                  onChange={(e) => setImportBookId(Number(e.target.value))}
                  className="w-full bg-[#0B0F17] border border-[#232F46] rounded-lg px-3 py-2 text-xs text-white"
                >
                  {songbooks.map((sb) => (
                    <option key={sb.id} value={sb.id}>{sb.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Source / Authorization Reference</label>
                <input
                  value={importSourceName}
                  onChange={(e) => setImportSourceName(e.target.value)}
                  className="w-full bg-[#0B0F17] border border-[#232F46] rounded-lg px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">OCR Language (Image Imports)</label>
                <select
                  value={ocrLanguage}
                  onChange={(e) => setOcrLanguage(e.target.value as 'eng+tel' | 'tel')}
                  className="w-full bg-[#0B0F17] border border-[#232F46] rounded-lg px-3 py-2 text-xs text-white"
                >
                  <option value="eng+tel">English + Telugu (Default)</option>
                  <option value="tel">Telugu only</option>
                </select>
              </div>
            </div>

            <button
              onClick={handleImportFile}
              disabled={importing}
              className="px-5 py-2.5 rounded-lg bg-[#9E3424] hover:bg-[#b53c2a] text-white text-xs font-semibold flex items-center gap-2 disabled:opacity-50"
            >
              <Upload className="w-4 h-4" />
              {importing ? 'Processing File...' : 'Select File & Import'}
            </button>

            {importStatus && (
              <div className="bg-[#0B0F17] border border-[#232F46] rounded-lg p-3 text-xs text-emerald-300">
                {importStatus}
              </div>
            )}

            <p className="text-[11px] text-amber-300/90 bg-amber-950/30 border border-amber-500/25 rounded-lg px-3 py-2">
              <strong>OCR Proofreading Required:</strong> Songs imported from images or scanned PDFs via OCR are flagged as <em>Awaiting OCR Review</em>. Always proofread Telugu/English spelling and stanza breaks before saving or projecting.
            </p>
          </div>
        </div>
      )}

      {/* TAB 4: COMPLETENESS REPORT */}
      {tab === 'report' && (
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          <h3 className="text-sm font-bold text-white">Songbook Completeness &amp; Authorization Report</h3>
          <div className="grid grid-cols-1 gap-3">
            {reports.map((r) => (
              <div key={r.songbook_id} className="bg-[#111827] border border-[#232F46] rounded-xl p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-bold text-white font-telugu">{r.songbook_name}</div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold flex items-center gap-1 ${
                      r.authorization_status === 'Complete'
                        ? 'bg-emerald-500/20 text-emerald-400'
                        : 'bg-amber-500/20 text-amber-300'
                    }`}
                  >
                    {r.authorization_status === 'Complete' ? (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    ) : (
                      <AlertCircle className="w-3.5 h-3.5" />
                    )}
                    {r.authorization_status}
                  </span>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-6 gap-2 text-xs pt-1">
                  <div className="bg-[#0B0F17] p-2 rounded border border-[#1E293B]">
                    <div className="text-[10px] text-slate-400">Expected</div>
                    <div className="font-bold text-white">{r.expected_count ?? 'Pending'}</div>
                  </div>
                  <div className="bg-[#0B0F17] p-2 rounded border border-[#1E293B]">
                    <div className="text-[10px] text-slate-400">Imported</div>
                    <div className="font-bold text-white">{r.imported_count}</div>
                  </div>
                  <div className="bg-[#0B0F17] p-2 rounded border border-[#1E293B]">
                    <div className="text-[10px] text-slate-400">Duplicates</div>
                    <div className="font-bold text-amber-400">{r.duplicate_numbers.length}</div>
                  </div>
                  <div className="bg-[#0B0F17] p-2 rounded border border-[#1E293B]">
                    <div className="text-[10px] text-slate-400">Missing Titles</div>
                    <div className="font-bold text-rose-400">{r.missing_titles}</div>
                  </div>
                  <div className="bg-[#0B0F17] p-2 rounded border border-[#1E293B]">
                    <div className="text-[10px] text-slate-400">Incomplete Lyrics</div>
                    <div className="font-bold text-rose-400">{r.incomplete_lyrics}</div>
                  </div>
                  <div className="bg-[#0B0F17] p-2 rounded border border-[#1E293B]">
                    <div className="text-[10px] text-slate-400">OCR Review</div>
                    <div className="font-bold text-amber-300">{r.ocr_awaiting_review}</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
