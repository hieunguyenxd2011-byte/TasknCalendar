const test = require('node:test');
const assert = require('node:assert');
const { profile, source } = require('./helpers');
const RichText = require('../renderer/rich-text');

const picture = (size = 100) => 'data:image/jpeg;base64,' + 'A'.repeat(size);
const para = (...runs) => ({ t: 'p', c: runs.map((run) => (typeof run === 'string' ? { s: run } : run)) });

test('làm sạch: giữ định dạng hợp lệ, bỏ mọi thứ khác', () => {
  const rich = RichText.clean([
    para({ s: 'Xin ', b: true, evil: 1 }, { s: 'chào', i: true, h: 'https://example.com/a?b=1' }),
    { t: 'ul', i: [[{ s: 'một' }], [{ s: 'hai', b: true }], []] },
    { t: 'ol', i: [[{ s: 'a' }]] },
    { t: 'img', s: picture() },
    { t: 'script', c: [{ s: 'alert(1)' }] },
    { t: 'p', c: [{ s: '   ' }] },
    null, 5, 'x',
  ]);
  assert.deepStrictEqual(rich, [
    { t: 'p', c: [{ s: 'Xin ', b: true }, { s: 'chào', i: true, h: 'https://example.com/a?b=1' }] },
    { t: 'ul', i: [[{ s: 'một' }], [{ s: 'hai', b: true }]] },
    { t: 'ol', i: [[{ s: 'a' }]] },
    { t: 'img', s: picture() },
  ]);
});

test('liên kết chỉ nhận https không kèm tên đăng nhập', () => {
  for (const bad of ['http://a.vn', 'javascript:alert(1)', 'data:text/html,x', 'https://u:p@a.vn', '//a.vn', 'ftp://a.vn', 5, null, 'https://' + 'a'.repeat(600) + '.vn']) {
    assert.strictEqual(RichText.clean([para({ s: 'x', h: bad })])[0].c[0].h, undefined, String(bad).slice(0, 30));
  }
  assert.strictEqual(RichText.clean([para({ s: 'x', h: 'https://a.vn/p' })])[0].c[0].h, 'https://a.vn/p');
});

test('ảnh chỉ nhận dữ liệu jpeg, png, webp và có giới hạn kích thước và số lượng', () => {
  const ok = (s) => !!RichText.clean([{ t: 'img', s }]);
  assert.ok(ok(picture()) && ok('data:image/png;base64,AAAA') && ok('data:image/webp;base64,AAAA'));
  for (const bad of ['data:image/svg+xml;base64,AAAA', 'data:text/html;base64,AAAA', 'https://a.vn/x.png', 'javascript:alert(1)', 'data:image/png;base64,AA"onerror="x', picture(RichText.LIMITS.image + 1)]) assert.ok(!ok(bad), bad.slice(0, 40));
  const four = RichText.clean(Array.from({ length: 5 }, () => ({ t: 'img', s: picture() })));
  assert.strictEqual(four.length, RichText.LIMITS.images);
});

test('giới hạn tổng số chữ, số khối và danh sách trống thì bỏ', () => {
  const long = RichText.clean([para('x'.repeat(5000)), para('y')]);
  assert.strictEqual(long.map((b) => b.c[0].s.length).reduce((a, b) => a + b, 0), RichText.LIMITS.text);
  assert.strictEqual(RichText.clean(Array.from({ length: 300 }, (_, i) => para('p' + i))).length, RichText.LIMITS.blocks);
  assert.strictEqual(RichText.clean([]), null);
  assert.strictEqual(RichText.clean('chữ'), null);
  assert.strictEqual(RichText.clean([{ t: 'ul', i: [[], [{ s: ' ' }]] }]), null);
});

test('bản chữ thường và HTML an toàn', () => {
  const rich = RichText.clean([para('Dòng 1'), { t: 'ul', i: [[{ s: 'a' }], [{ s: 'b' }]] }, { t: 'ol', i: [[{ s: 'c' }], [{ s: 'd' }]] }, { t: 'img', s: picture() }]);
  assert.strictEqual(RichText.plain(rich), 'Dòng 1\n• a\n• b\n1. c\n2. d\n[Ảnh]');
  const html = RichText.html(rich, { coverKey: 3 });
  assert.match(html, /<ul><li>a<\/li><li>b<\/li><\/ul><ol><li>c<\/li><li>d<\/li><\/ol>/);
  assert.match(html, /<figure class="tl-rt-fig"><img src="data:image\/jpeg;base64,A+" alt="Ảnh"><button [^>]*data-pc-cover-from="3:3">Dùng làm bìa<\/button><\/figure>/);
  assert.ok(!/button/.test(RichText.html(rich)), 'không có nút khi không cần');
  assert.match(RichText.html(rich, { editing: true }), /<p><img src=/);
});

test('HTML không thể bị chèn mã qua chữ, liên kết hay ảnh', () => {
  const hostile = '<img src=x onerror=alert(1)><script>alert(2)</script>"\'&';
  const rich = RichText.clean([para({ s: hostile, b: true, h: 'https://a.vn/"onmouseover="alert(3)' }), { t: 'ul', i: [[{ s: hostile }]] }]);
  const html = RichText.html(rich);
  assert.ok(!/<img|<script/i.test(html), html);
  // mọi thẻ HTML sinh ra đều không có thuộc tính xử lý sự kiện, và giá trị href không chứa dấu nháy kép
  const tags = html.match(/<[^>]+>/g);
  assert.ok(tags.every((tag) => !/\sOn\w+\s*=/i.test(tag)), html);
  assert.ok(/^https:\/\/a\.vn\/[^"<>]*$/.test(html.match(/href="([^"]*)"/)[1]), html);
  assert.ok(html.includes('&lt;script&gt;'));
  // ngay cả dữ liệu không qua clean() cũng được thoát ký tự
  const raw = RichText.html([{ t: 'p', c: [{ s: '<b>x</b>', h: 'https://a.vn/"><script>' }] }]);
  assert.ok(!/<script/i.test(raw) && raw.includes('&lt;b&gt;'));
});

test('xuống dòng trong đoạn thành <br>', () => {
  assert.strictEqual(RichText.html([{ t: 'p', c: [{ s: 'a\nb' }] }]), '<p>a<br>b</p>');
});

function setup(t) {
  profile(t);
  const store = source('src/store'), projects = source('src/projectsvc');
  const { id } = projects.saveProject({ name: 'Bảng' });
  const column = store.load().local.taskLists.find((list) => list.id === id).project.columns[0].id;
  const card = (meta) => {
    const task = { id: 'c', accountId: 'local', listId: id, title: 'Thẻ', done: false, project: { columnId: column, ...meta } };
    projects.taskProject(store.load().local, task);
    return task;
  };
  return { card };
}

test('nhận xét có định dạng được lưu kèm bản chữ thường; nhận xét cũ vẫn như trước', (t) => {
  const { card } = setup(t);
  const rich = [para({ s: 'Đậm', b: true }), { t: 'ul', i: [[{ s: 'x' }]] }];
  const { comments } = card({ comments: [{ text: 'cũ', at: '2026-12-01T00:00:00.000Z' }, { rich, at: '2026-12-02T00:00:00.000Z' }, { text: '' }, { rich: 'xấu' }] }).project;
  assert.deepStrictEqual(comments, [
    { text: 'cũ', at: '2026-12-01T00:00:00.000Z' },
    { text: 'Đậm\n• x', rich, at: '2026-12-02T00:00:00.000Z' },
  ]);
});

test('nhận xét chỉ có ảnh vẫn được giữ, bản chữ là [Ảnh]', (t) => {
  const { card } = setup(t);
  const { comments } = card({ comments: [{ rich: [{ t: 'img', s: picture() }] }] }).project;
  assert.deepStrictEqual([comments.length, comments[0].text, comments[0].rich[0].t], [1, '[Ảnh]', 'img']);
});

test('chữ gửi kèm cây bị bỏ qua: bản chữ luôn lấy từ cây đã làm sạch', (t) => {
  const { card } = setup(t);
  const [comment] = card({ comments: [{ text: 'giả mạo', rich: [para('thật')] }] }).project.comments;
  assert.strictEqual(comment.text, 'thật');
});

test('lưu lại nhiều lần không đổi nhận xét', (t) => {
  const { card } = setup(t);
  const first = card({ comments: [{ rich: [para({ s: 'a', i: true }), { t: 'img', s: picture() }], at: 'x' }] }).project;
  const again = card({ ...first }).project;
  assert.deepStrictEqual(again.comments, first.comments);
});

test('thẻ quá nặng bị từ chối ngay, thẻ vừa sức vẫn lưu được', (t) => {
  const { card } = setup(t);
  const heavy = { t: 'img', s: picture(RichText.LIMITS.image - 30) };
  const cover = 'data:image/jpeg;base64,' + 'A'.repeat(89000);
  const ok = card({ cover, comments: [{ rich: [heavy, heavy] }] });
  assert.ok(JSON.stringify(ok).length < 240000);
  assert.throws(() => card({ cover, comments: [{ rich: [heavy, heavy, heavy] }, { rich: [heavy, heavy, heavy] }] }), /quá nặng/);
});
