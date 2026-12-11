// Tạo tài liệu giả để kiểm thử kho tri thức (không dùng tài liệu thật).
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

function zip(files) {
  const locals = [], central = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const raw = Buffer.from(content), data = zlib.deflateRawSync(raw), id = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8);
    local.writeUInt32LE(data.length, 18); local.writeUInt32LE(raw.length, 22); local.writeUInt16LE(id.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(8, 10);
    entry.writeUInt32LE(data.length, 20); entry.writeUInt32LE(raw.length, 24); entry.writeUInt16LE(id.length, 28); entry.writeUInt32LE(offset, 42);
    locals.push(local, id, data); central.push(entry, id);
    offset += 30 + id.length + data.length;
  }
  const directory = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8); end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

// PDF mỗi phần tử một trang; chuỗi rỗng là trang không có chữ (giống bản scan). Chỉ dùng chữ không dấu.
function pdf(pages) {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  const kids = pages.map((text) => {
    const stream = text ? `BT /F1 12 Tf 40 700 Td (${text}) Tj ET` : '';
    const page = objects.length + 1;
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${page + 1} 0 R >>`,
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    return `${page} 0 R`;
  });
  objects[1] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${kids.length} >>`;
  let out = '%PDF-1.4\n';
  const offsets = objects.map((body, i) => { const at = out.length; out += `${i + 1} 0 obj\n${body}\nendobj\n`; return at; });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` + offsets.map((at) => String(at).padStart(10, '0') + ' 00000 n \n').join('');
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, 'latin1');
}

const docx = (paragraphs) => zip({
  'word/document.xml': `<w:document><w:body>${paragraphs.map((p) => `<w:p><w:r><w:t xml:space="preserve">${p}</w:t></w:r></w:p>`).join('')}</w:body></w:document>`,
});
const xlsx = (sheet, cells) => zip({
  'xl/workbook.xml': `<workbook><sheets><sheet name="${sheet}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
  'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Type="x" Target="worksheets/sheet1.xml"/></Relationships>',
  'xl/sharedStrings.xml': `<sst>${Object.values(cells).map((v) => `<si><t>${v}</t></si>`).join('')}</sst>`,
  'xl/worksheets/sheet1.xml': `<worksheet><sheetData><row>${Object.keys(cells).map((ref, i) => `<c r="${ref}" t="s"><v>${i}</v></c>`).join('')}</row></sheetData></worksheet>`,
});

function documents(root) {
  const save = (name, data) => { const file = path.join(root, name); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, data); };
  save('01_TieuChuan/TCVN thu.pdf', pdf(['Chuong 1 quy dinh chung cua tai lieu thu nghiem, khong phai tieu chuan that', 'Trang hai noi ve chieu dai neo cot thep chiu keo trong tai lieu thu']));
  save('01_TieuChuan/Ban quet.pdf', pdf(['', '']));
  save('02_DuAn/DA01/Thuyet minh mong.docx', docx(['Kiểm tra chọc thủng đài móng &amp; cọc', 'Neo cốt thép cột vào đài']));
  save('02_DuAn/DA01/Hong.docx', 'khong phai tep word');
  save('02_DuAn/DA01/Cu.doc', 'dinh dang cu');
  save('03_BangTinhMau/Tinh neo.xlsx', xlsx('Neo', { A1: 'Bảng tính thử', B12: 'Chiều dài neo cốt thép tính toán' }));
  save('04_KinhNghiem/Ghi chu neo.md', '# Kinh nghiệm\nLỗi đã gặp khi neo cốt thép chờ vách.');
  save('99_LuuTru/cu.txt', 'neo cốt thép bản cũ không đưa vào');
}

module.exports = { documents, pdf, docx, xlsx, zip };
