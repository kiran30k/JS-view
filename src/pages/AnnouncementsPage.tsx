import React, { useEffect, useState } from 'react';
import { Megaphone, Plus, Trash2, Send, Save, Edit3, Image as ImageIcon } from 'lucide-react';
import type { Announcement, OutputId, SlideContent } from '../types/jsview';
import { useUi } from '../components/ToastContext';

interface AnnouncementsPageProps {
  selectedOutput: OutputId;
  onSendSlide: (slide: SlideContent) => void;
}

export const AnnouncementsPage: React.FC<AnnouncementsPageProps> = ({ selectedOutput, onSendSlide }) => {
  const { notify, confirmAction } = useUi();
  const [items, setItems] = useState<Announcement[]>([]);
  const [editId, setEditId] = useState<number>(0);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [eventTime, setEventTime] = useState('');
  const [imagePath, setImagePath] = useState('');
  const [template, setTemplate] = useState<'classic' | 'modern' | 'lower-third' | 'urgent'>('modern');

  const load = async () => {
    const res = await window.jsview.listAnnouncements();
    setItems(res);
  };

  useEffect(() => {
    load();
  }, []);

  const resetForm = () => {
    setEditId(0);
    setTitle('');
    setDescription('');
    setEventDate('');
    setEventTime('');
    setImagePath('');
    setTemplate('modern');
  };

  const handleSave = async () => {
    if (!title.trim()) {
      notify('Please enter an announcement title.', 'error');
      return;
    }
    await window.jsview.saveAnnouncement({
      id: editId || undefined,
      title,
      description,
      event_date: eventDate,
      event_time: eventTime,
      image_path: imagePath,
      template,
    });
    notify(editId ? 'Announcement updated!' : 'Announcement saved!', 'success');
    resetForm();
    load();
  };

  const startEdit = (a: Announcement) => {
    setEditId(a.id);
    setTitle(a.title);
    setDescription(a.description);
    setEventDate(a.event_date);
    setEventTime(a.event_time);
    setImagePath(a.image_path || '');
    setTemplate(a.template);
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setImagePath(String(reader.result || ''));
    reader.readAsDataURL(file);
  };

  const presentAnnouncement = (a: Announcement, asLowerThird: boolean) => {
    const meta = [a.event_date, a.event_time].filter(Boolean).join(' • ');
    onSendSlide({
      id: `ann-${a.id}-${asLowerThird ? 'lt' : 'fs'}`,
      sourceType: 'announcement',
      sourceId: a.id,
      title: a.title,
      subtitle: 'Church Announcement',
      body: `${a.title}\n${a.description}`,
      reference: meta,
      mediaPath: a.image_path || undefined,
      mediaType: a.image_path ? 'image' : undefined,
      lowerThird: asLowerThird,
    });
  };

  return (
    <div className="p-4 md:p-6 space-y-6 overflow-y-auto h-full">
      <div className="flex items-center gap-2">
        <Megaphone className="w-5 h-5 text-orange-400" />
        <h2 className="text-xl font-bold text-white">Church Announcements</h2>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-[#111827] border border-[#232F46] rounded-xl p-4 space-y-3 anim-section-in-1">
          <div className="flex items-center justify-between">
            <div className="text-xs font-bold text-slate-200 uppercase flex items-center gap-1.5">
              <Plus className="w-4 h-4 text-emerald-400" /> {editId ? 'Edit Announcement' : 'New Announcement'}
            </div>
            {editId > 0 && (
              <button onClick={resetForm} className="text-[11px] text-slate-400 hover:text-white">
                Cancel
              </button>
            )}
          </div>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Announcement Title..."
            className="w-full bg-[#0B0F17] border border-[#232F46] rounded-lg px-3 py-2 text-xs text-white font-telugu"
          />
          <textarea
            rows={4}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Details in English or Telugu..."
            className="w-full bg-[#0B0F17] border border-[#232F46] rounded-lg px-3 py-2 text-xs text-white font-telugu"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              type="date"
              value={eventDate}
              onChange={(e) => setEventDate(e.target.value)}
              className="bg-[#0B0F17] border border-[#232F46] rounded-lg px-2.5 py-2 text-xs text-white"
            />
            <input
              type="time"
              value={eventTime}
              onChange={(e) => setEventTime(e.target.value)}
              className="bg-[#0B0F17] border border-[#232F46] rounded-lg px-2.5 py-2 text-xs text-white"
            />
          </div>
          <select
            value={template}
            onChange={(e) => setTemplate(e.target.value as 'classic' | 'modern' | 'lower-third' | 'urgent')}
            className="w-full bg-[#0B0F17] border border-[#232F46] rounded-lg px-3 py-2 text-xs text-white"
          >
            <option value="modern">Modern Full-Screen</option>
            <option value="classic">Classic Sanctuary</option>
            <option value="lower-third">Lower-Third Banner</option>
            <option value="urgent">Special Notice</option>
          </select>

          <label className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[#0B0F17] border border-[#232F46] text-xs text-slate-300 cursor-pointer hover:border-slate-500">
            <ImageIcon className="w-4 h-4 text-teal-400" />
            <span>{imagePath ? 'Change Event Image' : 'Attach Event Image (optional)'}</span>
            <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
          </label>

          <button
            onClick={handleSave}
            className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
          >
            <Save className="w-3.5 h-3.5" /> {editId ? 'Update Announcement' : 'Save Announcement'}
          </button>
        </div>

        <div className="lg:col-span-2 space-y-3 anim-section-in-2">
          {items.length === 0 ? (
            <div className="bg-[#111827] border border-[#232F46] rounded-xl p-8 text-center text-xs text-slate-500">
              No announcements added yet.
            </div>
          ) : (
            items.map((a) => (
              <div key={a.id} className="bg-[#111827] border border-[#232F46] rounded-xl p-4 space-y-2 anim-card-lift">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-white font-telugu">{a.title}</h3>
                    <p className="text-xs text-slate-300 mt-1 whitespace-pre-wrap font-telugu">{a.description}</p>
                    {(a.event_date || a.event_time) && (
                      <div className="text-[11px] text-amber-400 mt-1">
                        {a.event_date} {a.event_time}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button onClick={() => startEdit(a)} className="text-slate-400 hover:text-white p-1">
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={async () => {
                        const ok = await confirmAction({
                          title: 'Delete Announcement',
                          message: `Delete "${a.title}"?`,
                          confirmLabel: 'Delete',
                        });
                        if (!ok) return;
                        await window.jsview.deleteAnnouncement(a.id);
                        notify('Announcement deleted.', 'info');
                        load();
                      }}
                      className="text-slate-500 hover:text-rose-400 p-1"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 pt-2">
                  <button
                    onClick={() => presentAnnouncement(a, false)}
                    className="px-3 py-1.5 rounded-lg bg-[#9E3424] hover:bg-[#b53c2a] text-white text-xs font-semibold flex items-center gap-1"
                  >
                    <Send className="w-3 h-3" /> Full Screen ({selectedOutput})
                  </button>
                  <button
                    onClick={() => presentAnnouncement(a, true)}
                    className="px-3 py-1.5 rounded-lg bg-[#161F30] hover:bg-[#1E293B] border border-[#232F46] text-xs text-amber-300 font-semibold"
                  >
                    Lower-Third ({selectedOutput})
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
