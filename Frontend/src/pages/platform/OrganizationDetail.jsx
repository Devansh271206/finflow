import React, { useCallback, useEffect, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ChevronLeft, Building2, Power, PowerOff, Trash2, Users, Layers, Crown, Copy } from 'lucide-react';
import Card from '../../components/ui/Card';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import StatCard from '../../components/ui/StatCard';
import Skeleton from '../../components/ui/Skeleton';
import EmptyState from '../../components/ui/EmptyState';
import {
  getOrganization,
  activateOrganization,
  suspendOrganization,
  deleteOrganization,
} from '../../services/platformAdminService';
import { MODULES } from '../../config/companyModules';

function Field({ label, children }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-slate-500 mb-1">{label}</p>
      <div className="text-white font-medium break-words">{children || '—'}</div>
    </div>
  );
}

const formatDate = (value) => (value ? new Date(value).toLocaleDateString('en-IN') : '—');

/**
 * Organization Detail Page
 * ------------------------------------------------------------------
 * Single-org drill-down from Organizations.jsx's grid. Same
 * activate/suspend/delete actions as the list page, plus the org's
 * full company profile: code, head admin, region, work policy, which
 * modules are on, and everyone who belongs to it.
 */
export function OrganizationDetail() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [org, setOrg] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [actionPending, setActionPending] = useState(false);

  const loadOrg = useCallback(async () => {
    setLoading(true);
    const { data, error } = await getOrganization(id);
    setLoading(false);

    if (error || !data) {
      setNotFound(true);
      return;
    }
    setNotFound(false);
    setOrg(data);
  }, [id]);

  useEffect(() => {
    loadOrg();
  }, [loadOrg]);

  const handleToggleStatus = async () => {
    setActionPending(true);
    const action = org.status === 'active' ? suspendOrganization : activateOrganization;
    const { error } = await action(org.id);
    setActionPending(false);

    if (error) {
      toast.error(error.message || 'Action failed.');
      return;
    }
    toast.success(org.status === 'active' ? 'Organization suspended.' : 'Organization activated.');
    loadOrg();
  };

  const handleDelete = async () => {
    if (!window.confirm(`Delete "${org.name}"? This cannot be undone from the UI.`)) return;
    setActionPending(true);
    const { error } = await deleteOrganization(org.id);
    setActionPending(false);

    if (error) {
      toast.error(error.message || 'Failed to delete organization.');
      return;
    }
    toast.success('Organization deleted.');
    navigate('/platform/organizations');
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-64" />
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
          <Skeleton variant="rect" className="h-28" count={3} />
        </div>
      </div>
    );
  }

  if (notFound) {
    return (
      <EmptyState
        title="Organization not found"
        description="This organization may have been deleted."
        actionText="Back to Organizations"
        onAction={() => navigate('/platform/organizations')}
      />
    );
  }

  const settings = org.settings || {};

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            to="/platform/organizations"
            className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white transition-colors"
          >
            <ChevronLeft size={18} />
          </Link>
          <div className="w-10 h-10 rounded-xl bg-indigo-500/10 flex items-center justify-center">
            <Building2 size={20} className="text-indigo-400" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl md:text-2xl font-extrabold text-white tracking-tight">{org.name}</h1>
              <Badge variant={org.status === 'active' ? 'success' : 'danger'}>{org.status}</Badge>
            </div>
            {org.company_code ? (
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(org.company_code);
                  toast.success('Company code copied.');
                }}
                className="flex items-center gap-1.5 text-xs font-mono text-slate-400 hover:text-white"
                title="Copy company code"
              >
                {org.company_code} <Copy size={11} />
              </button>
            ) : (
              <p className="text-xs text-slate-500">{org.slug}</p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" loading={actionPending} onClick={handleToggleStatus}>
            {org.status === 'active' ? (
              <>
                <PowerOff size={14} className="mr-1.5" /> Suspend
              </>
            ) : (
              <>
                <Power size={14} className="mr-1.5" /> Activate
              </>
            )}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            loading={actionPending}
            onClick={handleDelete}
            className="text-red-400 hover:text-red-300"
          >
            <Trash2 size={14} className="mr-1.5" /> Delete
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
        <StatCard title="Members" value={org.memberCount ?? 0} icon={Users} iconBg="bg-indigo-500/10" iconColor="text-indigo-400" />
        <StatCard title="Employee records" value={org.employeeCount ?? 0} icon={Layers} iconBg="bg-violet-500/10" iconColor="text-violet-400" />
        <StatCard
          title="Created"
          value={org.created_at ? new Date(org.created_at).toLocaleDateString('en-IN') : '—'}
          icon={Building2}
          iconBg="bg-emerald-500/10"
          iconColor="text-emerald-400"
        />
      </div>

      {!org.setup_complete && (
        <p className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-xl px-4 py-3">
          Company code, modules and work policy appear after database migration 027 is run.
        </p>
      )}

      <Card hover={false} className="space-y-4">
        <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider">Company profile</h3>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4 text-sm">
          <Field label="Head admin">
            {org.head_admin && (
              <span className="flex items-start gap-1.5">
                <Crown size={13} className="text-amber-400 mt-0.5 shrink-0" />
                <span>
                  {org.head_admin.full_name || '—'}
                  {org.head_admin.email && <span className="block text-xs text-slate-400 font-normal">{org.head_admin.email}</span>}
                </span>
              </span>
            )}
          </Field>
          <Field label="Company code">{org.company_code && <span className="font-mono">{org.company_code}</span>}</Field>
          <Field label="Industry">{org.industry}</Field>
          <Field label="Company size">{settings.company_size && `${settings.company_size} employees`}</Field>
          <Field label="Country">{org.country}</Field>
          <Field label="Currency">{org.currency}</Field>
          <Field label="Time zone">{org.timezone}</Field>
          <Field label="Financial year">{settings.financial_year}</Field>
          <Field label="Registered">{formatDate(org.created_at)}</Field>
        </div>
      </Card>

      <Card hover={false} className="space-y-4">
        <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider">Work policy</h3>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4 text-sm">
          <Field label="Working days">{Array.isArray(settings.working_days) && settings.working_days.join(', ')}</Field>
          <Field label="Office hours">
            {settings.office_hours?.start && `${settings.office_hours.start} – ${settings.office_hours.end || ''}`}
          </Field>
          <Field label="Annual leave">{settings.leave_annual_days != null && `${settings.leave_annual_days} days`}</Field>
          <Field label="Expense approval above">
            {settings.expense_approval_threshold != null && `${org.currency || ''} ${settings.expense_approval_threshold}`}
          </Field>
        </div>
      </Card>

      <Card hover={false} className="space-y-4">
        <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider">
          Modules ({(org.modules_on || []).length} of {MODULES.length} on)
        </h3>
        <div className="flex flex-wrap gap-2">
          {MODULES.map((m) => {
            const on = (org.modules_on || []).includes(m.key);
            return (
              <span
                key={m.key}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                  on ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300' : 'bg-white/[0.02] border-white/5 text-slate-500 line-through'
                }`}
              >
                {m.label}
              </span>
            );
          })}
        </div>
      </Card>

      <Card hover={false} className="space-y-4">
        <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider">
          Members ({(org.members || []).length})
        </h3>
        {(org.members || []).length === 0 ? (
          <p className="text-sm text-slate-500">No one has joined this company yet.</p>
        ) : (
          <div className="overflow-x-auto -mx-2">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-slate-500">
                  <th className="font-semibold px-2 py-2">Name</th>
                  <th className="font-semibold px-2 py-2">Email</th>
                  <th className="font-semibold px-2 py-2">Role</th>
                  <th className="font-semibold px-2 py-2">Status</th>
                  <th className="font-semibold px-2 py-2">Joined</th>
                </tr>
              </thead>
              <tbody>
                {org.members.map((m) => (
                  <tr key={m.id} className="border-t border-white/5">
                    <td className="px-2 py-2 text-white">
                      <span className="flex items-center gap-1.5">
                        {m.full_name || '—'}
                        {m.is_head_admin && <Crown size={12} className="text-amber-400" aria-label="Head admin" />}
                      </span>
                    </td>
                    <td className="px-2 py-2 text-slate-400">{m.email || '—'}</td>
                    <td className="px-2 py-2 text-slate-300">{m.role || '—'}</td>
                    <td className="px-2 py-2">
                      <Badge variant={m.status === 'active' ? 'success' : 'default'}>{m.status}</Badge>
                    </td>
                    <td className="px-2 py-2 text-slate-400">{formatDate(m.joined_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

export default OrganizationDetail;
