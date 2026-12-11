// Lấy chữ từ tài liệu thành các "trang": { label, text }.
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { readZip } = require('./zip');

const CHUNK = 1800; // Word và văn bản không có số trang cố định nên chia phần
const SCAN_CHARS = 40; // trang PDF ít chữ hơn mức này coi là ảnh quét

const TYPES = {
  '.pdf': 'pdf', '.docx': 'word', '.docm': 'word', '.xlsx': 'excel', '.xlsm': 'excel', '.pptx': 'slides',
  '.txt': 'text', '.md': 'text', '.csv': 'text',
  '.doc': 'old', '.xls': 'old', '.ppt': 'old',
  '.dwg': 'cad', '.edb': 'model', '.fdb': 'model', '.rvt': 'model', // bản vẽ, mô hình ETABS/SAFE/Revit: chỉ ghi tên, không đọc nội dung
};
// Revit tự lưu bản dự phòng dạng "ten.0001.rvt"; không đưa vào kho.
const typeOf = (file) => (/\.\d{4}\.rvt$/i.test(file) ? null : TYPES[path.extname(file).toLowerCase()] || null);

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (text) => text.replace(/&(#x?[0-9a-f]+|amp|lt|gt|quot|apos);/gi, (_, code) => (code[0] !== '#' ? ENTITIES[code.toLowerCase()]
  : String.fromCodePoint(Math.min(0x10ffff, parseInt(code.replace(/^#x?/i, ''), code[1].toLowerCase() === 'x' ? 16 : 10)))));

function chunks(lines) {
  const pages = [];
  let text = '';
  const push = () => { if (text.trim()) pages.push({ label: 'phần ' + (pages.length + 1), text: text.trim() }); text = ''; };
  for (const line of lines) {
    if (text.length + line.length > CHUNK) push();
    text += line + '\n';
  }
  push();
  return pages;
}

const part = (zip, name) => zip.get(name)?.().toString('utf8') || '';

function word(zip) {
  const xml = part(zip, 'word/document.xml');
  if (!xml) throw new Error('Không thấy nội dung văn bản trong tệp.');
  return chunks(xml.split('</w:p>').map((paragraph) => {
    let line = '';
    for (const [, text, mark] of paragraph.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:(tab|br)\b[^>]*\/>/g)) line += mark ? ' ' : decode(text);
    return line;
  }).filter((line) => line.trim()));
}

// Mỗi ô một dòng "địa chỉ ô, tab, giá trị" để kết quả tìm chỉ được đúng ô.
function excel(zip) {
  const runs = (xml) => [...xml.matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/g)].map((m) => decode(m[1])).join('');
  const shared = [...part(zip, 'xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => runs(m[1]));
  const targets = new Map([...part(zip, 'xl/_rels/workbook.xml.rels').matchAll(/<Relationship\b[^>]*>/g)].map(([tag]) => [
    /\bId="([^"]+)"/.exec(tag)?.[1], /\bTarget="([^"]+)"/.exec(tag)?.[1]]));
  const pages = [];
  for (const [tag] of part(zip, 'xl/workbook.xml').matchAll(/<sheet\b[^>]*>/g)) {
    const name = decode(/\bname="([^"]*)"/.exec(tag)?.[1] || '');
    const target = targets.get(/\br:id="([^"]+)"/.exec(tag)?.[1]);
    if (!target) continue;
    const xml = part(zip, target.startsWith('/') ? target.slice(1) : 'xl/' + target);
    const lines = [];
    for (const [, attributes, body] of xml.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      if (!body) continue;
      const ref = /\br="([A-Z]+\d+)"/.exec(attributes)?.[1];
      const kind = /\bt="(\w+)"/.exec(attributes)?.[1];
      const value = /<v>([^<]*)<\/v>/.exec(body)?.[1];
      const text = kind === 's' ? shared[Number(value)] : kind === 'inlineStr' ? runs(body) : value === undefined ? '' : decode(value);
      if (ref && text && text.trim()) lines.push(ref + '\t' + text.replace(/\s+/g, ' '));
    }
    if (lines.length) pages.push({ label: 'sheet ' + name, text: lines.join('\n') });
  }
  return pages;
}

function slides(zip) {
  return [...zip.keys()].map((name) => [Number(/^ppt\/slides\/slide(\d+)\.xml$/.exec(name)?.[1]), name])
    .filter(([number]) => number).sort((a, b) => a[0] - b[0])
    .map(([number, name]) => ({ label: 'trang chiếu ' + number, text: [...part(zip, name).matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((m) => decode(m[1])).join(' ') }))
    .filter((page) => page.text.trim());
}

function plain(buffer) {
  const text = buffer[0] === 0xff && buffer[1] === 0xfe ? buffer.toString('utf16le', 2) : buffer.toString('utf8').replace(/^﻿/, '');
  return chunks(text.split(/\r?\n/));
}

let pdfjs;
async function loadPdfjs() {
  const dir = path.join(__dirname, '..', 'vendor', 'pdfjs');
  pdfjs ??= import(pathToFileURL(path.join(dir, 'pdf.min.mjs')).href).then((lib) => {
    lib.GlobalWorkerOptions.workerSrc = pathToFileURL(path.join(dir, 'pdf.worker.min.mjs')).href;
    return lib;
  });
  return pdfjs;
}

async function pdf(buffer) {
  const lib = await loadPdfjs();
  const task = lib.getDocument({ data: new Uint8Array(buffer), isEvalSupported: false, disableFontFace: true, useSystemFonts: false, verbosity: 0 });
  try {
    const document = await task.promise;
    const pages = [];
    let scanPages = 0;
    for (let number = 1; number <= document.numPages; number++) {
      const page = await document.getPage(number);
      const { items } = await page.getTextContent();
      const text = items.map((item) => (item.str || '') + (item.hasEOL ? '\n' : '')).join('').replace(/[ \t]+/g, ' ').trim();
      if (text.replace(/\s/g, '').length < SCAN_CHARS) scanPages++;
      if (text) pages.push({ label: 'trang ' + number, text });
      page.cleanup();
    }
    return { pages, scanPages, total: document.numPages };
  } finally { await task.destroy(); }
}

// Trả { pages, scanPages, total }. scanPages > 0 nghĩa là còn trang cần nhận dạng chữ.
async function extract(file) {
  const type = typeOf(file);
  const buffer = await fs.promises.readFile(file);
  if (type === 'pdf') return pdf(buffer);
  const pages = type === 'text' ? plain(buffer)
    : type === 'word' ? word(readZip(buffer))
      : type === 'excel' ? excel(readZip(buffer))
        : type === 'slides' ? slides(readZip(buffer)) : null;
  if (!pages) throw new Error('Định dạng chưa hỗ trợ.');
  return { pages, scanPages: 0, total: pages.length };
}

module.exports = { extract, typeOf };
