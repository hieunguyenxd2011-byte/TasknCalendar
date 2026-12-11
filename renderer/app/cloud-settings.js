// Mục "Đồng bộ thiết bị" trong Cài đặt: ghép, theo dõi và gỡ thiết bị trên máy chủ đồng bộ.
'use strict';

function cloudDeviceName() {
  if (window.api.platform !== 'web') return 'Máy tính Windows';
  const agent = navigator.userAgent;
  return /iPad/.test(agent) ? 'iPad' : /iPhone/.test(agent) ? 'iPhone' : /Android/.test(agent) ? 'Điện thoại Android' : 'Trình duyệt trên máy tính';
}

const pushKeyBytes = (text) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

// Thông báo khi đã đóng ứng dụng: chỉ bản web (iPhone, iPad) cần; Windows tự nhắc khi đang chạy.
async function mountPushSettings(box) {
  if (!box) return;
  if (window.api.platform !== 'web') {
    box.innerHTML = '<p class="note">Muốn được nhắc khi đã đóng ứng dụng trên iPhone, iPad: mở mục này trên thiết bị đó rồi bật thông báo.</p>';
    return;
  }
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || typeof Notification === 'undefined') {
    box.innerHTML = '<p class="note">Chưa bật được thông báo ở đây. Trên iPhone, iPad (iOS 16.4 trở lên): mở bằng Safari → Chia sẻ → Thêm vào MH chính, rồi mở ứng dụng từ biểu tượng đó.</p>';
    return;
  }
  // Lấy sẵn khoá để lúc bấm có thể xin quyền ngay: iOS chỉ cho xin quyền trong thao tác bấm.
  const [registration, key] = await Promise.all([navigator.serviceWorker.ready, ipc('push:key')]);
  const draw = async () => {
    const on = Notification.permission === 'granted' && !!(await registration.pushManager.getSubscription());
    if (!box.isConnected) return;
    box.innerHTML = `<p class="note" role="status">${on ? 'Thiết bị này đang nhận nhắc việc cả khi đã đóng ứng dụng.' : 'Thiết bị này chưa nhận nhắc việc khi đã đóng ứng dụng.'}</p>
      <div class="settings-actions">${on
    ? '<button type="button" class="btn" id="cl_push_test">Gửi thử</button><button type="button" class="btn ghost" id="cl_push_off">Tắt thông báo</button>'
    : '<button type="button" class="btn" id="cl_push_on">Bật thông báo trên thiết bị này</button>'}</div>`;
    const run = (id, work) => {
      const button = $('#' + id, box);
      if (!button) return;
      button.onclick = async () => {
        button.disabled = true;
        try { await work(); }
        catch (error) { toast(error.message, true); }
        finally { if (button.isConnected) button.disabled = false; }
      };
    };
    run('cl_push_on', async () => {
      if (await Notification.requestPermission() !== 'granted') {
        throw new Error('Chưa được cho phép thông báo. Mở Cài đặt của máy → Thông báo để cho phép ứng dụng.');
      }
      await (await registration.pushManager.getSubscription())?.unsubscribe();
      const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: pushKeyBytes(key) });
      await ipc('push:subscribe', subscription.toJSON());
      await draw();
    });
    run('cl_push_test', async () => { await ipc('push:test'); toast('Đã gửi. Thông báo sẽ hiện sau vài giây.'); });
    run('cl_push_off', async () => {
      await ipc('push:unsubscribe');
      await (await registration.pushManager.getSubscription())?.unsubscribe();
      await draw();
    });
  };
  await draw();
}

function mountCloudSettings(box) {
  const when = (time) => new Date(time).toLocaleString('vi-VN');
  // Bản web mở từ chính máy chủ nên điền sẵn địa chỉ đang xem.
  const here = window.api.platform === 'web' ? location.origin : '';

  async function guard(button, work) {
    if (button) button.disabled = true;
    try { await work(); }
    catch (error) { toast(error.message, true); }
    finally { if (button?.isConnected) button.disabled = false; }
  }

  function drawConnect() {
    box.innerHTML = `<label for="cl_server">Địa chỉ máy chủ</label>
      <input id="cl_server" type="url" inputmode="url" autocapitalize="off" autocomplete="off" placeholder="https://…workers.dev" value="${esc(here)}">
      <label for="cl_name">Tên thiết bị này</label><input id="cl_name" type="text" maxlength="60" value="${esc(cloudDeviceName())}">
      <label for="cl_code">Mã ghép (tạo trên thiết bị đã ghép)</label>
      <input id="cl_code" type="text" maxlength="12" autocapitalize="characters" autocomplete="off" spellcheck="false" placeholder="ABCD-2345">
      <label for="cl_key">Hoặc khoá thiết lập (chỉ cần cho thiết bị đầu tiên)</label>
      <input id="cl_key" type="password" autocomplete="off">
      <p class="note">Khi ghép, dữ liệu đang có trên máy chủ được tải về và các mục chỉ có trên thiết bị này được gửi lên. Bản trước khi ghép được tự động sao lưu.</p>
      <div class="settings-actions"><button type="button" class="btn" id="cl_connect">Ghép thiết bị</button></div>`;
    const button = $('#cl_connect', box);
    button.onclick = () => guard(button, async () => {
      const status = await ipc('cloud:connect', {
        server: $('#cl_server', box).value, name: $('#cl_name', box).value,
        code: $('#cl_code', box).value.trim(), key: $('#cl_key', box).value.trim(),
      });
      await refreshLocal(); render();
      toast('Đã ghép thiết bị');
      drawStatus(status);
    });
  }

  function statusText(status) {
    return [
      `Đã ghép “${status.name}” với ${status.server}`,
      status.lastSync ? 'Đồng bộ gần nhất ' + when(status.lastSync) : 'Chưa đồng bộ lần nào',
      status.pending ? `${status.pending} mục chờ gửi` : '',
      status.message,
    ].filter(Boolean).join(' · ');
  }

  function drawStatus(status) {
    if (!box.isConnected) return;
    if (!status.connected) { drawConnect(); return; }
    box.innerHTML = `<p class="note" id="cl_status" role="status">${esc(statusText(status))}</p>
      <div class="settings-actions">
        <button type="button" class="btn" id="cl_run">Đồng bộ ngay</button>
        <button type="button" class="btn ghost" id="cl_new">Tạo mã ghép thiết bị mới</button>
        <button type="button" class="btn ghost" id="cl_off">Ngắt trên thiết bị này</button>
      </div>
      <div id="cl_pair" role="status"></div>
      <label>Thông báo nhắc việc</label><div id="cl_push"><p class="note">Đang tải…</p></div>
      <label>Thiết bị đã ghép</label><div id="cl_devices"><p class="note">Đang tải…</p></div>`;
    const run = $('#cl_run', box), create = $('#cl_new', box), off = $('#cl_off', box);
    run.onclick = () => guard(run, async () => {
      const next = await ipc('cloud:run');
      await refreshLocal(); render();
      $('#cl_status', box).textContent = statusText(next);
    });
    create.onclick = () => guard(create, async () => {
      const { code, expires } = await ipc('cloud:code');
      $('#cl_pair', box).innerHTML = `<p class="cloud-code">${esc(code)}</p><p class="note">Nhập mã này trên thiết bị mới trước ${esc(new Date(expires).toLocaleTimeString('vi-VN'))}. Mã chỉ dùng được một lần.</p>`;
    });
    // Hai lần bấm để khỏi ngắt nhầm.
    off.onclick = () => {
      if (off.dataset.armed) { void guard(off, async () => { drawStatus(await ipc('cloud:disconnect')); toast('Đã ngắt. Dữ liệu trên thiết bị này được giữ nguyên.'); }); return; }
      off.dataset.armed = '1';
      off.textContent = 'Bấm lần nữa để ngắt';
    };
    void guard(null, async () => drawDevices(await ipc('cloud:devices')));
    const push = $('#cl_push', box);
    void mountPushSettings(push).catch((error) => { push.innerHTML = `<p class="note">${esc('Chưa mở được phần thông báo: ' + error.message)}</p>`; });
  }

  function drawDevices(devices) {
    const list = $('#cl_devices', box);
    if (!list) return;
    list.innerHTML = devices.map((device) => `<div class="cloud-device">
      <span>${esc(device.name)}${device.current ? ' (thiết bị này)' : ''}<small>Hoạt động gần nhất ${esc(when(device.seen))}</small></span>
      ${device.current ? '' : `<button type="button" class="btn ghost" data-revoke="${esc(device.id)}">Gỡ</button>`}</div>`).join('');
    for (const button of $$('[data-revoke]', list)) {
      button.onclick = () => {
        if (!button.dataset.armed) { button.dataset.armed = '1'; button.textContent = 'Bấm lần nữa để gỡ'; return; }
        void guard(button, async () => drawDevices(await ipc('cloud:revoke', button.dataset.revoke)));
      };
    }
  }

  void guard(null, async () => drawStatus(await ipc('cloud:status')));
}
