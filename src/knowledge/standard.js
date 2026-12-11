// Tách mã và tên của tiêu chuẩn: mã lấy từ tên tệp (hoặc trang đầu), tên lấy từ khối chữ hoa trên bìa.
const COVER_PAGES = 15;

const CODE = /(?<![\p{L}])((?:TCXDVN|TCVN|TCXD|QCVN|tcxdvn|tcvn|tcxd|qcvn|BS EN|EN|BS|ISO|ACI|ASCE|AISC|ASTM|AASHTO|JIS|GB|AS)(?:\/T)?)[ _.-]?([A-Z]?\d+(?:[.:_-]\d+)*)/u;
// Hệ viết "số:năm"; hệ Mỹ giữ nguyên gạch nối (ACI 318-19, ASCE 7-22).
const COLON_YEAR = /^(TCXDVN|TCVN|TCXD|QCVN|BS EN|EN|BS|ISO|GB|AS)/;

function codeOf(text) {
  const found = CODE.exec(String(text).normalize('NFC'));
  if (!found) return '';
  const prefix = found[1].toUpperCase();
  let number = found[2].replace(/_/g, '-');
  if (COLON_YEAR.test(prefix)) number = number.replace(/[-:]((?:19|20)\d\d)$/, ':$1');
  return `${prefix} ${number}`;
}

const NOISE = /tieuchuanquocgia|^(tcvn|tcxd|qcvn|iso\d|en\d)|hanoi|mucluc|loinoidau|loigioithieu|xuatban|conghoaxahoi/;
const compact = (line) => line.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[đĐ]/g, 'd').toLowerCase().replace(/\s/g, '');
const isUpper = (line) => (line.match(/\p{L}/gu)?.length || 0) >= 3 && line === line.toUpperCase() && !NOISE.test(compact(line));
const isEnglish = (line = '') => line.length >= 10 && /[a-z]/.test(line) && /^[A-Za-z0-9 ,.:;'’()/&–—-]+$/.test(line);

// Dòng "TIÊU CHUẨN QUỐC GIA TCVN …" mở đầu phần nội dung; tên nằm ngay dưới.
const HEADER = /^tieuchuanquocgia(tcvn|tcxd)/;

// Viết hoa như trên bìa.
const joined = (lines) => lines.join(' ').replace(/\s+/g, ' ').toLocaleUpperCase('vi');

// Tên đứng ngay trên tên tiếng Anh; không chắc chắn thì để trống cho người dùng điền.
function titleFrom(pages) {
  const sheets = pages.slice(0, COVER_PAGES).map((page) => page.text.split('\n').map((line) => line.trim()).filter(Boolean));
  for (const lines of sheets) {
    for (let i = 0; i < lines.length; i++) {
      if (!isUpper(lines[i])) continue;
      let end = i;
      while (end < lines.length && isUpper(lines[end])) end++;
      if (isEnglish(lines[end])) return joined(lines.slice(i, end));
      i = end - 1;
    }
  }
  // Bản không có trang bìa.
  for (const lines of sheets) {
    const start = lines.findIndex((line) => HEADER.test(compact(line))) + 1;
    if (!start) continue;
    const end = lines.slice(start, start + 5).findIndex(isEnglish);
    if (end > 0) return joined(lines.slice(start, start + end));
  }
  return '';
}

// "TCVN 1:2020 – Tên" gộp một dòng → hai phần; không mở đầu bằng mã thì trả null.
function splitName(text) {
  const found = CODE.exec(text);
  if (!found || found.index) return null;
  const name = text.slice(found[0].length).replace(/^[\s:_–—-]+/, '');
  return name ? { code: codeOf(found[0]), name } : null;
}

function editionFrom(pages) {
  for (const page of pages.slice(0, COVER_PAGES)) {
    const found = /xuất\s*bản\s*lần\s*(?:thứ\s*)?(\d+)/iu.exec(page.text);
    if (found) return `Xuất bản lần ${found[1]}`;
  }
  return '';
}

const SECTION_END = /^(tieuchuanquocgia.*|mucluc|loinoidau|loigioithieu)$/;
// Số trang, dòng bản quyền và mã lặp ở đầu trang.
const isFurniture = (line) => /^(\d{1,3}|[ivxl]{1,6})$/i.test(line) || /^(TCVN|TCXDVN|TCXD|QCVN)\s?[\d-]+\s?:\s?(19|20)\d\d$/.test(line);

// Dòng bản quyền và dấu cấp phép đóng trên bản mua, có thể dính liền vào câu cuối trang.
const stripLicence = (text) => text.replace(/(?:©|cấp phép sử dụng cho)[\s\S]*?đặt mua\s+tiêu chuẩn\s+quốc gia/giu, '\n').replace(/©[^\n]*/g, '');

// PDF ngắt dòng theo bề ngang trang; nối lại, chỉ xuống dòng khi hết câu hoặc đến gạch đầu dòng.
const reflow = (lines) => lines.reduce((text, line) => text + (!text ? '' : /[.:;]$/.test(text) || /^[-–•]\s/.test(line) ? '\n' : ' ') + line, '');

// Đúng mục có tiêu đề đã hỏi, không lấy mục khác thay vào. Tối đa hai trang.
function sectionFrom(pages, key) {
  const sheets = pages.slice(0, COVER_PAGES).map((page) => stripLicence(page.text).split('\n').map((line) => line.trim()).filter(Boolean));
  for (const [number, lines] of sheets.entries()) {
    const start = lines.findIndex((line) => compact(line) === key) + 1;
    if (!start) continue;
    let body = lines.slice(start);
    const next = sheets[number + 1];
    if (next && !next.slice(0, 4).some((line) => SECTION_END.test(compact(line)))) body = body.concat(next);
    const end = body.findIndex((line) => SECTION_END.test(compact(line)));
    const text = reflow((end < 0 ? body : body.slice(0, end)).filter((line) => !isFurniture(line)));
    if (text) return text;
  }
  return '';
}

const forewordFrom = (pages) => sectionFrom(pages, 'loinoidau');
const introFrom = (pages) => sectionFrom(pages, 'loigioithieu');

module.exports = { codeOf, titleFrom, splitName, editionFrom, forewordFrom, introFrom };
