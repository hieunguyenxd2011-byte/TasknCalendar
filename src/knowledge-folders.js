const { oneDriveParts } = require('./onedrive-path');

const oneDriveShelf = (shelf) => typeof shelf === 'string' && /^(?:standards(?:\/(?:vn|eu|us|other))?|templates|experience)$/.test(shelf);

function knowledgeFolder(source, shelf) {
  const parts = typeof source === 'string' && source.length <= 500 && oneDriveParts(source.trim());
  if (!parts?.length || !oneDriveShelf(shelf)) throw new Error('Nhập đường dẫn thư mục trong OneDrive cho ngăn này.');
  const folder = ['OneDrive', ...parts].join('\\');
  return { id: folder.toLowerCase(), shelf, source: folder };
}

function validKnowledgeFolder(value) {
  try {
    const record = knowledgeFolder(value?.source, value?.shelf);
    return Object.keys(value).length === 3 && value.id === record.id && value.source === record.source;
  } catch { return false; }
}

function createKnowledgeFolders(store) {
  const list = () => store.load().local.knowledgeFolders || [];
  function save(next) {
    const data = store.load(), previous = data.local;
    data.local = { ...previous, knowledgeFolders: next };
    try { store.save(); }
    catch (error) { data.local = previous; throw error; }
  }
  return {
    list,
    add(source, shelf) {
      const entry = knowledgeFolder(source, shelf), items = list();
      if (items.some((old) => old.id === entry.id && old.shelf === entry.shelf)) return;
      save([...items.filter((old) => old.id !== entry.id), entry]);
    },
    remove(id) {
      const items = list();
      if (items.some((entry) => entry.id === id)) save(items.filter((entry) => entry.id !== id));
    },
  };
}

module.exports = { oneDriveShelf, validKnowledgeFolder, createKnowledgeFolders };
