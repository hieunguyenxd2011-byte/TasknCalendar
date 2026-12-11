const test = require('node:test');
const assert = require('node:assert/strict');
const { allowed, restrictPermissions } = require('../src/permissions');

test('chỉ cho thông báo, mic và ghi vào bộ nhớ tạm', () => {
  assert(allowed('notifications'));
  assert(allowed('clipboard-sanitized-write'), 'nút Sao chép');
  assert(allowed('media', ['audio']));
  assert(!allowed('media', ['video']));
  assert(!allowed('media', ['audio', 'video']));
  assert(!allowed('media', []));
  assert(!allowed('media'));
  for (const name of ['geolocation', 'clipboard-read', 'midi', 'openExternal', 'display-capture']) assert(!allowed(name), name);
});

test('cửa sổ khác không được cấp quyền', () => {
  let request, check;
  const contents = { session: {
    setPermissionRequestHandler: (handler) => { request = handler; },
    setPermissionCheckHandler: (handler) => { check = handler; },
  } };
  restrictPermissions(contents);
  const ask = (from, permission, details) => { let answer; request(from, permission, (value) => { answer = value; }, details); return answer; };
  assert.equal(ask(contents, 'media', { mediaTypes: ['audio'] }), true);
  assert.equal(ask({}, 'media', { mediaTypes: ['audio'] }), false);
  assert.equal(ask(contents, 'geolocation', {}), false);
  assert.equal(check(contents, 'media', 'file:///', { mediaType: 'audio' }), true);
  assert.equal(check(contents, 'media', 'file:///', { mediaType: 'video' }), false);
  assert.equal(check(null, 'notifications', 'file:///', {}), false);
  assert.equal(check(contents, 'notifications', 'file:///', {}), true);
});
