import React, { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Download, FileText, RotateCcw, Save, Pencil } from 'lucide-react';
import Card from '../components/ui/Card';
import Button from '../components/ui/Button';
import { useCompany } from '../context/companyHooks';
import { useApp } from '../context/AppContext';
import { listEmployees, getEmployee } from '../services/employeeService';
import { listSalaryHistory } from '../services/salaryHistoryService';
import { uploadEmployeeDocument } from '../services/employeeDocumentService';
import { renderLetterPdf } from '../lib/letterPdf';
import {
  LETTER_TEMPLATES,
  LETTER_TEMPLATE_BY_KEY,
  buildLetter,
  formatDate,
  missingFields,
} from '../config/letterTemplates';

const CANDIDATE = 'candidate';
const todayIso = () => new Date().toISOString().slice(0, 10);
const addDays = (days) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
const firstOfNextMonth = () => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth() + 1, 1, 12).toISOString().slice(0, 10);
};

// Company address and who signs, remembered per company on this browser.
const setupKey = (companyId) => `finflow_letter_setup_${companyId || 'default'}`;
function loadSetup(companyId, fallbackName) {
  try {
    const saved = JSON.parse(localStorage.getItem(setupKey(companyId)) || 'null');
    if (saved) return saved;
  } catch { /* ignore a damaged entry */ }
  return { address: '', signatoryName: fallbackName || '', signatoryTitle: 'Human Resources' };
}

const DEFAULTS = () => ({
  probationMonths: '6',
  noticeDays: '30',
  acceptBy: addDays(7),
  effectiveDate: firstOfNextMonth(),
});

// Values the employee record (and latest salary revision) give us.
function valuesFromEmployee(employee, latestSalary) {
  return {
    name: employee.full_name || '',
    employeeCode: employee.employee_code || '',
    address: employee.address || '',
    designation: employee.designation || '',
    department: employee.department || employee.departments?.name || '',
    joiningDate: employee.date_of_joining || '',
    manager: employee.reporting_manager_name || employee.manager?.full_name || '',
    ctc: latestSalary?.ctc_annual ?? '',
    previousCtc: latestSalary?.ctc_annual ?? '',
    lastWorkingDay: employee.date_of_exit || '',
  };
}

function Field({ field, value, onChange }) {
  const id = useId();
  const common = {
    id,
    value: value ?? '',
    onChange: (e) => onChange(field.key, e.target.value),
    className: 'w-full rounded-xl bg-white/5 border border-white/10 text-white text-sm px-3 py-2.5 outline-none focus:border-[#10b981]/50',
  };
  return (
    <div className={`flex flex-col gap-1.5 ${field.kind === 'textarea' ? 'sm:col-span-2' : ''}`}>
      <label htmlFor={id} className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
        {field.label}{field.required ? ' *' : ''}
      </label>
      {field.kind === 'textarea' ? (
        <textarea rows={2} {...common} />
      ) : (
        <input
          type={field.kind === 'date' ? 'date' : field.kind === 'money' || field.kind === 'number' ? 'number' : 'text'}
          min={field.kind === 'money' || field.kind === 'number' ? 0 : undefined}
          {...common}
        />
      )}
    </div>
  );
}

function Labelled({ label, children }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-xs font-semibold text-slate-400 uppercase tracking-wider">{label}</label>
      {React.cloneElement(children, { id })}
    </div>
  );
}

const inputClass = 'w-full rounded-xl bg-white/5 border border-white/10 text-white text-sm px-3 py-2.5 outline-none focus:border-[#10b981]/50';

export default function HRLetters() {
  const { company } = useCompany();
  const { user } = useApp() || {};
  const [params, setParams] = useSearchParams();

  const [templateKey, setTemplateKey] = useState(
    LETTER_TEMPLATE_BY_KEY[params.get('letter')] ? params.get('letter') : 'offer'
  );
  const template = LETTER_TEMPLATE_BY_KEY[templateKey];

  const [employees, setEmployees] = useState([]);
  const [recipient, setRecipient] = useState(params.get('employee') || '');
  const [values, setValues] = useState(DEFAULTS);
  const [loadingEmployee, setLoadingEmployee] = useState(false);

  const [setup, setSetup] = useState(() => loadSetup(company?.id, user?.name));
  const [refNo, setRefNo] = useState('');
  const [letterDate, setLetterDate] = useState(todayIso());
  const [customText, setCustomText] = useState(null); // edited wording, or null for the template's
  const [busy, setBusy] = useState(null); // 'download' | 'save'

  useEffect(() => { setSetup(loadSetup(company?.id, user?.name)); }, [company?.id, user?.name]);
  useEffect(() => {
    try { localStorage.setItem(setupKey(company?.id), JSON.stringify(setup)); } catch { /* storage full or blocked */ }
  }, [company?.id, setup]);

  useEffect(() => {
    listEmployees({ page_size: 100, sort_by: 'full_name', sort_order: 'asc' }).then(({ data }) => {
      setEmployees(data?.items || []);
    });
  }, []);

  // A candidate (not yet in the system) only makes sense for an offer.
  const isCandidate = recipient === CANDIDATE;
  useEffect(() => {
    if (isCandidate && !template.forCandidates) setRecipient('');
  }, [isCandidate, template.forCandidates]);

  // Fill the form from the chosen employee.
  useEffect(() => {
    if (!recipient || recipient === CANDIDATE) {
      if (recipient === CANDIDATE) setValues(DEFAULTS());
      return undefined;
    }
    let cancelled = false;
    setLoadingEmployee(true);
    Promise.all([getEmployee(recipient), listSalaryHistory(recipient)]).then(([emp, salary]) => {
      if (cancelled) return;
      setLoadingEmployee(false);
      if (emp.error || !emp.data) {
        toast.error(emp.error?.message || 'Could not load that employee.');
        return;
      }
      const latest = Array.isArray(salary.data) ? salary.data[0] : null;
      setValues({ ...DEFAULTS(), ...valuesFromEmployee(emp.data, latest) });
    });
    return () => { cancelled = true; };
  }, [recipient]);

  // Keep ?letter= and ?employee= in the address so a link opens the same letter.
  useEffect(() => {
    const next = new URLSearchParams(params);
    next.set('letter', templateKey);
    if (recipient && recipient !== CANDIDATE) next.set('employee', recipient); else next.delete('employee');
    if (next.toString() !== params.toString()) setParams(next, { replace: true });
  }, [templateKey, recipient, params, setParams]);

  // A fresh reference number whenever the letter or person changes.
  useEffect(() => {
    const code = company?.company_code ? company.company_code.split('-')[0] : 'HR';
    setRefNo(`${code}/HR/${template.short}/${new Date().getFullYear()}/${values.employeeCode || 'NEW'}`);
  }, [company?.company_code, template.short, values.employeeCode]);

  // Switching letter or person starts from the template's wording again.
  useEffect(() => { setCustomText(null); }, [templateKey, recipient]);

  const setValue = useCallback((key, value) => setValues((v) => ({ ...v, [key]: value })), []);

  const missing = missingFields(template, values);
  const built = useMemo(() => buildLetter(template, values, company), [template, values, company]);
  const paragraphs = customText !== null
    ? customText.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)
    : built.paragraphs;

  const addressedToPerson = built.greeting !== 'To whom it may concern,';
  const letter = {
    company: { name: company?.name || 'Company', address: setup.address },
    refNo,
    date: formatDate(letterDate),
    recipient: addressedToPerson ? { name: values.name, address: values.address } : null,
    subject: built.subject,
    greeting: built.greeting,
    paragraphs,
    signatory: { name: setup.signatoryName, title: setup.signatoryTitle },
    acceptance: Boolean(built.acceptance),
  };
  // The acceptance block names the person even when the letter isn't addressed to them.
  if (letter.acceptance && !letter.recipient) letter.recipient = { name: values.name };

  const fileName = `${template.label} - ${values.name || 'draft'}.pdf`.replace(/[\\/:*?"<>|]/g, '');
  const ready = missing.length === 0 && !loadingEmployee;

  const download = async () => {
    setBusy('download');
    try {
      const blob = await renderLetterPdf(letter);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      toast.error(`Could not create the PDF: ${err.message}`);
    } finally {
      setBusy(null);
    }
  };

  const save = async () => {
    setBusy('save');
    try {
      const blob = await renderLetterPdf(letter);
      const file = new File([blob], fileName, { type: 'application/pdf' });
      const { error } = await uploadEmployeeDocument(recipient, file, template.documentType);
      if (error) toast.error(error.message || 'Could not save the letter.');
      else toast.success(`Saved to ${values.name}'s documents.`);
    } catch (err) {
      toast.error(`Could not create the PDF: ${err.message}`);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
      <div className="space-y-6">
        <Card className="p-6 space-y-4">
          <div>
            <h2 className="text-lg font-bold text-white">Create a letter</h2>
            <p className="text-sm text-slate-400">
              Pick a letter and a person. Details fill in from their record; change anything before you download or save.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Labelled label="Letter">
              <select className={inputClass} value={templateKey} onChange={(e) => setTemplateKey(e.target.value)}>
                {LETTER_TEMPLATES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
              </select>
            </Labelled>
            <Labelled label={template.forCandidates ? 'For' : 'Employee'}>
              <select className={inputClass} value={recipient} onChange={(e) => setRecipient(e.target.value)}>
                <option value="">Choose…</option>
                {template.forCandidates && <option value={CANDIDATE}>New candidate (type their details)</option>}
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>{e.full_name}{e.employee_code ? ` (${e.employee_code})` : ''}</option>
                ))}
              </select>
            </Labelled>
          </div>
        </Card>

        {recipient && (
          <Card className="p-6 space-y-4">
            <h3 className="text-sm font-bold text-white uppercase tracking-wider">
              {loadingEmployee ? 'Loading their details…' : 'Details'}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {template.fields.map((f) => (
                <Field key={f.key} field={f} value={values[f.key]} onChange={setValue} />
              ))}
            </div>
          </Card>
        )}

        <Card className="p-6 space-y-4">
          <h3 className="text-sm font-bold text-white uppercase tracking-wider">Letterhead and signature</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Labelled label="Reference number">
              <input className={inputClass} value={refNo} onChange={(e) => setRefNo(e.target.value)} />
            </Labelled>
            <Labelled label="Letter date">
              <input type="date" className={inputClass} value={letterDate} onChange={(e) => setLetterDate(e.target.value)} />
            </Labelled>
            <Labelled label="Signed by">
              <input className={inputClass} value={setup.signatoryName} onChange={(e) => setSetup((s) => ({ ...s, signatoryName: e.target.value }))} />
            </Labelled>
            <Labelled label="Their title">
              <input className={inputClass} value={setup.signatoryTitle} onChange={(e) => setSetup((s) => ({ ...s, signatoryTitle: e.target.value }))} />
            </Labelled>
            <div className="sm:col-span-2">
              <Labelled label="Company address (on the letterhead)">
                <textarea rows={2} className={inputClass} value={setup.address} onChange={(e) => setSetup((s) => ({ ...s, address: e.target.value }))} />
              </Labelled>
            </div>
          </div>
          <p className="text-xs text-slate-500">The address and signature are remembered on this browser for next time.</p>
        </Card>
      </div>

      <div className="space-y-4 xl:sticky xl:top-6 self-start">
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={download} disabled={!ready || busy} loading={busy === 'download'} className="gap-2">
            <Download size={16} /> Download PDF
          </Button>
          {recipient && recipient !== CANDIDATE && (
            <Button variant="secondary" onClick={save} disabled={!ready || busy} loading={busy === 'save'} className="gap-2">
              <Save size={16} /> Save to their documents
            </Button>
          )}
          {customText === null ? (
            <Button variant="ghost" onClick={() => setCustomText(built.paragraphs.join('\n\n'))} disabled={!recipient} className="gap-2">
              <Pencil size={16} /> Edit wording
            </Button>
          ) : (
            <Button variant="ghost" onClick={() => setCustomText(null)} className="gap-2">
              <RotateCcw size={16} /> Back to template
            </Button>
          )}
        </div>
        {recipient && missing.length > 0 && !loadingEmployee && (
          <p className="text-sm text-amber-300">Still needed: {missing.join(', ')}.</p>
        )}

        {!recipient ? (
          <Card className="p-10 text-center">
            <FileText className="mx-auto text-slate-500 mb-3" size={32} />
            <p className="text-sm text-slate-400">Choose who the letter is for to see a preview.</p>
          </Card>
        ) : customText !== null ? (
          <Card className="p-4 space-y-2">
            <label htmlFor="letter-wording" className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
              Wording (leave a blank line between paragraphs)
            </label>
            <textarea
              id="letter-wording"
              rows={18}
              className={`${inputClass} leading-relaxed`}
              value={customText}
              onChange={(e) => setCustomText(e.target.value)}
            />
            <p className="text-xs text-slate-500">Edited wording no longer updates from the details. Use "Back to template" to start again.</p>
          </Card>
        ) : null}

        {recipient && (
          <div className="bg-white text-slate-900 rounded-lg shadow-xl p-8 text-[13px] leading-relaxed" aria-label="Letter preview">
            <p className="text-xl font-bold">{letter.company.name}</p>
            {setup.address && <p className="text-xs text-slate-500 whitespace-pre-line">{setup.address}</p>}
            <div className="h-0.5 bg-emerald-500 my-3" />
            <div className="flex justify-between text-xs text-slate-600 mb-4">
              <span>Ref: {refNo}</span>
              <span>Date: {letter.date}</span>
            </div>
            {addressedToPerson && (
              <div className="mb-3">
                <p className="font-semibold">{values.name || '—'}</p>
                {values.address && <p className="whitespace-pre-line">{values.address}</p>}
              </div>
            )}
            <p className="font-semibold mb-2">Subject: {letter.subject}</p>
            <p className="mb-2">{letter.greeting}</p>
            {paragraphs.map((p, i) => <p key={i} className="mb-2">{p}</p>)}
            <p className="mt-4">Yours sincerely,</p>
            <p className="font-semibold">For {letter.company.name}</p>
            <div className="h-8" />
            <p className="font-semibold">{setup.signatoryName}</p>
            <p className="text-slate-600">{setup.signatoryTitle}</p>
            {letter.acceptance && (
              <div className="border-t border-slate-200 mt-6 pt-3 text-xs text-slate-600">
                <p className="font-semibold text-slate-900">Acceptance</p>
                <p>I have read and understood the terms in this letter and accept them.</p>
                <p className="mt-4">Signature: ____________ &nbsp; Date: ________ &nbsp; Name: {values.name}</p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
