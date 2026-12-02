import React, { useEffect, useState } from 'react';
import {
  Presentation as PresIcon,
  Plus,
  Trash2,
  Copy,
  ArrowUp,
  ArrowDown,
  Save,
  Send,
  Image as ImageIcon,
  Video,
  BookOpen,
  Music,
  LayoutTemplate,
} from 'lucide-react';
import type { OutputId, Presentation, PresentationSlide, SlideContent, Song } from '../types/jsview';
import { useUi } from '../components/ToastContext';

interface PresentationsPageProps {
  selectedOutput: OutputId;
  onSendQueue: (slides: SlideContent[], index: number) => void;
}

const TEMPLATES: { name: string; slides: { title: string; body: string }[] }[] = [
  {
    name: 'Sunday Worship',
    slides: [
      { title: 'Welcome', body: 'Welcome to Jehovah Shammah House of Worship\nAnantapuram' },
      { title: 'Call to Worship', body: 'O come, let us worship and bow down:\nlet us kneel before the LORD our maker. — Psalm 95:6' },
      { title: 'Praise & Worship', body: 'Congregational Worship Songs' },
      { title: 'Word of God', body: 'Sermon & Scripture Reading' },
      { title: 'Benediction', body: 'The grace of the Lord Jesus Christ be with you all. Amen.' },
    ],
  },
  {
    name: 'Prayer Meeting',
    slides: [
      { title: 'Prayer Meeting', body: 'Wednesday / Friday Prayer Fellowship' },
      { title: 'Thanksgiving & Praise', body: 'Entering His gates with thanksgiving' },
      { title: 'Intercessory Prayer', body: 'Praying for Church, Families & Nation' },
    ],
  },
  {
    name: 'Bible Study',
    slides: [
      { title: 'Bible Study', body: 'Studying the Word of God Together' },
      { title: 'Key Scripture', body: 'Thy word is a lamp unto my feet, and a light unto my path. — Psalm 119:105' },
      { title: 'Discussion & Application', body: 'Key Takeaways & Prayer' },
    ],
  },
  {
    name: 'Youth Meeting',
    slides: [
      { title: 'Youth Fellowship', body: 'Remember now thy Creator in the days of thy youth. — Ecclesiastes 12:1' },
      { title: 'Youth Worship', body: 'Youth Songs of Zion' },
      { title: 'Youth Message', body: 'Living for Christ' },
    ],
  },
  {
    name: 'Sermon',
    slides: [
      { title: 'Sermon Title', body: 'Main Topic & Scripture Text' },
      { title: 'Point 1', body: 'First Sermon Point' },
      { title: 'Point 2', body: 'Second Sermon Point' },
      { title: 'Closing Appeal', body: 'Prayer & Response' },
    ],
  },
  {
    name: 'Announcements',
    slides: [
      { title: 'Weekly Announcements', body: 'Upcoming Church Services & Events' },
      { title: 'Special Programme', body: 'Date • Time • Venue' },
    ],
  },
  {
    name: 'Special Programme',
    slides: [
      { title: 'Special Gospel Meeting', body: 'Jehovah Shammah House of Worship — Special Programme' },
      { title: 'Special Song', body: 'Choir / Youth Presentation' },
      { title: 'Gospel Message', body: 'THEY SAW NO MAN, SAVE JESUS ONLY. — Matthew 17:8' },
    ],
  },
];

export const PresentationsPage: React.FC<PresentationsPageProps> = ({ selectedOutput, onSendQueue }) => {
  const { notify, confirmAction } = useUi();
  const [list, setList] = useState<Presentation[]>([]);
  const [active, setActive] = useState<Presentation | null>(null);
  const [selectedSlideIdx, setSelectedSlideIdx] = useState(0);
  const [showTemplates, setShowTemplates] = useState(false);
  const [insertMode, setInsertMode] = useState<'bible' | 'song' | null>(null);
  const [insertQuery, setInsertQuery] = useState('');
  const [bibleResults, setBibleResults] = useState<{ book_name?: string; chapter: number; verse: number; text: string }[]>([]);
  const [songResults, setSongResults] = useState<Song[]>([]);

  const loadList = async () => {
    const rows = await window.jsview.listPresentations();
    setList(rows);
  };

  useEffect(() => {
    loadList();
  }, []);

  useEffect(() => {
    const onSave = () => {
      if (active) savePresentation();
    };
    window.addEventListener('jsview:save', onSave);
    return () => window.removeEventListener('jsview:save', onSave);
  });

  const openPres = async (id: number) => {
    const full = await window.jsview.getPresentation(id);
    setActive(full);
    setSelectedSlideIdx(0);
  };

  const createFromTemplate = (tpl?: typeof TEMPLATES[number]) => {
    const baseSlides = tpl
      ? tpl.slides.map((s, idx) => ({
          id: 0,
          presentation_id: 0,
          sort_order: idx,
          title: s.title,
          body: s.body,
          slide_type: 'text' as const,
        }))
      : [
          {
            id: 0,
            presentation_id: 0,
            sort_order: 0,
            title: 'Welcome to Jehovah Shammah House of Worship',
            body: 'Welcome to Jehovah Shammah House of Worship\nAnantapuram',
            slide_type: 'text' as const,
          },
        ];

    setActive({
      id: 0,
      title: tpl ? tpl.name : 'New Sunday Presentation',
      description: '',
      updated_at: '',
      slides: baseSlides,
    });
    setSelectedSlideIdx(0);
    setShowTemplates(false);
  };

  const slides = active?.slides || [];
  const currentSlide = slides[selectedSlideIdx] || null;

  const updateCurrentSlide = (patch: Partial<PresentationSlide>) => {
    if (!active || !currentSlide) return;
    const nextSlides = [...slides];
    nextSlides[selectedSlideIdx] = { ...currentSlide, ...patch };
    setActive({ ...active, slides: nextSlides });
  };

  const addSlide = (title = `Slide ${slides.length + 1}`, body = '', slide_type: PresentationSlide['slide_type'] = 'text') => {
    if (!active) return;
    const nextSlides: PresentationSlide[] = [
      ...slides,
      {
        id: 0,
        presentation_id: active.id,
        sort_order: slides.length,
        title,
        body,
        slide_type,
      },
    ];
    setActive({ ...active, slides: nextSlides });
    setSelectedSlideIdx(nextSlides.length - 1);
  };

  const duplicateSlide = () => {
    if (!active || !currentSlide) return;
    const copy = { ...currentSlide, id: 0 };
    const nextSlides = [...slides];
    nextSlides.splice(selectedSlideIdx + 1, 0, copy);
    setActive({ ...active, slides: nextSlides });
    setSelectedSlideIdx(selectedSlideIdx + 1);
  };

  const deleteSlide = (idx: number) => {
    if (!active) return;
    const nextSlides = slides.filter((_, i) => i !== idx);
    setActive({ ...active, slides: nextSlides });
    setSelectedSlideIdx(Math.max(0, idx - 1));
  };

  const moveSlide = (idx: number, dir: -1 | 1) => {
    if (!active) return;
    const target = idx + dir;
    if (target < 0 || target >= slides.length) return;
    const nextSlides = [...slides];
    [nextSlides[idx], nextSlides[target]] = [nextSlides[target], nextSlides[idx]];
    setActive({ ...active, slides: nextSlides });
    setSelectedSlideIdx(target);
  };

  const savePresentation = async () => {
    if (!active) return;
    const res = await window.jsview.savePresentation(active);
    await loadList();
    await openPres(res.id);
    notify('Presentation saved!', 'success');
  };

  const presentFrom = (idx: number) => {
    if (!active) return;
    const queue: SlideContent[] = slides.map((s, i) => ({
      id: `pres-${active.id}-${i}`,
      sourceType: 'presentation',
      sourceId: active.id,
      title: s.title,
      subtitle: active.title,
      body: s.body || s.title,
      mediaPath: s.media_path,
      mediaType: s.slide_type === 'image' ? 'image' : s.slide_type === 'video' ? 'video' : undefined,
    }));
    onSendQueue(queue, idx);
  };

  const pickSlideMedia = async (type: 'image' | 'video') => {
    const files = await window.jsview.openFileDialog({
      filters: [
        {
          name: type === 'image' ? 'Images' : 'Videos',
          extensions: type === 'image' ? ['png', 'jpg', 'jpeg', 'webp'] : ['mp4', 'webm'],
        },
      ],
    });
    if (files && files[0]) {
      updateCurrentSlide({ slide_type: type, media_path: files[0] });
    }
  };

  const runInsertSearch = async () => {
    if (!insertQuery.trim()) return;
    if (insertMode === 'bible') {
      const res = await window.jsview.searchBible('KJV', insertQuery);
      setBibleResults(res.slice(0, 20));
    } else if (insertMode === 'song') {
      const res = await window.jsview.listSongs({ query: insertQuery });
      setSongResults(res.slice(0, 20));
    }
  };

  return (
    <div className="flex flex-col md:flex-row h-full overflow-hidden">
      {/* Left: Saved Presentations */}
      <div className="w-full md:w-64 border-b md:border-b-0 md:border-r border-[#1E293B] bg-[#0E1420] flex flex-col max-h-48 md:max-h-full">
        <div className="p-3 border-b border-[#1E293B] flex items-center justify-between">
          <span className="text-xs font-bold text-white flex items-center gap-1.5">
            <PresIcon className="w-4 h-4 text-amber-400" /> Presentations
          </span>
          <div className="flex gap-1">
            <button
              onClick={() => setShowTemplates(!showTemplates)}
              className="p-1.5 rounded-lg bg-[#161F30] hover:bg-[#1E293B] text-amber-300"
              title="Templates"
            >
              <LayoutTemplate className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => createFromTemplate()}
              className="p-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white"
              title="New Presentation"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {list.length === 0 ? (
            <p className="text-xs text-slate-500 p-4 text-center">No saved presentations. Click + or Templates.</p>
          ) : (
            list.map((p) => (
              <div
                key={p.id}
                onClick={() => openPres(p.id)}
                className={`p-2.5 rounded-lg cursor-pointer flex items-center justify-between text-xs ${
                  active?.id === p.id ? 'bg-[#9E3424] text-white' : 'bg-[#111827] text-slate-300 hover:bg-[#161F30]'
                }`}
              >
                <span className="truncate font-medium">{p.title}</span>
                <button
                  onClick={async (e) => {
                    e.stopPropagation();
                    const ok = await confirmAction({
                      title: 'Delete Presentation',
                      message: `Delete "${p.title}"?`,
                      confirmLabel: 'Delete',
                    });
                    if (!ok) return;
                    await window.jsview.deletePresentation(p.id);
                    if (active?.id === p.id) setActive(null);
                    loadList();
                    notify('Presentation deleted.', 'info');
                  }}
                  className="text-slate-400 hover:text-rose-300 ml-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Main Builder */}
      {showTemplates ? (
        <div className="flex-1 p-6 overflow-y-auto space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-white">Choose a Church Presentation Template</h3>
            <button onClick={() => setShowTemplates(false)} className="text-xs text-slate-400 hover:text-white">
              Close
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {TEMPLATES.map((tpl) => (
              <button
                key={tpl.name}
                onClick={() => createFromTemplate(tpl)}
                className="bg-[#111827] hover:bg-[#161F30] border border-[#232F46] hover:border-amber-500 rounded-xl p-4 text-left space-y-1.5"
              >
                <div className="text-sm font-bold text-white">{tpl.name}</div>
                <div className="text-[11px] text-amber-400">{tpl.slides.length} slides</div>
                <div className="text-[11px] text-slate-400 line-clamp-2">
                  {tpl.slides.map((s) => s.title).join(' • ')}
                </div>
              </button>
            ))}
          </div>
        </div>
      ) : !active ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center p-6 space-y-3">
          <PresIcon className="w-12 h-12 text-slate-600" />
          <h3 className="text-sm font-semibold text-slate-300">Presentation Builder</h3>
          <p className="text-xs text-slate-500 max-w-sm">
            Create PowerPoint-style worship decks with text, Bible verses, worship songs, images, and videos.
          </p>
          <div className="flex gap-2">
            <button
              onClick={() => createFromTemplate()}
              className="px-4 py-2 rounded-lg bg-[#9E3424] text-white text-xs font-semibold"
            >
              Blank Presentation
            </button>
            <button
              onClick={() => setShowTemplates(true)}
              className="px-4 py-2 rounded-lg bg-[#161F30] border border-[#232F46] text-amber-300 text-xs font-semibold"
            >
              Use Template
            </button>
          </div>
        </div>
      ) : (
        <div className="flex-1 flex flex-col overflow-hidden">
          <div className="px-4 md:px-5 py-3 border-b border-[#1E293B] bg-[#0F1522]/60 flex flex-wrap items-center justify-between gap-2">
            <input
              value={active.title}
              onChange={(e) => setActive({ ...active, title: e.target.value })}
              className="bg-[#161F30] border border-[#232F46] rounded-lg px-3 py-1.5 text-sm font-bold text-white w-64 md:w-80"
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => addSlide()}
                className="px-2.5 py-1.5 rounded-lg bg-[#161F30] hover:bg-[#1E293B] border border-[#232F46] text-xs text-slate-200 flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Slide
              </button>
              <button
                onClick={() => setInsertMode(insertMode === 'bible' ? null : 'bible')}
                className="px-2.5 py-1.5 rounded-lg bg-[#161F30] hover:bg-[#1E293B] border border-[#232F46] text-xs text-sky-300 flex items-center gap-1"
              >
                <BookOpen className="w-3.5 h-3.5" /> + Bible
              </button>
              <button
                onClick={() => setInsertMode(insertMode === 'song' ? null : 'song')}
                className="px-2.5 py-1.5 rounded-lg bg-[#161F30] hover:bg-[#1E293B] border border-[#232F46] text-xs text-rose-300 flex items-center gap-1"
              >
                <Music className="w-3.5 h-3.5" /> + Song
              </button>
              <button
                onClick={savePresentation}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1"
              >
                <Save className="w-3.5 h-3.5" /> Save
              </button>
              <button
                onClick={() => presentFrom(selectedSlideIdx)}
                className="px-3 py-1.5 rounded-lg bg-[#9E3424] hover:bg-[#b53c2a] text-white text-xs font-semibold flex items-center gap-1"
              >
                <Send className="w-3.5 h-3.5" /> Present ({selectedOutput})
              </button>
            </div>
          </div>

          {/* Bible/Song Insert Drawer */}
          {insertMode && (
            <div className="p-3 bg-[#111827] border-b border-[#232F46] space-y-2">
              <div className="flex gap-2">
                <input
                  value={insertQuery}
                  onChange={(e) => setInsertQuery(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && runInsertSearch()}
                  placeholder={insertMode === 'bible' ? 'Search Bible reference (e.g. Matthew 17:8)...' : 'Search worship song...'}
                  className="flex-1 bg-[#0B0F17] border border-[#232F46] rounded-lg px-3 py-1.5 text-xs text-white"
                />
                <button onClick={runInsertSearch} className="px-3 py-1.5 rounded-lg bg-[#9E3424] text-white text-xs font-semibold">
                  Search
                </button>
                <button onClick={() => setInsertMode(null)} className="px-2.5 py-1.5 text-xs text-slate-400">
                  Close
                </button>
              </div>
              <div className="max-h-36 overflow-y-auto space-y-1">
                {insertMode === 'bible' &&
                  bibleResults.map((v, i) => (
                    <button
                      key={i}
                      onClick={() => {
                        addSlide(`${v.book_name} ${v.chapter}:${v.verse}`, v.text, 'bible');
                        setInsertMode(null);
                      }}
                      className="w-full text-left px-2.5 py-1.5 rounded bg-[#0B0F17] hover:bg-[#161F30] text-xs text-slate-200 truncate"
                    >
                      <strong className="text-amber-400">{v.book_name} {v.chapter}:{v.verse}</strong> — {v.text}
                    </button>
                  ))}
                {insertMode === 'song' &&
                  songResults.map((s) => (
                    <button
                      key={s.id}
                      onClick={() => {
                        addSlide(`#${s.song_number} ${s.title}`, s.full_lyrics, 'song');
                        setInsertMode(null);
                      }}
                      className="w-full text-left px-2.5 py-1.5 rounded bg-[#0B0F17] hover:bg-[#161F30] text-xs text-slate-200 truncate"
                    >
                      <strong className="text-amber-400">#{s.song_number}</strong> {s.title}
                    </button>
                  ))}
              </div>
            </div>
          )}

          <div className="flex-1 flex overflow-hidden">
            {/* Slide Strip */}
            <div className="w-44 md:w-56 border-r border-[#1E293B] overflow-y-auto p-2 space-y-2 bg-[#0B0F17]">
              {slides.map((s, idx) => (
                <div
                  key={idx}
                  onClick={() => setSelectedSlideIdx(idx)}
                  className={`p-2.5 rounded-xl border cursor-pointer space-y-1 ${
                    selectedSlideIdx === idx ? 'border-amber-500 bg-[#161F30]' : 'border-[#232F46] bg-[#111827]'
                  }`}
                >
                  <div className="flex items-center justify-between text-[10px] text-amber-400 font-bold">
                    <span>SLIDE {idx + 1}</span>
                    <div className="flex gap-1">
                      <button onClick={(e) => { e.stopPropagation(); moveSlide(idx, -1); }}><ArrowUp className="w-3 h-3" /></button>
                      <button onClick={(e) => { e.stopPropagation(); moveSlide(idx, 1); }}><ArrowDown className="w-3 h-3" /></button>
                      <button onClick={(e) => { e.stopPropagation(); deleteSlide(idx); }} className="text-rose-400"><Trash2 className="w-3 h-3" /></button>
                    </div>
                  </div>
                  <div className="text-xs text-slate-200 line-clamp-2 font-telugu">{s.body || s.title || 'Empty slide'}</div>
                </div>
              ))}
            </div>

            {/* Slide Editor */}
            {currentSlide && (
              <div className="flex-1 p-4 md:p-6 overflow-y-auto space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-300 uppercase">Editing Slide {selectedSlideIdx + 1}</span>
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={() => pickSlideMedia('image')}
                      className="px-2.5 py-1.5 rounded bg-[#161F30] border border-[#232F46] text-xs text-slate-200 flex items-center gap-1"
                    >
                      <ImageIcon className="w-3.5 h-3.5" /> Image
                    </button>
                    <button
                      onClick={() => pickSlideMedia('video')}
                      className="px-2.5 py-1.5 rounded bg-[#161F30] border border-[#232F46] text-xs text-slate-200 flex items-center gap-1"
                    >
                      <Video className="w-3.5 h-3.5" /> Video
                    </button>
                    <button
                      onClick={duplicateSlide}
                      className="px-2.5 py-1.5 rounded bg-[#161F30] border border-[#232F46] text-xs text-slate-200 flex items-center gap-1"
                    >
                      <Copy className="w-3.5 h-3.5" /> Duplicate
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Slide Title / Header</label>
                  <input
                    value={currentSlide.title}
                    onChange={(e) => updateCurrentSlide({ title: e.target.value })}
                    className="w-full bg-[#111827] border border-[#232F46] rounded-lg px-3 py-2 text-xs text-white font-telugu"
                  />
                </div>

                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Slide Content (Telugu &amp; English)</label>
                  <textarea
                    rows={8}
                    value={currentSlide.body}
                    onChange={(e) => updateCurrentSlide({ body: e.target.value })}
                    className="w-full bg-[#111827] border border-[#232F46] rounded-xl p-3 text-sm text-white font-telugu"
                  />
                </div>

                {currentSlide.media_path && (
                  <div className="bg-[#111827] border border-[#232F46] rounded-lg p-3 flex items-center justify-between text-xs">
                    <span className="text-slate-300 truncate">Attached ({currentSlide.slide_type}): {currentSlide.media_path}</span>
                    <button
                      onClick={() => updateCurrentSlide({ slide_type: 'text', media_path: '' })}
                      className="text-rose-400 ml-2"
                    >
                      Remove
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
