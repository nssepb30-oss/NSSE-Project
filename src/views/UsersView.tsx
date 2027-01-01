import React, { useState } from 'react';
import { Plus, Pencil, CheckCircle2, XCircle, X, KeyRound } from 'lucide-react';
import { hashPasswordOnServer } from '../lib/authApi';
import { logAudit, upsertDocument } from '../lib/dataService';
import { sanitizeId } from '../lib/constants';
import type {
  ErpUser,
  PasswordResetRequest,
  StaffRecord,
  StudentRecord,
  UserRole,
} from '../types';

interface UsersViewProps {
  currentUser: ErpUser;
  users: ErpUser[];
  staff: StaffRecord[];
  students: StudentRecord[];
  resetRequests: PasswordResetRequest[];
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export const UsersView: React.FC<UsersViewProps> = ({
  currentUser,
  users,
  staff,
  students,
  resetRequests,
  onRefresh,
  onNotify,
}) => {
  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    id: '',
    username: '',
    role: 'parent' as UserRole,
    displayName: '',
    email: '',
    password: '',
    linkedEntityId: '',
    linkedStudentIds: [] as string[],
    isActive: true,
  });

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const uname = form.username.trim();
    if (uname.length < 3 || !form.displayName.trim()) {
      onNotify('error', 'Username (min 3 chars) and Display Name are required.');
      return;
    }
    const existing = users.find((u) => u.id === form.id);
    if (!existing && form.password.length < 6) {
      onNotify('error', 'Password must be at least 6 characters for new accounts.');
      return;
    }
    setSaving(true);
    try {
      const now = new Date().toISOString();
      let hash = existing?.passwordHash || '';
      let salt = existing?.passwordSalt || '';
      if (form.password) {
        const res = await hashPasswordOnServer(form.password);
        hash = res.hash;
        salt = res.salt;
      }
      const userId = existing?.id || sanitizeId(`usr_${uname}_${Date.now()}`);
      const record: ErpUser = {
        id: userId,
        username: uname,
        role: form.role,
        displayName: form.displayName.trim(),
        email: form.email.trim(),
        linkedEntityId: form.role === 'teacher' ? form.linkedEntityId : '',
        linkedStudentIds: form.role === 'parent' ? form.linkedStudentIds.slice(0, 20) : [],
        passwordHash: hash,
        passwordSalt: salt,
        mustChangePassword: existing ? existing.mustChangePassword : false,
        isActive: form.isActive,
        firebaseUid: existing?.firebaseUid || '',
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      };
      await upsertDocument('erp_users', record);
      await logAudit({
        action: existing ? 'Updated User Account' : 'Created User Account',
        module: 'User Accounts',
        actorName: currentUser.displayName,
        actorRole: currentUser.role,
        details: `${record.username} (${record.role})`,
      });
      await onRefresh();
      setFormOpen(false);
      onNotify('success', `Account "${record.username}" saved.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save user account.');
    } finally {
      setSaving(false);
    }
  };

  const handleResolveRequest = async (
    req: PasswordResetRequest,
    status: 'resolved' | 'dismissed'
  ) => {
    try {
      await upsertDocument('password_reset_requests', {
        ...req,
        status,
        resolvedAt: new Date().toISOString(),
      });
      await logAudit({
        action: `Reset Request ${status}`,
        module: 'User Accounts',
        actorName: currentUser.displayName,
        actorRole: currentUser.role,
        details: `Marked reset request for "${req.username}" as ${status}.`,
      });
      await onRefresh();
      onNotify('success', `Request marked as ${status}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to update request.');
    }
  };

  const pendingRequests = resetRequests.filter((r) => r.status === 'pending');

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Pending Reset Requests Queue */}
      {pendingRequests.length > 0 && (
        <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-amber-900 font-semibold text-sm">
            <KeyRound className="w-4 h-4 text-amber-600" />
            Pending Password Reset Requests ({pendingRequests.length})
          </div>
          <div className="space-y-2">
            {pendingRequests.map((req) => (
              <div
                key={req.id}
                className="bg-white border border-amber-200/80 rounded-lg p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="text-xs">
                  <p className="font-bold text-slate-900">
                    {req.username} · <span className="capitalize">{req.role}</span>
                  </p>
                  <p className="text-slate-600">
                    {req.contactInfo ? `Contact: ${req.contactInfo} · ` : ''}
                    {req.note || 'No additional note'}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      const target = users.find((u) => u.username.toLowerCase() === req.username.toLowerCase());
                      if (target) {
                        setForm({
                          id: target.id,
                          username: target.username,
                          role: target.role,
                          displayName: target.displayName,
                          email: target.email || '',
                          password: '',
                          linkedEntityId: target.linkedEntityId || '',
                          linkedStudentIds: target.linkedStudentIds || [],
                          isActive: target.isActive,
                        });
                        setFormOpen(true);
                      } else {
                        onNotify('info', `No account found matching username "${req.username}".`);
                      }
                    }}
                    className="px-2.5 py-1 rounded-md bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    Reset Password
                  </button>
                  <button
                    type="button"
                    onClick={() => handleResolveRequest(req, 'resolved')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    Resolved
                  </button>
                  <button
                    type="button"
                    onClick={() => handleResolveRequest(req, 'dismissed')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-slate-200 text-slate-500 text-xs font-semibold cursor-pointer"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    Dismiss
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Portal User Accounts</h2>
          <p className="text-xs text-slate-500">{users.length} accounts configured</p>
        </div>
        <button
          type="button"
          onClick={() => {
            setForm({
              id: '',
              username: '',
              role: 'parent',
              displayName: '',
              email: '',
              password: '',
              linkedEntityId: '',
              linkedStudentIds: [],
              isActive: true,
            });
            setFormOpen(true);
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Create Account
        </button>
      </div>

      {/* Users Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
              <tr>
                <th className="py-3 px-4">Username</th>
                <th className="py-3 px-4">Display Name</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4">Linked Record</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => {
                const linkedLabel =
                  u.role === 'teacher'
                    ? staff.find((s) => s.id === u.linkedEntityId)?.employeeName || 'Not linked'
                    : u.role === 'parent'
                    ? (u.linkedStudentIds || [])
                        .map((sid) => students.find((s) => s.id === sid)?.studentName)
                        .filter(Boolean)
                        .join(', ') || 'No children linked'
                    : 'Full Admin Access';
                return (
                  <tr key={u.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900">{u.username}</td>
                    <td className="py-3 px-4 text-slate-800">{u.displayName}</td>
                    <td className="py-3 px-4 capitalize text-xs font-semibold text-emerald-700">{u.role}</td>
                    <td className="py-3 px-4 text-xs text-slate-600 max-w-xs truncate">{linkedLabel}</td>
                    <td className="py-3 px-4 text-xs font-semibold">
                      <span className={u.isActive ? 'text-emerald-700' : 'text-rose-600'}>
                        {u.isActive ? 'Active' : 'Disabled'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setForm({
                            id: u.id,
                            username: u.username,
                            role: u.role,
                            displayName: u.displayName,
                            email: u.email || '',
                            password: '',
                            linkedEntityId: u.linkedEntityId || '',
                            linkedStudentIds: u.linkedStudentIds || [],
                            isActive: u.isActive,
                          });
                          setFormOpen(true);
                        }}
                        className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-sky-700 cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-slate-900">
                {form.id ? 'Edit User Account' : 'Create User Account'}
              </h3>
              <button type="button" onClick={() => setFormOpen(false)} className="text-slate-400 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Username *</label>
                  <input required value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Role *</label>
                  <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as UserRole })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white">
                    <option value="admin">Admin</option>
                    <option value="teacher">Staff / Teacher</option>
                    <option value="parent">Parent</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Display Name *</label>
                <input required value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Password {form.id ? '(leave blank to keep unchanged)' : '(min 6 chars) *'}
                </label>
                <input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
              </div>
              {form.role === 'teacher' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Link Staff Member</label>
                  <select value={form.linkedEntityId} onChange={(e) => setForm({ ...form, linkedEntityId: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white">
                    <option value="">None</option>
                    {staff.map((s) => <option key={s.id} value={s.id}>{s.employeeName} ({s.staffIdCode})</option>)}
                  </select>
                </div>
              )}
              {form.role === 'parent' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Link Children (select one or more)</label>
                  <div className="max-h-36 overflow-y-auto border border-slate-200 rounded-lg p-2 space-y-1">
                    {students.filter((s) => s.status === 'active').map((st) => {
                      const checked = form.linkedStudentIds.includes(st.id);
                      return (
                        <label key={st.id} className="flex items-center gap-2 text-xs text-slate-700 py-0.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setForm((prev) => ({
                                ...prev,
                                linkedStudentIds: checked
                                  ? prev.linkedStudentIds.filter((id) => id !== st.id)
                                  : [...prev.linkedStudentIds, st.id],
                              }))
                            }
                          />
                          <span>{st.studentName} ({st.registrationNo})</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
                <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
                Account is active
              </label>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button type="button" onClick={() => setFormOpen(false)} className="px-4 py-2 rounded-lg text-sm font-medium bg-slate-100 text-slate-700 cursor-pointer">Cancel</button>
                <button type="submit" disabled={saving} className="px-4 py-2 rounded-lg text-sm font-semibold bg-emerald-700 text-white hover:bg-emerald-800 cursor-pointer">
                  {saving ? 'Saving...' : 'Save Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
