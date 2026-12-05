import React from 'react';
import { Link, Navigate } from 'react-router-dom';
import { Building2, LogOut, TrendingUp, Users } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useWorkspaceContext } from '../context/WorkspaceContext';

function Choice({ to, icon: Icon, title, text }) {
  return (
    <Link
      to={to}
      className="block rounded-2xl border border-white/10 bg-white/[0.03] p-5 hover:border-[#10b981]/40 hover:bg-[#10b981]/5 transition-colors"
    >
      <div className="w-10 h-10 rounded-xl bg-[#10b981]/15 flex items-center justify-center text-[#10b981] mb-3">
        <Icon size={20} />
      </div>
      <p className="text-base font-bold text-white">{title}</p>
      <p className="text-sm text-slate-400 mt-1">{text}</p>
    </Link>
  );
}

/**
 * Shown to a signed-in person who belongs to no company yet
 * (CompanyGate sends them here): set up a new company, or join theirs.
 */
export default function Welcome() {
  const { user, authReady, logout } = useApp();
  const { workspaces, loading } = useWorkspaceContext() || {};

  if (!authReady || loading) return null;
  if (!user?.isAuthenticated) return <Navigate to="/login" replace />;
  if ((workspaces || []).length) return <Navigate to="/dashboard" replace />;

  return (
    <div className="min-h-screen bg-[#050816] flex items-center justify-center p-4">
      <div className="w-full max-w-2xl">
        <div className="flex items-center justify-center gap-2 mb-2">
          <div className="w-9 h-9 rounded-xl bg-[#10b981]/15 flex items-center justify-center text-[#10b981]">
            <TrendingUp size={18} />
          </div>
          <span className="text-lg font-black text-white tracking-tight">FinFlow</span>
        </div>
        <h1 className="text-center text-xl font-bold text-white">Welcome, {user.name}</h1>
        <p className="text-center text-sm text-slate-400 mt-1 mb-8">You're not part of a company yet. What would you like to do?</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Choice
            to="/join"
            icon={Users}
            title="Join your company"
            text="Your company already uses FinFlow. Enter its company code and HR approves you."
          />
          <Choice
            to="/onboarding"
            icon={Building2}
            title="Set up a new company"
            text="Register your company. You become its head admin."
          />
        </div>
        <p className="text-center text-xs text-slate-500 mt-6">
          Got an invitation email? Open the link in it.{' '}
          <button type="button" onClick={logout} className="inline-flex items-center gap-1 text-slate-400 hover:text-white ml-2">
            <LogOut size={12} /> Log out
          </button>
        </p>
      </div>
    </div>
  );
}
