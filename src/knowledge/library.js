// Kho tri thức: các ngăn, thư mục đã chọn, chỉ mục và tìm kiếm. Tài liệu gốc chỉ được đọc, không bao giờ sửa.
// Chỉ mục nằm trong thư mục dữ liệu của máy, không đồng bộ đi đâu.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { extract, typeOf } = require('./extract');
const { codeOf, titleFrom, splitName, editionFrom, forewordFrom, introFrom } = require('./standard');
const Search = require('./search');

const SHELVES = [
  {
    id: 'standards', name: 'Tiêu chuẩn', folder: '01_TieuChuan',
    niches: [
      { id: 'standards/vn', name: 'Việt Nam', folder: 'VietNam' },
      { id: 'standards/eu', name: 'Châu Âu (EN)', folder: 'ChauAu' },
      { id: 'standards/us', name: 'Mỹ (ACI, ASCE)', folder: 'My' },
      { id: 'standards/other', name: 'Nước khác', folder: 'NuocKhac' },
    ],
  },
  { id: 'projects', name: 'Dự án', folder: '02_DuAn' },
  { id: 'templates', name: 'Bảng tính mẫu', folder: '03_BangTinhMau' },
  { id: 'experience', name: 'Kinh nghiệm', folder: '04_KinhNghiem' },
];
const ARCHIVE = '99_LuuTru'; // không đưa vào chỉ mục
const MAX_SIZE = 200 * 1024 * 1024;
const MAX_RESULTS = 60;
// Bản có chữ vẫn thường có vài trang bìa, trang trắng. Từ 1/5 số trang không có chữ mới coi là bản scan.
const statusOf = (scanPages, total) => (scanPages && scanPages * 5 >= total ? 'scan' : 'ok');

// Bỏ dấu, chữ thường, giữ nguyên độ dài để vị trí khớp được với chữ gốc.
const folded = new Map();
function fold(text) {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    let base = folded.get(char);
    if (base === undefined) {
      base = char.normalize('NFD')[0].toLowerCase();
      if (base === 'đ') base = 'd';
      if (base.length !== 1) base = char;
      folded.set(char, base);
    }
    out += base;
  }
  return out;
}
const prepare = (text) => String(text).normalize('NFC');
// Thư mục ẩn, tệp tạm của Office và kho lưu trữ không được đọc.
const skipped = (name) => name.startsWith('.') || name.startsWith('~$') || name === ARCHIVE || name === 'node_modules';
const isInside = (file, folder) => file.toLowerCase().startsWith(folder.toLowerCase().replace(/[\\/]+$/, '') + path.sep);

function createLibrary(dir, { read = extract, now = Date.now, warmup = false } = {}) {
  const configFile = path.join(dir, 'config.json'), indexFile = path.join(dir, 'index.json'), textDir = path.join(dir, 'text');
  const load = (file, fallback) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; } };
  const write = (file, value) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file + '.tmp', JSON.stringify(value));
    fs.renameSync(file + '.tmp', file);
  };
  const config = load(configFile, { folders: [] });
  config.links ??= []; // lối tắt trong dự án đã được theo: { lnk, target, project }
  config.names ??= []; // tên người dùng đặt: { file, hash, name, code }
  config.bindings ??= []; // thư mục của dự án bên tab Dự án: { list, dir, ino }
  config.unbound ??= []; // dự án người dùng đã bỏ gắn, không tự gắn lại theo tên
  const index = load(indexFile, { files: {}, lastScan: null });
  // Chỉ mục cũ được xếp lại theo quy tắc hiện hành, không phải đọc lại tệp.
  for (const entry of Object.values(index.files)) if (entry.hash) entry.status = statusOf(entry.scanPages, entry.pages);
  const progress = { running: false, done: 0, total: 0, file: '' };
  let stopping = false, pendingPortable;
  let portableFolders = new Map();

  // Thư mục con được chọn riêng thì thuộc ngăn của nó.
  const realFolderOf = (file) => config.folders.filter((f) => isInside(file, f.path)).sort((a, b) => b.path.length - a.path.length)[0];
  // Thư mục đích của lối tắt được tính là phần của dự án chứa lối tắt; thư mục đã link trực tiếp được ưu tiên.
  const linkedRoot = (link) => ({ path: link.target, shelf: 'projects', project: link.project });
  const folderOf = (file) => realFolderOf(file) || config.links.filter((link) => isInside(file, link.target)).map(linkedRoot)[0];
  const textFile = (hash) => path.join(textDir, hash + '.json');
  const termsDir = path.join(dir, 'terms'), synonymsFile = path.join(dir, 'synonyms.json');
  const termsFile = (hash) => path.join(termsDir, hash + '.txt');
  // Ngách của tệp: theo thư mục đã chỉ vào ngách, hoặc theo tên thư mục con ("Việt Nam", "VietNam"…).
  const plain = (name) => fold(prepare(name)).replace(/[^a-z0-9]/g, '');
  // Ngăn Dự án: mỗi dự án là một mục con. "many" là thư mục chứa nhiều dự án, mỗi thư mục con cấp 1 là một dự án.
  const projectId = (dir) => 'projects/' + crypto.createHash('sha1').update(dir.toLowerCase()).digest('hex').slice(0, 12);
  function projectDir(file, folder) {
    if (folder.project) return folder.project;
    if (!folder.many) return folder.path;
    const parts = path.relative(folder.path, file).split(path.sep);
    return parts.length > 1 ? path.join(folder.path, parts[0]) : ''; // tệp nằm ngoài các dự án
  }
  function projects() {
    const found = new Map();
    const add = (dir) => found.set(projectId(dir), { id: projectId(dir), name: path.basename(dir), path: dir });
    for (const folder of config.folders.filter((item) => item.shelf === 'projects')) {
      if (!folder.many) { add(folder.path); continue; }
      let entries = [];
      try { entries = fs.readdirSync(folder.path, { withFileTypes: true }); } catch { /* ổ đang rút */ }
      for (const entry of entries) if (entry.isDirectory() && !skipped(entry.name)) add(path.join(folder.path, entry.name));
    }
    return found;
  }

  function shelfOf(file, folder = folderOf(file)) {
    if (folder?.shelf === 'projects') {
      const dir = projectDir(file, folder);
      return dir ? projectId(dir) : 'projects';
    }
    const niches = SHELVES.find((item) => item.id === folder?.shelf)?.niches;
    if (!niches) return folder?.shelf;
    const parts = path.relative(folder.path, file).split(path.sep);
    const sub = parts.length > 1 ? plain(parts[0]) : '';
    return niches.find((niche) => plain(niche.folder) === sub)?.id || folder.shelf;
  }

  // Tên đặt theo đường dẫn; tệp bị đổi chỗ thì nhận lại theo nội dung.
  function recordOf(file) {
    const own = config.names.find((item) => item.file === file);
    if (own) return own;
    const hash = index.files[file]?.hash;
    return hash && config.names.find((item) => item.hash === hash && !Object.hasOwn(index.files, item.file));
  }

  const covers = new Map(); // mã đọc từ trang đầu, theo nội dung (tìm kiếm gọi liên tục, không đọc lại tệp mỗi lần)
  function coverCode(hash) {
    if (!hash) return '';
    if (!covers.has(hash)) covers.set(hash, codeOf(load(textFile(hash), null)?.pages[0]?.text.slice(0, 200) || ''));
    return covers.get(hash);
  }
  const titles = new Map(); // tên đọc từ bìa, theo nội dung
  function coverTitle(hash) {
    if (!hash) return '';
    if (!titles.has(hash)) titles.set(hash, titleFrom(load(textFile(hash), null)?.pages || []));
    return titles.get(hash);
  }

  // Tiêu chuẩn hiển thị hai phần mã và tên; tài liệu khác chỉ có tên.
  function labelOf(file, shelf = shelfOf(file)) {
    const record = recordOf(file), base = path.basename(file);
    if (!shelf?.startsWith('standards')) return { name: record?.name || base, code: '' };
    let name = record?.name || '', code = record?.code || '';
    // Tên đặt trước đây có thể gồm cả mã: "TCVN 1234:2020-Tên".
    if (!code) ({ code, name } = splitName(name) || { code, name });
    code ||= codeOf(base) || coverCode(index.files[file]?.hash);
    name ||= coverTitle(index.files[file]?.hash);
    return { name: name || base, code };
  }

  // Thông tin người dùng bổ sung cho tiêu chuẩn, lưu cùng bản ghi tên: giới hạn độ dài từng mục.
  const EXTRA = { edition: 100, foreword: 8000, intro: 8000, note: 8000 };
  function dropRecord(file) {
    const own = recordOf(file), hash = index.files[file].hash;
    config.names = config.names.filter((item) => item !== own && item.file !== file && !(hash && item.hash === hash && !Object.hasOwn(index.files, item.file)));
    return own;
  }
  function keepRecord(record) {
    if (record.name || record.code || Object.keys(EXTRA).some((key) => record[key])) config.names.push(record);
    write(configFile, config);
  }

  // Chỉ đổi tên hiển thị trong kho, tệp gốc giữ nguyên. Để trống thì dùng lại tên tự nhận.
  function rename(file, name, code = '') {
    if (!Object.hasOwn(index.files, file)) throw new Error('Tệp không có trong kho.');
    const clean = (value) => prepare(value).replace(/\s+/g, ' ').trim().slice(0, 200);
    const hash = index.files[file].hash, extra = dropRecord(file);
    const auto = labelOf(file);
    const record = { ...extra, file, hash, name: clean(name), code: clean(code) };
    if (record.name === auto.name) record.name = '';
    if (record.code === auto.code) record.code = '';
    keepRecord(record);
    return labelOf(file);
  }
  function prune() {
    for (const file of Object.keys(index.files)) if (!folderOf(file)) delete index.files[file];
    const used = new Set(Object.values(index.files).map((entry) => entry.hash));
    let names = [];
    try { names = fs.readdirSync(textDir); } catch { /* chưa quét lần nào */ }
    for (const name of names) if (!used.has(name.replace(/\.json$/, ''))) fs.rmSync(path.join(textDir, name), { force: true });
    let termNames = [];
    try { termNames = fs.readdirSync(termsDir); } catch { /* chưa có chỉ mục từ */ }
    for (const name of termNames) if (!used.has(name.replace(/\.txt$/, ''))) fs.rmSync(path.join(termsDir, name), { force: true });
  }

  // Mã thư mục của hệ tệp: giữ nguyên khi đổi tên, nên dùng để tìm lại thư mục đã link.
  const dirId = (dir) => {
    try { const stat = fs.statSync(dir, { bigint: true }); return stat.isDirectory() && stat.ino ? String(stat.ino) : ''; }
    catch { return ''; }
  };
  const samePath = (a, b) => a.toLowerCase() === b.toLowerCase();

  // Chuyển mọi thứ đã ghi theo đường dẫn cũ sang đường dẫn mới.
  function moveFolder(from, to) {
    const move = (file) => (samePath(file, from) ? to : isInside(file, from) ? to + file.slice(from.length) : file);
    const ids = [[projectId(from), projectId(to)]];
    try {
      for (const entry of fs.readdirSync(to, { withFileTypes: true })) if (entry.isDirectory()) ids.push([projectId(path.join(from, entry.name)), projectId(path.join(to, entry.name))]);
    } catch { /* chỉ mất giờ quét lần cuối */ }
    for (const [old, next] of ids) if (index.scans?.[old]) { index.scans[next] = index.scans[old]; delete index.scans[old]; }
    for (const folder of config.folders) folder.path = move(folder.path);
    for (const item of config.names) item.file = move(item.file);
    for (const binding of config.bindings) binding.dir = move(binding.dir);
    for (const link of config.links) Object.assign(link, { lnk: move(link.lnk), project: move(link.project), target: move(link.target) });
    index.files = Object.fromEntries(Object.entries(index.files).map(([file, entry]) => [move(file), entry]));
  }

  // Thư mục đã link bị đổi tên (vẫn ở chỗ cũ): nhận theo mã thư mục, hoặc theo các tệp đã đọc bên trong.
  function relocate() {
    if (progress.running) return;
    let changed = false, moved = false;
    for (const folder of config.folders) {
      if (folder.oneDriveId) continue;
      if (fs.existsSync(folder.path)) {
        const id = dirId(folder.path);
        if (id && folder.ino !== id) { folder.ino = id; changed = true; }
        continue;
      }
      const parent = path.dirname(folder.path);
      let siblings;
      try { siblings = fs.readdirSync(parent, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => path.join(parent, entry.name)); }
      catch { continue; } // ổ đang rút
      siblings = siblings.filter((dir) => !config.folders.some((item) => samePath(item.path, dir)));
      let next = folder.ino && siblings.find((dir) => dirId(dir) === folder.ino);
      if (!next) {
        const known = Object.entries(index.files).filter(([file]) => isInside(file, folder.path));
        const scored = siblings.map((dir) => [dir, known.filter(([file, entry]) => fs.statSync(dir + file.slice(folder.path.length), { throwIfNoEntry: false })?.size === entry.size).length])
          .sort((a, b) => b[1] - a[1]);
        // Phải khớp quá nửa số tệp và không có thư mục nào khớp ngang.
        if (known.length && scored[0]?.[1] > known.length / 2 && scored[0][1] !== scored[1]?.[1]) next = scored[0][0];
      }
      if (next) { moveFolder(folder.path, next); changed = moved = true; }
    }
    // Dự án nằm trong "thư mục chứa nhiều dự án" bị đổi tên: giữ liên kết với tab Dự án theo mã thư mục.
    for (const binding of config.bindings) {
      const id = dirId(binding.dir);
      if (id) { if (binding.ino !== id) { binding.ino = id; changed = true; } continue; }
      const parent = path.dirname(binding.dir);
      let entries = [];
      try { entries = fs.readdirSync(parent, { withFileTypes: true }); } catch { continue; }
      const next = binding.ino && entries.filter((entry) => entry.isDirectory()).map((entry) => path.join(parent, entry.name)).find((dir) => dirId(dir) === binding.ino);
      if (next) { moveFolder(binding.dir, next); changed = moved = true; }
    }
    if (changed) write(configFile, config);
    if (moved) write(indexFile, index);
  }

  function info() {
    applyOneDriveFolders();
    relocate();
    const counts = () => ({ ok: 0, scan: 0, cloud: 0, error: 0, unsupported: 0, drawing: 0 });
    const view = ({ id, name }) => ({ id, name, files: 0, status: counts(), folders: [] });
    const shelves = SHELVES.map((item) => ({ ...view(item), niches: (item.niches || []).map(view) }));
    const byId = new Map(shelves.flatMap((shelf) => [shelf, ...shelf.niches]).map((shelf) => [shelf.id, shelf]));
    for (const folder of config.folders) {
      if (folder.oneDriveId) continue;
      byId.get(folder.shelf)?.folders.push({ path: folder.path, missing: !fs.existsSync(folder.path) });
    }
    for (const entry of portableFolders.values()) {
      byId.get(entry.shelf)?.folders.push({ path: entry.source, oneDriveId: entry.id,
        missing: !entry.path || !fs.existsSync(entry.path), error: entry.error });
    }
    const status = counts();
    const parent = byId.get('projects');
    const addProject = ({ id, name, path: dir }) => {
      const list = config.bindings.find((binding) => samePath(binding.dir, dir))?.list || '';
      const item = { ...view({ id, name }), project: true, missing: !fs.existsSync(dir), path: dir, list };
      parent.niches.push(item);
      byId.set(id, item);
    };
    for (const project of projects().values()) addProject(project);
    for (const [file, entry] of Object.entries(index.files)) {
      const id = shelfOf(file);
      // Dự án đã đọc nhưng thư mục tạm không thấy vẫn được liệt kê.
      if (id?.startsWith('projects/') && !byId.has(id)) {
        const dir = projectDir(file, folderOf(file));
        addProject({ id, name: path.basename(dir), path: dir });
      }
      // Tệp trong ngách cũng được đếm vào ngăn chứa nó.
      for (const shelf of [byId.get(id), id?.includes('/') ? byId.get(id.split('/')[0]) : null]) {
        if (!shelf) continue;
        shelf.files++;
        shelf.status[entry.status]++;
      }
      status[entry.status]++;
    }
    parent.niches.sort((a, b) => a.name.localeCompare(b.name, 'vi', { numeric: true }));
    return { shelves, status, total: Object.keys(index.files).length, lastScan: index.lastScan, scans: { ...index.scans }, progress: { ...progress } };
  }

  function applyOneDriveFolders() {
    if (!pendingPortable || progress.running) return;
    portableFolders = new Map(pendingPortable.map((entry) => [entry.id, entry]));
    pendingPortable = null;
    const before = JSON.stringify(config.folders);
    const count = config.folders.length;
    config.folders = config.folders.filter((folder) => !folder.oneDriveId || portableFolders.has(folder.oneDriveId));
    let changedIndex = config.folders.length !== count;
    for (const entry of portableFolders.values()) {
      if (!entry.path) continue;
      const saved = config.folders.find((folder) => folder.oneDriveId === entry.id);
      const current = config.folders.find((folder) => samePath(folder.path, entry.path));
      if (current?.shelf === 'projects') {
        entry.error = 'Thư mục đang thuộc ngăn Dự án trên máy này.';
        entry.path = '';
        continue;
      }
      if (saved && !samePath(saved.path, entry.path)) {
        if (current && current !== saved) config.folders = config.folders.filter((folder) => folder !== current);
        moveFolder(saved.path, entry.path);
        changedIndex = true;
      }
      const folder = saved || current || { path: entry.path };
      Object.assign(folder, { shelf: entry.shelf, oneDriveId: entry.id });
      if (!saved && !current) config.folders.push(folder);
    }
    if (changedIndex) { prune(); write(indexFile, index); }
    if (JSON.stringify(config.folders) !== before) write(configFile, config);
  }

  function syncOneDriveFolders(entries) {
    pendingPortable = entries;
    return info();
  }

  function addFolder(folder, shelf, many = false) {
    if (!SHELVES.some((item) => item.id === shelf || item.niches?.some((niche) => niche.id === shelf))) throw new Error('Ngăn không hợp lệ.');
    const full = path.resolve(folder);
    if (path.parse(full).root === full) throw new Error('Hãy chọn một thư mục cụ thể, không chọn cả ổ đĩa.');
    if (!fs.statSync(full).isDirectory()) throw new Error('Không phải thư mục.');
    const existing = config.folders.find((item) => item.path.toLowerCase() === full.toLowerCase());
    if (existing?.oneDriveId) throw new Error('Thư mục này đang dùng liên kết OneDrive. Hãy gỡ liên kết trong ngăn hiện tại trước.');
    const item = existing || { path: full };
    item.shelf = shelf;
    if (shelf === 'projects') item.many = !!many;
    else delete item.many;
    if (!existing) config.folders.push(item);
    write(configFile, config);
    return info();
  }

  // Gắn một thư mục cho dự án bên tab Dự án. Thư mục chưa có trong kho thì được thêm như một dự án.
  const checkList = (list) => { if (typeof list !== 'string' || !/^[\w-]{1,64}$/.test(list)) throw new Error('Dự án không hợp lệ.'); };
  function setBinding(list, dir) {
    config.bindings = config.bindings.filter((item) => item.list !== list && !samePath(item.dir, dir));
    config.bindings.push({ list, dir, ino: dirId(dir) });
    config.unbound = config.unbound.filter((item) => item !== list);
  }

  function bind(list, folder) {
    checkList(list);
    const full = path.resolve(folder);
    const same = config.folders.find((item) => samePath(item.path, full));
    if (same && same.shelf !== 'projects') throw new Error('Thư mục này đang thuộc ngăn khác.');
    if (same?.many) throw new Error('Đây là thư mục chứa nhiều dự án. Hãy chọn thư mục của riêng dự án này.');
    const known = [...projects().values()].find((item) => samePath(item.path, full));
    if (!known) addFolder(full, 'projects');
    setBinding(list, known?.path || full);
    write(configFile, config);
    return info();
  }

  function unbind(list) {
    checkList(list);
    config.bindings = config.bindings.filter((item) => item.list !== list);
    if (!config.unbound.includes(list)) config.unbound.push(list);
    write(configFile, config);
    return info();
  }

  // Dự án chưa gắn mà trùng tên với đúng một thư mục (không kể dấu, khoảng trắng, ký hiệu) thì tự gắn.
  function match(lists) {
    const wanted = (Array.isArray(lists) ? lists : []).filter((item) => typeof item?.id === 'string' && /^[\w-]{1,64}$/.test(item.id))
      .map((item) => ({ id: item.id, key: plain(prepare(item.name || '')) }));
    relocate();
    const free = [...projects().values()].filter((dir) => !config.bindings.some((item) => samePath(item.dir, dir.path)));
    let changed = false;
    for (const { id, key } of wanted) {
      if (!key || config.unbound.includes(id) || config.bindings.some((item) => item.list === id)) continue;
      const found = free.filter((dir) => plain(prepare(dir.name)) === key);
      if (found.length !== 1 || wanted.filter((item) => item.key === key).length !== 1) continue;
      setBinding(id, found[0].path);
      changed = true;
    }
    if (changed) write(configFile, config);
    return info();
  }

  function removeFolder(folder) {
    if (progress.running) throw new Error('Đang quét. Hãy dừng trước khi bỏ thư mục.');
    config.folders = config.folders.filter((item) => item.path !== folder);
    config.bindings = config.bindings.filter((item) => !(samePath(item.dir, folder) || isInside(item.dir, folder)) || realFolderOf(item.dir) || config.folders.some((f) => samePath(f.path, item.dir)));
    config.links = config.links.filter((link) => realFolderOf(link.lnk));
    write(configFile, config);
    prune();
    write(indexFile, index);
    return info();
  }

  // Tạo bộ ngăn mẫu trong một thư mục người dùng chọn; thư mục đã có thì giữ nguyên.
  function createShelves(root) {
    for (const shelf of SHELVES) {
      const folder = path.join(root, shelf.folder);
      fs.mkdirSync(folder, { recursive: true });
      for (const niche of shelf.niches || []) fs.mkdirSync(path.join(folder, niche.folder), { recursive: true });
      addFolder(folder, shelf.id, shelf.id === 'projects');
    }
    fs.mkdirSync(path.join(root, ARCHIVE), { recursive: true });
    return info();
  }

  const inScope = (id, shelf) => !shelf || id === shelf || !!id?.startsWith(shelf + '/');

  // Tệp lối tắt nằm trong các dự án thuộc phạm vi sắp quét.
  async function shortcuts(shelf = '') {
    if (shelf && shelf.split('/')[0] !== 'projects') return [];
    const found = [];
    const look = async (folder) => {
      let entries = [];
      try { entries = await fs.promises.readdir(folder, { withFileTypes: true }); } catch { return; }
      for (const entry of entries) {
        if (skipped(entry.name)) continue;
        const full = path.join(folder, entry.name);
        if (entry.isDirectory()) await look(full);
        else if (/\.lnk$/i.test(entry.name)) found.push(full);
      }
    };
    const only = shelf.startsWith('projects/') ? projects().get(shelf)?.path : null;
    for (const dir of shelf.startsWith('projects/') ? (only ? [only] : []) : config.folders.filter((f) => f.shelf === 'projects').map((f) => f.path)) await look(dir);
    return found;
  }

  // Đích do tiến trình chính đọc từ tệp lối tắt. Chỉ theo thư mục thật, không phải ổ đĩa và không bao trùm dự án.
  function setShortcuts(shelf, items) {
    if (progress.running) return;
    const idOf = (lnk) => { const folder = realFolderOf(lnk); const dir = folder?.shelf === 'projects' && projectDir(lnk, folder); return dir ? [projectId(dir), dir] : []; };
    config.links = config.links.filter((link) => { const [id] = idOf(link.lnk); return id && shelf && shelf !== 'projects' && !inScope(id, shelf); });
    for (const { lnk, target } of items) {
      const [, project] = idOf(lnk);
      if (!project || !target) continue;
      const to = path.resolve(target);
      if (path.parse(to).root === to || !fs.statSync(to, { throwIfNoEntry: false })?.isDirectory()) continue;
      const same = (a, b) => a.toLowerCase() === b.toLowerCase();
      if (same(to, project) || isInside(project, to) || isInside(to, project)) continue;
      config.links.push({ lnk, target: to, project });
    }
    write(configFile, config);
  }

  async function walk(folder, found) {
    let entries;
    try { entries = await fs.promises.readdir(folder, { withFileTypes: true }); }
    catch { return; }
    for (const entry of entries) {
      if (stopping) return;
      if (skipped(entry.name)) continue;
      const full = path.join(folder, entry.name);
      if (entry.isDirectory()) await walk(full, found);
      else if (entry.isFile() && typeOf(full)) found.add(full);
    }
  }

  async function indexFileAt(file) {
    const stat = await fs.promises.stat(file);
    const old = index.files[file];
    if (old && old.size === stat.size && old.mtime === stat.mtimeMs && old.status !== 'error' && old.status !== 'cloud') return;
    const entry = { size: stat.size, mtime: stat.mtimeMs, type: typeOf(file), status: 'ok', pages: 0, scanPages: 0, hash: null };
    // Bản vẽ và mô hình không bị đọc, nên không kể kích thước hay đang ở trên mạng.
    if (entry.type === 'cad' || entry.type === 'model') entry.status = 'drawing';
    // Tệp OneDrive chỉ nằm trên mạng không chiếm chỗ trên đĩa; đọc nó sẽ làm OneDrive tải về.
    else if (stat.size > 4096 && stat.blocks === 0) entry.status = 'cloud';
    else if (entry.type === 'old') entry.status = 'unsupported';
    else if (stat.size > MAX_SIZE) { entry.status = 'error'; entry.error = 'Tệp lớn hơn 200 MB.'; }
    else {
      try {
        const hash = crypto.createHash('sha1').update(await fs.promises.readFile(file)).digest('hex');
        // Cùng nội dung (đổi tên, chép sang chỗ khác) thì dùng lại phần đã đọc.
        let saved = load(textFile(hash), null);
        if (!saved) {
          const result = await read(file);
          saved = {
            total: result.total, scanPages: result.scanPages,
            pages: result.pages.map(({ label, text }) => { const clean = prepare(text); return { label, text: clean, fold: fold(clean) }; }),
          };
          write(textFile(hash), saved);
          writeTerms(hash, saved);
        }
        Object.assign(entry, { hash, pages: saved.total, scanPages: saved.scanPages, status: statusOf(saved.scanPages, saved.total) });
      } catch (error) {
        entry.status = 'error';
        entry.error = String(error.message || error).slice(0, 200);
      }
    }
    index.files[file] = entry;
  }

  // Có ngăn thì chỉ quét ngăn (hoặc ngách) đó; tệp ngoài phạm vi giữ nguyên trong chỉ mục.
  async function scan(shelf = '') {
    if (progress.running) return info();
    relocate();
    const wanted = (id) => inScope(id, shelf);
    const top = shelf.split('/')[0];
    stopping = false;
    Object.assign(progress, { running: true, done: 0, total: 0, file: 'Đang tìm tệp…' });
    try {
      const found = new Set(), reachable = [];
      // Quét riêng một dự án thì chỉ đi vào thư mục của dự án đó.
      const only = shelf.startsWith('projects/') ? projects().get(shelf)?.path : null;
      const linked = config.links.map(linkedRoot);
      const roots = shelf.startsWith('projects/')
        ? [...(only ? [{ path: only, shelf: 'projects' }] : []), ...linked.filter((root) => projectId(root.project) === shelf)]
        : [...config.folders, ...linked];
      for (const folder of roots) {
        // Ngách còn gồm thư mục con cùng tên nằm trong thư mục của ngăn.
        if (shelf && folder.shelf !== top && !wanted(folder.shelf)) continue;
        if ((folder.oneDriveId && !portableFolders.get(folder.oneDriveId)?.path) || !fs.existsSync(folder.path)) continue;
        reachable.push(folder.path);
        await walk(folder.path, found);
      }
      for (const file of found) if (!wanted(shelfOf(file))) found.delete(file);
      if (!stopping) {
        // Chỉ quên tệp đã mất trong thư mục còn đọc được; ổ rời đang rút thì giữ nguyên.
        for (const file of Object.keys(index.files)) {
          if (!found.has(file) && wanted(shelfOf(file)) && reachable.some((folder) => isInside(file, folder))) delete index.files[file];
        }
      }
      progress.total = found.size;
      for (const file of found) {
        if (stopping) break;
        progress.file = path.basename(file);
        try { await indexFileAt(file); }
        catch (error) { console.warn('[knowledge]', error.message); }
        progress.done++;
        if (progress.done % 20 === 0) write(indexFile, index);
        await new Promise((resolve) => setImmediate(resolve)); // chừa chỗ cho lệnh tìm và lệnh dừng
      }
      if (!stopping) {
        if (shelf) (index.scans ??= {})[shelf] = now();
        else index.lastScan = now();
        prune();
      }
      write(indexFile, index);
    } finally {
      Object.assign(progress, { running: false, file: '' });
    }
    if (warmup) void warm();
    return info();
  }

  const stop = () => { stopping = true; };

  /* ---------- chỉ mục từ: lọc tệp nhanh, lấy từ vựng để sửa lỗi gõ ---------- */
  // Mỗi nội dung có một tệp terms/<hash>.txt: dòng đầu "số trang số từ số ký tự", dòng sau là các từ khác nhau.
  const termIndex = { ready: false, postings: new Map(), common: new Set(), ids: new Map(), total: 0, averageChars: 1800 };
  let warming = null, warmAgain = false;

  function writeTerms(hash, saved) {
    const terms = new Set();
    let tokens = 0, chars = 0;
    for (const page of saved.pages) {
      chars += page.fold.length;
      for (const word of Search.wordsOf(page.fold)) { tokens++; if (word.length <= 40) terms.add(word); }
    }
    const info = { pages: saved.pages.length, tokens, chars, terms: [...terms] };
    try {
      fs.mkdirSync(termsDir, { recursive: true });
      const file = termsFile(hash);
      fs.writeFileSync(file + '.tmp', `${info.pages} ${info.tokens} ${info.chars}\n${info.terms.join(' ')}`);
      fs.renameSync(file + '.tmp', file);
    } catch { /* không ghi được thì lần sau lập lại; tìm kiếm vẫn chạy */ }
    return info;
  }
  function readTerms(hash) {
    try {
      const [head, body = ''] = fs.readFileSync(termsFile(hash), 'utf8').split('\n');
      const [pages, tokens, chars] = head.split(' ').map(Number);
      return { pages, tokens, chars, terms: body ? body.split(' ') : [] };
    } catch { return null; }
  }

  async function buildTermIndex() {
    const hashes = [...new Set(Object.values(index.files).map((entry) => entry.hash).filter(Boolean))];
    const postings = new Map(), ids = new Map();
    let chars = 0, pages = 0, sliceStart = Date.now();
    for (const [position, hash] of hashes.entries()) {
      let info = readTerms(hash);
      if (!info) {
        const saved = load(textFile(hash), null);
        if (!saved) continue;
        info = writeTerms(hash, saved);
      }
      ids.set(hash, position);
      chars += info.chars; pages += info.pages;
      for (const term of info.terms) {
        const list = postings.get(term);
        if (list) list.push(position); else postings.set(term, [position]);
      }
      if (Date.now() - sliceStart > 12) { await new Promise((resolve) => setImmediate(resolve)); sliceStart = Date.now(); }
    }
    // Từ có mặt ở hơn nửa số tệp không giúp lọc: bỏ khỏi danh sách để chỉ mục gọn.
    const common = new Set();
    if (hashes.length >= 20) {
      for (const [term, list] of postings) if (list.length > hashes.length / 2) { common.add(term); postings.delete(term); }
    }
    Object.assign(termIndex, { ready: true, postings, common, ids, total: hashes.length, averageChars: pages ? chars / pages : 1800 });
  }
  // Dựng lại chỉ mục từ ở nền. Đang dựng mà có thay đổi thì dựng thêm một lượt.
  function warm() {
    if (warming) { warmAgain = true; return warming; }
    warming = (async () => {
      try { do { warmAgain = false; await buildTermIndex(); } while (warmAgain); }
      catch { /* tìm kiếm vẫn chạy được khi chưa có chỉ mục */ }
      finally { warming = null; }
    })();
    return warming;
  }

  // Nhóm từ đồng nghĩa do người dùng thêm: synonyms.json = [["btct", "bê tông cốt thép"], ...].
  function userSynonyms() {
    try {
      const raw = JSON.parse(fs.readFileSync(synonymsFile, 'utf8'));
      return Array.isArray(raw) ? raw.filter(Array.isArray).map((group) => group.filter((item) => typeof item === 'string').map((item) => fold(prepare(item)).replace(/\s+/g, ' ').trim())) : [];
    } catch { return []; }
  }

  const textCache = new Map(); // giữ vài tệp vừa đọc để gõ tiếp không phải đọc lại
  function savedText(hash) {
    if (textCache.has(hash)) { const kept = textCache.get(hash); textCache.delete(hash); textCache.set(hash, kept); return kept; }
    const saved = load(textFile(hash), null);
    textCache.set(hash, saved);
    if (textCache.size > 24) textCache.delete(textCache.keys().next().value);
    return saved;
  }

  // Tập tệp (theo số thứ tự trong chỉ mục từ) có thể chứa mọi nhóm của câu hỏi; null là không lọc được.
  function candidateIds(groups) {
    const { postings, common } = termIndex;
    let result = null;
    for (const group of groups) {
      let union = new Set();
      for (const alt of group.alts) {
        let set = null;
        for (const token of Search.wordsOf(alt)) {
          if (common.has(token)) continue;
          const list = postings.get(token);
          if (!list) { set = new Set(); break; }
          set = set ? new Set(list.filter((id) => set.has(id))) : new Set(list);
          if (!set.size) break;
        }
        if (set === null) { union = null; break; } // chỉ gồm từ quá phổ biến: nhóm này không lọc được
        for (const id of set) union.add(id);
      }
      if (union === null) continue;
      result = result ? new Set([...union].filter((id) => result.has(id))) : union;
      if (!result.size) break;
    }
    return result;
  }

  function snippet(page, at, length) {
    const from = Math.max(0, at - 70), to = Math.min(page.text.length, at + length + 110);
    return {
      before: (from ? '…' : '') + page.text.slice(from, at).replace(/\s+/g, ' '),
      match: page.text.slice(at, at + length),
      after: page.text.slice(at + length, to).replace(/\s+/g, ' ') + (to < page.text.length ? '…' : ''),
    };
  }

  const PER_FILE = 5;
  function search(query, { shelf, type } = {}) {
    const raw = fold(prepare(query).trim().replace(/\s+/g, ' '));
    if (raw.length < 2) return { results: [], files: 0, total: 0 };
    const ready = termIndex.ready, { postings, common } = termIndex;
    const frequency = (term) => (common.has(term) ? termIndex.total : postings.get(term)?.length || 0);
    const vocab = ready ? { [Symbol.iterator]: () => postings.keys() } : null;
    const { groups } = Search.expandQuery(raw, { synonyms: Search.SYNONYMS.concat(userSynonyms()), vocab, frequency });
    if (!groups.length) return { results: [], files: 0, total: 0 };
    const fileCount = Object.keys(index.files).length;
    const tokenDf = (alt) => Math.min(...Search.wordsOf(alt).map(frequency), Infinity);
    const dfOf = ready
      ? (group) => Math.max(1, group.alts.reduce((sum, alt) => sum + (Number.isFinite(tokenDf(alt)) ? tokenDf(alt) : 0), 0))
      : () => 1;
    const context = { total: ready ? Math.max(1, termIndex.total) : Math.max(2, fileCount), averageChars: termIndex.averageChars, dfOf };
    const allowed = ready ? candidateIds(groups) : null;
    const results = [];
    for (const [file, entry] of Object.entries(index.files)) {
      const folder = folderOf(file);
      if (!folder || (type && entry.type !== type)) continue;
      const own = shelfOf(file, folder);
      if (shelf && own !== shelf && !own.startsWith(shelf + '/')) continue;
      const { name, code } = labelOf(file, own);
      const foldedName = fold(prepare(`${code} ${name} ${path.basename(file)}`));
      const nameHit = groups.every((group) => group.alts.some((alt) => foldedName.includes(alt)));
      const foldedCode = fold(prepare(code));
      // Gõ mã tiêu chuẩn (2737, TCVN 9386, 99:2020) thì tiêu chuẩn đó lên đầu.
      const codeHit = Boolean(foldedCode) && groups.some((group) => group.alts.some((alt) => alt.length >= 3 && /\d/.test(alt) && foldedCode.includes(alt)));
      const base = { file, name, code, shelf: own, type: entry.type };
      const id = entry.hash ? termIndex.ids.get(entry.hash) : undefined;
      // Tệp chưa có trong chỉ mục từ (mới quét) vẫn phải được đọc.
      const skip = allowed && id !== undefined && !allowed.has(id);
      const saved = entry.hash && !skip ? savedText(entry.hash) : null;
      const found = [];
      for (const [number, page] of (saved?.pages || []).entries()) {
        const flat = page.fold.replace(/\s/g, ' ');
        const hit = Search.scorePage(flat, groups, context);
        if (!hit) continue;
        let { at, length, score } = hit;
        // Cả cụm gõ nằm nguyên trên trang thì chọn đúng chỗ đó.
        if (groups.length > 1) {
          const exact = Search.occurrences(flat, raw, 1)[0];
          if (exact !== undefined) { at = exact; length = raw.length; score += 40; }
        }
        // Trang tính: lấy địa chỉ ô của dòng khớp.
        const cell = entry.type === 'excel' ? /^([A-Z]+\d+)\t/.exec(page.text.slice(page.text.lastIndexOf('\n', at) + 1))?.[1] : null;
        found.push({ ...base, page: number, label: page.label + (cell ? ', ô ' + cell : ''), score: score + (nameHit ? 50 : 0) + (codeHit ? 120 : 0), ...snippet(page, at, length) });
      }
      found.sort((a, b) => b.score - a.score || a.page - b.page);
      results.push(...found.slice(0, PER_FILE)); // một tệp không chiếm hết danh sách
      if (!found.length && (nameHit || codeHit)) results.push({ ...base, page: -1, label: 'tên tệp', score: codeHit ? 160 : 40, before: '', match: '', after: '' });
    }
    results.sort((a, b) => b.score - a.score || (a.code || a.name).localeCompare(b.code || b.name, 'vi', { numeric: true }) || a.page - b.page);
    return { results: results.slice(0, MAX_RESULTS), total: results.length, files: new Set(results.map((item) => item.file)).size };
  }

  function pageText(file, number) {
    const entry = index.files[file];
    const page = entry?.hash ? load(textFile(entry.hash), null)?.pages[number] : null;
    return page ? { label: page.label, text: page.text } : null;
  }

  // Phần đọc được từ tài liệu.
  function readCard(file) {
    const hash = index.files[file].hash;
    const pages = hash ? load(textFile(hash), null)?.pages || [] : [];
    return { edition: editionFrom(pages), foreword: forewordFrom(pages), intro: introFrom(pages), note: '' };
  }

  // Tóm tắt một tiêu chuẩn: mã, tên, lần xuất bản, lời nói đầu, lời giới thiệu, ghi chú.
  // Mục người dùng đã điền thay cho mục đọc được.
  function standard(file) {
    const entry = index.files[file];
    const shelf = entry && shelfOf(file);
    if (!shelf?.startsWith('standards')) return null;
    const card = readCard(file), record = recordOf(file);
    for (const key of Object.keys(EXTRA)) if (record?.[key]) card[key] = record[key];
    return { ...labelOf(file, shelf), ...card };
  }

  // Bổ sung thông tin: chỉ lưu trong kho. Để trống hoặc giữ nguyên chữ đọc được thì không ghi.
  function annotate(file, input) {
    if (!Object.hasOwn(index.files, file) || !shelfOf(file)?.startsWith('standards')) throw new Error('Chỉ bổ sung được cho tiêu chuẩn trong kho.');
    const auto = readCard(file);
    const record = { name: '', code: '', ...dropRecord(file), file, hash: index.files[file].hash };
    for (const [key, limit] of Object.entries(EXTRA)) {
      const value = prepare(input?.[key] || '').replace(/\r\n?/g, '\n').trim().slice(0, limit);
      if (value && value !== auto[key]) record[key] = value;
      else delete record[key];
    }
    keepRecord(record);
    return standard(file);
  }

  // Danh sách tài liệu: theo tình trạng (chuỗi) hoặc theo ngăn và loại tệp.
  function list(filter) {
    const { status, shelf, type } = typeof filter === 'string' ? { status: filter } : filter || {};
    const items = [];
    for (const [file, entry] of Object.entries(index.files)) {
      const own = shelfOf(file);
      if ((status && entry.status !== status) || (type && entry.type !== type)) continue;
      if (shelf && own !== shelf && !own?.startsWith(shelf + '/')) continue;
      items.push({ file, ...labelOf(file, own), shelf: own, pages: entry.pages, scanPages: entry.scanPages, error: entry.error });
    }
    const key = (item) => item.code || item.name;
    return items.sort((a, b) => key(a).localeCompare(key(b), 'vi', { numeric: true })).slice(0, 500);
  }

  const linkAt = (lnk) => config.links.find((link) => link.lnk.toLowerCase() === lnk.toLowerCase());

  // Đường dẫn tương đối trong một dự án; đi qua lối tắt đã quét thì sang thư mục đích, không cho ra ngoài.
  function inProject(shelf, rel = '') {
    const base = projects().get(shelf)?.path;
    if (!base) throw new Error('Không còn dự án này trong kho.');
    const parts = rel.split(/[\\/]+/).filter((part) => part && part !== '.');
    if (path.isAbsolute(rel) || parts.includes('..')) throw new Error('Đường dẫn ngoài dự án.');
    let full = path.resolve(base);
    for (const part of parts) {
      const next = path.join(full, part);
      full = linkAt(next)?.target || next;
    }
    return { full, rel: parts.join(path.sep) };
  }

  // Một cấp thư mục của dự án, như trong Explorer: thư mục con, lối tắt và tệp đã đọc.
  function browse(shelf, rel = '') {
    const { full, rel: here } = inProject(shelf, rel);
    const result = { path: here, missing: false, folders: [], links: [], files: [], unread: 0 };
    let entries;
    try { entries = fs.readdirSync(full, { withFileTypes: true }); }
    catch { return { ...result, missing: true }; }
    const read = Object.keys(index.files);
    const count = (dir) => read.filter((key) => isInside(key, dir)).length;
    for (const entry of entries) {
      if (skipped(entry.name)) continue;
      const file = path.join(full, entry.name), to = path.join(here, entry.name);
      if (entry.isDirectory()) result.folders.push({ name: entry.name, rel: to, files: count(file) });
      else if (/\.lnk$/i.test(entry.name)) {
        const link = linkAt(file);
        result.links.push({ name: entry.name.slice(0, -4), rel: to, followed: !!link, files: link ? count(link.target) : 0 });
      } else if (Object.hasOwn(index.files, file)) {
        const known = index.files[file], own = shelfOf(file);
        result.files.push({ file, ...labelOf(file, own), shelf: own, type: known.type, pages: known.pages, scanPages: known.scanPages, error: known.error });
      } else if (typeOf(file)) result.unread++;
    }
    const byName = (a, b) => a.name.localeCompare(b.name, 'vi', { numeric: true });
    result.folders.sort(byName); result.links.sort(byName); result.files.sort(byName);
    return result;
  }

  // Thư mục hoặc lối tắt được phép mở từ giao diện.
  function target(shelf, rel = '') {
    const { full } = inProject(shelf, rel);
    const stat = fs.statSync(full);
    const link = stat.isFile() && /\.lnk$/i.test(full);
    if (!link && !stat.isDirectory()) throw new Error('Không phải thư mục.');
    return { path: full, link };
  }
  const has = (file) => {
    const folder = folderOf(file);
    return Object.hasOwn(index.files, file) && (!folder?.oneDriveId || !!portableFolders.get(folder.oneDriveId)?.path);
  };

  if (warmup) void warm();
  return { info, addFolder, syncOneDriveFolders, removeFolder, createShelves, scan, stop, search, warm, pageText, list, has, rename, standard, browse, target, shortcuts, setShortcuts, bind, unbind, match, annotate };
}

module.exports = { createLibrary, fold, SHELVES };
