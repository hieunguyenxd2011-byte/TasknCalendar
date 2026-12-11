'use strict';

// Hình dạng linh vật Cala. "Tròn" là mặc định, vẽ bằng CSS; các mẫu khác vẽ bằng SVG nằm sau đôi mắt,
// nên chớp mắt, liếc, ngủ gật dùng chung. Lúc biến hình (chuông, sao, tên lửa, mèo, mây) tạm trở về mặc định.
const mascotLine = 'stroke="#7f95bb" stroke-width="1"';
// Họ "quái vật": cùng dáng thân, tai và đôi tròng trắng; khác màu và phụ kiện.
const monsterBody = 'M19.5 6C31 6 37 15 37 24C37 33 30 36 19.5 36S2 33 2 24C2 15 8 6 19.5 6Z';
const monsterEye = { x: [14, 25], y: 18.4 };
const monster = (ears, fill, mouth, extra = '', shade = '') => `
  <path d="M6 15Q3 4 8 5Q12 7 14 10ZM33 15Q36 4 31 5Q27 7 25 10Z" fill="${ears}"/>
  <path d="${monsterBody}" fill="${fill}"/>${shade}
  <g fill="#fff"><ellipse cx="13.5" cy="18" rx="4.6" ry="5.2"/><ellipse cx="25.5" cy="18" rx="4.6" ry="5.2"/></g>
  <path d="M14.5 27.5Q19.5 31.5 24.5 27.5" fill="none" stroke="${mouth}" stroke-width="1.3" stroke-linecap="round"/>${extra}`;
// Màu chuyển đặt một lần trong trang: linh vật xuất hiện ở nhiều nơi, mã trùng trong SVG đang ẩn sẽ làm mất màu.
const monsterGradient = (id, light, mid, dark) => `<radialGradient id="${id}" cx="38%" cy="28%" r="80%"><stop offset="0" stop-color="${light}"/><stop offset=".55" stop-color="${mid}"/><stop offset="1" stop-color="${dark}"/></radialGradient>`;
document.body.insertAdjacentHTML('beforeend', `<svg class="mascot-paints" width="0" height="0" aria-hidden="true"><defs>${
  monsterGradient('monster-green', '#d4f3b4', '#8fcb5e', '#579a3d')}${
  monsterGradient('monster-blue', '#cfe0ff', '#6f9dff', '#3a63c8')}${
  monsterGradient('monster-teal', '#c4ece4', '#48ad9a', '#226f62')}</defs></svg>`);

const mascotShapes = [
  { id: '', name: 'Tròn' },
  { id: 'robot', name: 'Robot', eye: { x: [14, 25], y: 20.5, color: '#7fe3ff' }, art: `
    <g class="skin-antenna"><path d="M19.5 8V1" stroke="#7f95bb" stroke-width="1.8"/><circle cx="19.5" cy="0" r="2.8" fill="#4f8cff"/></g>
    <g fill="#c3d0e8" ${mascotLine}><rect x="-1" y="17" width="6" height="10" rx="2"/><rect x="34" y="17" width="6" height="10" rx="2"/></g>
    <rect x="3" y="8" width="33" height="28" rx="8" fill="#e6ecf8" ${mascotLine}/>
    <path d="M7 12.5Q9 10 14 10H25" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/>
    <rect x="7" y="13" width="25" height="16" rx="6" fill="#24304a"/>` },
  { id: 'owl', name: 'Cú', eye: { x: [12.5, 26.5], y: 17 }, art: `
    <path d="M3 14L4 1L13 6Q19.5 3.5 26 6L35 1L36 14Q39 36 19.5 36T3 14Z" fill="#dfe6f5" ${mascotLine}/>
    <path d="M4.5 20Q4 30 11 33Q7 27 8 21ZM34.5 20Q35 30 28 33Q32 27 31 21Z" fill="#b7c6e3"/>
    <g fill="#fff" ${mascotLine}><circle cx="12.5" cy="17" r="7"/><circle cx="26.5" cy="17" r="7"/></g>
    <path d="M17 23h5l-2.5 5z" fill="#f2a93b"/>` },
  { id: 'calendar', name: 'Tờ lịch', eye: { x: [14, 25], y: 22 }, art: `
    <rect x="3" y="3" width="33" height="33" rx="7" fill="#f3f6fd" ${mascotLine}/>
    <path d="M3 13V10Q3 3 10 3H29Q36 3 36 10V13Z" fill="#4f8cff"/>
    <g fill="#cbd5e1" stroke="#64748b" stroke-width=".6"><rect x="10.5" y="-2" width="3.4" height="9" rx="1.7"/><rect x="25" y="-2" width="3.4" height="9" rx="1.7"/></g>
    <path d="M16 29q3.5 3 7 0" fill="none" stroke="#161c27" stroke-width="1.3" stroke-linecap="round"/>` },
  { id: 'penguin', name: 'Cánh cụt', eye: { x: [14, 25], y: 18 }, art: `
    <path d="M19.5 2C31 2 36 14 36 24C36 33 29 36 19.5 36S3 33 3 24C3 14 8 2 19.5 2Z" fill="#34415c" ${mascotLine}/>
    <path d="M19.5 13C23 7 32 10 31 20C34 33 27 34 19.5 34S5 33 8 20C7 10 16 7 19.5 13Z" fill="#fff"/>
    <path d="M16 23.5h7l-3.5 4z" fill="#f2a93b"/>
    <path d="M10 36.5q3.5-3.5 7 0zM22 36.5q3.5-3.5 7 0z" fill="#f2a93b"/>` },
  { id: 'flat', name: 'Xanh lá', eye: monsterEye, art: monster('#5f9e3c', '#8fcb5e', '#244a1c', '',
    '<path d="M19.5 36C30 36 37 33 37 24Q30 34 19.5 33.5Q9 34 2 24C2 33 9 36 19.5 36Z" fill="#76b747"/>') },
  { id: 'blue', name: 'Xanh dương', eye: monsterEye, art: monster('#4670d6', 'url(#monster-blue)', '#132a5e') },
  { id: 'glasses', name: 'Đeo kính', eye: monsterEye, art: monster('#6fae49', 'url(#monster-green)', '#244a1c', `
    <g fill="none" stroke="#25303f" stroke-width="1.1"><rect x="7.5" y="12.5" width="11" height="11" rx="4"/><rect x="20.5" y="12.5" width="11" height="11" rx="4"/><path d="M18.5 17h2M7.5 17L3.5 16M31.5 17l4-1"/></g>`) },
  { id: 'headset', name: 'Tai nghe', eye: monsterEye, art: monster('#2d7f70', 'url(#monster-teal)', '#0d3b34', `
    <path d="M3.5 21Q2 5 19.5 5T35.5 21" fill="none" stroke="#2b3445" stroke-width="2"/>
    <g fill="#2b3445"><rect x=".5" y="18" width="5" height="10" rx="2.5"/><rect x="33.5" y="18" width="5" height="10" rx="2.5"/><circle cx="25.5" cy="32.5" r="1.5"/></g>
    <path d="M35 27Q33 33 26 32.5" fill="none" stroke="#2b3445" stroke-width="1.1"/>`) },
];

const mascotSkin = `<svg class="mascot-skin" viewBox="0 0 39 36" aria-hidden="true">${mascotShapes.filter((shape) => shape.id)
  .map((shape) => `<g class="skin-${shape.id}">${shape.art}</g>`).join('')}</svg>`;

// Hình nhỏ trên nút chọn: cùng nét vẽ, thêm đôi mắt.
function mascotPreview(shape) {
  const eye = shape.eye || { x: [14, 25], y: 18 };
  const art = shape.art || `<path d="M19.5 3C31 3 38 13 38 24C38 33 31 36 19.5 36S1 33 1 24C1 13 8 3 19.5 3Z" fill="#e6ecf8" ${mascotLine}/>`;
  return `<svg viewBox="-4 -6 47 45" aria-hidden="true">${art}${eye.x.map((x) => `<ellipse cx="${x}" cy="${eye.y}" rx="2.7" ry="3.7" fill="${eye.color || '#161c27'}"/>`).join('')}</svg>`;
}

const mascotShapeKey = 'taskncalendar.assistantShape';
let mascotShape = '';
function useMascotShape(id) {
  mascotShape = mascotShapes.some((shape) => shape.id === id) ? id : '';
  // Đặt ở gốc trang để linh vật trên lịch và trong hộp Cala cùng đổi.
  if (mascotShape) document.documentElement.dataset.mascot = mascotShape;
  else delete document.documentElement.dataset.mascot;
  // Hộp Cala đang mở cũng đánh dấu đúng ô, kể cả khi hình đổi do đồng bộ.
  for (const button of document.querySelectorAll('[data-mascot-shape]')) button.setAttribute('aria-pressed', String(button.dataset.mascotShape === mascotShape));
}
try { useMascotShape(localStorage.getItem(mascotShapeKey)); }
catch { /* Giữ hình mặc định. */ }

const mascotShapePicker = () => `<div class="mascot-picker" role="group" aria-label="Hình dạng linh vật"><span class="mascot-picker-title">Hình dạng linh vật</span>${mascotShapes
  .map((shape) => `<button type="button" data-mascot-shape="${shape.id}" aria-pressed="${shape.id === mascotShape}">${mascotPreview(shape)}<span>${shape.name}</span></button>`).join('')}</div>`;

// localStorage giúp hiện đúng hình ngay khi mở; cài đặt là bản được đồng bộ giữa các thiết bị.
function rememberMascotShape() {
  try { localStorage.setItem(mascotShapeKey, mascotShape); }
  catch { /* Vẫn áp dụng trong phiên này. */ }
}

function saveMascotShape() {
  rememberMascotShape();
  S.settings.mascotShape = mascotShape;
  ipc('settings:save', { mascotShape }).catch((error) => toast('Không lưu được hình linh vật: ' + error.message, true));
}

// Gọi khi vừa đọc cài đặt: theo hình dùng chung; nếu mới chỉ chọn trên máy này (bản trước) thì ghi vào cài đặt.
function followMascotShape(settings) {
  if (typeof settings.mascotShape === 'string') {
    S.settings.mascotShape = settings.mascotShape;
    useMascotShape(settings.mascotShape);
    rememberMascotShape();
  } else if (mascotShape) saveMascotShape();
}

function mountMascotShapePicker(panel) {
  for (const button of $$('[data-mascot-shape]', panel)) {
    button.onclick = () => {
      useMascotShape(button.dataset.mascotShape);
      saveMascotShape();
    };
  }
}
