import React, { useEffect, useRef, useState } from 'react';
import { BookOpen, Search, Star, Send, Upload, Sliders, Copy, ShieldCheck, X, CheckCircle2, AlertCircle } from 'lucide-react';
import type { BibleBook, BibleTranslation, BibleVerificationReport, BibleVerse, OutputId, OutputState, SlideContent } from '../types/jsview';
import { useUi } from '../components/ToastContext';
import { BibleVersesSkeleton } from '../components/Skeleton';

interface BiblePageProps {
  selectedOutput: OutputId;
  activeOutput: OutputState;
  onSendQueue: (slides: SlideContent[], index: number) => void;
}

const TRANSLATION_LABELS: Record<BibleTranslation, string> = {
  KJV: 'English Bible — KJV',
  TE_OV: 'Telugu Bible — Old Version (O.V.)',
};

export const BiblePage: React.FC<BiblePageProps> = ({ selectedOutput, activeOutput, onSendQueue }) => {
  const { notify } = useUi();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [translation, setTranslation] = useState<BibleTranslation>('KJV');
  const [books, setBooks] = useState<BibleBook[]>([]);
  const [selectedBook, setSelectedBook] = useState<BibleBook | null>(null);
  const [chapter, setChapter] = useState(1);
  const [verses, setVerses] = useState<BibleVerse[]>([]);
  const initialStaggerDoneRef = useRef(false);
  const shouldStaggerVerses = !initialStaggerDoneRef.current;
  useEffect(() => {
    if (verses.length > 0 && !initialStaggerDoneRef.current) {
      initialStaggerDoneRef.current = true;
    }
  }, [verses]);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [stats, setStats] = useState<{ translation: string; versesCount: number }[]>([]);
  const [showStylePanel, setShowStylePanel] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [reports, setReports] = useState<BibleVerificationReport[]>([]);

  const loadBooks = async (trans: BibleTranslation) => {
    const list = await window.jsview.getBibleBooks(trans);
    setBooks(list);
    if (list.length > 0) {
      const matthew = list.find((b: BibleBook) => b.book_number === 40) || list[0];
      setSelectedBook(matthew);
      setChapter(matthew.book_number === 40 ? 17 : 1);
    }
    const st = await window.jsview.getBibleStats();
    setStats(st);
  };

  useEffect(() => {
    loadBooks(translation);
  }, [translation]);

  useEffect(() => {
    if (!selectedBook || query.trim()) return;
    setLoading(true);
    window.jsview
      .getBibleChapter(translation, selectedBook.book_number, chapter)
      .then(setVerses)
      .finally(() => setLoading(false));
  }, [translation, selectedBook, chapter, query]);

  const openVerificationReport = async () => {
    const rep = await window.jsview.getBibleVerificationReport();
    setReports(rep);
    setShowReport(true);
  };

  const handleSearch = async () => {
    if (!query.trim()) {
      if (selectedBook) {
        const v = await window.jsview.getBibleChapter(translation, selectedBook.book_number, chapter);
        setVerses(v);
      }
      return;
    }
    setLoading(true);
    try {
      const res = await window.jsview.searchBible(translation, query);
      setVerses(res);
    } finally {
      setLoading(false);
    }
  };

  const handleImportBible = async () => {
    const files = await window.jsview.openFileDialog({
      filters: [{ name: 'Bible Dataset (JSON / CSV)', extensions: ['json', 'csv'] }],
    });
    if (files && files.length > 0) {
      const res = await window.jsview.importBibleJson(files[0], translation);
      notify(`Imported ${res.imported} verses for ${TRANSLATION_LABELS[translation]}.`, 'success');
      loadBooks(translation);
    } else {
      fileInputRef.current?.click();
    }
  };

  const toggleVerseSelection = (id: number) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const presentVerses = (list: BibleVerse[], startIndex = 0) => {
    const target = list[startIndex];
    const subLabel = translation === 'TE_OV' ? 'తెలుగు బైబిల్ (O.V.)' : 'Holy Bible (KJV)';
    const slides: SlideContent[] = list.map((v) => ({
      id: `bible-${v.translation}-${v.id}`,
      sourceType: 'bible',
      sourceId: v.id,
      title: `${v.book_name || selectedBook?.name || ''} ${v.chapter}:${v.verse}`,
      subtitle: subLabel,
      body: v.text,
      reference: `${v.book_name || selectedBook?.name || ''} ${v.chapter}:${v.verse} (${v.translation === 'TE_OV' ? 'Telugu O.V.' : v.translation})`,
      language: v.translation === 'KJV' ? 'en' : 'te',
    }));
    onSendQueue(slides, startIndex);
    if (target) {
      window.jsview.addRecentHistory({
        item_type: 'bible',
        item_id: String(target.id),
        title: `${target.book_name || selectedBook?.name || ''} ${target.chapter}:${target.verse}`,
        subtitle: TRANSLATION_LABELS[translation],
      });
    }
  };

  const presentCombinedSelected = () => {
    const picked = verses.filter((v) => selectedIds.includes(v.id));
    if (picked.length === 0) return;
    const first = picked[0];
    const last = picked[picked.length - 1];
    const refRange =
      picked.length === 1
        ? `${first.book_name} ${first.chapter}:${first.verse}`
        : `${first.book_name} ${first.chapter}:${first.verse}-${last.verse}`;
    const body = picked.map((v) => `${v.verse}. ${v.text}`).join('\n');
    onSendQueue(
      [
        {
          id: `bible-multi-${first.id}`,
          sourceType: 'bible',
          title: refRange,
          subtitle: TRANSLATION_LABELS[translation],
          body,
          reference: `${refRange} (${translation === 'TE_OV' ? 'Telugu O.V.' : translation})`,
          language: translation === 'KJV' ? 'en' : 'te',
        },
      ],
      0
    );
  };

  const copyVerse = (v: BibleVerse) => {
    const ref = `${v.book_name || selectedBook?.name || ''} ${v.chapter}:${v.verse}`;
    navigator.clipboard.writeText(`${v.text} — ${ref} (${translation})`);
    notify(`Copied ${ref}`, 'success');
  };

  const currentCount = stats.find((s) => s.translation === translation)?.versesCount || 0;

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,.csv"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f) {
            const res = await (window.jsview.importBibleJson as (file: string | File, t: BibleTranslation) => Promise<{ imported: number }>)(
              f,
              translation
            );
            notify(`Imported ${res.imported} verses for ${TRANSLATION_LABELS[translation]}.`, 'success');
            loadBooks(translation);
          }
          e.target.value = '';
        }}
      />

      {/* Header */}
      <div className="px-4 md:px-6 py-3 border-b border-[#1E293B] bg-[#0F1522]/60 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <BookOpen className="w-5 h-5 text-sky-400" />
          <h2 className="text-base font-bold text-white">Holy Bible</h2>

          {/* 2-Translation Selector */}
          <select
            value={translation}
            onChange={(e) => {
              setQuery('');
              setSelectedIds([]);
              setTranslation(e.target.value as BibleTranslation);
            }}
            className="bg-[#161F30] border border-amber-500/40 rounded-lg px-3 py-1.5 text-xs font-semibold text-amber-300 focus:outline-none"
          >
            <option value="KJV">English Bible — KJV</option>
            <option value="TE_OV">Telugu Bible — Old Version (O.V.)</option>
          </select>

          <span className="text-[11px] text-slate-400">
            ({currentCount.toLocaleString()} verses)
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
              placeholder="Reference (Matthew 17:8) or keyword..."
              className="w-52 md:w-64 bg-[#161F30] border border-[#232F46] rounded-lg pl-8 pr-3 py-1.5 text-xs text-white"
            />
          </div>
          <button
            onClick={handleSearch}
            className="px-3 py-1.5 rounded-lg bg-[#161F30] hover:bg-[#1E293B] border border-[#232F46] text-xs text-slate-200"
          >
            Search
          </button>
          <button
            onClick={() => setShowStylePanel(!showStylePanel)}
            className="px-3 py-1.5 rounded-lg bg-[#161F30] hover:bg-[#1E293B] border border-[#232F46] text-xs text-slate-200 flex items-center gap-1"
          >
            <Sliders className="w-3.5 h-3.5" /> Style
          </button>
          <button
            onClick={openVerificationReport}
            className="px-3 py-1.5 rounded-lg bg-[#161F30] hover:bg-[#1E293B] border border-amber-500/30 text-xs text-amber-300 flex items-center gap-1"
          >
            <ShieldCheck className="w-3.5 h-3.5" /> Verification Report
          </button>
          <button
            onClick={handleImportBible}
            className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold flex items-center gap-1"
          >
            <Upload className="w-3.5 h-3.5" /> Import Dataset
          </button>
        </div>
      </div>

      {/* Active Translation Banner */}
      <div className="px-4 md:px-6 py-1.5 bg-[#0E1420] border-b border-[#1E293B] flex items-center justify-between text-[11px]">
        <span className="text-slate-400">
          Selected Translation: <strong className="text-white">{TRANSLATION_LABELS[translation]}</strong>
        </span>
      </div>

      {/* Per-Output Bible Style Bar */}
      {showStylePanel && (
        <div className="px-6 py-3 bg-[#111827] border-b border-[#232F46] flex flex-wrap items-center gap-4 text-xs">
          <div>
            <span className="text-slate-400 mr-2">Font Size:</span>
            <input
              type="range"
              min={24}
              max={84}
              value={activeOutput.style.fontSize}
              onChange={(e) => window.jsview.updateOutputStyle(selectedOutput, { fontSize: Number(e.target.value) })}
            />
            <span className="ml-1 text-white">{activeOutput.style.fontSize}px</span>
          </div>
          <div>
            <span className="text-slate-400 mr-2">Font:</span>
            <select
              value={activeOutput.style.fontFamily}
              onChange={(e) => window.jsview.updateOutputStyle(selectedOutput, { fontFamily: e.target.value })}
              className="bg-[#0B0F17] border border-[#232F46] rounded px-2 py-1 text-white"
            >
              <option value="Inter, Noto Sans Telugu, sans-serif">Inter + Noto Sans Telugu</option>
              <option value="Noto Sans Telugu, sans-serif">Noto Sans Telugu</option>
              <option value="Georgia, serif">Georgia Serif</option>
            </select>
          </div>
          <div>
            <span className="text-slate-400 mr-2">Line Spacing:</span>
            <input
              type="number"
              step={0.1}
              min={1.0}
              max={2.4}
              value={activeOutput.style.lineSpacing}
              onChange={(e) => window.jsview.updateOutputStyle(selectedOutput, { lineSpacing: Number(e.target.value) })}
              className="w-16 bg-[#0B0F17] border border-[#232F46] rounded px-2 py-0.5 text-white"
            />
          </div>
          <div>
            <span className="text-slate-400 mr-2">Text:</span>
            <input
              type="color"
              value={activeOutput.style.textColor}
              onChange={(e) => window.jsview.updateOutputStyle(selectedOutput, { textColor: e.target.value })}
            />
          </div>
          <div>
            <span className="text-slate-400 mr-2">Bg:</span>
            <input
              type="color"
              value={activeOutput.style.backgroundColor.startsWith('#') ? activeOutput.style.backgroundColor : '#0A1020'}
              onChange={(e) =>
                window.jsview.updateOutputStyle(selectedOutput, {
                  backgroundType: 'solid',
                  backgroundValue: e.target.value,
                  backgroundColor: e.target.value,
                })
              }
            />
          </div>
          <div>
            <span className="text-slate-400 mr-2">Align:</span>
            {(['left', 'center', 'right'] as const).map((a) => (
              <button
                key={a}
                onClick={() => window.jsview.updateOutputStyle(selectedOutput, { textAlign: a })}
                className={`px-2 py-0.5 rounded capitalize mr-1 ${activeOutput.style.textAlign === a ? 'bg-amber-500 text-black font-bold' : 'bg-[#161F30] text-slate-300'}`}
              >
                {a}
              </button>
            ))}
          </div>
          <label className="flex items-center gap-1.5 text-slate-300">
            <input
              type="checkbox"
              checked={activeOutput.style.showReference}
              onChange={(e) => window.jsview.updateOutputStyle(selectedOutput, { showReference: e.target.checked })}
            />
            Show Reference
          </label>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex min-w-0 overflow-hidden">
        {/* Book List */}
        <div className="w-36 md:w-44 lg:w-52 shrink-0 border-r border-[#1E293B] overflow-y-auto bg-[#0E1420] p-2 space-y-0.5">
          {books.map((b) => {
            const isSelected = selectedBook?.book_number === b.book_number;
            return (
              <button
                key={b.id}
                ref={isSelected ? (el) => el?.scrollIntoView({ block: 'nearest' }) : undefined}
                onClick={() => {
                  setQuery('');
                  setSelectedBook(b);
                  setChapter(1);
                }}
                className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-telugu truncate ${
                  isSelected
                    ? 'bg-[#9E3424] text-white font-semibold'
                    : 'text-slate-300 hover:bg-[#161F30]'
                }`}
              >
                {b.book_number}. {b.name}
              </button>
            );
          })}
        </div>

        {/* Chapters */}
        {selectedBook && (
          <div className="w-20 md:w-24 shrink-0 border-r border-[#1E293B] overflow-y-auto bg-[#0B0F17] p-2 grid grid-cols-2 gap-1 content-start">
            {Array.from({ length: selectedBook.chapters_count }, (_, i) => i + 1).map((ch) => (
              <button
                key={ch}
                onClick={() => {
                  setQuery('');
                  setChapter(ch);
                }}
                className={`py-1.5 rounded text-xs font-semibold ${
                  chapter === ch ? 'bg-amber-500 text-black' : 'bg-[#111827] text-slate-300 hover:bg-[#161F30]'
                }`}
              >
                {ch}
              </button>
            ))}
          </div>
        )}

        {/* Verses */}
        <div className="flex-1 min-w-0 overflow-y-auto p-4 space-y-2">
          {selectedIds.length > 0 && (
            <div className="sticky top-0 z-10 bg-[#161F30] border border-amber-500/40 rounded-xl px-4 py-2 flex items-center justify-between">
              <span className="text-xs text-amber-300 font-semibold">{selectedIds.length} verse(s) selected</span>
              <div className="flex gap-2">
                <button
                  onClick={() => setSelectedIds([])}
                  className="px-2.5 py-1 rounded bg-[#0B0F17] text-xs text-slate-300"
                >
                  Clear
                </button>
                <button
                  onClick={presentCombinedSelected}
                  className="px-3 py-1 rounded bg-[#9E3424] text-white text-xs font-semibold flex items-center gap-1"
                >
                  <Send className="w-3 h-3" /> Present Selected
                </button>
              </div>
            </div>
          )}

          {loading ? (
            <BibleVersesSkeleton />
          ) : verses.length === 0 ? (
            <div className="p-8 text-center space-y-3 max-w-lg mx-auto">
              <BookOpen className="w-10 h-10 text-amber-400 mx-auto" />
              <div className="text-sm font-semibold text-white">No matching verses found</div>
              <p className="text-xs text-slate-400">Try another Bible reference (e.g. Matthew 17:8) or keyword.</p>
            </div>
          ) : (
            verses.map((v, idx) => (
              <div
                key={v.id}
                style={shouldStaggerVerses && idx < 12 ? ({ '--stagger-index': idx } as React.CSSProperties) : undefined}
                className={`p-3 rounded-xl border transition-colors flex items-start gap-3 ${
                  shouldStaggerVerses && idx < 12 ? 'anim-list-stagger' : ''
                } ${
                  selectedIds.includes(v.id)
                    ? 'bg-[#161F30] border-amber-500'
                    : 'bg-[#111827] border-[#232F46] hover:border-slate-500'
                }`}
              >
                <input
                  type="checkbox"
                  checked={selectedIds.includes(v.id)}
                  onChange={() => toggleVerseSelection(v.id)}
                  className="mt-1 rounded border-slate-600"
                />
                <div className="flex-1 min-w-0">
                  <div className="text-[11px] font-bold text-amber-400">
                    {v.book_name || selectedBook?.name} {v.chapter}:{v.verse}
                  </div>
                  {v.text ? (
                    <p className="text-sm text-slate-100 font-telugu mt-0.5 leading-relaxed">{v.text}</p>
                  ) : (
                    <p className="text-sm text-slate-500 italic mt-0.5 leading-relaxed">(included in previous verse)</p>
                  )}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={() => copyVerse(v)}
                    title="Copy Verse"
                    className="p-1.5 rounded bg-[#0B0F17] text-slate-300 hover:bg-[#1E293B]"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={async () => {
                      await (window.jsview.toggleBibleFav as (id: number, v?: BibleVerse) => Promise<unknown>)(v.id, v);
                      if (query.trim()) handleSearch();
                      else if (selectedBook) {
                        const updated = await window.jsview.getBibleChapter(translation, selectedBook.book_number, chapter);
                        setVerses(updated);
                      }
                    }}
                    title="Favourite Verse"
                    className="p-1.5 rounded bg-[#0B0F17] text-amber-400 hover:bg-[#1E293B]"
                  >
                    <Star className={`w-3.5 h-3.5 ${v.is_favourite ? 'fill-amber-400' : ''}`} />
                  </button>
                  <button
                    onClick={() => presentVerses(verses, idx)}
                    className="px-2.5 py-1.5 rounded-lg bg-[#9E3424] hover:bg-[#b53c2a] text-white text-xs font-semibold flex items-center gap-1"
                  >
                    <Send className="w-3 h-3" /> Present
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Bible Translation Verification Report Modal */}
      {showReport && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#111827] border border-[#232F46] rounded-2xl max-w-3xl w-full p-5 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#1E293B] pb-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-amber-400" />
                <h3 className="text-sm font-bold text-white">Bible Translation Verification Report</h3>
              </div>
              <button onClick={() => setShowReport(false)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              {reports.map((r) => (
                <div key={r.translation} className="bg-[#0B0F17] border border-[#1E293B] rounded-xl p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm font-bold text-white">{r.translationName}</div>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold flex items-center gap-1 ${
                        r.verificationStatus === 'Verified'
                          ? 'bg-emerald-500/20 text-emerald-400'
                          : 'bg-amber-500/20 text-amber-300'
                      }`}
                    >
                      {r.verificationStatus === 'Verified' ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : (
                        <AlertCircle className="w-3.5 h-3.5" />
                      )}
                      {r.verificationStatus}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400">
                    <strong>Source:</strong> {r.source} • <strong>Authorization:</strong> {r.authorizationStatus}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs pt-1">
                    <div className="bg-[#111827] p-2 rounded border border-[#1E293B]">
                      <div className="text-[10px] text-slate-400">Books</div>
                      <div className="font-bold text-white">{r.booksImported} / 66</div>
                    </div>
                    <div className="bg-[#111827] p-2 rounded border border-[#1E293B]">
                      <div className="text-[10px] text-slate-400">Chapters</div>
                      <div className="font-bold text-white">{r.chaptersImported.toLocaleString()}</div>
                    </div>
                    <div className="bg-[#111827] p-2 rounded border border-[#1E293B]">
                      <div className="text-[10px] text-slate-400">Verses</div>
                      <div className="font-bold text-white">{r.versesImported.toLocaleString()}</div>
                    </div>
                    <div className="bg-[#111827] p-2 rounded border border-[#1E293B]">
                      <div className="text-[10px] text-slate-400">Missing Books</div>
                      <div className={`font-bold ${r.missingBooks > 0 ? 'text-amber-400' : 'text-emerald-400'}`}>
                        {r.missingBooks}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
