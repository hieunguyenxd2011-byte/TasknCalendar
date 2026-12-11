const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { profile, source } = require('./helpers');
const { createAttachments, localPath } = require('../src/attachments');

test('thẻ giữ tên tệp và đường dẫn đính kèm khi lưu và sửa', (t) => {
  profile(t);
  const store = source('src/store'), projects = source('src/projectsvc');
  const { id } = projects.saveProject({ name: 'Bảng' });
  const card = { id: 'a', accountId: 'local', listId: id, title: 'a', done: false,
    project: { files: [{ path: ' "D:\\Du an\\Ban ve" ' }, { path: 'KC-01.dwg', extra: 1 }, { path: '   ' }, null, { path: 5 }] } };
  projects.taskProject(store.load().local, card);
  assert.deepStrictEqual(card.project.files, [{ path: 'D:\\Du an\\Ban ve' }, { path: 'KC-01.dwg' }]);
  const edited = { ...card, title: 'b' };
  projects.taskProject(store.load().local, edited, card);
  assert.deepStrictEqual(edited.project.files, card.project.files);
  const cleared = { ...card, project: { ...card.project, files: [] } };
  projects.taskProject(store.load().local, cleared, card);
  assert.ok(!('files' in cleared.project));
});

test('chỉ mở thư mục và tài liệu trên ổ đĩa, loại khác chỉ chỉ ra vị trí', async (t) => {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'dk-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const doc = path.join(dir, 'Bang tinh.XLSM'), program = path.join(dir, 'chay.exe');
  fs.writeFileSync(doc, 'x'); fs.writeFileSync(program, 'x');
  const opened = [], shown = [];
  const { handlers } = createAttachments({ openPath: async (file) => { opened.push(file); return ''; }, showItem: (file) => shown.push(file) });
  for (const file of [doc, dir, program]) await handlers['file:open'](file);
  assert.deepStrictEqual([opened, shown], [[doc, dir], [program]]);
  for (const bad of ['\\\\may\\chung\\a.pdf', 'KC-01.dwg', program + ':a.pdf', 'file:///C:/a.pdf', null]) {
    assert.strictEqual(localPath(bad), '');
    await assert.rejects(handlers['file:open'](bad), /đường dẫn đầy đủ/);
  }
  await assert.rejects(handlers['file:reveal'](path.join(dir, 'khong co.pdf')), /Không thấy/);
  assert.strictEqual(opened.length, 2);
});

test('cùng đường dẫn OneDrive mở đúng trên máy dùng ổ D và ổ Y', async () => {
  const { createProfileFolderOpener } = require('../src/profile-folder');
  const relative = 'OneDrive\\CLAUDEnCODEX\\WDLOADING';
  for (const drive of ['D', 'Y']) {
    const root = drive + ':\\OneDrive';
    const target = root + '\\CLAUDEnCODEX\\WDLOADING';
    const opened = [];
    const open = createProfileFolderOpener({
      env: drive === 'D' ? { OneDrive: root, OneDriveConsumer: root } : {},
      files: { stat: async (file) => ({ isDirectory: () => file === target }), realpath: async (file) => file },
      openPath: async (file) => { opened.push(file); return ''; },
    });
    await open(relative);
    assert.deepStrictEqual(opened, [target]);
  }
});

test('đường dẫn OneDrive từ chối mục ra ngoài gốc và không chọn ngẫu nhiên khi trùng', async () => {
  const { createProfileFolderOpener } = require('../src/profile-folder');
  const { oneDriveParts } = require('../src/onedrive-path');
  for (const bad of ['OneDrive\\..\\folder', 'OneDrive\\folder.\\kid', 'OneDrive\\folder:stream', 'OneDrive\\CON']) {
    assert.strictEqual(oneDriveParts(bad), null);
  }
  const roots = { OneDrive: 'D:\\OneDrive', OneDriveCommercial: 'Y:\\OneDrive' };
  const open = createProfileFolderOpener({
    env: roots,
    files: { stat: async (file) => ({ isDirectory: () => /^[DY]:/.test(file) }), realpath: async (file) => file },
    openPath: () => assert.fail('Không được chọn ngẫu nhiên'),
  });
  await assert.rejects(open('OneDrive/folder'), /nhiều thư mục OneDrive/);
  const outside = createProfileFolderOpener({
    env: roots,
    files: { stat: async () => ({ isDirectory: () => true }),
      realpath: async (file) => file.endsWith('\\folder') ? 'C:\\ngoai-onedrive' : file },
    openPath: () => assert.fail('Không được mở đích nằm ngoài gốc'),
  });
  await assert.rejects(outside('OneDrive/folder'), /Không tìm thấy/);
});

