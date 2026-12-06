import React, { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Check, ClipboardList, UserCheck, X } from 'lucide-react';
import Card from '../ui/Card';
import Modal from '../ui/Modal';
import Input from '../ui/Input';
import Button from '../ui/Button';
import Badge from '../ui/Badge';
import { Select, SelectItem } from '../ui/Select';
import { DETAILS_OPTIONS, useDefaultDetailsBy } from './joinOptions';
import {
  approveJoinRequest, listDetailsPending, listJoinRequests, rejectJoinRequest, saveMemberDetails,
} from '../../services/joinService';

const NO_DEPT = 'none';

function Field({ label, children }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">{label}</label>
      {children}
    </div>
  );
}

/** "Who fills in their details" picker, shared with the invite modal. */
export function DetailsBySelect({ value, onChange }) {
  return (
    <Field label="Employee details">
      <Select value={value} onChange={(e) => onChange(e.target.value)}>
        {DETAILS_OPTIONS.map((o) => (
          <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
        ))}
      </Select>
    </Field>
  );
}

const fmt = (d) => (d ? new Date(d).toLocaleDateString('en-IN') : '');

/**
 * Join requests (company code) and members whose details are pending.
 * Shown on the Team page to people with team.invite.
 */
export default function JoinPanels({ roles = [], departments = [], onMembersChanged }) {
  const defaultDetailsBy = useDefaultDetailsBy();
  const [requests, setRequests] = useState([]);
  const [pending, setPending] = useState([]);

  const [approveTarget, setApproveTarget] = useState(null);
  const [roleId, setRoleId] = useState('');
  const [deptId, setDeptId] = useState(NO_DEPT);
  const [detailsBy, setDetailsBy] = useState(defaultDetailsBy);
  const [busyId, setBusyId] = useState(null);

  const [detailsTarget, setDetailsTarget] = useState(null);
  const [details, setDetails] = useState({});

  const load = useCallback(async () => {
    const [r, p] = await Promise.all([listJoinRequests(), listDetailsPending()]);
    setRequests(Array.isArray(r.data) ? r.data : []);
    setPending(Array.isArray(p.data) ? p.data : []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openApprove = (request) => {
    const employeeRole = roles.find((r) => r.key === 'employee');
    setRoleId(employeeRole?.id || '');
    setDeptId(NO_DEPT);
    setDetailsBy(defaultDetailsBy);
    setApproveTarget(request);
  };

  const approve = async (e) => {
    e.preventDefault();
    if (!roleId) {
      toast.error('Pick a role.');
      return;
    }
    setBusyId(approveTarget.id);
    const { error } = await approveJoinRequest(approveTarget.id, {
      roleId,
      departmentId: deptId === NO_DEPT ? null : deptId,
      detailsBy,
    });
    setBusyId(null);
    if (error) {
      toast.error(error.message || 'Could not approve.');
      return;
    }
    toast.success(`${approveTarget.full_name || approveTarget.email} has joined.`);
    setApproveTarget(null);
    load();
    onMembersChanged?.();
  };

  const reject = async (request) => {
    if (!window.confirm(`Decline ${request.full_name || request.email}'s request to join?`)) return;
    setBusyId(request.id);
    const { error } = await rejectJoinRequest(request.id);
    setBusyId(null);
    if (error) {
      toast.error(error.message || 'Could not decline.');
      return;
    }
    toast.success('Request declined.');
    load();
  };

  const openDetails = (member) => {
    setDetails({
      full_name: member.full_name || '',
      designation: '',
      department_id: member.department_id || NO_DEPT,
      phone: '',
      address: '',
      emergency_contact_name: '',
      emergency_contact_phone: '',
    });
    setDetailsTarget(member);
  };
  const setDetail = (field) => (e) => setDetails((prev) => ({ ...prev, [field]: e.target.value }));

  const saveDetails = async (e) => {
    e.preventDefault();
    const payload = { ...details, department_id: details.department_id === NO_DEPT ? null : details.department_id };
    Object.keys(payload).forEach((k) => {
      if (payload[k] === '' || payload[k] === null) delete payload[k];
    });
    setBusyId(detailsTarget.membership_id);
    const { error } = await saveMemberDetails(detailsTarget.membership_id, payload);
    setBusyId(null);
    if (error) {
      toast.error(error.message || 'Could not save details.');
      return;
    }
    toast.success('Details saved.');
    setDetailsTarget(null);
    load();
    onMembersChanged?.();
  };

  if (!requests.length && !pending.length) return null;

  return (
    <div className="space-y-4">
      {requests.length > 0 && (
        <Card glass className="p-4 space-y-3">
          <div className="flex items-center gap-2">
            <UserCheck size={16} className="text-[#10b981]" />
            <h2 className="text-sm font-bold text-white">Join requests</h2>
            <Badge variant="warning">{requests.length}</Badge>
          </div>
          <p className="text-xs text-slate-500">People who used your company code. Approve to let them in and pick their role.</p>
          <div className="divide-y divide-white/5">
            {requests.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-white font-semibold truncate">{r.full_name || r.email}</p>
                  <p className="text-xs text-slate-500 truncate">{r.email} · asked {fmt(r.created_at)}</p>
                  {r.message && <p className="text-xs text-slate-400 mt-0.5">“{r.message}”</p>}
                </div>
                <Button size="sm" onClick={() => openApprove(r)} loading={busyId === r.id} className="gap-1">
                  <Check size={14} /> Approve
                </Button>
                <Button size="sm" variant="ghost" onClick={() => reject(r)} disabled={busyId === r.id} className="gap-1 text-red-400">
                  <X size={14} /> Decline
                </Button>
              </div>
            ))}
          </div>
        </Card>
      )}

      {pending.length > 0 && (
        <Card glass className="p-4 space-y-3">
          <div className="flex items-center gap-2">
            <ClipboardList size={16} className="text-amber-400" />
            <h2 className="text-sm font-bold text-white">Details pending</h2>
            <Badge variant="warning">{pending.length}</Badge>
          </div>
          <div className="divide-y divide-white/5">
            {pending.map((m) => (
              <div key={m.membership_id} className="flex flex-wrap items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-white font-semibold truncate">{m.full_name || m.email}</p>
                  <p className="text-xs text-slate-500 truncate">
                    {m.role || 'Member'} · joined {fmt(m.joined_at)} ·{' '}
                    {m.details_by === 'hr' ? 'HR fills in details' : 'Waiting for them to fill in details'}
                  </p>
                </div>
                <Button size="sm" variant={m.details_by === 'hr' ? 'primary' : 'secondary'} onClick={() => openDetails(m)}>
                  Fill in details
                </Button>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Modal isOpen={Boolean(approveTarget)} onClose={() => setApproveTarget(null)} title="Approve join request">
        {approveTarget && (
          <form onSubmit={approve} className="space-y-4">
            <p className="text-sm text-slate-400">
              <span className="text-white font-semibold">{approveTarget.full_name || approveTarget.email}</span>{' '}
              ({approveTarget.email}) joins your company.
            </p>
            <Field label="Role">
              <Select value={roleId || undefined} onChange={(e) => setRoleId(e.target.value)} placeholder="Select a role">
                {roles.map((r) => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}
              </Select>
            </Field>
            <Field label="Department">
              <Select value={deptId} onChange={(e) => setDeptId(e.target.value)}>
                <SelectItem value={NO_DEPT}>Unassigned</SelectItem>
                {departments.map((d) => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}
              </Select>
            </Field>
            <DetailsBySelect value={detailsBy} onChange={setDetailsBy} />
            <Button type="submit" className="w-full justify-center" loading={busyId === approveTarget.id}>
              Approve
            </Button>
          </form>
        )}
      </Modal>

      <Modal isOpen={Boolean(detailsTarget)} onClose={() => setDetailsTarget(null)} title="Employee details">
        {detailsTarget && (
          <form onSubmit={saveDetails} className="space-y-3">
            <p className="text-xs text-slate-500">{detailsTarget.email}</p>
            <Input label="Full name" value={details.full_name} onChange={setDetail('full_name')} required />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input label="Designation" value={details.designation} onChange={setDetail('designation')} placeholder="e.g. Accountant" />
              <Field label="Department">
                <Select value={details.department_id} onChange={setDetail('department_id')}>
                  <SelectItem value={NO_DEPT}>Keep current</SelectItem>
                  {departments.map((d) => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}
                </Select>
              </Field>
              <Input label="Phone" type="tel" value={details.phone} onChange={setDetail('phone')} />
              <Input label="Address" value={details.address} onChange={setDetail('address')} />
              <Input label="Emergency contact" value={details.emergency_contact_name} onChange={setDetail('emergency_contact_name')} />
              <Input label="Their phone" type="tel" value={details.emergency_contact_phone} onChange={setDetail('emergency_contact_phone')} />
            </div>
            <Button type="submit" className="w-full justify-center" loading={busyId === detailsTarget.membership_id}>
              Save details
            </Button>
          </form>
        )}
      </Modal>
    </div>
  );
}
