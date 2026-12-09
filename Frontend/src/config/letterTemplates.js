// HR letter templates. Each one says which fields it needs (shown as the
// form on the Letters page, pre-filled from the employee record and the
// company's policy) and builds the letter from them: a subject, who it's
// addressed to, and its paragraphs. HR can still edit the wording before
// downloading or saving.

const WEEKDAYS = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };

export function formatDate(value) {
  if (!value) return '';
  const d = new Date(`${String(value).slice(0, 10)}T00:00:00`);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
}

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven',
  'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function belowHundred(n) {
  return n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ''}`;
}

function belowThousand(n) {
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  return [hundreds ? `${ONES[hundreds]} Hundred` : '', rest ? belowHundred(rest) : ''].filter(Boolean).join(' ');
}

/** Whole rupees in Indian words: 1850000 -> "Eighteen Lakh Fifty Thousand". */
export function amountInWords(amount) {
  let n = Math.floor(Math.abs(Number(amount) || 0));
  if (n === 0) return 'Zero';
  const parts = [];
  for (const [size, name] of [[10000000, 'Crore'], [100000, 'Lakh'], [1000, 'Thousand']]) {
    if (n >= size) {
      const count = Math.floor(n / size);
      parts.push(`${size === 10000000 && count >= 100 ? amountInWords(count) : belowThousand(count)} ${name}`);
      n %= size;
    }
  }
  if (n) parts.push(belowThousand(n));
  return parts.join(' ');
}

/** "INR 18,00,000 (Rupees Eighteen Lakh only)", or the plain figure for other currencies. */
export function formatMoney(amount, currency = 'INR') {
  const value = Number(amount);
  if (!Number.isFinite(value) || amount === '' || amount === null) return '';
  const figure = value.toLocaleString(currency === 'INR' ? 'en-IN' : 'en-US', { maximumFractionDigits: 2 });
  return currency === 'INR'
    ? `INR ${figure} (Rupees ${amountInWords(value)} only)`
    : `${currency} ${figure}`;
}

function workingWeek(days) {
  const order = Object.keys(WEEKDAYS);
  const picked = order.filter((d) => (days || []).includes(d));
  const list = picked.map((d) => WEEKDAYS[d]);
  if (!list.length) return '';
  // A run of three or more days in a row reads better as a range.
  const consecutive = picked.every((d, i) => i === 0 || order.indexOf(d) === order.indexOf(picked[i - 1]) + 1);
  if (consecutive && list.length >= 3) return `${list[0]} to ${list[list.length - 1]}`;
  if (list.length === 1) return list[0];
  return `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
}

// Field kinds: text, date, money, number, textarea.
const F = {
  name: { key: 'name', label: 'Full name', kind: 'text', required: true },
  address: { key: 'address', label: 'Address', kind: 'textarea' },
  designation: { key: 'designation', label: 'Designation', kind: 'text', required: true },
  department: { key: 'department', label: 'Department', kind: 'text' },
  joiningDate: { key: 'joiningDate', label: 'Date of joining', kind: 'date', required: true },
  ctc: { key: 'ctc', label: 'Annual CTC', kind: 'money', required: true },
  manager: { key: 'manager', label: 'Reports to', kind: 'text' },
  location: { key: 'location', label: 'Work location', kind: 'text' },
  probationMonths: { key: 'probationMonths', label: 'Probation (months)', kind: 'number' },
  noticeDays: { key: 'noticeDays', label: 'Notice period (days)', kind: 'number' },
  acceptBy: { key: 'acceptBy', label: 'Accept offer by', kind: 'date' },
  employeeCode: { key: 'employeeCode', label: 'Employee code', kind: 'text' },
  purpose: { key: 'purpose', label: 'Purpose (optional)', kind: 'text' },
  previousCtc: { key: 'previousCtc', label: 'Current annual CTC', kind: 'money' },
  newCtc: { key: 'newCtc', label: 'Revised annual CTC', kind: 'money', required: true },
  effectiveDate: { key: 'effectiveDate', label: 'Effective from', kind: 'date', required: true },
  newDesignation: { key: 'newDesignation', label: 'New designation (if promoted)', kind: 'text' },
  lastWorkingDay: { key: 'lastWorkingDay', label: 'Last working day', kind: 'date', required: true },
  resignationDate: { key: 'resignationDate', label: 'Resignation date', kind: 'date' },
};

const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || 'there';

export const LETTER_TEMPLATES = [
  {
    key: 'offer',
    label: 'Offer letter',
    documentType: 'offer_letter',
    short: 'OFR',
    forCandidates: true,
    fields: [F.name, F.address, F.designation, F.department, F.joiningDate, F.ctc, F.manager, F.location,
      F.probationMonths, F.acceptBy],
    build: (v, c) => ({
      subject: `Offer of employment: ${v.designation}`,
      greeting: `Dear ${firstName(v.name)},`,
      paragraphs: [
        `We are pleased to offer you the position of ${v.designation}${v.department ? ` in our ${v.department} team` : ''} at ${c.name}. We were impressed by your experience and believe you will be a valuable addition to the company.`,
        `Your expected date of joining is ${formatDate(v.joiningDate)}${v.location ? `, and you will be based at ${v.location}` : ''}${v.manager ? `. You will report to ${v.manager}` : ''}.`,
        `Your annual cost to company (CTC) will be ${formatMoney(v.ctc, c.currency)}. A detailed salary breakup will be shared in your appointment letter.`,
        v.probationMonths
          ? `You will be on probation for ${v.probationMonths} months from your date of joining, after which your employment will be confirmed subject to satisfactory performance.`
          : '',
        `This offer is subject to verification of your documents and references.${v.acceptBy ? ` Please confirm your acceptance by ${formatDate(v.acceptBy)}, after which this offer will lapse.` : ' Please confirm your acceptance by signing and returning a copy of this letter.'}`,
        `We look forward to welcoming you to ${c.name}.`,
      ],
      acceptance: true,
    }),
  },
  {
    key: 'appointment',
    label: 'Appointment letter',
    documentType: 'appointment_letter',
    short: 'APT',
    fields: [F.name, F.employeeCode, F.address, F.designation, F.department, F.joiningDate, F.ctc, F.manager,
      F.probationMonths, F.noticeDays],
    build: (v, c) => ({
      subject: `Letter of appointment: ${v.designation}`,
      greeting: `Dear ${firstName(v.name)},`,
      paragraphs: [
        `With reference to your acceptance of our offer, we are pleased to appoint you as ${v.designation}${v.department ? ` in the ${v.department} department` : ''} of ${c.name}, with effect from ${formatDate(v.joiningDate)}.${v.employeeCode ? ` Your employee code is ${v.employeeCode}.` : ''}`,
        `Your annual cost to company (CTC) will be ${formatMoney(v.ctc, c.currency)}, paid monthly after statutory deductions.${v.manager ? ` You will report to ${v.manager}.` : ''}`,
        v.probationMonths
          ? `You will be on probation for ${v.probationMonths} months. On successful completion, your employment will be confirmed in writing.`
          : '',
        c.workingWeek
          ? `Working days are ${c.workingWeek}${c.officeHours ? `, from ${c.officeHours}` : ''}. You are entitled to ${c.leaveDays ?? 'the company\'s'} days of paid leave per year, in line with company policy.`
          : '',
        v.noticeDays
          ? `Either party may end this employment by giving ${v.noticeDays} days' notice in writing, or salary in lieu of the notice period.`
          : '',
        `You are expected to follow the company's policies and to keep confidential all information you receive in the course of your work, during and after your employment.`,
        `Please sign and return a copy of this letter as your acceptance of these terms. We wish you a long and rewarding career with us.`,
      ],
      acceptance: true,
    }),
  },
  {
    key: 'salary_certificate',
    label: 'Salary certificate',
    documentType: 'salary_certificate',
    short: 'SAL',
    fields: [F.name, F.employeeCode, F.designation, F.department, F.joiningDate, F.ctc, F.purpose],
    build: (v, c) => ({
      subject: 'Salary certificate',
      greeting: 'To whom it may concern,',
      paragraphs: [
        `This is to certify that ${v.name}${v.employeeCode ? ` (employee code ${v.employeeCode})` : ''} has been working with ${c.name} as ${v.designation}${v.department ? ` in the ${v.department} department` : ''} since ${formatDate(v.joiningDate)}.`,
        `Their current annual cost to company (CTC) is ${formatMoney(v.ctc, c.currency)}, which is ${formatMoney(Math.round(Number(v.ctc) / 12), c.currency)} per month.`,
        `This certificate is issued at the employee's request${v.purpose ? ` for ${v.purpose}` : ''} and does not create any liability for the company.`,
      ],
    }),
  },
  {
    key: 'employment',
    label: 'Employment verification letter',
    documentType: 'employment_letter',
    short: 'EMP',
    fields: [F.name, F.employeeCode, F.designation, F.department, F.joiningDate, F.address, F.purpose],
    build: (v, c) => ({
      subject: 'Employment verification',
      greeting: 'To whom it may concern,',
      paragraphs: [
        `This is to confirm that ${v.name}${v.employeeCode ? ` (employee code ${v.employeeCode})` : ''} is a full-time employee of ${c.name}, working as ${v.designation}${v.department ? ` in the ${v.department} department` : ''} since ${formatDate(v.joiningDate)}.`,
        v.address ? `According to our records, their residential address is: ${v.address.replace(/\s*\n\s*/g, ', ')}.` : '',
        `This letter is issued at the employee's request${v.purpose ? ` for ${v.purpose}` : ''}.`,
      ],
    }),
  },
  {
    key: 'salary_revision',
    label: 'Salary revision letter',
    documentType: 'salary_revision_letter',
    short: 'REV',
    fields: [F.name, F.employeeCode, F.designation, F.previousCtc, F.newCtc, F.effectiveDate, F.newDesignation],
    build: (v, c) => {
      const raise = Number(v.previousCtc) > 0 ? ((Number(v.newCtc) - Number(v.previousCtc)) / Number(v.previousCtc)) * 100 : null;
      return {
        subject: v.newDesignation ? 'Promotion and salary revision' : 'Salary revision',
        greeting: `Dear ${firstName(v.name)},`,
        paragraphs: [
          `In recognition of your contribution to ${c.name}, we are pleased to inform you that ${v.newDesignation ? `you have been promoted to ${v.newDesignation}, and ` : ''}your annual cost to company (CTC) has been revised to ${formatMoney(v.newCtc, c.currency)} with effect from ${formatDate(v.effectiveDate)}.`,
          v.previousCtc
            ? `This replaces your current CTC of ${formatMoney(v.previousCtc, c.currency)}${raise !== null && raise > 0 ? `, an increase of ${raise.toFixed(1)}%` : ''}.`
            : '',
          `All other terms of your employment remain unchanged. Your compensation details are confidential and should not be shared.`,
          `Thank you for your hard work. We look forward to your continued contribution.`,
        ],
      };
    },
  },
  {
    key: 'experience',
    label: 'Experience letter',
    documentType: 'experience_letter',
    short: 'EXP',
    fields: [F.name, F.employeeCode, F.designation, F.department, F.joiningDate, F.lastWorkingDay],
    build: (v, c) => ({
      subject: 'Experience certificate',
      greeting: 'To whom it may concern,',
      paragraphs: [
        `This is to certify that ${v.name}${v.employeeCode ? ` (employee code ${v.employeeCode})` : ''} worked with ${c.name} from ${formatDate(v.joiningDate)} to ${formatDate(v.lastWorkingDay)}. Their designation at the time of leaving was ${v.designation}${v.department ? ` in the ${v.department} department` : ''}.`,
        `During their time with us, we found them sincere, hardworking and a good team member.`,
        `We wish them every success in their future endeavours.`,
      ],
    }),
  },
  {
    key: 'relieving',
    label: 'Relieving letter',
    documentType: 'relieving_letter',
    short: 'REL',
    fields: [F.name, F.employeeCode, F.designation, F.resignationDate, F.lastWorkingDay],
    build: (v, c) => ({
      subject: 'Relieving letter',
      greeting: `Dear ${firstName(v.name)},`,
      paragraphs: [
        `This is with reference to your resignation${v.resignationDate ? ` dated ${formatDate(v.resignationDate)}` : ''}. We confirm that your resignation has been accepted and you are relieved from your duties as ${v.designation} at ${c.name} at the close of business on ${formatDate(v.lastWorkingDay)}.`,
        `Your full and final settlement will be processed as per company policy. Please note that your obligations regarding confidential company information continue after you leave.`,
        `We thank you for your contribution and wish you the very best for the future.`,
      ],
    }),
  },
];

export const LETTER_TEMPLATE_BY_KEY = Object.fromEntries(LETTER_TEMPLATES.map((t) => [t.key, t]));

/** Company details the templates use, from the company record and its work policy. */
export function companyFacts(company) {
  const settings = company?.settings || {};
  const hours = settings.office_hours;
  return {
    name: company?.name || 'the company',
    currency: company?.currency || 'INR',
    workingWeek: workingWeek(settings.working_days),
    officeHours: hours?.start && hours?.end ? `${hours.start} to ${hours.end}` : '',
    leaveDays: Number.isInteger(settings.leave_annual_days) ? settings.leave_annual_days : null,
  };
}

/** Fields a template needs that are still empty. */
export function missingFields(template, values) {
  return template.fields.filter((f) => f.required && !String(values[f.key] ?? '').trim()).map((f) => f.label);
}

/** The finished letter: the template's text, minus paragraphs that came out empty. */
export function buildLetter(template, values, company) {
  const built = template.build(values, companyFacts(company));
  return { ...built, paragraphs: built.paragraphs.filter((p) => p && p.trim()) };
}
