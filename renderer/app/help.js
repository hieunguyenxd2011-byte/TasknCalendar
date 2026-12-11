// Trợ giúp.
'use strict';

function openHelp() {
  const rows = [['C / N', 'Tạo sự kiện mới'], ['D / 1', 'Xem Ngày'], ['W / 2', 'Xem Tuần'], ['M / 3', 'Xem Tháng'], ['X / 4', 'Chế độ tùy chỉnh'], ['A / 5', 'Xem Lịch biểu'], ['Y / 6', 'Xem Năm'], ['T', 'Về hôm nay'], ['← / →', 'Kỳ trước / sau'], ['Ctrl + K hoặc /', 'Tìm kiếm'], ['F5 / R', 'Đồng bộ'], ['S', 'Mở Cài đặt'], ['Ctrl + Z', 'Hoàn tác thao tác trước'], ['Esc', 'Đóng hộp thoại'], ['?', 'Bảng phím tắt này']];
  modal(`<h2>Phím tắt</h2><div class="keys">${rows.map(([k, d]) => `<div><kbd>${esc(k)}</kbd><span>${esc(d)}</span></div>`).join('')}</div><div class="actions"><button class="btn" id="h_ok">Đóng</button></div>`, (m) => { $('#h_ok', m).onclick = closeModal; });
}
