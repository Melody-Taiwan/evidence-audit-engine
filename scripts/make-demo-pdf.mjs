// Generates the original two-page demo PDF (Helvetica text layer, no images).
import { writeFileSync, mkdirSync } from 'node:fs';
const pages = [
  ['Lantern Survey Notes', 'The measured change was -0.35.', 'Readings were taken at dawn.'],
  ['Appendix', 'Sample size: 48 stations.', 'All stations reported twice.'],
];
const esc = (s) => s.replace(/[\\()]/g, '\\$&');
const objs = [];
const add = (body) => objs.push(body) && objs.length;
add('<< /Type /Catalog /Pages 2 0 R >>');
const kids = pages.map((_, i) => `${4 + i * 2} 0 R`).join(' ');
add(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
pages.forEach((lines) => {
  const stream = 'BT /F1 16 Tf 72 720 Td 24 TL ' +
    lines.map((l) => `(${esc(l)}) Tj T*`).join(' ') + ' ET';
  const pageNo = objs.length + 1;
  add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${pageNo + 1} 0 R >>`);
  add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
});
let out = '%PDF-1.4\n';
const offsets = [];
objs.forEach((b, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${b}\nendobj\n`; });
const xref = out.length;
out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` +
  offsets.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('') +
  `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
mkdirSync('apps/texttrace/demo', { recursive: true });
writeFileSync('apps/texttrace/demo/lantern-survey.pdf', out, 'latin1');
console.log('wrote apps/texttrace/demo/lantern-survey.pdf');
