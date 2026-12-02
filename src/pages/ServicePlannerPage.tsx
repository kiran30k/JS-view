import React, { useEffect, useRef, useState } from 'react';
import { CalendarDays, Plus, Trash2, ArrowUp, ArrowDown, Save, Send } from 'lucide-react';
import type { OutputId, ServicePlan, ServicePlanItem, SlideContent } from '../types/jsview';

interface ServicePlannerPageProps {
  selectedOutput: OutputId;
  onSendQueue: (slides: SlideContent[], index: number) => void;
}

const DEFAULT_ORDER_TEMPLATES: ServicePlanItem[] = [
  { id: '1', item_type: 'prayer', title: 'Opening Prayer', subtitle: 'Praise & Invocation' },
  { id: '2', item_type: 'song', title: 'Opening Song', subtitle: 'Congregational Worship' },
  { id: '3', item_type: 'song', title: 'Worship Songs', subtitle: 'Congregational Worship Songs' },
  { id: '4', item_type: 'bible', title: 'Scripture Reading', subtitle: 'Responsive Bible Reading' },
  { id: '5', item_type: 'sermon', title: 'Sermon / Message', subtitle: 'Word of God' },
  { id: '6', item_type: 'song', title: 'Special Song', subtitle: 'Youth / Choir' },
  { id: '7', item_type: 'announcement', title: 'Church Announcements', subtitle: 'Weekly Updates' },
  { id: '8', item_type: 'prayer', title: 'Closing Prayer & Benediction', subtitle: 'Dismissal' },
];

export const ServicePlannerPage: React.FC<ServicePlannerPageProps> = ({ selectedOutput, onSendQueue }) => {
  const [plans, setPlans] = useState<ServicePlan[]>([]);
  const [active, setActive] = useState<ServicePlan | null>(null);
  const initialStaggerDoneRef = useRef(false);
  const itemCount = active?.items?.length || 0;
  const shouldStaggerSchedule = !initialStaggerDoneRef.current;
  useEffect(() => {
    if (itemCount > 0 && !initialStaggerDoneRef.current) {
      initialStaggerDoneRef.current = true;
    }
  }, [itemCount]);

  const load = async () => {
    const res = await window.jsview.listServicePlans();
    setPlans(res);
  };

  useEffect(() => {
    load();
  }, []);

  const createPlan = () => {
    setActive({
      id: 0,
      title: 'Sunday Worship Service',
      service_date: new Date().toISOString().slice(0, 10),
      items: DEFAULT_ORDER_TEMPLATES.map((t) => ({ ...t, id: `${Date.now()}-${t.id}` })),
      updated_at: '',
    });
  };

  const addItem = (item_type: ServicePlanItem['item_type']) => {
    if (!active) return;
    setActive({
      ...active,
      items: [
        ...active.items,
        {
          id: String(Date.now()),
          item_type,
          title: `New ${item_type.toUpperCase()}`,
          subtitle: '',
        },
      ],
    });
  };

  const moveItem = (idx: number, dir: -1 | 1) => {
    if (!active) return;
    const target = idx + dir;
    if (target < 0 || target >= active.items.length) return;
    const copy = [...active.items];
    [copy[idx], copy[target]] = [copy[target], copy[idx]];
    setActive({ ...active, items: copy });
  };

  const savePlan = async () => {
    if (!active) return;
    const res = await window.jsview.saveServicePlan(active);
    await load();
    setActive({ ...active, id: res.id });
  };

  const presentItem = (item: ServicePlanItem, idx: number) => {
    if (!active) return;
    const slides: SlideContent[] = active.items.map((it) => ({
      id: `plan-${it.id}`,
      sourceType: it.item_type === 'bible' ? 'bible' : it.item_type === 'song' ? 'song' : 'custom',
      title: it.title,
      subtitle: `${active.title} • ${it.item_type.toUpperCase()}`,
      body: it.subtitle ? `${it.title}\n${it.subtitle}` : it.title,
    }));
    onSendQueue(slides, idx);
  };

  return (
    <div className="flex h-full overflow-hidden">
      {/* Saved Plans */}
      <div className="w-64 border-r border-[#1E293B] bg-[#0E1420] flex flex-col">
        <div className="p-3 border-b border-[#1E293B] flex items-center justify-between">
          <span className="text-xs font-bold text-white flex items-center gap-1.5">
            <CalendarDays className="w-4 h-4 text-emerald-400" /> Service Plans
          </span>
          <button onClick={createPlan} className="p-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white">
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {plans.map((p) => (
            <div
              key={p.id}
              onClick={() => setActive(p)}
              className={`p-2.5 rounded-lg cursor-pointer flex items-center justify-between text-xs ${
                active?.id === p.id ? 'bg-[#9E3424] text-white' : 'bg-[#111827] text-slate-300 hover:bg-[#161F30]'
              }`}
            >
              <div className="min-w-0">
                <div className="font-semibold truncate">{p.title}</div>
                <div className="text-[10px] opacity-75">{p.service_date}</div>
              </div>
              <button
                onClick={async (e) => {
                  e.stopPropagation();
                  await window.jsview.deleteServicePlan(p.id);
                  if (active?.id === p.id) setActive(null);
                  load();
                }}
                className="text-slate-400 hover:text-rose-300"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Plan Editor */}
      {!active ? (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-3">
          <CalendarDays className="w-12 h-12 text-slate-600" />
          <h3 className="text-sm font-semibold text-slate-300">Church Service Planner</h3>
          <p className="text-xs text-slate-500 max-w-sm">
            Prepare Sunday worship orders, prayer meetings, and special programmes for rapid live switching.
          </p>
          <button onClick={createPlan} className="px-4 py-2 rounded-lg bg-[#9E3424] text-white text-xs font-semibold">
            Create New Service Plan
          </button>
        </div>
      ) : (
        <div className="flex-1 flex flex-col overflow-hidden">
          <div className="px-6 py-3 border-b border-[#1E293B] bg-[#0F1522]/60 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <input
                value={active.title}
                onChange={(e) => setActive({ ...active, title: e.target.value })}
                className="bg-[#161F30] border border-[#232F46] rounded-lg px-3 py-1.5 text-sm font-bold text-white"
              />
              <input
                type="date"
                value={active.service_date}
                onChange={(e) => setActive({ ...active, service_date: e.target.value })}
                className="bg-[#161F30] border border-[#232F46] rounded-lg px-2.5 py-1.5 text-xs text-white"
              />
            </div>
            <button
              onClick={savePlan}
              className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" /> Save Plan
            </button>
          </div>

          <div className="px-6 py-2.5 border-b border-[#1E293B] flex flex-wrap gap-1.5 bg-[#0B0F17]">
            {(['prayer', 'song', 'bible', 'sermon', 'presentation', 'announcement'] as const).map((t) => (
              <button
                key={t}
                onClick={() => addItem(t)}
                className="px-2.5 py-1 rounded bg-[#161F30] hover:bg-[#1E293B] border border-[#232F46] text-[11px] text-slate-200 capitalize"
              >
                + {t}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-6 space-y-2">
            {active.items.map((item, idx) => (
              <div
                key={item.id}
                style={shouldStaggerSchedule && idx < 12 ? ({ '--stagger-index': idx } as React.CSSProperties) : undefined}
                className={`bg-[#111827] border border-[#232F46] rounded-xl p-3 flex items-center gap-3 ${
                  shouldStaggerSchedule && idx < 12 ? 'anim-list-stagger' : ''
                }`}
              >
                <span className="w-6 h-6 rounded-full bg-[#161F30] text-amber-400 text-xs font-bold flex items-center justify-center shrink-0">
                  {idx + 1}
                </span>
                <span className="px-2 py-0.5 rounded bg-slate-800 text-[10px] uppercase font-bold text-slate-300 w-24 text-center shrink-0">
                  {item.item_type}
                </span>
                <input
                  value={item.title}
                  onChange={(e) => {
                    const copy = [...active.items];
                    copy[idx].title = e.target.value;
                    setActive({ ...active, items: copy });
                  }}
                  className="flex-1 bg-[#0B0F17] border border-[#232F46] rounded px-2.5 py-1.5 text-xs text-white font-telugu"
                />
                <input
                  value={item.subtitle || ''}
                  onChange={(e) => {
                    const copy = [...active.items];
                    copy[idx].subtitle = e.target.value;
                    setActive({ ...active, items: copy });
                  }}
                  placeholder="Notes / Reference..."
                  className="w-48 bg-[#0B0F17] border border-[#232F46] rounded px-2.5 py-1.5 text-xs text-slate-300 font-telugu"
                />
                <button onClick={() => moveItem(idx, -1)} className="p-1 text-slate-400 hover:text-white"><ArrowUp className="w-3.5 h-3.5" /></button>
                <button onClick={() => moveItem(idx, 1)} className="p-1 text-slate-400 hover:text-white"><ArrowDown className="w-3.5 h-3.5" /></button>
                <button
                  onClick={() => presentItem(item, idx)}
                  className="px-3 py-1.5 rounded-lg bg-[#9E3424] hover:bg-[#b53c2a] text-white text-xs font-semibold flex items-center gap-1"
                >
                  <Send className="w-3 h-3" /> {selectedOutput}
                </button>
                <button
                  onClick={() => setActive({ ...active, items: active.items.filter((_, i) => i !== idx) })}
                  className="p-1 text-rose-400 hover:text-rose-300"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
