// Tìm kiếm trong Kho tri thức: hiểu câu hỏi (từ đồng nghĩa, mã tiêu chuẩn, điều/bảng/phụ lục, đơn vị, lỗi gõ),
// lọc tệp bằng chỉ mục từ, chấm điểm BM25 theo từng trang và thưởng khi các từ nằm gần nhau.
// Mọi hàm ở đây chạy trên chữ đã bỏ dấu (fold của library.js), không đụng tới đĩa.

const WORD = /[a-z0-9]+/g;
const UNIT = /[a-z0-9²³]+(?:[.:/\-][a-z0-9²³]+)*/g;
const STOP = new Set(['cua', 'va', 'la', 'cho', 'cac', 'nhung', 'mot', 'khi', 'theo', 'tai', 'voi', 'trong', 'den', 'tu', 'do', 'co', 'duoc', 'khong', 'the', 'nao', 'gi', 'nhu', 've', 'o', 'tren', 'duoi', 'bao', 'nhieu']);
const REF = new Set(['dieu', 'muc', 'bang', 'hinh', 'chuong', 'khoan']);
const UNITS = new Set(['mpa', 'kpa', 'kn', 'knm', 'mm', 'cm', 'm', 'kg', 'n', 'nm', 'pa', 'gpa', 'tf', 'kgf', 'mm2', 'cm2', 'm2', 'm3', 'kn/m2', 'kn/m3', 'kg/m3', 'kn/m']);
const MAX_ALTS = 6;

// Nhóm từ đồng nghĩa của ngành. Người dùng có thể thêm nhóm riêng (synonyms.json).
const SYNONYMS = [
  ['btct', 'be tong cot thep', 'reinforced concrete'],
  ['mpa', 'n/mm2', 'n/mm²', 'mega pascal', 'megapascal'],
  ['kpa', 'kn/m2', 'kn/m²'],
  ['kn', 'kilo newton', 'kilonewton'],
  ['tcvn', 'tieu chuan viet nam'],
  ['qcvn', 'quy chuan ky thuat quoc gia', 'quy chuan viet nam'],
  ['ec2', 'eurocode 2', 'en 1992'],
  ['ec7', 'eurocode 7', 'en 1997'],
  ['ec8', 'eurocode 8', 'en 1998'],
  ['tai gio', 'tai trong gio', 'wind load'],
  ['dong dat', 'chan dong', 'tai trong dong dat', 'seismic', 'earthquake'],
  ['hoat tai', 'tai trong su dung', 'live load'],
  ['tinh tai', 'tai trong thuong xuyen', 'dead load'],
  ['coc khoan nhoi', 'coc nhoi', 'bored pile'],
  ['vach cung', 'vach chiu luc', 'shear wall'],
  ['do vong', 'do vong cho phep', 'deflection'],
  ['khe nut', 'vet nut', 'be rong khe nut', 'crack width'],
  ['chieu dai neo', 'do dai neo', 'development length', 'anchorage length'],
  ['no chay', 'cam no chay', 'xuyen thung', 'cat thung', 'punching'],
];

const aliasKey = (phrase) => phrase.replace(/\s+/g, ' ').trim();

// Đưa bảng đồng nghĩa (nhóm cụm đã bỏ dấu) về dạng tra nhanh: cụm -> nhóm.
function synonymTable(groups) {
  const table = new Map();
  for (const group of groups) {
    const folded = [...new Set(group.map(aliasKey).filter(Boolean))];
    if (folded.length < 2) continue;
    for (const phrase of folded) table.set(phrase, folded);
  }
  return table;
}

const wordsOf = (text) => text.match(WORD) || [];

// Khoảng cách chỉnh sửa tối đa 1 (thêm, bớt, đổi một ký tự hoặc đổi chỗ hai ký tự liền nhau).
function nearby(a, b) {
  if (a === b) return true;
  const delta = a.length - b.length;
  if (delta > 1 || delta < -1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (delta === 0) {
    if (a.slice(i + 1) === b.slice(i + 1)) return true;
    return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
  }
  const [long, short] = delta > 0 ? [a, b] : [b, a];
  return long.slice(i + 1) === short.slice(i);
}

// Cụm gõ trên một dòng -> các nhóm; mỗi nhóm là danh sách cách viết thay thế, tệp/trang chỉ cần chứa một cách.
function expandQuery(query, { synonyms = SYNONYMS, vocab = null, frequency = () => 0 } = {}) {
  const table = synonymTable(synonyms);
  const text = query.replace(/\s+/g, ' ').trim();
  const units = text.match(UNIT) || [];
  const groups = [];
  const add = (alts, kind) => {
    const list = [...new Set(alts.map(aliasKey).filter(Boolean))];
    if (list.length) groups.push({ alts: list, kind });
  };
  const isId = (unit) => /^(?:[a-z]?\d+(?:[.,]\d+)*[a-z]?|[a-z])$/.test(unit);
  for (let i = 0; i < units.length;) {
    const unit = units[i];
    const next = units[i + 1], third = units[i + 2];
    // Điều 10.2, Bảng 4, Hình 3, Chương 5.
    if (REF.has(unit) && next && isId(next)) { add([`${unit} ${next}`], 'ref'); i += 2; continue; }
    // Phụ lục C.
    if (unit === 'phu' && next === 'luc' && third && isId(third)) { add([`phu luc ${third}`], 'ref'); i += 3; continue; }
    // Số kèm đơn vị: "20 MPa", "20MPa", "20 N/mm2".
    const glued = /^(\d+(?:[.,]\d+)?)([a-z][a-z0-9/²³]*)$/.exec(unit);
    let number, unitName, used = 0;
    if (glued && UNITS.has(glued[2])) [number, unitName, used] = [glued[1], glued[2], 1];
    else if (/^\d+(?:[.,]\d+)?$/.test(unit) && next && UNITS.has(next)) [number, unitName, used] = [unit, next, 2];
    if (used) {
      const group = table.get(unitName) || [unitName];
      add(group.flatMap((name) => [`${number} ${name}`, `${number}${name}`]), 'number');
      i += used;
      continue;
    }    // Cụm đồng nghĩa nhiều từ: thử dài trước.
    let matched = 0;
    for (let length = Math.min(4, units.length - i); length >= 1 && !matched; length--) {
      const phrase = units.slice(i, i + length).join(' ');
      const group = table.get(phrase);
      if (group) { add(group, 'synonym'); matched = length; }
    }
    if (matched) { i += matched; continue; }
    // Mã tiêu chuẩn: 99:2020 -> thêm cách viết bỏ năm.
    const code = /^(\d{3,}[.\d]*)[:\-](\d{4})$/.exec(unit);
    if (code) { add([unit, code[1]], 'code'); i++; continue; }
    if (/^\d{2,}[:\-]\d{4}$/.test(unit)) { add([unit], 'code'); i++; continue; }
    if (/^[a-z0-9²³]+$/.test(unit)) { add([unit], 'word'); i++; continue; }
    // Có dấu nối hoặc gạch chéo: giữ nguyên cụm, cho thêm cách viết tách rời.
    add([unit, wordsOf(unit).join(' ')], 'word');
    i++;
  }
  // Bỏ từ nối trừ khi câu chỉ có từ nối.
  const content = groups.filter((group) => !(group.kind === 'word' && STOP.has(group.alts[0])));
  const kept = content.length ? content : groups;
  // Lỗi gõ: từ dài không có trong kho thì thêm các từ gần giống.
  if (vocab) {
    for (const group of kept) {
      if (group.kind !== 'word' || group.alts.length !== 1) continue;
      const word = group.alts[0];
      if (!/^[a-z]{5,}$/.test(word) || frequency(word) > 0) continue;
      const near = [];
      for (const term of vocab) if (Math.abs(term.length - word.length) <= 1 && term[0] === word[0] && nearby(word, term)) near.push(term);
      near.sort((a, b) => frequency(b) - frequency(a));
      group.alts.push(...near.slice(0, MAX_ALTS));
      if (near.length) group.fuzzy = true;
    }
  }
  return { groups: kept, phrase: kept.map((group) => group.alts[0]).join(' ') };
}

const alnum = (char) => char !== undefined && /[a-z0-9]/.test(char);
// Vị trí xuất hiện nguyên từ (không nằm giữa một từ khác).
function occurrences(flat, alt, limit = 60) {
  const found = [];
  for (let at = flat.indexOf(alt); at >= 0 && found.length < limit; at = flat.indexOf(alt, at + 1)) {
    const before = alnum(alt[0]) && alnum(flat[at - 1]);
    const after = alnum(alt[alt.length - 1]) && alnum(flat[at + alt.length]);
    if (!before && !after) found.push(at);
  }
  return found;
}

// Khoảng ngắn nhất (ký tự) chứa đủ một lần xuất hiện của mọi nhóm.
function tightestSpan(positionLists) {
  if (positionLists.length < 2) return 0;
  const [first, ...rest] = positionLists;
  let best = Infinity;
  for (const start of first.slice(0, 30)) {
    let low = start, high = start;
    for (const list of rest) {
      let nearest = list[0];
      for (const value of list) if (Math.abs(value - start) < Math.abs(nearest - start)) nearest = value;
      low = Math.min(low, nearest); high = Math.max(high, nearest);
    }
    best = Math.min(best, high - low);
  }
  return best;
}

const K1 = 1.4, B = 0.7;
const idf = (df, total) => Math.log(1 + (total - df + 0.5) / (df + 0.5));

// Chấm một trang. Trả null nếu thiếu một nhóm nào đó (các nhóm phải cùng có mặt).
function scorePage(flat, groups, { total, averageChars, dfOf }) {
  const lists = [];
  let relevance = 0, anchor = null;
  const norm = 1 - B + B * (flat.length / Math.max(1, averageChars));
  for (const group of groups) {
    const all = [];
    let hitLength = 0;
    for (const alt of group.alts) {
      const at = occurrences(flat, alt);
      if (at.length && !hitLength) hitLength = alt.length;
      for (const value of at) all.push(value);
    }
    if (!all.length) return null;
    all.sort((a, b) => a - b);
    const weight = idf(Math.min(total, dfOf(group)), total);
    relevance += weight * (all.length * (K1 + 1)) / (all.length + K1 * norm);
    lists.push(all);
    if (!anchor || weight > anchor.weight) anchor = { weight, at: all[0], length: hitLength || group.alts[0].length };
  }
  let score = Math.round(relevance * 12);
  let span = 0;
  if (groups.length > 1) {
    span = tightestSpan(lists);
    score += span <= 80 ? 35 : span <= 250 ? 18 : span <= 800 ? 6 : 0;
  }
  return { score, span, at: anchor.at, length: anchor.length };
}

module.exports = { SYNONYMS, expandQuery, occurrences, scorePage, wordsOf, nearby, idf };
