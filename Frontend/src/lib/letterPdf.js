// Turns a finished HR letter into an A4 PDF. jsPDF is loaded only when a
// letter is actually generated, so it never weighs on other pages.
//
// letter = {
//   company: { name, address }, refNo, date (display text),
//   recipient: { name, address } | null, subject, greeting,
//   paragraphs: [string], signatory: { name, title }, acceptance: bool,
// }

const PAGE = { width: 210, height: 297, margin: 22, bottom: 16 };
const BODY_SIZE = 11;
const LINE = 5.6; // mm per body line

export async function renderLetterPdf(letter) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const width = PAGE.width - PAGE.margin * 2;
  let y = PAGE.margin;

  const ensureRoom = (needed) => {
    if (y + needed > PAGE.height - PAGE.bottom) {
      doc.addPage();
      y = PAGE.margin;
    }
  };

  const write = (text, { size = BODY_SIZE, bold = false, color = 20, gap = LINE } = {}) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    doc.setTextColor(color);
    for (const line of doc.splitTextToSize(String(text), width)) {
      ensureRoom(gap);
      doc.text(line, PAGE.margin, y);
      y += gap;
    }
  };

  // Letterhead
  write(letter.company.name, { size: 18, bold: true, gap: 8 });
  if (letter.company.address) {
    for (const part of letter.company.address.split('\n').filter((l) => l.trim())) {
      write(part.trim(), { size: 9, color: 100, gap: 4.4 });
    }
  }
  y += 2;
  doc.setDrawColor(16, 185, 129);
  doc.setLineWidth(0.6);
  doc.line(PAGE.margin, y, PAGE.width - PAGE.margin, y);
  y += 9;

  // Reference and date on one line
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(60);
  if (letter.refNo) doc.text(`Ref: ${letter.refNo}`, PAGE.margin, y);
  doc.text(`Date: ${letter.date}`, PAGE.width - PAGE.margin, y, { align: 'right' });
  y += 10;

  if (letter.recipient?.name) {
    write(letter.recipient.name, { bold: true });
    if (letter.recipient.address) {
      for (const part of letter.recipient.address.split('\n').filter((l) => l.trim())) write(part.trim());
    }
    y += 4;
  }

  write(`Subject: ${letter.subject}`, { bold: true });
  y += 3;
  write(letter.greeting);
  y += 2;

  for (const paragraph of letter.paragraphs) {
    write(paragraph);
    y += 2.5;
  }

  // Signature
  ensureRoom(34);
  y += 4;
  write('Yours sincerely,');
  write(`For ${letter.company.name}`, { bold: true });
  y += 12;
  if (letter.signatory?.name) write(letter.signatory.name, { bold: true });
  if (letter.signatory?.title) write(letter.signatory.title, { color: 80 });

  if (letter.acceptance) {
    // The whole block (about 42 mm) stays together on one page.
    y += 6;
    ensureRoom(42);
    doc.setDrawColor(200);
    doc.setLineWidth(0.2);
    doc.line(PAGE.margin, y, PAGE.width - PAGE.margin, y);
    y += 6;
    write('Acceptance', { bold: true });
    write('I have read and understood the terms in this letter and accept them.');
    y += 9;
    doc.setFontSize(10);
    doc.setTextColor(60);
    doc.text('Signature: ______________________', PAGE.margin, y);
    doc.text('Date: ______________', PAGE.width - PAGE.margin, y, { align: 'right' });
    y += 7;
    doc.text(`Name: ${letter.recipient?.name || ''}`, PAGE.margin, y);
  }

  // Page numbers on multi-page letters
  const pages = doc.getNumberOfPages();
  if (pages > 1) {
    for (let i = 1; i <= pages; i += 1) {
      doc.setPage(i);
      doc.setFontSize(8);
      doc.setTextColor(140);
      doc.text(`Page ${i} of ${pages}`, PAGE.width / 2, PAGE.height - 8, { align: 'center' });
    }
  }

  doc.setProperties({ title: letter.subject, creator: letter.company.name });
  return doc.output('blob');
}
