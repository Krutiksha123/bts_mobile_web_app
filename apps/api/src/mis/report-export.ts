import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import type { ReportLayout } from './report-layout';

const esc = (s: unknown) => String(s ?? '—').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export async function toExcel(l: ReportLayout): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'BuildINT One';
  const summary = wb.addWorksheet('Summary');
  summary.addRow([l.title]).font = { bold: true, size: 14 };
  summary.addRow([l.subtitle]);
  for (const s of l.sections) {
    summary.addRow([]);
    summary.addRow([s.title]).font = { bold: true };
    s.figures.forEach(([k, v]) => summary.addRow([k, v]));
  }
  summary.getColumn(1).width = 34;
  summary.getColumn(2).width = 16;
  for (const s of l.sections) {
    if (!s.tables.length) continue;
    const ws = wb.addWorksheet(s.title.slice(0, 31));
    for (const t of s.tables) {
      ws.addRow([t.title]).font = { bold: true };
      ws.addRow(t.columns).font = { bold: true };
      t.rows.forEach((r) => ws.addRow(r));
      ws.addRow([]);
    }
    ws.columns.forEach((c) => (c.width = 20));
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export function toPdf(l: ReportLayout): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40 });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    const width = doc.page.width - 80;
    doc.fontSize(18).text(l.title).fontSize(9).fillColor('#555').text(l.subtitle).fillColor('#000').moveDown();
    for (const s of l.sections) {
      if (doc.y > doc.page.height - 120) doc.addPage();
      doc.fontSize(13).text(s.title).moveDown(0.2).fontSize(9);
      s.figures.forEach(([k, v]) => doc.text(`${k}: ${v ?? '—'}`));
      for (const t of s.tables) {
        doc.moveDown(0.4).font('Helvetica-Bold').text(t.title).font('Helvetica');
        const colW = width / t.columns.length;
        const line = (cells: unknown[], bold = false) => {
          if (doc.y > doc.page.height - 60) doc.addPage();
          const y = doc.y;
          let h = 0;
          doc.font(bold ? 'Helvetica-Bold' : 'Helvetica');
          cells.forEach((c, i) => {
            const text = String(c ?? '—');
            doc.text(text, 40 + i * colW, y, { width: colW - 4 });
            h = Math.max(h, doc.heightOfString(text, { width: colW - 4 }));
          });
          doc.x = 40;
          doc.y = y + h + 2;
        };
        line(t.columns, true);
        t.rows.slice(0, 40).forEach((r) => line(r));
        doc.font('Helvetica');
      }
      doc.moveDown();
    }
    doc.end();
  });
}

/** Short HTML email: headline figures per section and a link to the full report. */
export function toEmailHtml(l: ReportLayout, link: string | null): string {
  const parts = l.sections.map((s) => `
    <h3 style="margin:18px 0 6px;font-size:15px">${esc(s.title)}</h3>
    <table style="border-collapse:collapse;font-size:13px">${s.figures.map(([k, v]) => `<tr><td style="padding:2px 16px 2px 0;color:#555">${esc(k)}</td><td><b>${esc(v)}</b></td></tr>`).join('')}</table>`);
  return `<div style="font-family:Arial,sans-serif;color:#1d2330">
    <h2 style="margin:0">${esc(l.title)}</h2><p style="color:#555;margin:4px 0 12px">${esc(l.subtitle)}</p>
    ${link ? `<p><a href="${esc(link)}">Open the full report</a> (sign-in needed)</p>` : ''}
    ${parts.join('')}
    <p style="color:#888;font-size:12px;margin-top:24px">Sent by BuildINT One. Figures follow your access in the app.</p></div>`;
}
