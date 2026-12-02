import React, { useEffect, useRef, useState } from 'react';
import { Film, Upload, Search, Trash2, Send, Image as ImageIcon, Music } from 'lucide-react';
import type { MediaFile, OutputId, SlideContent } from '../types/jsview';
import { useUi } from '../components/ToastContext';
import { CardGridSkeleton } from '../components/Skeleton';

interface MediaLibraryPageProps {
  selectedOutput: OutputId;
  onSendSlide: (slide: SlideContent) => void;
}

function toMediaUrl(src: string): string {
  if (!src) return '';
  if (src.startsWith('blob:') || src.startsWith('data:') || src.startsWith('http://') || src.startsWith('https://')) {
    return src;
  }
  return `file://${src.replace(/\\/g, '/')}`;
}

export const MediaLibraryPage: React.FC<MediaLibraryPageProps> = ({ selectedOutput, onSendSlide }) => {
  const { notify, confirmAction } = useUi();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [items, setItems] = useState<MediaFile[]>([]);
  const [loadingMedia, setLoadingMedia] = useState(true);
  const [folder, setFolder] = useState('All');
  const [query, setQuery] = useState('');
  const [previewItem, setPreviewItem] = useState<MediaFile | null>(null);

  const load = async () => {
    setLoadingMedia(true);
    try {
      const res = await window.jsview.listMedia(folder, query);
      setItems(res);
    } finally {
      setLoadingMedia(false);
    }
  };

  useEffect(() => {
    load();
  }, [folder, query]);

  const handleImport = async () => {
    const files = await window.jsview.openFileDialog({
      multiSelections: true,
      filters: [{ name: 'Media Files', extensions: ['jpg', 'jpeg', 'png', 'webp', 'mp4', 'mp3'] }],
    });
    if (files && files.length > 0) {
      await window.jsview.importMediaFiles(files, folder === 'All' ? 'General' : folder);
      notify(`Imported ${files.length} media file(s).`, 'success');
      load();
    } else {
      fileInputRef.current?.click();
    }
  };

  const handleRemove = async (item: MediaFile) => {
    const ok = await confirmAction({
      title: 'Remove Media',
      message: `Remove "${item.name}" from JS VIEW Media Library?`,
      confirmLabel: 'Remove',
    });
    if (!ok) return;
    await window.jsview.deleteMediaRecord(item.id);
    if (previewItem?.id === item.id) setPreviewItem(null);
    notify('Media removed.', 'info');
    load();
  };

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".jpg,.jpeg,.png,.webp,.mp4,.mp3"
        className="hidden"
        onChange={async (e) => {
          const fileList = Array.from(e.target.files || []);
          if (fileList.length > 0) {
            await (window.jsview.importMediaFiles as (f: File[] | string[], folder: string) => Promise<unknown>)(
              fileList,
              folder === 'All' ? 'General' : folder
            );
            notify(`Saved ${fileList.length} media file(s) to persistent storage!`, 'success');
            load();
          }
          e.target.value = '';
        }}
      />

      <div className="px-4 md:px-6 py-3 border-b border-[#1E293B] bg-[#0F1522]/60 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Film className="w-5 h-5 text-teal-400" />
          <h2 className="text-base font-bold text-white">Media Library</h2>
          <select
            value={folder}
            onChange={(e) => setFolder(e.target.value)}
            className="ml-2 bg-[#161F30] border border-[#232F46] rounded-lg px-2.5 py-1 text-xs text-slate-200"
          >
            <option value="All">All Folders</option>
            <option value="General">General</option>
            <option value="Worship">Worship</option>
            <option value="Backgrounds">Backgrounds</option>
            <option value="Audio">Audio</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search media..."
              className="bg-[#161F30] border border-[#232F46] rounded-lg pl-8 pr-3 py-1.5 text-xs text-white"
            />
          </div>
          <button
            onClick={handleImport}
            className="px-3 py-1.5 rounded-lg bg-[#9E3424] hover:bg-[#b53c2a] text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <Upload className="w-3.5 h-3.5" /> Import Media
          </button>
        </div>
      </div>

      <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
        <div className="flex-1 overflow-y-auto p-4 md:p-5">
          {loadingMedia ? (
            <CardGridSkeleton count={8} />
          ) : items.length === 0 ? (
            <div className="text-center py-12 space-y-2">
              <Film className="w-10 h-10 text-slate-600 mx-auto" />
              <p className="text-xs text-slate-400">No media files imported yet. Supports JPG, PNG, WebP, MP4, MP3 (persisted in IndexedDB / SQLite).</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
              {items.map((m) => (
                <div
                  key={m.id}
                  onClick={() => setPreviewItem(m)}
                  className={`bg-[#111827] border rounded-xl overflow-hidden cursor-pointer transition-all ${
                    previewItem?.id === m.id ? 'border-amber-500' : 'border-[#232F46] hover:border-slate-500'
                  }`}
                >
                  <div className="aspect-video bg-black flex items-center justify-center overflow-hidden">
                    {m.media_type === 'image' ? (
                      <img src={toMediaUrl(m.file_path)} alt={m.name} className="w-full h-full object-cover" />
                    ) : m.media_type === 'video' ? (
                      <Film className="w-8 h-8 text-sky-400" />
                    ) : (
                      <Music className="w-8 h-8 text-amber-400" />
                    )}
                  </div>
                  <div className="p-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-white truncate">{m.name}</div>
                      <div className="text-[10px] text-slate-500 uppercase">{m.media_type} • {m.folder}</div>
                    </div>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRemove(m);
                      }}
                      className="text-slate-500 hover:text-rose-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {previewItem && (
          <div className="w-full md:w-72 border-t md:border-t-0 md:border-l border-[#1E293B] bg-[#0E1420] p-4 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="text-xs font-bold text-white truncate">{previewItem.name}</div>
              <div className="aspect-video bg-black rounded-lg overflow-hidden border border-[#232F46] flex items-center justify-center">
                {previewItem.media_type === 'image' && (
                  <img src={toMediaUrl(previewItem.file_path)} className="w-full h-full object-contain" />
                )}
                {previewItem.media_type === 'video' && (
                  <video src={toMediaUrl(previewItem.file_path)} controls className="w-full h-full" />
                )}
                {previewItem.media_type === 'audio' && (
                  <audio src={toMediaUrl(previewItem.file_path)} controls className="w-full px-2" />
                )}
              </div>
              <div className="text-[11px] text-slate-400">Size: {(previewItem.size_bytes / 1024).toFixed(1)} KB</div>
            </div>

            <div className="space-y-2 pt-3">
              {previewItem.media_type !== 'audio' && (
                <>
                  <button
                    onClick={() =>
                      onSendSlide({
                        id: `media-${previewItem.id}`,
                        sourceType: 'media',
                        title: previewItem.name,
                        body: '',
                        mediaPath: previewItem.file_path,
                        mediaType: previewItem.media_type,
                      })
                    }
                    className="w-full py-2 rounded-lg bg-[#9E3424] hover:bg-[#b53c2a] text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                  >
                    <Send className="w-3.5 h-3.5" /> Present on {selectedOutput.toUpperCase()}
                  </button>
                  <button
                    onClick={() => {
                      window.jsview.updateOutputStyle(selectedOutput, {
                        backgroundType: previewItem.media_type,
                        backgroundValue: previewItem.file_path,
                      });
                      notify(`Set as ${selectedOutput} background`, 'success');
                    }}
                    className="w-full py-2 rounded-lg bg-[#161F30] hover:bg-[#1E293B] border border-[#232F46] text-xs text-slate-200 flex items-center justify-center gap-1.5"
                  >
                    <ImageIcon className="w-3.5 h-3.5" /> Set as Output Background
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
