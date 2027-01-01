import React, { useState } from 'react';
import { ShieldAlert, Loader2 } from 'lucide-react';
import { hashPasswordOnServer } from '../lib/authApi';
import { upsertDocument, logAudit } from '../lib/dataService';
import type { ErpUser } from '../types';

interface ForcePasswordChangeModalProps {
  user: ErpUser;
  onUpdated: (updated: ErpUser) => void;
}

export const ForcePasswordChangeModal: React.FC<ForcePasswordChangeModalProps> = ({
  user,
  onUpdated,
}) => {
  const [newUsername, setNewUsername] = useState(user.username);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const uname = newUsername.trim();
    if (uname.length < 3) {
      setError('Username must be at least 3 characters.');
      return;
    }
    if (newPassword.length < 6) {
      setError('New password must be at least 6 characters.');
      return;
    }
    if (newPassword.toLowerCase() === 'admin') {
      setError('New password cannot be "admin". Please choose a stronger password.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSaving(true);
    try {
      const { hash, salt } = await hashPasswordOnServer(newPassword);
      const updated: ErpUser = {
        ...user,
        username: uname,
        passwordHash: hash,
        passwordSalt: salt,
        mustChangePassword: false,
        updatedAt: new Date().toISOString(),
      };
      await upsertDocument('erp_users', updated);
      await logAudit({
        action: 'Changed Default Admin Password',
        module: 'Auth',
        severity: 'info',
        actorName: updated.displayName,
        actorRole: updated.role,
        details: `Completed mandatory first-login password change for "${updated.username}".`,
      });
      onUpdated(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update password.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full p-6 animate-fade-in">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">Change Default Password</h2>
            <p className="text-xs text-slate-500">
              Required before accessing the Administrator portal.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Administrator Username
            </label>
            <input
              type="text"
              required
              value={newUsername}
              onChange={(e) => setNewUsername(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600/25 focus:border-emerald-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              New Password (min 6 characters, not &quot;admin&quot;)
            </label>
            <input
              type="password"
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600/25 focus:border-emerald-600"
              placeholder="Choose a strong password"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Confirm New Password
            </label>
            <input
              type="password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600/25 focus:border-emerald-600"
              placeholder="Re-enter new password"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            Save Password &amp; Continue
          </button>
        </form>
      </div>
    </div>
  );
};
