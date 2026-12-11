const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { createLibrary, fold } = require('../src/knowledge/library');
const { createKnowledge } = require('../src/knowledge/service');
const { documents, pdf } = require('./knowledge-files');
const { codeOf, titleFrom, editionFrom, forewordFrom, introFrom } = require('../src/knowledge/standard');

function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const docs = path.join(dir, 'Kho'), data = path.join(dir, 'data');
  documents(docs);
  return { dir, docs, data, library: createLibrary(data) };
}
const standards = (docs) => path.join(docs, '01_TieuChuan');

test('bỏ dấu giữ nguyên độ dài', () => {
  const text = 'Chiều dài NEO cốt thép đài móng';
  assert.strictEqual(fold(text), 'chieu dai neo cot thep dai mong');
  assert.strictEqual(fold(text).length, text.length);
});

test('tạo bộ ngăn không đụng tệp có sẵn và không tự quét', (t) => {
  const { docs, library } = setup(t);
  const info = library.createShelves(docs);
  assert.deepStrictEqual(info.shelves.map((s) => s.folders.length), [1, 1, 1, 1]);
  assert.strictEqual(info.total, 0);
  assert.ok(fs.existsSync(path.join(docs, '99_LuuTru')));
  assert.ok(fs.existsSync(path.join(standards(docs), 'TCVN thu.pdf')));
  assert.throws(() => library.addFolder(path.parse(docs).root, 'standards'), /cả ổ đĩa/);
});

test('quét đọc PDF, Word, Excel, văn bản; tệp scan và định dạng cũ liệt kê riêng', async (t) => {
  const { docs, library } = setup(t);
  library.createShelves(docs);
  const info = await library.scan();
  assert.deepStrictEqual(info.status, { ok: 4, scan: 1, cloud: 0, error: 1, unsupported: 1, drawing: 0 }, JSON.stringify(library.list('error')));
  assert.strictEqual(info.progress.running, false);

  const found = library.search('NEO COT THEP').results;
  assert.deepStrictEqual([...new Set(found.map((r) => r.type))].sort(), ['excel', 'pdf', 'text', 'word']);
  assert.ok(!found.some((r) => r.name.includes('cu')), 'không tìm trong thư mục lưu trữ');
  const sheet = found.find((r) => r.type === 'excel');
  assert.strictEqual(sheet.label, 'sheet Neo, ô B12');
  const word = library.search('chọc thủng').results[0];
  assert.deepStrictEqual([word.shelf.split('/')[0], word.match], ['projects', 'chọc thủng']);
  assert.ok(library.pageText(word.file, word.page).text.includes('Kiểm tra chọc thủng'));
  assert.strictEqual(library.search('neo', { shelf: 'templates' }).files, 1);
  assert.strictEqual(library.search('neo', { type: 'pdf' }).files, 1);
  assert.strictEqual(library.search('Ban quet').results[0].label, 'tên tệp');
});

test('đổi tên tệp dùng lại phần đã đọc; tệp xoá và thư mục bỏ ra thì biến khỏi chỉ mục', async (t) => {
  const { docs, data, library } = setup(t);
  library.createShelves(docs);
  await library.scan();
  let reads = 0;
  const second = createLibrary(data, { read: async () => { reads++; return { pages: [], scanPages: 0, total: 0 }; } });
  const pdf = path.join(standards(docs), 'TCVN thu.pdf');
  fs.renameSync(pdf, path.join(standards(docs), 'TCVN doi ten.pdf'));
  await second.scan();
  assert.strictEqual(reads, 1, 'chỉ đọc lại tệp lỗi, không đọc lại tệp đổi tên');
  assert.strictEqual(second.search('neo', { type: 'pdf' }).results[0].name, 'TCVN doi ten.pdf');
  assert.ok(!second.has(pdf));
  second.removeFolder(standards(docs));
  assert.strictEqual(second.search('neo', { type: 'pdf' }).files, 0);
});

test('ngách tiêu chuẩn: theo tên thư mục con hoặc thư mục chỉ riêng', async (t) => {
  const { dir, docs, library } = setup(t);
  library.createShelves(docs);
  const save = (folder, name) => { fs.mkdirSync(folder, { recursive: true }); fs.writeFileSync(path.join(folder, name), 'zzngach'); };
  save(path.join(standards(docs), 'VietNam', 'Be tong'), 'a.txt');
  save(path.join(standards(docs), 'Châu Âu'), 'b.txt'); // tên có dấu vẫn nhận ra
  const outside = path.join(dir, 'ACI');
  save(outside, 'c.txt');
  library.addFolder(outside, 'standards/us');
  await library.scan();

  const [shelf] = library.info().shelves;
  assert.deepStrictEqual(shelf.niches.map((niche) => niche.files), [1, 1, 1, 0]);
  assert.strictEqual(shelf.files, 5, 'gồm cả tệp chưa phân ngách');
  assert.strictEqual(library.search('zzngach', { shelf: 'standards' }).files, 3);
  assert.deepStrictEqual(library.search('zzngach', { shelf: 'standards/vn' }).results.map((r) => [r.name, r.shelf]), [['a.txt', 'standards/vn']]);
  assert.throws(() => library.addFolder(outside, 'standards/xx'), /Ngăn không hợp lệ/);
  // Chọn ngăn mà chưa gõ gì thì liệt kê tài liệu của ngăn đó.
  assert.deepStrictEqual(library.list({ shelf: 'standards/vn' }).map((item) => item.name), ['a.txt']);
  assert.strictEqual(library.list({ shelf: 'standards' }).length, 5);
  assert.deepStrictEqual(library.list({ shelf: 'standards', type: 'text' }).map((item) => item.name), ['a.txt', 'b.txt', 'c.txt']);
});

test('quét theo ngăn: chỉ đọc và chỉ dọn trong phạm vi đã chọn', async (t) => {
  const { docs, library } = setup(t);
  library.createShelves(docs);
  const save = (folder, name) => { fs.mkdirSync(folder, { recursive: true }); fs.writeFileSync(path.join(folder, name), 'zzpham ' + name); return path.join(folder, name); };
  const vn = save(path.join(standards(docs), 'VietNam'), 'vn.txt');
  save(path.join(standards(docs), 'ChauAu'), 'eu.txt');
  const names = () => library.search('zzpham').results.map((item) => item.name).sort();

  let info = await library.scan('standards/vn');
  assert.deepStrictEqual(names(), ['vn.txt']);
  assert.strictEqual(info.total, 1);
  assert.deepStrictEqual([Object.keys(info.scans), info.lastScan], [['standards/vn'], null]);
  await library.scan('standards');
  assert.deepStrictEqual(names(), ['eu.txt', 'vn.txt']);

  // Quét ngăn khác không đụng tới tệp đã xoá ở ngăn Tiêu chuẩn.
  const [shelf, projects] = library.info().shelves;
  assert.deepStrictEqual([shelf.status.ok, shelf.niches[0].status.ok, projects.status.ok], [shelf.files - shelf.status.scan - shelf.status.error - shelf.status.unsupported, 1, 0]);
  assert.deepStrictEqual(library.list({ status: 'ok', shelf: 'standards/vn' }).map((item) => item.name), ['vn.txt']);
  fs.rmSync(vn);
  await library.scan('projects');
  await library.scan('standards/eu');
  assert.ok(library.has(vn));
  await library.scan('standards/vn');
  assert.ok(!library.has(vn));
});

test('ngăn Dự án: mỗi dự án là một mục con, quét riêng từng dự án', async (t) => {
  const { dir, library } = setup(t);
  const save = (folder, name) => { fs.mkdirSync(folder, { recursive: true }); fs.writeFileSync(path.join(folder, name), 'zzduan'); return path.join(folder, name); };
  const root = path.join(dir, 'Cong trinh'), single = path.join(dir, 'Nha le');
  const a = save(path.join(root, 'Du an A', 'Ban ve'), 'a.txt');
  save(path.join(root, 'Du an B'), 'b.txt');
  save(path.join(root, '99_LuuTru'), 'cu.txt');
  save(root, 'chung.txt');
  save(single, 'le.txt');
  library.addFolder(root, 'projects', true);
  library.addFolder(single, 'projects');
  const children = () => library.info().shelves[1].niches;
  assert.deepStrictEqual(children().map((item) => item.name), ['Du an A', 'Du an B', 'Nha le']);
  const [first, , alone] = children();

  await library.scan(first.id);
  assert.deepStrictEqual(library.search('zzduan').results.map((item) => item.name), ['a.txt']);
  await library.scan(alone.id);
  assert.deepStrictEqual(children().map((item) => item.files), [1, 0, 1]);
  assert.strictEqual(library.list({ shelf: first.id })[0].name, 'a.txt');
  await library.scan('projects');
  assert.strictEqual(library.info().shelves[1].files, 4, 'gồm cả tệp chung ngoài các dự án');

  // Quét dự án khác không dọn tệp đã xoá ở dự án A.
  fs.rmSync(a);
  await library.scan(alone.id);
  assert.ok(library.has(a));
  await library.scan(first.id);
  assert.ok(!library.has(a));
  library.removeFolder(root);
  assert.deepStrictEqual(children().map((item) => item.name), ['Nha le']);
});

test('dự án xem theo cây thư mục, lối tắt chỉ mở khi trỏ tới thư mục', async (t) => {
  const { dir, library } = setup(t);
  const base = path.join(dir, 'Du an'), save = (rel) => { const file = path.join(base, rel); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, 'zzcay'); };
  save('01-INPUT/a.txt'); save('01-INPUT/Ban ve/b.txt'); save('ghi chu.txt'); save('02-WORKING.lnk');
  fs.mkdirSync(path.join(base, '03-OUTPUT'));
  library.addFolder(base, 'projects');
  const [{ id }] = library.info().shelves[1].niches;
  assert.strictEqual(library.browse(id).unread, 1);
  await library.scan(id);

  const top = library.browse(id);
  assert.deepStrictEqual(top.folders.map((f) => [f.name, f.files]), [['01-INPUT', 2], ['03-OUTPUT', 0]]);
  assert.deepStrictEqual([top.links.map((l) => l.name), top.files.map((f) => f.name), top.unread], [['02-WORKING'], ['ghi chu.txt'], 0]);
  assert.deepStrictEqual(library.browse(id, '01-INPUT').files.map((f) => f.name), ['a.txt']);
  assert.strictEqual(library.target(id, '02-WORKING.lnk').link, true);
  assert.throws(() => library.browse(id, '..'), /ngoài dự án/);
  assert.throws(() => library.target(id, 'ghi chu.txt'), /Không phải thư mục/);

  const opened = [], shown = [];
  let to = base;
  const worker = { handlers: {}, on(name, fn) { this.handlers[name] = fn; }, postMessage({ id: n, args }) { this.handlers.message({ id: n, result: library.target(...args) }); } };
  const { handlers } = createKnowledge({ dir: '', makeWorker: () => worker, openPath: async (file) => { opened.push(file); return ''; }, showItem: (file) => shown.push(file), readLink: () => to });
  await handlers['kb:open-folder'](id, '02-WORKING.lnk');
  to = 'C:\\Windows\\System32\\calc.exe';
  await handlers['kb:open-folder'](id, '02-WORKING.lnk');
  assert.deepStrictEqual([opened, shown], [[base], [path.join(base, '02-WORKING.lnk')]]);
});

test('quét dự án đi theo lối tắt tới thư mục, bỏ qua đích không hợp lệ', async (t) => {
  const { dir, library } = setup(t);
  const base = path.join(dir, 'Du an'), outside = path.join(dir, 'O khac', '02-WORKING');
  const save = (folder, name) => { fs.mkdirSync(folder, { recursive: true }); fs.writeFileSync(path.join(folder, name), 'zzloitat ' + name); };
  save(base, 'goc.txt'); save(path.join(outside, 'Mo hinh'), 'xa.txt');
  const lnk = path.join(base, '02-WORKING.lnk'), bad = path.join(base, 'cha.lnk');
  fs.writeFileSync(lnk, 'gia'); fs.writeFileSync(bad, 'gia');
  library.addFolder(base, 'projects');
  const [{ id }] = library.info().shelves[1].niches;
  assert.deepStrictEqual((await library.shortcuts(id)).sort(), [lnk, bad]);
  assert.deepStrictEqual(await library.shortcuts('standards'), []);
  library.setShortcuts(id, [{ lnk, target: outside }, { lnk: bad, target: dir }]);
  await library.scan(id);

  assert.deepStrictEqual(library.search('zzloitat', { shelf: id }).results.map((item) => item.name).sort(), ['goc.txt', 'xa.txt']);
  assert.deepStrictEqual(library.browse(id).links.map((item) => [item.name, item.followed, item.files]), [['02-WORKING', true, 1], ['cha', false, 0]]);
  assert.deepStrictEqual(library.browse(id, '02-WORKING.lnk').folders.map((item) => item.name), ['Mo hinh']);
  assert.deepStrictEqual(library.browse(id, '02-WORKING.lnk\\Mo hinh').files.map((item) => item.name), ['xa.txt']);
  assert.throws(() => library.browse(id, '02-WORKING.lnk\\..'), /ngoài dự án/);

  // Lối tắt bị xoá thì phần phía sau rời khỏi kho ở lần quét sau.
  fs.rmSync(lnk);
  library.setShortcuts(id, []);
  await library.scan(id);
  assert.deepStrictEqual(library.search('zzloitat').results.map((item) => item.name), ['goc.txt']);
});

test('đổi tên thư mục dự án đã link: tự nhận lại, giữ phần đã đọc và tên đã đặt', async (t) => {
  const { dir, data, library } = setup(t);
  const old = path.join(dir, '20026-Du an'), next = path.join(dir, '2026-Du an');
  fs.mkdirSync(path.join(old, 'Ban ve'), { recursive: true });
  fs.writeFileSync(path.join(old, 'Ban ve', 'a.txt'), 'zzdoiten');
  library.addFolder(old, 'projects');
  const [{ id }] = library.info().shelves[1].niches;
  await library.scan(id);
  library.rename(path.join(old, 'Ban ve', 'a.txt'), 'Tên tôi đặt');

  const check = (from, name) => {
    const [project] = from.info().shelves[1].niches;
    assert.deepStrictEqual([project.name, project.files, project.missing], [name, 1, false]);
    assert.strictEqual(from.search('zzdoiten').results[0].name, 'Tên tôi đặt');
    assert.ok(from.info().scans[project.id], 'giữ giờ quét lần cuối');
  };
  fs.renameSync(old, next);
  check(library, '2026-Du an');

  // Liên kết do bản trước ghi chưa có mã thư mục: nhận theo tệp đã đọc.
  const config = path.join(data, 'config.json'), saved = JSON.parse(fs.readFileSync(config, 'utf8'));
  for (const folder of saved.folders) delete folder.ino;
  fs.writeFileSync(config, JSON.stringify(saved));
  fs.renameSync(next, old);
  check(createLibrary(data), '20026-Du an');

  // Xoá hẳn thì báo không thấy, không nhận bừa thư mục khác.
  fs.rmSync(old, { recursive: true });
  fs.mkdirSync(path.join(dir, 'Khac'));
  assert.strictEqual(createLibrary(data).info().shelves[1].niches[0].missing, true);
});

test('tệp DWG, EDB, FDB, RVT chỉ ghi tên, bỏ bản dự phòng Revit: hiện trong danh sách, tìm theo tên, không đọc nội dung', async (t) => {
  const { docs, data } = setup(t);
  let reads = 0;
  const library = createLibrary(data, { read: async () => { reads++; return { pages: [], scanPages: 0, total: 0 }; } });
  const folder = path.join(standards(docs), 'Ban ve');
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, 'Mat bang mong.DWG'), 'AC1032');
  fs.writeFileSync(path.join(folder, 'Khung.EDB'), 'x');
  fs.writeFileSync(path.join(folder, 'San.fdb'), 'x');
  fs.writeFileSync(path.join(folder, 'Toa nha.rvt'), 'x');
  fs.writeFileSync(path.join(folder, 'Toa nha.0001.rvt'), 'x');
  library.addFolder(folder, 'templates');
  const info = await library.scan('templates');
  assert.deepStrictEqual([info.status.drawing, info.status.ok, reads], [4, 0, 0]);
  assert.deepStrictEqual(library.list({ type: 'model' }).map((item) => item.name), ['Khung.EDB', 'San.fdb', 'Toa nha.rvt']);
  assert.deepStrictEqual(library.list({ type: 'cad' }).map((item) => item.name), ['Mat bang mong.DWG']);
  const found = library.search('mong').results[0];
  assert.deepStrictEqual([found.type, found.label, found.page], ['cad', 'tên tệp', -1]);
});

test('bản có chữ chỉ thiếu vài trang không bị coi là bản scan, kể cả chỉ mục cũ', async (t) => {
  const { docs, data, library } = setup(t);
  const folder = standards(docs);
  const line = 'Trang nay co du chu de duoc tinh la trang da co lop chu doc duoc';
  fs.writeFileSync(path.join(folder, 'Co bia.pdf'), pdf([line, '', line, line, line, line]));
  fs.writeFileSync(path.join(folder, 'Nua scan.pdf'), pdf([line, '', line, '']));
  library.addFolder(folder, 'standards');
  await library.scan();
  const scans = (from) => from.list('scan').map((item) => item.name).sort();
  assert.deepStrictEqual(scans(library), ['Ban quet.pdf', 'Nua scan.pdf']);

  // Chỉ mục do bản trước ghi: mọi tệp thiếu dù một trang đều mang nhãn scan.
  const file = path.join(data, 'index.json'), index = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const entry of Object.values(index.files)) if (entry.scanPages) entry.status = 'scan';
  fs.writeFileSync(file, JSON.stringify(index));
  assert.deepStrictEqual(scans(createLibrary(data)), ['Ban quet.pdf', 'Nua scan.pdf']);
});

test('đổi tên hiển thị: tệp gốc giữ nguyên, tìm được theo tên mới và giữ tên khi tệp đổi chỗ', async (t) => {
  const { docs, data, library } = setup(t);
  library.createShelves(docs);
  await library.scan();
  const file = path.join(standards(docs), 'TCVN thu.pdf');
  assert.strictEqual(library.rename(file, '  Neo cốt thép   — bản thử ').name, 'Neo cốt thép — bản thử');
  assert.ok(fs.existsSync(file), 'không đổi tên tệp trên đĩa');
  assert.strictEqual(createLibrary(data).list({ shelf: 'standards' }).find((item) => item.file === file).name, 'Neo cốt thép — bản thử');
  assert.strictEqual(library.search('ban thu').results[0].name, 'Neo cốt thép — bản thử');
  assert.ok(library.search('TCVN thu').results.length, 'vẫn tìm được theo tên tệp');

  const moved = path.join(standards(docs), 'VietNam', 'doi cho.pdf');
  fs.renameSync(file, moved);
  await library.scan();
  assert.strictEqual(library.list({ shelf: 'standards/vn' })[0].name, 'Neo cốt thép — bản thử');
  assert.strictEqual(library.rename(moved, '').name, 'doi cho.pdf');
  assert.throws(() => library.rename(file, 'x'), /không có trong kho/);
});

test('tách mã và tên tiêu chuẩn', () => {
  const codes = ['TCVN 5574-2018_ban PDFOCR.pdf', 'TCVN 13711-1-2023_ban PDFOCR.pdf', 'tcvn_2737-2023.pdf', 'EN 1992-1-1-2004.pdf', 'BS EN 1993-1-8.pdf', 'ACI 318-19.pdf', 'ASCE 7-22.pdf', 'Ghi chu 12.pdf'];
  assert.deepStrictEqual(codes.map(codeOf), ['TCVN 5574:2018', 'TCVN 13711-1:2023', 'TCVN 2737:2023', 'EN 1992-1-1:2004', 'BS EN 1993-1-8', 'ACI 318-19', 'ASCE 7-22', '']);
  const cover = 'T I Ê U C H U Ẩ N Q U Ố C G I A\nTCVN 1:2020\nISO 1:2018\nXuất bản lần 2\nTHÉP THỬ -\nMỐI NỐI THỬ -\nPHẦN 1: CÁC YÊU CẦU\nSteel for testing -\nPart 1: Requirements\nHÀ NỘI - 2020';
  assert.strictEqual(titleFrom([{ text: 'TCVN 1:2020\nLời giới thiệu\nĐoạn văn thường.' }, { text: cover }]), 'THÉP THỬ - MỐI NỐI THỬ - PHẦN 1: CÁC YÊU CẦU');
  assert.strictEqual(titleFrom([{ text: 'TIÊU CHUẨN QUỐC GIA TCVN 2:2020\nThiết kế thử nghiệm\nDesign of test samples\n1 Phạm vi áp dụng' }]), 'THIẾT KẾ THỬ NGHIỆM');
  assert.strictEqual(titleFrom([{ text: 'MỤC LỤC\n1 Phạm vi áp dụng' }]), '');
});

test('lần xuất bản, lời nói đầu và lời giới thiệu của tiêu chuẩn', () => {
  const pages = [
    { text: 'TCVN 1:2020\nXuất bản lần 3\nTHÉP THỬ' },
    { text: 'Mục lục\nLời nói đầu .......... 3' },
    { text: 'TCVN 1:2020\nLời nói đầu\nTCVN 1:2020 do Viện thử biên\nsoạn.\n3' },
    { text: 'TCVN 1:2020\nLời giới thiệu\nCơ sở tham khảo là tài liệu\nthử nghiệm.\nĐiểm mới:\n- Một.\n5' },
    { text: 'TIÊU CHUẨN QUỐC GIA TCVN 1:2020\nThép thử\nNội dung chính.' },
  ];
  assert.strictEqual(editionFrom(pages), 'Xuất bản lần 3');
  assert.strictEqual(forewordFrom(pages), 'TCVN 1:2020 do Viện thử biên soạn.');
  const stamped = { text: 'Lời nói đầu\nBộ gồm:\n- Phần 1.©VSQI (2020) - BẢN QUYỀN\n4\nCấp phép sử dụng cho: Đơn vị thử\nĐịa chỉ: Số 1\nChỉ sử dụng nội bộ tại đơn vị đăng ký đặt mua\ntiêu chuẩn quốc gia' };
  assert.strictEqual(forewordFrom([stamped, pages[4]]), 'Bộ gồm:\n- Phần 1.', 'ẩn dấu cấp phép của bản mua');  assert.strictEqual(introFrom(pages), 'Cơ sở tham khảo là tài liệu thử nghiệm.\nĐiểm mới:\n- Một.');
  assert.strictEqual(introFrom([pages[0], pages[2], pages[4]]), '', 'không lấy Lời nói đầu thay vào');
  assert.deepStrictEqual([editionFrom([pages[4]]), introFrom([pages[4]])], ['', '']);
});

test('ngăn tiêu chuẩn trả về mã và tên, sửa được từng phần; ngăn khác giữ tên tệp', async (t) => {
  const { docs, library } = setup(t);
  fs.writeFileSync(path.join(standards(docs), 'TCVN 99-2020_ban thu.txt'), 'TIÊU CHUẨN QUỐC GIA\nTCVN 99:2020\nTHỬ NGHIỆM VẬT LIỆU\nTesting of materials\n');
  library.createShelves(docs);
  await library.scan();
  const item = library.list({ shelf: 'standards' }).find((row) => row.code);
  assert.deepStrictEqual([item.code, item.name], ['TCVN 99:2020', 'THỬ NGHIỆM VẬT LIỆU']);
  assert.strictEqual(library.search('99:2020').results[0].code, 'TCVN 99:2020');
  assert.deepStrictEqual(library.standard(item.file), { code: 'TCVN 99:2020', name: 'THỬ NGHIỆM VẬT LIỆU', edition: '', foreword: '', intro: '', note: '' });
  assert.strictEqual(library.standard(library.list({ shelf: 'projects' })[0].file), null);
  assert.deepStrictEqual(library.rename(item.file, 'Tên tôi đặt', 'TCVN 99:2021'), { name: 'Tên tôi đặt', code: 'TCVN 99:2021' });
  assert.deepStrictEqual(library.rename(item.file, '', ''), { name: 'THỬ NGHIỆM VẬT LIỆU', code: 'TCVN 99:2020' });
  assert.deepStrictEqual(library.rename(item.file, 'TCVN 98:2019-GỘP MỘT-DÒNG'), { name: 'GỘP MỘT-DÒNG', code: 'TCVN 98:2019' });
  assert.strictEqual(library.list({ shelf: 'projects' })[0].code, '');
});

test('giao diện chỉ mở được tệp có trong kho', async () => {
  const opened = [];
  const worker = { handlers: {}, on(name, fn) { this.handlers[name] = fn; }, postMessage({ id, args }) { this.handlers.message({ id, result: args[0] === 'D:\\kho\\a.pdf' }); } };
  const { handlers } = createKnowledge({ dir: '', makeWorker: () => worker, openPath: async (file) => { opened.push(file); return ''; } });
  await handlers['kb:open']('D:\\kho\\a.pdf');
  await assert.rejects(handlers['kb:open']('C:\\Windows\\System32\\calc.exe'), /không có trong kho/);
  assert.deepStrictEqual(opened, ['D:\\kho\\a.pdf']);
});

test('dự án của tab Dự án gắn với thư mục: tự gắn khi trùng tên, gắn tay, bỏ gắn, giữ khi đổi tên thư mục', (t) => {
  const { dir, data, library } = setup(t);
  const root = path.join(dir, 'Nhieu du an'), same = path.join(root, '2024.14-EMASI QUY NHON'), other = path.join(root, '2026.09-NORL'), alone = path.join(dir, 'Rieng');
  for (const folder of [same, other, alone]) fs.mkdirSync(folder, { recursive: true });
  library.addFolder(root, 'projects', true);
  const linked = (from) => Object.fromEntries(from.info().shelves[1].niches.map((item) => [item.name, item.list]));
  const tabs = [{ id: 'emasi', name: '2024.14-Emasi Quy Nhơn' }, { id: 'norl', name: '2026.08-NORL' }];

  library.match(tabs);
  assert.deepStrictEqual(linked(library), { '2024.14-EMASI QUY NHON': 'emasi', '2026.09-NORL': '' }, 'tên lệch thì không đoán');
  library.bind('norl', other);
  library.bind('them', alone); // thư mục chưa có trong kho được thêm như một dự án
  assert.deepStrictEqual(linked(library), { '2024.14-EMASI QUY NHON': 'emasi', '2026.09-NORL': 'norl', Rieng: 'them' });
  assert.throws(() => library.bind('x', root), /nhiều dự án/);
  assert.throws(() => library.bind('../x', alone), /không hợp lệ/);

  // Đổi tên thư mục con của "thư mục chứa nhiều dự án" vẫn giữ liên kết.
  fs.renameSync(other, path.join(root, 'NORL moi'));
  assert.strictEqual(linked(createLibrary(data))['NORL moi'], 'norl');

  const again = createLibrary(data);
  again.unbind('emasi');
  again.match(tabs);
  assert.strictEqual(linked(again)['2024.14-EMASI QUY NHON'], '', 'đã bỏ gắn thì không tự gắn lại');
  again.removeFolder(alone);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(data, 'config.json'), 'utf8')).bindings.map((item) => item.list), ['norl']);
});

test('bổ sung thông tin tiêu chuẩn: giữ cùng tên đã đặt, để trống thì về chữ đọc được, theo tệp khi đổi chỗ', async (t) => {
  const { docs, data, library } = setup(t);
  library.createShelves(docs);
  await library.scan();
  const file = path.join(standards(docs), 'TCVN thu.pdf');
  library.rename(file, 'Tên tôi đặt', 'TCVN 1:2020');
  const card = library.annotate(file, { edition: ' Lần 2 ', foreword: 'Dòng 1\r\nDòng 2', intro: '', note: 'Dùng cho neo' });
  assert.deepStrictEqual([card.code, card.name, card.edition, card.foreword, card.intro, card.note], ['TCVN 1:2020', 'Tên tôi đặt', 'Lần 2', 'Dòng 1\nDòng 2', '', 'Dùng cho neo']);
  library.rename(file, '', '');
  assert.strictEqual(createLibrary(data).standard(file).note, 'Dùng cho neo', 'bỏ tên đã đặt không làm mất phần bổ sung');

  const moved = path.join(standards(docs), 'VietNam', 'doi cho.pdf');
  fs.renameSync(file, moved);
  await library.scan();
  assert.strictEqual(library.standard(moved).edition, 'Lần 2');
  const cleared = library.annotate(moved, { edition: '', foreword: '', intro: '', note: '' });
  assert.deepStrictEqual([cleared.edition, cleared.note], ['', '']);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(data, 'config.json'), 'utf8')).names, []);
  assert.throws(() => library.annotate(library.list({ shelf: 'projects' })[0].file, { note: 'x' }), /tiêu chuẩn/);
});

test('thư mục OneDrive dùng chung giữ ngăn, chỉ mục và tên đã đặt khi đổi chỗ', async (t) => {
  const { dir, library } = setup(t);
  const initial = path.join(dir, 'Onedrive-Y'), moved = path.join(dir, 'Onedrive-D');
  const entries = [
    ['standards/vn', 'TieuChuan'],
    ['experience', 'KinhNghiem'],
    ['templates', 'BangTinhMau'],
  ].map(([shelf, name]) => ({ id: name, shelf, source: 'OneDrive\\Kho\\' + name, path: path.join(initial, name) }));
  for (const entry of entries) {
    fs.mkdirSync(entry.path, { recursive: true });
    fs.writeFileSync(path.join(entry.path, 'Mau.txt'), 'Kiem thu OneDrive');
  }
  library.addFolder(entries[0].path, entries[0].shelf);
  let info = library.syncOneDriveFolders(entries);
  assert.strictEqual(info.shelves[0].niches[0].folders.length, 1);
  assert.strictEqual(info.shelves[0].niches[0].folders[0].path, entries[0].source);
  await library.scan();
  assert.deepStrictEqual(entries.map(({ shelf }) => library.list({ shelf }).length), [1, 1, 1]);
  const before = path.join(entries[0].path, 'Mau.txt');
  library.rename(before, 'Tiêu chuẩn người dùng', 'TCVN 1234:2026');
  fs.renameSync(initial, moved);
  info = library.syncOneDriveFolders(entries.map(({ path: full, ...entry }) => ({ ...entry, path: path.join(moved, path.basename(full)) })));
  const after = path.join(moved, 'TieuChuan', 'Mau.txt');
  assert.equal(library.list({ shelf: 'standards/vn' })[0].name, 'Tiêu chuẩn người dùng');
  assert.equal(library.list({ shelf: 'standards/vn' })[0].file, after);
  assert.ok(library.has(after));
  assert.ok(!library.has(before));
  const missing = entries.map(({ path: _folder, ...entry }) => ({ ...entry, error: 'Máy chưa tải thư mục' }));
  info = library.syncOneDriveFolders(missing);
  assert.equal(info.shelves[0].niches[0].folders[0].missing, true);
  assert.ok(!library.has(after));
  library.syncOneDriveFolders([]);
  assert.equal(library.list({ shelf: 'standards/vn' }).length, 0);
  assert.ok(fs.existsSync(after), 'Gỡ liên kết không xoá tài liệu OneDrive');
});

test('đường dẫn OneDrive của kho đồng bộ sang máy đã ghép và không đi vào bản ứng dụng cũ', async () => {
  const { createServer, createDevice } = require('./sync-helpers');
  const { createKnowledgeFolders } = require('../src/knowledge-folders');
  const data = { local: {} };
  const config = createKnowledgeFolders({ load: () => data, save() {} });
  config.add('OneDrive/Kho/TieuChuan', 'standards/vn');
  config.add('OneDrive\\Kho\\KinhNghiem', 'experience');
  config.add('OneDrive\\Kho\\BangMau', 'templates');
  assert.throws(() => config.add('OneDrive\\Kho\\DuAn', 'projects'), /ngăn này/);
  const server = await createServer();
  const publisher = await server.pair();
  const changes = config.list().map((value) => ({ collection: 'knowledgeFolders', id: value.id, value, author: publisher.device, clock: 1 }));
  const save = await server.api('/api/sync', { method: 'POST', token: publisher.token, body: { since: 0, changes, knowledgeFolders: true } });
  assert.strictEqual(save.status, 200);
  const second = createDevice(server);
  await second.join();
  assert.strictEqual((await second.local()).knowledgeFolders.length, 3);
  const older = await server.api('/api/sync', { method: 'POST', token: publisher.token, body: { since: 0, changes: [], appProfiles: true } });
  assert.strictEqual(older.body.records.some((row) => row.collection === 'knowledgeFolders'), false);
});

