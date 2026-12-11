// Thành phần dùng chung cho giao diện dự án: ảnh đại diện, nhãn ngày, hộp nổi, màu, ảnh bìa.
'use strict';

const LIST_COLORS = [['#216e4e', 'Lục'], ['#7f5f01', 'Vàng'], ['#a54800', 'Cam'], ['#ae2e24', 'Đỏ'], ['#5e4db2', 'Tím'], ['#0055cc', 'Lam'], ['#206a83', 'Ngọc'], ['#943d73', 'Hồng'], ['#596773', 'Xám']];
const LABEL_COLORS = ['#4bce97', '#e2b203', '#fea362', '#f87168', '#9f8fef', '#579dff', '#6cc3e0', '#e774bb', '#8590a2'];
const AVATAR_COLORS = ['#00875a', '#0052cc', '#de350b', '#00a3bf', '#ff991f', '#5243aa', '#ae2e24', '#206a83'];

const safeImage = (value) => (typeof value === 'string' && /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(value) ? value : null);
const safeColor = (value) => (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : null);
function projectColorMark(color, showLabel = false) {
  const hex = safeColor(color);
  const label = hex ? hex.toUpperCase() : 'Màu lịch';
  return `<span class="project-color-mark" title="${label}"><i${hex ? ` style="background:${hex}"` : ''} aria-hidden="true"></i>${showLabel ? label : ''}</span>`;
}

function initials(name) {
  if (/^[\p{Lu}\d]{2,3}$/u.test(name)) return name.slice(0, 2);
  const words = name.split(/\s+/).filter(Boolean);
  return (words.length > 1 ? words[0][0] + words.at(-1)[0] : (words[0] || '?').slice(0, 2)).toUpperCase();
}
function avatar(name) {
  let hash = 0;
  for (const char of name.toLowerCase()) hash = (hash * 31 + char.codePointAt(0)) >>> 0;
  return `<span class="tl-avatar" style="background:${AVATAR_COLORS[hash % AVATAR_COLORS.length]}" title="${esc(name)}">${esc(initials(name))}</span>`;
}
// Tên đã dùng trên các thẻ, để chọn lại khi thêm thành viên.
function knownMembers(listId) {
  const names = new Map();
  for (const task of S.local.tasks) {
    if (listId && task.listId !== listId) continue;
    for (const name of ProjectStats.members(task)) if (!names.has(name.toLowerCase())) names.set(name.toLowerCase(), name);
  }
  return [...names.values()].sort((a, b) => a.localeCompare(b, 'vi'));
}

const trelloDay = (day, withYear) => { const date = projectDate(day); return date ? `${date.getDate()} thg ${date.getMonth() + 1}${withYear ? ', ' + date.getFullYear() : ''}` : ''; };
function dateBadge(task) {
  const start = projectDate(task.project?.start) ? task.project.start : null, end = ProjectStats.deadlineOf(task);
  if (!start && !end) return '';
  const today = ymd(new Date());
  const state = task.done ? 'good' : end && end < today ? 'bad' : end && end <= ProjectStats.plusDays(today, 1) ? 'warn' : '';
  const label = start && end ? `${trelloDay(start, start.slice(0, 4) !== end.slice(0, 4))} - ${trelloDay(end, true)}` : end ? trelloDay(end, true) : 'Bắt đầu ' + trelloDay(start, true);
  const hint = state === 'bad' ? 'Quá hạn' : state === 'warn' ? 'Sắp đến hạn' : state === 'good' ? 'Đã hoàn thành' : 'Ngày';
  return `<span class="tl-badge ${state}" title="${hint}">◷ ${label}</span>`;
}

/* --- hộp nổi --- */
function closeProjectPop() { $('#tlPop')?.remove(); }
function projectPop(anchor, title, html, onMount) {
  const reopened = $('#tlPop')?.dataset.title === title && $('#tlPop').anchor === anchor;
  closeProjectPop();
  if (reopened) return;
  const pop = document.createElement('div');
  pop.id = 'tlPop'; pop.className = 'tl-pop'; pop.dataset.title = title; pop.anchor = anchor;
  pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', title);
  pop.innerHTML = `<header><b>${esc(title)}</b><button type="button" class="icon-btn sm" data-pop-close aria-label="Đóng">×</button></header><div class="tl-pop-body">${html}</div>`;
  const rect = anchor.getBoundingClientRect();
  document.body.appendChild(pop);
  const size = pop.getBoundingClientRect();
  pop.style.left = Math.max(8, Math.min(rect.left, innerWidth - size.width - 8)) + 'px';
  const below = rect.bottom + 6;
  pop.style.top = Math.max(8, below + size.height > innerHeight - 8 ? Math.min(rect.top - size.height - 6, innerHeight - size.height - 8) : below) + 'px';
  $('[data-pop-close]', pop).onclick = closeProjectPop;
  onMount?.(pop);
}
document.addEventListener('mousedown', (event) => {
  const pop = $('#tlPop');
  if (pop && !pop.contains(event.target) && !pop.anchor?.contains(event.target)) closeProjectPop();
}, true);
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || !$('#tlPop')) return;
  event.stopPropagation();
  closeProjectPop();
}, true);
window.addEventListener('resize', closeProjectPop);

/* --- ảnh --- */
// Thu nhỏ ảnh được chọn thành JPEG đủ nhỏ để lưu và đồng bộ.
async function shrinkImage(file, width, limit) {
  if (!file || !/^image\//.test(file.type)) throw new Error('Hãy chọn một tệp ảnh.');
  const bitmap = await createImageBitmap(file);
  try {
    for (let w = Math.min(width, bitmap.width), quality = 0.85; w >= 120; w = Math.round(w * 0.82), quality = Math.max(0.5, quality - 0.08)) {
      const canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = Math.max(1, Math.round(bitmap.height * w / bitmap.width));
      const context = canvas.getContext('2d');
      context.fillStyle = '#fff'; context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL('image/jpeg', quality);
      if (data.length <= limit) return data;
    }
  } finally { bitmap.close(); }
  throw new Error('Không thu nhỏ được ảnh này.');
}
function pickImage(width, limit, use) {
  const input = document.createElement('input');
  input.type = 'file'; input.accept = 'image/*';
  input.onchange = async () => {
    try { await use(await shrinkImage(input.files[0], width, limit)); }
    catch (error) { toast(error.message || 'Không đọc được ảnh.', true); }
  };
  input.click();
}

// Lưu thay đổi của dự án (tên, danh sách, nền…) mà giữ nguyên các trường còn lại.
async function saveBoard(listId, change) {
  const current = projectLists().find((entry) => entry.id === listId);
  if (!current) return false;
  const { description, archived, columns } = current.project;
  try {
    const saved = await ipc('project:save', { id: listId, name: current.name, description, archived, columns, ...change(current) });
    S.local = saved.local;
    render();
    return true;
  } catch (error) { toast(error.message, true); return false; }
}
