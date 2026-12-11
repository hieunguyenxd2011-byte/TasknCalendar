// Tìm kiếm Kho tri thức: xếp hạng, từ đồng nghĩa, mã tiêu chuẩn, điều/bảng, đơn vị, lỗi gõ, chỉ mục từ. Chỉ dùng tài liệu giả.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createLibrary } = require('../src/knowledge/library');
const { expandQuery, nearby } = require('../src/knowledge/search');

function kho(t, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kbs-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const docs = path.join(dir, 'Kho');
  fs.mkdirSync(docs, { recursive: true });
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(docs, name), text);
  const library = createLibrary(path.join(dir, 'data'));
  library.addFolder(docs, 'standards');
  return { dir, docs, library };
}
const names = (found) => found.results.map((item) => item.name);

test('hiểu câu hỏi: đồng nghĩa, số kèm đơn vị, điều/bảng/phụ lục, mã tiêu chuẩn', () => {
  const alts = (query, options) => expandQuery(query, options).groups.map((group) => group.alts);
  assert.ok(alts('btct').flat().includes('be tong cot thep'));
  assert.ok(alts('be tong cot thep').flat().includes('btct'));
  assert.ok(alts('20 mpa')[0].includes('20 n/mm2'));
  assert.ok(alts('20mpa')[0].includes('20 mpa'));
  assert.deepStrictEqual(alts('dieu 10.2'), [['dieu 10.2']]);
  assert.deepStrictEqual(alts('phu luc c'), [['phu luc c']]);
  assert.ok(alts('tcvn 2737:2023').flat().includes('2737'));
  assert.deepStrictEqual(alts('cua tai gio').map((group) => group[0]), ['tai gio']);
  assert.ok(nearby('chieu', 'chiue') && nearby('neo', 'nao') && !nearby('neo', 'coc'));
});

test('xếp hạng: các từ nằm gần nhau và từ hiếm lên trước', async (t) => {
  const { library } = kho(t, {
    'gan.txt': 'Tai trong gio tac dung len mai duoc tinh theo he so khi dong.',
    'xa.txt': 'Tai trong ban than ket cau. ' + 'Noi dung khac. '.repeat(120) + 'Gio mua anh huong mai nha.',
    'khac.txt': 'Tai trong gio thoi qua mai che. Chi tiet bo sung.',
  });
  await library.scan();
  const found = library.search('tai trong gio mai');
  assert.deepStrictEqual(names(found).slice(0, 2).sort(), ['gan.txt', 'khac.txt']);
  assert.ok(!names(found).includes('xa.txt') || names(found).indexOf('xa.txt') === 2);
});

test('từ đồng nghĩa và đơn vị: BTCT tìm ra bê tông cốt thép, 20 MPa tìm ra 20 N/mm2', async (t) => {
  const { library, docs } = kho(t, {
    'a.txt': 'Be tong cot thep phai co lop bao ve toi thieu.',
    'b.txt': 'Cuong do be tong 20 N/mm2 theo tieu chuan.',
  });
  await library.scan();
  assert.deepStrictEqual(names(library.search('BTCT')), ['a.txt']);
  assert.deepStrictEqual(names(library.search('20 MPa')), ['b.txt']);
  fs.writeFileSync(path.join(path.dirname(docs), 'data', 'synonyms.json'), JSON.stringify([['lop bao ve', 'lop be tong bao ve', 'cover']]));
  fs.writeFileSync(path.join(docs, 'c.txt'), 'Chieu day lop be tong bao ve tinh tu mep thanh.');
  await library.scan();
  assert.deepStrictEqual(names(library.search('lop bao ve')).sort(), ['a.txt', 'c.txt']);
});

test('điều, bảng, phụ lục: đúng cụm lên trước, không khớp rải rác', async (t) => {
  const { library } = kho(t, {
    'dung.txt': 'Muc luc. Dieu 10.2 quy dinh ve he so do cao.',
    'rai.txt': 'Dieu kien chung. Gia tri 10 cho cau kien. Xem phan 2 cua tai lieu.',
  });
  await library.scan();
  const found = library.search('dieu 10.2');
  assert.deepStrictEqual(names(found), ['dung.txt']);
  assert.strictEqual(found.results[0].match.toLowerCase(), 'dieu 10.2');
});

test('mã tiêu chuẩn: gõ 2737 đưa đúng tiêu chuẩn lên đầu', async (t) => {
  const { library } = kho(t, {
    'TCVN 2737-2023 Tai trong.txt': 'TCVN 2737:2023\nTAI TRONG VA TAC DONG\nNoi dung ve gio.',
    'ghi chu.txt': 'Ban ghi chu co nhac tieu chuan 2737 va 2737 nhieu lan. 2737 2737 2737.',
  });
  await library.scan();
  const first = library.search('2737').results[0];
  assert.match(first.code, /2737/);
});

test('lỗi gõ: chiue dai neo vẫn tìm ra chiều dài neo (cần chỉ mục từ)', async (t) => {
  const files = { 'neo.txt': 'Chieu dai neo cot thep keo duoc tinh theo cong thuc.' };
  for (let i = 0; i < 25; i++) files['tai-lieu-' + i + '.txt'] = `Tai lieu so ${i} ve mong va coc khoan nhoi.`;
  const { library } = kho(t, files);
  await library.scan();
  assert.strictEqual(library.search('chiue dai neo').files, 0, 'chưa có chỉ mục từ thì không sửa lỗi gõ');
  await library.warm();
  assert.deepStrictEqual(names(library.search('chiue dai neo')), ['neo.txt']);
});

test('chỉ mục từ: lọc tệp, vẫn thấy tệp mới quét chưa vào chỉ mục', async (t) => {
  const { library, docs } = kho(t, { 'a.txt': 'Cot chiu nen lech tam.', 'b.txt': 'Mong bang chiu uon.' });
  await library.scan();
  await library.warm();
  assert.deepStrictEqual(names(library.search('lech tam')), ['a.txt']);
  assert.strictEqual(library.search('zzkhongco').files, 0);
  fs.writeFileSync(path.join(docs, 'c.txt'), 'Cot lech tam moi them.');
  await library.scan();
  assert.deepStrictEqual(names(library.search('lech tam')).sort(), ['a.txt', 'c.txt'], 'tệp mới được đọc dù chưa dựng lại chỉ mục');
  await library.warm();
  assert.deepStrictEqual(names(library.search('lech tam')).sort(), ['a.txt', 'c.txt']);
  fs.rmSync(path.join(docs, 'a.txt'));
  await library.scan();
  await library.warm();
  assert.deepStrictEqual(names(library.search('lech tam')), ['c.txt']);
  assert.ok(!fs.readdirSync(path.join(path.dirname(docs), 'data', 'terms')).some((name) => name === 'x'), 'thư mục từ tồn tại');
});
