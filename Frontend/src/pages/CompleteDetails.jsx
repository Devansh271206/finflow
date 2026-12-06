import React, { useState } from 'react';
import toast from 'react-hot-toast';
import { TrendingUp } from 'lucide-react';
import Card from '../components/ui/Card';
import Input from '../components/ui/Input';
import Button from '../components/ui/Button';
import { useApp } from '../context/AppContext';
import { useCompany } from '../context/companyHooks';
import { saveMyDetails } from '../services/joinService';

const TOAST_STYLE = { background: '#111827', color: '#fff', border: '1px solid rgba(255,255,255,0.1)' };

/**
 * New joinee fills in their own details before the dashboard
 * (when HR chose "the joinee fills in their details"). Shown by CompanyGate.
 */
export default function CompleteDetails({ onDone }) {
  const { user } = useApp();
  const { company } = useCompany();
  const [form, setForm] = useState({
    full_name: user?.name || '',
    phone: '',
    address: '',
    emergency_contact_name: '',
    emergency_contact_phone: '',
  });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const set = (field) => (e) => {
    setForm((prev) => ({ ...prev, [field]: e.target.value }));
    setErrors((prev) => ({ ...prev, [field]: '' }));
  };

  const submit = async (e) => {
    e.preventDefault();
    const found = {};
    if (!form.full_name.trim()) found.full_name = 'Your name is required';
    if (!form.phone.trim()) found.phone = 'Add a phone number';
    setErrors(found);
    if (Object.keys(found).length) return;

    setSaving(true);
    const { error } = await saveMyDetails(form);
    setSaving(false);
    if (error) {
      toast.error(error.message || 'Could not save your details.', { style: TOAST_STYLE });
      return;
    }
    toast.success('Thanks, you are all set.', { style: TOAST_STYLE });
    onDone?.();
  };

  return (
    <div className="min-h-screen bg-[#050816] flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="flex items-center justify-center gap-2 mb-2">
          <div className="w-9 h-9 rounded-xl bg-[#10b981]/15 flex items-center justify-center text-[#10b981]">
            <TrendingUp size={18} />
          </div>
          <span className="text-lg font-black text-white tracking-tight">FinFlow</span>
        </div>
        <p className="text-center text-sm text-slate-400 mb-6">
          Welcome to {company?.name || 'your company'}. Add your details to finish joining.
        </p>
        <Card glass className="p-6 sm:p-8">
          <form onSubmit={submit} className="space-y-3">
            <Input label="Full name" value={form.full_name} onChange={set('full_name')} error={errors.full_name} autoFocus />
            <Input label="Phone" type="tel" value={form.phone} onChange={set('phone')} error={errors.phone} />
            <Input label="Address (optional)" value={form.address} onChange={set('address')} />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input label="Emergency contact (optional)" value={form.emergency_contact_name} onChange={set('emergency_contact_name')} />
              <Input label="Their phone (optional)" type="tel" value={form.emergency_contact_phone} onChange={set('emergency_contact_phone')} />
            </div>
            <p className="text-xs text-slate-500">Your HR team sets your designation and department.</p>
            <Button type="submit" variant="primary" size="sm" className="w-full" loading={saving}>
              Save and continue
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
