# Kế hoạch: TasknCalendar trên mọi thiết bị

Lập ngày 01/12/2026. Trạng thái: **giai đoạn 1 và 2 xong; giai đoạn 3 đã triển khai lên Cloudflare** (03/12/2026); **giai đoạn 4 đã viết mã và thử trên máy** (03/12/2026), còn chờ triển khai và thử trên iPhone, iPad thật.

Giai đoạn 3 còn thiếu: **triển khai thật theo README** (cần tài khoản Cloudflare). Trên giả lập `wrangler` 4.170.0 (`workerd`, D1 tại máy), 32 test máy chủ và đồng bộ cùng bài thử ba thiết bị đã đạt. Chưa kiểm: giới hạn 10 ms CPU, tự tạo cơ sở dữ liệu D1 khi triển khai. Giai đoạn 4 cần đồng bộ thêm giờ nhắc mặc định, vì cài đặt hiện không đồng bộ.

Đã tra thêm: D1 gói miễn phí cho 50 truy vấn mỗi lần chạy (một lô tính một), mỗi cơ sở dữ liệu 500 MB; hẹn giờ mỗi phút được phép; tài liệu không nói đăng ký có đòi thẻ hay không.

Giai đoạn 2 mới được thử trên Microsoft Edge giả lập khổ màn hình và cảm ứng của iPhone, iPad. **Chưa thử trên Safari hay máy thật**: cần kiểm ở giai đoạn 5, nhất là nhấn giữ để kéo, kéo thẻ dự án, vùng tai thỏ, bàn phím ảo che hộp thoại và việc cài lên Màn hình chính. Kéo thẻ dự án dùng kéo thả có sẵn của trình duyệt, chưa thử bằng cảm ứng.

## Yêu cầu đã chốt
- Làm ứng dụng riêng (không lấy Lịch Google làm kho chung).
- Điện thoại: iPhone / iPad.
- Chỉ một người dùng, nhiều thiết bị.
- iPhone phải báo nhắc việc cả khi đã đóng ứng dụng.
- Máy chủ: Cloudflare, tài khoản do chủ dự án tự tạo.

## Kiến trúc

```
 Windows (Electron) ──┐
                      ├── HTTPS ──> Cloudflare Worker ──> D1 (dữ liệu)
 iPhone (web app) ────┘                  │
                                         └── hẹn giờ ──> Web Push (Apple) ──> iPhone
```

- **Một bộ mã giao diện** (`renderer/`) cho cả Windows và web.
- Giao diện chỉ nói chuyện với phần xử lý qua 39 kênh IPC khai báo trong `preload.js`. Bản web thay lớp này bằng một lớp chạy trong trình duyệt, lưu bằng IndexedDB.
- Dùng lại logic trong `src/` (sự kiện, chuỗi lặp, dự án, xoá, sao lưu). Phần cần viết khác đi là đọc ghi tệp.
- Đồng bộ dùng lại cách gộp đang có trong `src/local-sync.js`: mỗi mục là một bản ghi có đồng hồ và mã thiết bị, bản mới hơn thắng. Máy chủ đánh số thứ tự để thiết bị chỉ tải phần thay đổi.
- Mỗi thiết bị giữ bản dữ liệu riêng, dùng được khi mất mạng và đồng bộ khi có mạng.

## Các giai đoạn

| # | Nội dung | Xong khi | Cần bạn |
|---|---|---|---|
| 1 | Bản web chạy trong trình duyệt trên máy tính, lưu tại chỗ | Thêm, sửa, xoá được sự kiện, công việc, dự án; test đạt; bản Windows không đổi | Không |
| 2 | Giao diện iPhone: màn hình hẹp, cảm ứng, cài lên Màn hình chính, chạy khi mất mạng | Dùng được ở khổ 390 px; kéo và cuộn không giành nhau | Không |
| 3 | Máy chủ đồng bộ, ghép thiết bị, bản Windows đồng bộ qua máy chủ | Sửa ở máy này thấy ở máy kia; sửa khi mất mạng không mất dữ liệu | Tạo tài khoản Cloudflare, tự đăng nhập, đồng ý cài công cụ triển khai |
| 4 | Thông báo nhắc việc khi đã đóng ứng dụng | iPhone nhận thông báo đúng giờ | Thêm ứng dụng vào Màn hình chính, bấm bật thông báo |
| 5 | Thử trên iPhone thật, sửa lỗi, hướng dẫn sử dụng | Bạn xác nhận dùng ổn | Thử trên máy của bạn |

## Chưa có trong bản đầu trên iPhone
- Sự kiện, công việc từ tài khoản Google và Outlook (bản Windows vẫn dùng được).
- Mở nhanh ứng dụng trên máy tính, tự cập nhật, đồng bộ qua thư mục OneDrive.

## Bảo mật
- Chỉ thiết bị đã ghép mới đọc, ghi được. Mã ghép dài, ngẫu nhiên; máy chủ chỉ lưu dạng băm; gỡ được từng thiết bị.
- Không đưa mã bí mật vào mã nguồn hay thư mục OneDrive.
- Máy chủ cần đọc tiêu đề và giờ để gửi nhắc việc, nên dữ liệu **không** mã hoá đầu cuối.

## Điều kiện và rủi ro (tra ngày 01/12/2026)
- Cloudflare gói miễn phí: 100.000 yêu cầu/ngày, 10 ms CPU mỗi lần chạy, 5 lịch hẹn giờ; D1 đọc 5 triệu và ghi 100.000 dòng/ngày, 5 GB.
- Giới hạn 10 ms CPU có thể chật cho việc mã hoá thông báo: đo ở đầu giai đoạn 4.
- Chưa xác nhận từ tài liệu: hẹn giờ mỗi phút ở gói miễn phí, và đăng ký có đòi thẻ hay không. Kiểm tra trước giai đoạn 3.
- iPhone: cần iOS/iPadOS 16.4 trở lên, thêm vào Màn hình chính, người dùng tự bấm cho phép thông báo ([WebKit](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)).
- Trình duyệt thử trên máy tính không phải Safari, nên giao diện iPhone chỉ được xác nhận khi thử trên máy thật.

Nguồn giới hạn: [Workers](https://developers.cloudflare.com/workers/platform/limits/), [D1](https://developers.cloudflare.com/d1/platform/pricing/).
