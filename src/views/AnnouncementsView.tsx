import React, { useMemo, useState } from 'react';
import { Plus, Pin, Pencil, Trash2, X } from 'lucide-react';
import { ConfirmModal } from '../components/ConfirmModal';
import { logAudit, removeDocument, upsertDocument } from '../lib/dataService';
import { sanitizeId } from '../lib/constants';
import type {
  Announcement,
  AnnouncementAudience,
  AnnouncementCategory,
  ClassRecord,
  ErpUser,
} from '../types';

interface AnnouncementsViewProps {
  currentUser: ErpUser;
  classes: ClassRecord[];
  announcements: Announcement[];
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export const AnnouncementsView: React.FC<AnnouncementsViewProps> = ({
  currentUser,
  classes,
  announcements,
  onRefresh,
  onNotify,
}) => {
  const canManage = currentUser.role === 'admin';
  const [formOpen, setFormOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Announcement | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    id: '',
    title: '',
    category: 'General' as AnnouncementCategory,
    body: '',
    audience: 'all' as AnnouncementAudience,
    targetClassId: '',
    targetDate: '',
    isPinned: false,
  });

  const visible = useMemo(() => {
    if (currentUser.role === 'admin') return announcements;
    if (currentUser.role === 'teacher') {
      return announcements.filter((a) => a.audience !== 'parents');
    }
    return announcements.filter((a) => a.audience !== 'teachers');
  }, [announcements, currentUser.role]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim() || !form.body.trim()) {
      onNotify('error', 'Title and announcement message are required.');
      return;
    }
    setSaving(true);
    try {
      const now = new Date().toISOString();
      const existing = announcements.find((a) => a.id === form.id);
      const record: Announcement = {
        id: form.id || sanitizeId(`ann_${Date.now()}`),
        title: form.title.trim(),
        category: form.category,
        body: form.body.trim(),
        audience: form.audience,
        targetClassId: form.audience === 'class' ? form.targetClassId : '',
        targetDate: form.targetDate,
        isPinned: form.isPinned,
        authorName: currentUser.displayName,
        authorRole: currentUser.role,
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      };
      await upsertDocument('announcements', record);
      await logAudit({
        action: form.id ? 'Updated Announcement' : 'Published Announcement',
        module: 'Announcements',
        actorName: currentUser.displayName,
        actorRole: currentUser.role,
        details: `${record.title} (${record.audience})`,
      });
      await onRefresh();
      setFormOpen(false);
      onNotify('success', 'Announcement published.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save announcement.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">School Notice Board</h2>
          <p className="text-xs text-slate-500">{visible.length} announcements</p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => {
              setForm({
                id: '',
                title: '',
                category: 'General',
                body: '',
                audience: 'all',
                targetClassId: '',
                targetDate: '',
                isPinned: false,
              });
              setFormOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Publish Notice
          </button>
        )}
      </div>

      <div className="space-y-3">
        {visible.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
            No announcements published yet.
          </div>
        ) : (
          visible.map((ann) => (
            <div key={ann.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-emerald-700">
                    {ann.isPinned ? 'Pinned · ' : ''}
                    {ann.category} · Audience: <span className="capitalize">{ann.audience}</span>
                    {ann.targetDate ? ` · ${ann.targetDate}` : ''}
                  </p>
                  <h3 className="text-base font-bold text-slate-900 mt-0.5">{ann.title}</h3>
                </div>
                {canManage && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={async () => {
                        await upsertDocument('announcements', {
                          ...ann,
                          isPinned: !ann.isPinned,
                          updatedAt: new Date().toISOString(),
                        });
                        await onRefresh();
                      }}
                      title={ann.isPinned ? 'Unpin' : 'Pin'}
                      className={`p-1.5 rounded-lg cursor-pointer ${
                        ann.isPinned ? 'text-amber-600 bg-amber-50' : 'text-slate-400 hover:bg-slate-100'
                      }`}
                    >
                      <Pin className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setForm({
                          id: ann.id,
                          title: ann.title,
                          category: ann.category,
                          body: ann.body,
                          audience: ann.audience,
                          targetClassId: ann.targetClassId || '',
                          targetDate: ann.targetDate || '',
                          isPinned: ann.isPinned,
                        });
                        setFormOpen(true);
                      }}
                      className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-sky-700 cursor-pointer"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(ann)}
                      className="p-1.5 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
              <p className="text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">
                {ann.body}
              </p>
              <p className="text-[11px] text-slate-400">
                Posted by {ann.authorName || 'Admin'} on{' '}
                {new Date(ann.createdAt).toLocaleDateString('en-GB')}
              </p>
            </div>
          ))
        )}
      </div>

      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-lg w-full p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-slate-900">
                {form.id ? 'Edit Announcement' : 'Publish Announcement'}
              </h3>
              <button type="button" onClick={() => setFormOpen(false)} className="text-slate-400 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Title *</label>
                <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                  <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as AnnouncementCategory })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white">
                    {['General', 'Holiday', 'Examination', 'Parent Meeting', 'Event', 'Emergency'].map((cat) => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Audience</label>
                  <select value={form.audience} onChange={(e) => setForm({ ...form, audience: e.target.value as AnnouncementAudience })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white">
                    <option value="all">All</option>
                    <option value="teachers">Teachers Only</option>
                    <option value="parents">Parents Only</option>
                    <option value="class">Specific Class</option>
                  </select>
                </div>
              </div>
              {form.audience === 'class' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Target Class</label>
                  <select value={form.targetClassId} onChange={(e) => setForm({ ...form, targetClassId: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white">
                    <option value="">Select Class</option>
                    {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Message *</label>
                <textarea required rows={4} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
              </div>
              <div className="grid grid-cols-2 gap-3 items-center">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Event / Notice Date</label>
                  <input type="date" value={form.targetDate} onChange={(e) => setForm({ ...form, targetDate: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 mt-5">
                  <input type="checkbox" checked={form.isPinned} onChange={(e) => setForm({ ...form, isPinned: e.target.checked })} />
                  Pin to top of notice board
                </label>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button type="button" onClick={() => setFormOpen(false)} className="px-4 py-2 rounded-lg text-sm font-medium bg-slate-100 text-slate-700 cursor-pointer">Cancel</button>
                <button type="submit" disabled={saving} className="px-4 py-2 rounded-lg text-sm font-semibold bg-emerald-700 text-white hover:bg-emerald-800 cursor-pointer">
                  {saving ? 'Saving...' : 'Publish'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Announcement"
        description={`Delete "${deleteTarget?.title}"?`}
        confirmLabel="Delete"
        onConfirm={async () => {
          if (!deleteTarget) return;
          await removeDocument('announcements', deleteTarget.id);
          await onRefresh();
          setDeleteTarget(null);
          onNotify('success', 'Announcement deleted.');
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
