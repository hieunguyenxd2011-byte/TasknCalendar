# Bàn giao kỹ thuật TasknCalendar

**Cập nhật lần cuối:** 11/12/2026 tối, giờ Việt Nam (bản 1.3.95; nhật ký 1.3.84–1.3.93 ở mục 14 ghi theo so gói; đã chuyển sang thư mục `Y:\OneDrive\CLAUDEnCODEX\CALENDAR`, xem mục 0.1). Mục 0 và mục 14 mới nhất; các mục 1–13 giữ nguyên làm lịch sử, chỗ nào đã đổi có ghi ở mục 0.  
**Tên hiển thị:** CS Lịch & Công việc · **Tên mã nguồn:** TasknCalendar · **App ID Windows:** `vn.cs.lichcongviec`  
**Thư mục chính:** `Y:\OneDrive\CLAUDEnCODEX\CALENDAR` (chuyển từ `Y:\OneDrive\Claude AI\CLAUDE WORKSPACE\TasknCalendar` ngày 09/12/2026; bản cũ còn nguyên, không còn dùng, đừng sửa song song). Lối tắt Start và thanh tác vụ đã trỏ sang đây (lối tắt Start "CS Lich Cong Viec" còn trỏ đường cũ, đã sửa ngày 09/12/2026 sau khi hộp thoại "Problem with Shortcut" hiện). Dữ liệu người dùng vẫn ở `%APPDATA%\CS Lich Cong Viec`; `du-lieu-nguoi-dung\` trong thư mục này chỉ là ảnh chụp lúc 16:13 ngày 09/12.  
**Web sản xuất:** [TasknCalendar trên Cloudflare](https://taskncalendar.hieunlich6842.workers.dev)  
**Phạm vi:** Mã nguồn hiện có, các kênh phát hành, dữ liệu, vận hành, giới hạn và việc còn lại. Tài liệu không chứa khoá riêng, mã ghép hay dữ liệu lịch của người dùng.

## 0. Bắt đầu phiên làm việc tiếp theo

### 0.1 Hiện trạng (kiểm ngày 11/12/2026, bản 1.3.93)

| Thành phần | Tình trạng |
|---|---|
| Phiên bản | **1.3.99** ở `package.json` và `updates/update.json` (11/12/2026). Gói Windows chữ ký khớp khoá nhúng, trùng từng byte với mã nguồn. SHA-256 gói `325e7881a8c718357a72218ca31d3375060471bdde5794861e65baad15d1fa65`, 1114858 B. |
| Web + máy chủ đồng bộ | **1.3.99**, Version ID `4ad38619-094c-4d23-a78a-b51372977f23`: 71/71 tệp `web-dist/` khớp trang thật (không kể `release-info.json`). |
| Kiểm thử | **305/305 đạt**. Khoá ký hợp lệ. |
| Phát hành | Chủ dự án nhắc lại 11/12/2026: **sửa xong và kiểm thử đạt thì tự tăng phiên bản và phát hành** Windows + web, không hỏi. **Cuối mỗi lần làm việc, Claude tự thêm mục vào `renderer/app/changelog.js`** (nhật ký hiện ở tab Ứng dụng); kiểm thử bắt buộc có mục cho bản đang phát hành. **Đồng thời cập nhật `appBacklog` và `appBacklogDate` trong cùng tệp** (việc dở, chờ thử, chưa làm, đề xuất chưa duyệt; hiện ở mục Công việc): việc xong thì bỏ khỏi danh sách, đề xuất mới thì thêm vào. |
| Dữ liệu đồng bộ mới (1.3.89, 1.3.93) | Ngoài `calendars/events/taskLists/tasks`, có thêm hai bộ sưu tập **`appProfiles`** (hồ sơ tab Ứng dụng) và **`knowledgeFolders`** (thư mục Kho tri thức trên OneDrive). Tệp đồng bộ cục bộ ghi chúng trong trường riêng để bản cũ không lỗi; đồng bộ Cloudflare đồng bộ lại từ đầu một lần khi bật cờ (`appProfilesSync`, `knowledgeFoldersSync`). Thiết bị bản cũ hơn 1.3.89 không thấy hai bộ này. |
| Đọc thư Outlook (mục 12) | Mã `src/mail.js`, `src/mail-detect.js`, `src/outlook-desktop.js`, `renderer/app/mail.js` không đổi so với lần sửa 05/12 (cờ `/sidebysideonce` chỉ thêm khi `UseNewOutlook=1`). |
| Vị trí dự án (đổi 09/12/2026) | Toàn bộ mã nguồn, `TasknCalendar.exe`, `keys/`, `updates/`, `dist/`, `_luu-tru/` đã **sao chép** từ `Y:\OneDrive\Claude AI\CLAUDE WORKSPACE\TasknCalendar` sang **`Y:\OneDrive\CLAUDEnCODEX\CALENDAR`** (2293 tệp, đối chiếu đủ và đúng dung lượng, `npm.cmd test` 270/270 và khoá ký hợp lệ ở chỗ mới). Chỉ làm việc ở thư mục mới. Thư mục cũ đã xoá nội dung; còn một thư mục rỗng cùng tên không xoá được vì bị tiến trình khác giữ, có thể xoá tay sau khi đóng terminal/Explorer hoặc khởi động lại máy. Lối tắt "CS Lich Cong Viec" ở menu Start và thanh tác vụ đã trỏ sang `TasknCalendar.exe` mới (bản gốc: `_luu-tru/loi-tat-truoc-chuyen-thu-muc/`); không có mục tự khởi động hay tác vụ lập lịch nào trỏ vào chỗ cũ. App đã mở lại từ thư mục mới lúc 16:16. |
| Dữ liệu người dùng | Vẫn ở `%APPDATA%\CS Lich Cong Viec` (app không có cài đặt đổi chỗ lưu), không di chuyển. `du-lieu-nguoi-dung/` trong thư mục dự án chỉ là **ảnh chụp lúc 16:13 ngày 09/12/2026**, đừng dùng làm bản chính. Đã bỏ phần `knowledge/` (1,27 GB, chỉ mục Kho tri thức) khỏi ảnh chụp để gọn; bản thật còn đủ 1637 tệp. Ảnh chụp bỏ cả bộ nhớ đệm và `lockfile`. |
| Cách app Windows này nhận mã mới | `TasknCalendar.exe` đặt ngay trong thư mục dự án và có tệp `.taskncalendar-local-source`, nên chạy **thẳng từ mã nguồn** (`local-source.js`), không qua gói `updates/`. Cứ 3 giây app so mã với bản đang chạy rồi hiện hộp thoại "Có mã nguồn mới" (chỉ khi có cửa sổ; chọn "Để sau" thì không nhắc lại cho cùng bản mã). Muốn áp dụng ngay: Cài đặt → Kiểm tra cập nhật, hoặc đóng hẳn app ở khay (nút X chỉ ẩn xuống khay) rồi mở lại. |
| Quản lý phiên bản | Từ 11/12/2026 có Git, nhánh `main`; kho Git nằm ngoài OneDrive ở `D:\GitRepos\TasknCalendar.git` trên máy này (tệp `.git` trong dự án chỉ trỏ tới đó, máy khác không dùng được Git qua thư mục này). Remote `origin` là kho GitHub **công khai** `hieunguyenxd2011-byte/TasknCalendar` (chủ dự án chọn công khai ngày 11/12/2026 sau khi được báo rõ); mọi thứ commit đều ai cũng đọc được, soát khoá và thông tin riêng trước khi đẩy. `git.exe` ở `C:\Program Files\Git\cmd`. Commit sau mỗi lần phát hành; không commit khoá, dữ liệu người dùng. Bản lưu cũ ở `_luu-tru/`. Có phiên khác cùng sửa dự án: xem ngày sửa tệp trước khi sửa hoặc phát hành. |

Đã đổi so với mục 1–8: kênh cập nhật Windows đã hoạt động lại (từ 1.3.1); đã có đọc thư Outlook, chọn hình linh vật, tự tải lại trên web, nhắc việc quá hạn.

### 0.2 Quy ước làm việc

- Trả lời chủ dự án bằng tiếng Việt.
- Chủ dự án cho phép (04/12/2026): sửa xong và kiểm thử đạt thì **tự deploy web và công bố gói Windows**, không cần hỏi. Khoá/secret, sửa hay xoá dữ liệu D1, build lại bộ cài vẫn phải hỏi.
- Sao lưu tệp sẽ sửa vào `_luu-tru/truoc-<việc>-<thời điểm>/`. Chạy thử bằng hồ sơ riêng (`--user-data-dir`), không ghi vào `%APPDATA%\CS Lich Cong Viec\`.
- Chạy thử phải **ẩn**: không mở cửa sổ lên màn hình đang làm việc (yêu cầu ngày 05/12/2026). Trong bản sao dùng để thử, đặt cửa sổ ngoài màn hình, không lấy tiêu điểm, không hiện trên taskbar.
- **Chủ dự án không muốn phải tắt mở lại ứng dụng** (nhắc lại ngày 06/12/2026): sau mỗi lần phát hành, kiểm tra ứng dụng đang chạy đã tự khởi động lại (giờ bắt đầu tiến trình và `auto-restart.json`) rồi mới báo xong; không bảo người dùng đóng mở lại.
- Chạy kiểm thử bằng `npm.cmd test`, không dùng `node --test` ở thư mục gốc (sẽ quét cả `_luu-tru`).

### 0.3 Lệnh trên máy phát triển

Node nằm ở `D:\CraftAnything_Tools\nodejs`.

```powershell
Set-Location -LiteralPath 'Y:\OneDrive\CLAUDEnCODEX\CALENDAR'; $env:Path="D:\CraftAnything_Tools\nodejs;$env:Path"; npm.cmd test
```

Phát hành Windows, theo thứ tự: `node publish-update.js check` → `npm.cmd test` → chép `updates`, `package.json`, `package-lock.json` vào `_luu-tru/truoc-phat-hanh-<bản mới>/` → `npm.cmd run bump` → `npm.cmd test` → `node publish-update.js`. Dự án không có `node_modules`: lấy `adm-zip` từ `resources/app.asar` ra thư mục tạm rồi đặt `NODE_PATH` trỏ tới `node_modules` đó. Sau đó đối chiếu hash, chữ ký và nội dung gói với nguồn.

Phát hành web (Wrangler đã đăng nhập trên máy này; công cụ có sẵn trong bộ nhớ đệm):

```powershell
$env:npm_config_cache='D:\CraftAnything_Tools\npm-cache'; $env:WRANGLER_SEND_METRICS='false'; npm.cmd run web:build; npx.cmd --offline wrangler@4.170.0 deploy --config server/wrangler.jsonc
```

Sau deploy chờ khoảng 20–30 giây rồi so từng tệp `web-dist/` (trừ tệp bắt đầu bằng `_`; `index.html` ứng với `/`) với trang thật.

### 0.4 Việc còn mở

- Chưa thử trên iPad thật và các máy Windows cài đặt khác: hình linh vật đồng bộ, tự tải lại trên web, nhắc việc quá hạn, thay đổi 1.3.9–1.3.11. Lúc kiểm tối 04/12, máy chủ ghi iPad chưa kết nối từ 03/12.
- Máy khác phải chọn thư mục `updates` trong **Cài đặt → Cập nhật ứng dụng** mới tự nhận bản mới.
- Bộ cài trong `dist/` vẫn là 1.3.0.
- Khoá `/sidebysideonce` khi máy có `UseNewOutlook=1` chưa được thử lại sau lần sửa 05/12.
- Kính lúc "đọc thẻ" nằm lệch trên các mẫu linh vật họ quái vật (chỉ là hình thức).
- Đã đề xuất, chủ dự án chưa chọn làm: bóng thoại của Cala trên thẻ quá hạn (Xong / Dời lịch / Để sau); linh vật nói, biểu cảm, trả lời câu hỏi về lịch.
- Thay đổi 1.3.9–1.3.11 chưa có kiểm thử riêng.
- 1.3.13: chưa thử Ctrl+Z bằng bàn phím trên iPad; chưa thử tự khởi động lại trên máy cài đặt (đường gói đã ký, chỉ có kiểm thử đơn vị) và với biểu tượng khay thật.

## 1. Đọc trước khi tiếp quản

Ứng dụng có ba phần chính: **Lịch**, **Công việc** và **Dự án**. Windows chạy Electron. Safari và iPad dùng bản web/PWA. Các thiết bị đã ghép dùng chung dữ liệu cục bộ qua Cloudflare Workers và D1. Mã nguồn của Windows và web dùng chung nhiều phần, nhưng mỗi kênh có quy trình phát hành riêng.

| Thành phần | Tình trạng xác minh ngày 04/12/2026 |
|---|---|
| Mã nguồn hiện tại | `package.json` ghi **1.3.0**. Số này cũng xuất hiện trên bộ cài cũ, nên cần đối chiếu ngày build hoặc nội dung khi xác định tính năng. Node tại máy rà soát là `v26.13.0`. |
| Kiểm thử tự động | **210/210 đạt**, 0 lỗi, 0 bỏ qua. Lệnh kiểm thử dùng dữ liệu tạm. |
| Web trên Cloudflare | `sw.js`, `app/ai-draft.js` và `styles.css` trả HTTP 200, khớp từng byte với `web-dist` tại máy. Đã kiểm tra tệp công khai, chưa kiểm tra dữ liệu người dùng hay quyền truy cập các thiết bị đang ghép. |
| `TasknCalendar.exe` cạnh mã nguồn | Chế độ phát triển qua `.taskncalendar-local-source`. Mốc thời gian của EXE không phản ánh lần cuối sửa renderer. |
| Bộ cài và portable Windows | `dist` có hai tệp 1.3.0 ngày **01/12/2026**. Trạng thái bản đang chạy trên từng máy cần xem trực tiếp ở mục Cập nhật ứng dụng. |
| Kênh cập nhật Windows qua thư mục | `updates/update.json` đang công bố **1.2.1**, thấp hơn bản cài 1.3.0. SHA-256 của ZIP khớp manifest. Chữ ký gói cũ không xác minh được bằng khoá công khai hiện tại. Cặp khoá hiện tại qua kiểm tra `node publish-update.js check`. |
| Lịch sử thay đổi | Thư mục dự án hiện không được Git nhận diện. Có `_luu-tru/` chứa bản cũ. Giữ bản sao hoặc thiết lập quản lý phiên bản trước đợt sửa tiếp theo. |

Các tính năng dưới đây được đối chiếu với mã nguồn và tài liệu dự án. Trạng thái đang chạy của từng máy, lỗi riêng trên iPad và luồng có tài khoản bên ngoài cần kiểm thử thực tế.

## 2. Tính năng hiện có

### 2.1 Lịch, sự kiện và công việc

- Ngày, Tuần, số ngày tuỳ chọn (gồm 7 ngày), Tháng, Năm, Lịch biểu, lịch tháng nhỏ, tìm kiếm và phím tắt. Chế độ 7 ngày có ngày ngay trước ngày mốc. Có chọn ngày, tuần bắt đầu, định dạng và tuỳ chọn hiển thị.
- Lưới giờ, đường giờ hiện tại, lớp làm mờ mục đã qua, làm nổi cuối tuần, lịch âm và lịch **Ngày lễ Việt Nam** tích hợp. Ngày lễ tích hợp có thể bật/tắt. Công thức ngày lễ và âm lịch nằm ở renderer. Lịch lễ trong app không thay thế thông báo nghỉ bù từng năm.
- Mở nhanh bằng cách bấm ô trống hoặc kéo chọn khoảng giờ. Có các loại Sự kiện, Công việc, Cuộc hẹn. Kiểm tra theo trường dữ liệu hiện có nếu phát triển đặt lịch hẹn công khai.
- Dời thẻ bằng kéo thả và xem giờ trên chính thẻ khi kéo. Dùng mép dưới để đổi thời lượng, giữ Ctrl khi kéo để sao chép ở luồng hỗ trợ. Trên lưới giờ có kéo vuốt ngang, giữ tiêu đề ngày và hàng cả ngày thẳng với lưới. Khoảng nhìn giờ buổi sáng đã điều chỉnh để dùng từ 06:00.
- Trên thiết bị cảm ứng, vuốt để cuộn, giữ khoảng nửa giây rồi kéo mục hoặc chọn khoảng giờ. Có xác định trục cho thao tác vuốt để hạn chế xung đột ngang/dọc. Khi sửa lưới, kiểm tra cả hai chiều vuốt, ngày đệm ngoài vùng nhìn và hành vi khi đổi tháng.
- Xem nhanh bằng cửa sổ cạnh thẻ, có các nút biểu tượng sửa, xoá, thêm tuỳ chọn và đóng. Tùy loại lịch, hỗ trợ đổi lịch, dự án, màu, cả ngày, chuỗi lặp, nhắc, địa điểm, khách mời và mô tả. Mục cài đặt trạng thái/hiển thị đã được tinh giản trên giao diện đang dùng. Kiểm tra dữ liệu cũ và lịch ngoài trước khi xoá trường tương thích.
- Với chuỗi lặp cục bộ, có phạm vi **chỉ mục này**, **mục này và về sau**, **cả chuỗi**. Khi dời cả chuỗi cần giữ quy tắc ngày trong tuần, ngày kết thúc và ngoại lệ theo logic hiện có. Có chuyển qua lại giữa sự kiện và công việc ở luồng được hỗ trợ.
- **Việc chưa ấn định** ở cột bên, dành cho việc chưa có lịch. Khi đặt thời gian, mục chuyển ra lưới lịch và rời danh sách này. Nút **Hôm nay** trên thanh trên là điều hướng. Kiểm tra phân nhóm hoàn thành bằng trạng thái đã tích, kể cả việc còn thời gian.
- Thẻ có mã và tên dự án, tiêu đề riêng, thời gian và mô tả khi đủ diện tích. Có dàn thẻ trùng giờ, nhấc thẻ khi chọn hoặc rê chuột theo ngữ cảnh, và phân bổ chỗ trống khi không che thẻ khác. Khi thử lại, kiểm tra thẻ ngắn sát đáy ngày, thẻ nằm trong cụm chồng và hàng cả ngày.
- Mục đang diễn ra có viền sáng theo màu thẻ, kể cả mục cả ngày. Công việc hoàn thành bỏ hiệu ứng cảnh báo. Công việc đã quá hạn và chưa xong có hiệu ứng đỏ. Thử cả thời điểm bắt đầu, kết thúc, chuyển ngày và chế độ giảm chuyển động.
- Trên Windows, hỗ trợ thêm, đổi tên, ẩn và quản lý các lịch cục bộ trong **Cài đặt**. Có kết nối Google Calendar/Tasks và Outlook/Microsoft 365 Calendar/To Do bằng OAuth. Có tìm theo nội dung, nhập/xuất, khôi phục và nhắc việc. Một số hành vi phụ thuộc quyền chỉnh sửa của lịch nguồn.

### 2.2 Dự án

- Theo mô hình Kanban. Một dự án có các danh sách/cột, thẻ, lưu trữ, đổi tên và kéo thả để tổ chức. Có phân loại ba cấp **Loại → Nhóm con → Dự án**, tự khai báo nhóm và đổi tên nhóm.
- Có ba chế độ **Bảng**, **Danh sách**, **Tổng quan**. Có lọc theo cột, người phụ trách, nhãn, trạng thái và ưu tiên tuỳ chế độ. **Tất cả dự án** so sánh tiến độ và liệt kê thẻ cần chú ý.
- Thẻ có ngày bắt đầu, hạn chót, mô tả, thành viên, nhãn, bìa, liên kết đính kèm, nhiều checklist và nhận xét định dạng kèm ảnh. Thành viên trên thẻ là dữ liệu phân công. Ảnh bìa khoảng 65 KB, ảnh nhận xét tối đa khoảng 45 KB mỗi ảnh, tối đa 3 ảnh mỗi nhận xét. Mỗi thẻ giữ 60 nhận xét mới nhất, giới hạn khoảng 240.000 ký tự cho cả thẻ. Nhận xét lưu dưới dạng dữ liệu có cấu trúc, dùng chung bộ chuẩn hoá với máy chủ.
- Thẻ cũ một checklist được chuẩn hoá khi chỉnh. Bảng cũ có thể dùng cột Hoàn thành, bảng mới hỗ trợ đánh dấu trên mỗi thẻ. Hạn chót dùng cho lịch và cảnh báo quá hạn. Việc tạo trong Lịch có thể đưa vào dự án qua **Danh sách / Dự án**. Sự kiện của lịch cục bộ có thể gắn dự án và hiện tại bảng.
- Giữ tiêu đề gốc riêng với mã/tên dự án. Khi đổi tên dự án, nhãn hiển thị thay đổi theo. Giữ tương thích với dữ liệu cũ có nhãn dự án gõ tay hoặc hai trường ngày. Không dùng thiết bị quá cũ để sửa thẻ đang có dữ liệu mới. Các trường bìa, nhận xét, checklist, phân loại và liên kết dự án có thể bị mất khi máy cũ ghi đè.

### 2.3 Giao diện, thiết bị và mở nhanh

- Tuỳ chọn sáng/tối chuyển vào Cài đặt. Có hình nền ứng dụng, giao diện bo góc, tùy chỉnh hiển thị. Cài đặt dùng thanh điều hướng theo nhóm và các nút biểu tượng có nhãn trợ năng.
- Bộ mở nhanh có ChatGPT, Claude và các lối tắt web. Có thêm link, tìm icon, kéo đổi thứ tự và xoá liên kết. Windows hỗ trợ lối tắt ứng dụng cài trên máy và tra icon hệ thống. Thao tác xoá liên kết không gỡ ứng dụng gốc.
- Windows có khay hệ thống và có thể đồng bộ, nhắc việc khi cửa sổ ẩn. Muốn thoát hẳn, dùng menu ở khay. Biểu tượng trên taskbar có thể phụ thuộc bản EXE và shortcut đang ghim. Cần phân biệt icon trong giao diện, icon cửa sổ, icon nhúng trong EXE và cache của shortcut.
- Web có bố cục thích ứng, tác vụ ngoại tuyến sau lần tải thành công và cài lên màn hình chính iPad từ Safari. Phiên Safari và PWA có thể có kho riêng. Cần ghép trong đúng bản người dùng sẽ mở thường xuyên. Đóng hẳn tab/PWA và mở lại để nhận service worker mới đã tải.

### 2.4 Trợ lý Cala

- Biểu tượng linh vật di chuyển trong vùng lịch, kéo được, nhớ vị trí trên thiết bị và mở cửa sổ Cala. Có tuỳ chọn tắt hoạt ảnh, hỗ trợ giảm chuyển động. Trình tự ưu tiên có phản hồi hoàn thành, tiến tới thẻ có giờ bắt đầu trong 15 phút, chào đầu ngày và hoạt ảnh ngẫu nhiên. Lượt ngẫu nhiên được đặt sau khoảng 7–10 giây, nút kiểm mỗi giây. Thao tác người dùng đặt lại khoảng chờ khoảng 5 giây. Khi đang tương tác hoặc mở hộp thoại, hoạt ảnh tự nhường chỗ.
- Hoạt ảnh theo mã hiện tại gồm nhảy, uống nước, che ô, đổi màu, hát, ngủ gật, ngó/đọc thẻ, ló từ mép, lau và các dạng máy bay giấy, tên lửa, đám mây, mèo. Trạng thái nhắc việc sắp tới và ăn mừng hoàn thành còn có huy hiệu riêng. Kiểm tra thực tế các dáng hiếm và khi kéo Cala lúc đang biến hình.
- Nhập tiếng Việt để tạo **bản nháp** sự kiện hoặc công việc. Worker gọi OpenAI Responses với `gpt-4.1-mini`, ứng dụng mở bản nháp để xem lại rồi mới lưu khi người dùng xác nhận. Dịch vụ nhận nội dung yêu cầu và thời điểm liên quan. Thông tin dự án dùng để đối chiếu tại ứng dụng.
- Trò chuyện trực tiếp dùng WebRTC, `gpt-realtime-mini` và phiên tối đa 4 phút. Có nút khởi động và tuỳ chọn gọi **“Hi! Cala”** khi app đang mở. Trên thiết bị/browser cần phương án cục bộ, có **Luyện câu gọi** lưu mẫu tại thiết bị và xử lý bằng AudioWorklet. Mở lại Safari/PWA có thể cần một lần chạm để cấp quyền kích hoạt. Cần quyền micro và trạng thái ứng dụng đang mở. Quyền nghe tự động khi PWA đóng hoặc iPad khoá màn hình chưa có.
- Cala yêu cầu máy chủ có `OPENAI_API_KEY` và thiết bị đã ghép. Worker có giới hạn 60 lượt tạo nháp và 12 phiên giọng nói mỗi ngày theo workspace, đặt lại 07:00 giờ Việt Nam. Giới hạn từ ứng dụng và giới hạn tài khoản OpenAI là hai nguồn khác nhau. Shortcut Claude chỉ mở trang web Claude. Tích hợp Claude làm nhà cung cấp cho Cala chưa có.

## 3. Sơ đồ nguồn và điểm vào

```text
Windows: TasknCalendar.exe hoặc npm start → boot.js → app-main.js → preload.js / IPC
Web: HTTPS → web-dist (từ web/build.js) → entry.js / backend.js / IndexedDB
                        ↓
  renderer/index.html + renderer/app/* + mô-đun nghiệp vụ dùng chung
                        ↓
  Thiết bị ghép → Cloudflare Worker /api/* → D1
                                      ├── OpenAI cho Cala
                                      └── Web Push cho thiết bị đăng ký
```

| Vị trí | Trách nhiệm và tệp nên mở trước |
|---|---|
| `package.json`, `package-lock.json` | Phiên bản, script, dependency, cấu hình electron-builder. Electron dòng 45, electron-builder dòng 26, adm-zip cho gói cập nhật. |
| `boot.js`, `local-source.js`, `update.js` | Chọn nguồn lúc khởi động, nạp override, kiểm tra phiên bản/chữ ký, khôi phục bản gốc khi override khởi động lỗi. |
| `app-main.js`, `preload.js` | Tạo cửa sổ, chính sách Electron, xử lý riêng Windows, giới hạn bridge IPC. |
| `src/handlers.js`, `src/data.js`, `src/eventsvc.js`, `src/series.js` | Các thao tác dùng chung trên lịch, sự kiện và chuỗi lặp. |
| `src/projectsvc.js`, `src/manage.js`, `src/permissions.js` | Nghiệp vụ dự án và danh sách, thao tác quản lý và kiểm tra quyền theo đối tượng. |
| `src/store.js`, `src/backup.js`, `src/records.js` | Lưu Windows, sao lưu/nhập, chuyển snapshot thành hồ sơ đồng bộ, kiểm tra và gộp bản ghi. |
| `src/cloud-sync.js`, `src/local-sync.js`, `src/push-schedule.js` | Đồng bộ máy chủ, đồng bộ thư mục và tính danh sách nhắc gửi máy chủ. |
| `src/auth.js`, `src/providers.js`, `src/tray.js`, `src/shortcut-icons.js` | OAuth và provider lịch, khay hệ thống, icon lối tắt Windows. |
| `renderer/index.html`, `renderer/app/core.js`, `renderer/app/start.js` | HTML, trạng thái chung, điểm khởi động giao diện. Script dạng classic, thứ tự khai báo quan trọng. `start.js` chạy cuối. |
| `renderer/app/calendar-views.js`, `time-grid.js` cùng thư mục | Bố cục các kiểu xem, lưới giờ, chồng thẻ, kéo thả, vuốt, thời gian trực tiếp, hàng cả ngày và cửa sổ ngày đệm. |
| `renderer/app/quick-create.js`, `calendar-editor.js`, `editors.js`, `preview.js` | Tạo nhanh, sửa đầy đủ, hiển thị chi tiết. `actions.js` kết nối thao tác và cập nhật dữ liệu. |
| `renderer/app/layout.js`, `settings.js`, `cloud-settings.js`, `launcher.js` | Thanh lịch, menu và inbox, tuỳ chọn, ghép thiết bị và ứng dụng mở nhanh. `data.js`, `navigation.js`, `search-keys.js`, `help.js` phụ trách tải, tìm, chuyển khung và hướng dẫn. |
| `renderer/app/project-*.js`, `projects.js`, `comment-editor.js` | Bảng kéo thả, thư mục, chi tiết thẻ, bộ lọc, các chế độ và soạn nhận xét. |
| `renderer/app/ai-draft.js`, `ai-voice.js`, `cala-wake-local.js`, `mascot-gear.js` | Yêu cầu nháp, giọng nói, luyện câu gọi, huy hiệu và hoạt ảnh. `renderer/cala-wake-match.js` và `renderer/cala-wake-worklet.js` xử lý mẫu cục bộ. |
| `renderer/styles.css`, `renderer/projects.css`, `renderer/brand/` | Giao diện lịch, dự án, hiệu ứng và bộ nhận diện dùng cho web/Windows. |
| `renderer/recur.js`, `lunar.js`, `vietnam-holidays.js`, `project-stats.js`, `rich-text.js`, `reminders.js`, `search-results.js`, `sync-merge.js` | Hàm chuyên biệt cho lặp, lịch Việt, thống kê, định dạng nội dung, nhắc, tìm và gộp dữ liệu. |
| `web/build.js`, `web/serve.js`, `web/entry.js`, `web/backend.js`, `web/store.js` | Build web, máy chủ thử UI, thay bridge Windows bằng backend trình duyệt, IndexedDB. Kiểm tra bảng ánh xạ module nếu thêm `require` mới vào logic dùng chung. |
| `web/sw.js`, `web/manifest.webmanifest`, `web/mobile.js`, `web/mobile.css` | PWA, cache, push, cài lên màn hình chính và thao tác trên màn hình nhỏ. `web-dist/` là đầu ra sinh lại được. |
| `server/worker.mjs`, `server/wrangler.jsonc` | Serve tài nguyên, xác thực, ghép thiết bị, nhận/gửi bản ghi, gọi AI, ràng buộc D1 và cron. |
| `server/ai-draft.mjs`, `server/ai-voice.mjs`, `server/push.mjs` | Gọi OpenAI, chuẩn hoá lỗi và Web Push. `server/local.mjs` và `d1-sqlite.mjs` chạy thử với SQLite. |
| `test/` | Kiểm thử bằng Node. Các nhóm quan trọng gồm `renderer-files`, `boot`, `publish`, `web`, `server`, `cloud-sync`, `local-sync`, `backup`, `series`, `push`, `cala-wake`, `ai-draft`, `project-trello`, `project-stats`, `comments`, `checklists`. |
| `chay-thu.bat`, `build-installer.bat`, `phat-hanh-cap-nhat.bat`, `publish-update.js` | Chạy thử, tạo bộ cài, tăng phiên bản và ký gói cập nhật Windows. |
| `dist/`, `updates/`, `web-dist/`, `_luu-tru/` | Bộ cài và portable, gói cập nhật, tài nguyên web đã build, bản lưu cũ. Sửa tệp nguồn tương ứng khi phát triển. |
| `TasknCalendar-Sync/`, `keys/`, `.wrangler/` | Dữ liệu thư mục đồng bộ, vật liệu ký và dữ liệu công cụ. Quản lý riêng khỏi gói bàn giao nguồn. |

## 4. Dữ liệu, đồng bộ và khôi phục

### 4.1 Nơi lưu và nguyên tắc gộp

| Kênh | Mục đích |
|---|---|
| Windows | `%APPDATA%\CS Lich Cong Viec\` qua `app.getPath('userData')`. Có `data.json`, `data.json.bak` và `tokens.bin` được mã hoá bằng cơ chế hệ thống. Giữ cả dữ liệu và thư mục override khi điều tra, lưu bản sao trước khi thử phục hồi. |
| Web/PWA | IndexedDB theo origin/hồ sơ trình duyệt. Dữ liệu cục bộ có thể mất khi xoá dữ liệu trang. Có xuất/nhập và các điểm khôi phục cục bộ trong UI. |
| Đồng bộ thiết bị | Cloudflare Worker `taskncalendar`, D1 `taskncalendar`. Ghép máy đầu qua khoá thiết lập, thiết bị sau qua mã ngắn dùng một lần, hết hạn 10 phút. Nếu từng dùng OneDrive, chờ OneDrive tải và đồng bộ xong, sao lưu rồi ngắt đồng bộ thư mục trong app trước khi ghép. |
| Đồng bộ qua thư mục | Tuỳ chọn riêng trên Windows. Chọn cùng thư mục OneDrive trên các máy. Đây là thư mục trao đổi dữ liệu. `updates/` dùng cho phát hành phần mềm. |
| Google/Outlook | Đồng bộ riêng theo kết nối OAuth trên Windows. Bản ghi nhà cung cấp không được nhân sang iPad qua D1. Người dùng có thể đối chiếu một mục đã tạo thuộc lịch cục bộ hay nhà cung cấp qua tên lịch trong chi tiết. |

- Cloud đồng bộ lịch cục bộ, sự kiện, danh sách, công việc và dự án. Dự án/thẻ được biểu diễn trong dữ liệu danh sách/công việc hiện có. Giao diện, lịch ẩn, hình nền, vị trí và mẫu giọng Cala thuộc thiết bị. Riêng cấu hình cần để tính Web Push, như giờ nhắc mặc định và giờ nhắc riêng lịch, có luồng đồng bộ riêng.
- Client dùng cursor/epoch, bản ghi có clock/author và dấu xoá. Khi hai máy sửa cùng một mục trước khi đồng bộ, hệ thống chọn một bản ghi theo quy tắc gộp. Khi ghép, dữ liệu server được ưu tiên cho mục trùng mã. Mục mới chỉ có ở máy sẽ được gửi lên. Trước ghép có sao lưu.
- Thường gửi sau khoảng một giây và máy đang mở nhận trong khoảng 30 giây, hoặc dùng **Đồng bộ ngay**. Xác nhận bằng một mục thử riêng trên hai máy theo cả hai chiều tạo/sửa/xoá. Khi mất mạng, kiểm tra khả năng nối lại trước khi kết luận mất dữ liệu.
- OAuth, máy chủ AI và truyền dữ liệu dùng HTTPS, ngoại trừ các luồng localhost hợp lệ. Worker lưu băm token, thiết bị giữ token. Máy chủ có thể đọc dữ liệu. Mô hình hiện dùng một workspace tin cậy cho các thiết bị đã ghép. Muốn giao cho nhiều người độc lập cần bổ sung phân quyền và tách workspace.
- Với Web Push, client gửi lịch nhắc 45 ngày tới, tối đa 300 mục. Worker kiểm mỗi phút và bỏ lời nhắc đã trễ quá 15 phút. iPadOS hỗ trợ Web Push từ 16.4 khi PWA đã cài lên màn hình chính, đã ghép và được cấp quyền. Kiểm tra bằng **Gửi thử**, rồi tạo một lời nhắc gần từ máy khác và nhắc khi PWA đã đóng. Trên Windows nhắc cục bộ cần ứng dụng chạy hoặc ở khay.

### 4.2 Khi có sự cố dữ liệu

1. Ghi lại tên thiết bị, phiên bản đang chạy, kiểu kết nối, tên lịch và thời gian lỗi. Xuất dữ liệu trên thiết bị còn thấy đủ mục. Ghi lại mốc đồng bộ cuối và số lượng mục có thể đối chiếu.
2. Xác định Windows đang chạy nguồn cục bộ hay bộ cài, iPad đang ở Safari hay PWA. Kiểm tra đúng URL và danh sách thiết bị đã ghép. Kiểm tra lịch bị ẩn hoặc mục thuộc Google/Outlook.
3. Thử **Đồng bộ ngay** và đối chiếu một việc thử. Tránh ghép lại hoặc dùng **Thay thế toàn bộ** khi chưa sao lưu. Việc thay thế có thể ảnh hưởng các máy cùng workspace.
4. Nếu tệp Windows hỏng, app có đường phục hồi từ `data.json.bak`. Giữ lại tệp `data-json-hong-*` nếu có. Với các thao tác xoá hoặc nhập đã tạo bản dự phòng, ưu tiên **Nhập → Gộp** trên bản sao để lấy mục cần. Bản sao trước import/xoá có hậu tố định danh riêng.
5. Khi lỗi máy chủ, đối chiếu trạng thái deployment và D1 binding trước. Sao lưu và kiểm tra tác động đến cursor/epoch trước mọi thao tác phục hồi D1. Việc quay lại mã Worker và việc phục hồi dữ liệu là hai quyết định độc lập.

## 5. Chạy, kiểm thử và phát hành

### 5.1 Tại máy phát triển

Chạy trong PowerShell, tại đúng thư mục chứa `package.json`. Tài liệu cũ có thể dùng `npm` thay cho `npm.cmd`.

```powershell
Set-Location -LiteralPath 'Y:\OneDrive\CLAUDEnCODEX\CALENDAR'
node --version
npm.cmd ci
npm.cmd test
npm.cmd start
```

Node từ 22.12 theo hướng dẫn build hiện có. `npm.cmd run web` phục vụ UI ở `http://localhost:4173`. `npm.cmd run server` chạy bản web cùng API thử, SQLite cục bộ và khoá thử in tại máy. Chạy ở bản sao nếu máy đang mở dữ liệu thật. Dùng dữ liệu mẫu và thư mục hồ sơ thử riêng cho mọi kiểm thử sửa hoặc xoá nội dung.

### 5.2 Windows

1. Phát triển với `npm.cmd start` hoặc `TasknCalendar.exe` cạnh marker `.taskncalendar-local-source`. EXE phát triển kiểm thay đổi khoảng 3 giây và mời khởi động lại. Chỉ bật marker ở thư mục nguồn tin cậy.
2. Kiểm tra `npm.cmd test` và `node publish-update.js check`. Kiểm thử trực tiếp bộ cài trên hồ sơ sạch và qua bản cài trước đó. Xem thử kịch bản thư mục OneDrive chưa tải đủ, chữ ký sai và quay về bản gốc.
3. Với thay đổi logic/UI đóng gói được, dùng `phat-hanh-cap-nhat.bat`. Script kiểm khoá, chạy test, tăng patch và ký. Có thể thử riêng bằng `node publish-update.js "<thư mục thử>"`. Publisher xoá ZIP cũ trong thư mục đích, nên lưu riêng gói cần quay lui trước khi công bố. Xác nhận ZIP và `update.json` đã tải đủ rồi kiểm tra nhận cập nhật trên từng máy. Nguồn 1.3.0 và bộ cài 1.3.0 hiện có nội dung ở các thời điểm khác nhau. Lần công bố tiếp phải dùng phiên bản cao hơn bản đang chạy thực tế.
4. Nếu đổi bootstrap, updater, Electron/dependency, khoá công khai hoặc icon nhúng trong EXE, chạy `build-installer.bat` rồi cài lại hoặc thay portable. Kiểm tra icon của cả EXE và nút taskbar. Nếu shortcut đã ghim trỏ EXE cũ, ghim lại đúng bản sau khi xác nhận app đã chạy bằng tệp mới.
5. Máy đã cài cần chọn **Cài đặt → Cập nhật ứng dụng** trỏ thư mục cập nhật chia sẻ. App kiểm khi mở và mỗi 30 phút. Dùng khoá công khai nhúng để xác minh gói trước khi nạp khi khởi động lại. Phân biệt chữ ký gói nội bộ Ed25519 với ký số bộ cài cho Windows SmartScreen.

### 5.3 Web/iPad và máy chủ

```powershell
npm.cmd run web:build
npx.cmd wrangler@4.170.0 deploy --config server/wrangler.jsonc
```

- Kiểm tra đang dùng đúng tài khoản Cloudflare, tên Worker `taskncalendar`, binding `DB` hiện có, tài nguyên `ASSETS` và cron mỗi phút. Đăng nhập Wrangler bằng tài khoản chủ quản hoặc tài khoản vận hành được cấp quyền. Cần quyền riêng để thay secret hoặc phát hành.
- Sau deploy, đối chiếu HTTP của trang chính, manifest, `sw.js` và tệp mã vừa thay, rồi mở lại trên trình duyệt/PWA. Thử offline, ghép thiết bị, sửa một mục mẫu và gửi push thử. Không đổi tên miền hoặc database binding chỉ để xử lý lỗi dữ liệu trống.
- Dùng Wrangler để đặt secret `OPENAI_API_KEY` hoặc `SETUP_KEY` khi có thẩm quyền. Ví dụ cú pháp thay khoá Cala: `npx.cmd wrangler@4.170.0 secret put OPENAI_API_KEY --config server/wrangler.jsonc`. Dán trực tiếp ở prompt. Khoá thiết lập đã từng được chia sẻ trong trao đổi trước đó. Chủ hệ thống cần rà và thay nếu khoá đó còn hiệu lực, rồi rà danh sách thiết bị. Không đưa giá trị khoá vào tài liệu.
- Mở Safari trên iPad → mở URL sản xuất → **Chia sẻ → Thêm vào màn hình chính** → mở qua icon vừa tạo → **Cài đặt → Đồng bộ thiết bị**. Tạo mã mới trên một máy đã ghép, nhập mã trên iPad. Với nhắc việc, bật thông báo trong PWA và dùng **Gửi thử**. Với Cala, bật micro và thử khi PWA đang ở tiền cảnh.

## 6. Lỗi, giới hạn và công việc chưa hoàn thành

| Trạng thái | Việc và nơi xử lý |
|---|---|
| **Đã tái xác minh** | Kênh cập nhật Windows hiện trỏ gói 1.2.1 và chữ ký gói đó không khớp khoá công khai hiện tại. Bản cài 1.3.0 không nhận gói thấp hơn. Tiếp theo là thử ký gói mới tại thư mục thử, thử với khoá nhúng trên bộ cài đang dùng rồi phát hành phiên bản cao hơn. Xem `publish-update.js`, `update.js`, `updates/update.json`. |
| **Có bằng chứng từ UI người dùng, chưa xác minh đã hết** | Cala từng báo 401 do khoá API, sau đó báo 429 về số dư/hạn mức chi tiêu. Đây là thông báo từ luồng gọi OpenAI, chưa có thử nghiệm được xác nhận thành công bằng tài khoản thật sau đó. Xem `server/ai-draft.mjs` và `server/ai-voice.mjs`. Quản trị viên kiểm tra billing/quota của dự án OpenAI, kiểm tra secret đúng Worker và thử cả tạo nháp lẫn giọng nói. |
| **Chưa xác nhận trên thiết bị thật** | iPad từng vuốt ngang/dọc xung đột hoặc trống ở mép, và không phản hồi câu gọi. Có cơ chế đệm ngày, khóa trục, luyện giọng cục bộ và uyển chuyển theo trạng thái micro. Cần thử Safari và PWA trên iPad thật, dọc/ngang, mất mạng, mở lại, sau khi cấp quyền. Thử đủ khi có nhiều thẻ cả ngày, tại cuối lưới và trong 7 ngày. Xem `renderer/app/time-grid.js`, `renderer/app/ai-voice.js`, `renderer/app/cala-wake-local.js`. |
| **Chưa xác nhận đa thiết bị** | Chưa kiểm chứng lần này Windows đã cài ở cả ba máy và iPad có đúng bản chạy, nhận dữ liệu cùng workspace, nhận push và hiển thị icon mới. Kiểm thử hai chiều tạo/sửa/xoá và chỉnh chuỗi lặp, kéo việc chưa ấn định, thay dữ liệu dự án và gửi push khi PWA đóng. |
| **Chưa triển khai** | Claude hoặc nhà cung cấp AI thứ hai, WidgetKit/iPad native và phát hành App Store/Microsoft Store. iPad hiện dùng PWA. Shortcut mở Claude là một tính năng riêng. |
| **Chưa triển khai** | Đồng bộ tài khoản Google/Outlook trên PWA hoặc nhân dữ liệu của provider qua D1, đồng bộ OneDrive trên web, launcher ứng dụng Windows ở web, nhiều người dùng độc lập, chia sẻ dự án theo quyền, nhập trực tiếp Trello, tệp đính kèm tổng quát, tự động hoá dự án. |
| **Giới hạn thiết kế** | Xung đột theo bản ghi, có thể mất một bản sửa khi thao tác song song. Lịch nhắc Web Push cần client cập nhật định kỳ. PWA và Windows có vòng đời update riêng. Dữ liệu server chưa có mã hoá đầu cuối. |

### Thứ tự tiếp tục đề nghị

1. Xác định người giữ tài khoản Cloudflare và khoá ký Windows qua kênh riêng. Lưu mốc phiên bản hiện tại, dữ liệu được xuất và các gói cần quay lui. Đồng thời chuẩn hoá nơi quản lý mã nguồn.
2. Khôi phục kênh cập nhật Windows và thử một máy trước. Kiểm tra chức năng, chữ ký và bản build được cài ở ba máy. Xác minh rõ dữ liệu người dùng vẫn đi theo hồ sơ cũ.
3. Thử toàn bộ luồng Windows ↔ iPad, gồm push, offline và lưới giờ. Xác minh Cala sau khi xử lý API 429 nếu còn gặp. Ghi bản iPadOS, kiểu mở, bước tái hiện và kết quả.
4. Chọn việc mới theo ưu tiên thực tế. Khi thêm provider AI, giữ hợp đồng bản nháp và chất lượng tiếng Việt, báo rõ dữ liệu nào được gửi và giữ riêng cấu hình chi phí. Khi thêm widget native, tách phần iPad app, WidgetKit và chiến lược chia sẻ dữ liệu khỏi PWA.

## 7. Nguyên tắc tiếp tục phát triển

- **Một thay đổi, kiểm cả hai kênh.** Logic chung đặt ở `src` hoặc module thuần trong renderer. Khi thêm IPC, kiểm `preload.js`, `src/handlers.js`, các adapter Windows/web và `web/build.js`. Đăng ký script mới vào `renderer/index.html` đúng thứ tự, tránh trùng global.
- **Giữ dữ liệu cũ đọc được.** Tách ID, tiêu đề gốc, lịch/danh sách, trạng thái và trường hiển thị. Giữ chuẩn hoá/migration khi đọc. Kiểm thử luồng cập nhật từ máy cũ, bản ghi tombstone, import và đồng bộ offline. Sao lưu trước thay đổi schema, gộp, nhập, xoá.
- **Không để hiệu ứng cản thao tác.** Dùng biểu tượng có tên trợ năng, focus rõ, tôn trọng giảm chuyển động. Kiểm cả chuột, bàn phím và cảm ứng. Căn tiêu đề, hàng cả ngày và lưới theo cùng cột. Khi thẻ thiếu chỗ, ưu tiên nhận diện và giờ, chỉ thêm mô tả khi diện tích cho phép.
- **Giữ ranh giới bảo mật.** Token, khoá riêng, khoá setup, API key, dữ liệu OneDrive/D1 và bản sao lịch cần bàn giao có kiểm soát, ngoài gói chia sẻ nguồn. IPC, HTML nhận xét, URL launcher và đường dẫn mở file cần xác thực theo luồng hiện có. Không đưa khoá vào tài nguyên web.
- **Bản nháp AI luôn cần người xác nhận trước khi lưu.** Giữ rõ tín hiệu micro đang dùng, cách dừng, thời gian hết phiên, giới hạn chi phí và thông báo lỗi. Với lỗi từ dịch vụ ngoài, lưu mã lỗi đủ để chẩn đoán, tránh ghi raw nội dung hoặc credential.
- **Phát hành có thể đối chiếu.** Ghi phiên bản/hash, ngày, kênh phát hành, người thực hiện và bài thử sau phát hành. Kiểm mỗi phần theo hành vi từ điểm vào thật. 210 test là mốc tự động của lần rà soát, chưa thay thế kiểm thử giao diện và phần cứng.

## 8. Đọc thêm và bàn giao quyền

- [README vận hành và cấu trúc nguồn](README.md). Một số mô tả giao diện web và ví dụ cũ có thể lạc hậu. Dùng kết quả ngày 04/12 và mã nguồn khi cần xác định tình trạng.
- [Kế hoạch đa thiết bị](KE-HOACH-DA-THIET-BI.md). Dùng để hiểu quyết định kiến trúc ban đầu. Phần giai đoạn triển khai phản ánh thời điểm viết.
- [Cấu hình build](package.json), [cấu hình Cloudflare](server/wrangler.jsonc), [điểm vào Windows](boot.js), [serve và API của Worker](server/worker.mjs).
- Chủ hệ thống bàn giao riêng quyền hợp lệ vào Cloudflare, dự án OpenAI nếu tiếp tục Cala, nơi giữ bản sao khoá ký và vị trí bản sao dữ liệu. Ghi rõ ai được phép triển khai, đổi khoá, ghép/thu hồi thiết bị và phục hồi dữ liệu. Người nhận có thể bắt đầu đọc mã và chạy kiểm thử mà chưa cần các quyền sản xuất này.


## 9. Nhật ký phát hành

### 04/12/2026: Windows 1.3.1, kênh thư mục `updates/`

Mục này mới hơn các dòng về phiên bản 1.3.0 và gói 1.2.1 ở mục 1 và mục 6.

- Gói: `updates/update-1.3.1.zip`, 418645 byte, SHA-256 `bf631eb596f160c911e820aa79ff1b6fc64fb5dbeea4de97efa20f9044e2d39e`.
- Người thực hiện: Claude, theo yêu cầu của chủ dự án.
- Đã thử: khoá ký hợp lệ; 210/210 kiểm thử đạt; chữ ký khớp khoá nhúng trong bản build 1.3.0; bản portable 1.3.0 trên hồ sơ trống nhận gói, giải nén và mở lại được.
- Chưa thử: các máy đã cài thật, nâng cấp trên dữ liệu cũ, bản cài bằng Setup. Bộ cài trong `dist/` vẫn là 1.3.0. Web/iPad không đổi.
- Máy cài bản cũ ký bằng khoá trước đó cần cài lại bằng bộ cài 1.3.0.
- Quay lui: bản lưu ở `_luu-tru/backup-truoc-phat-hanh-1.3.1-2026-12-04/`. Máy đã nhận 1.3.1 không tự hạ phiên bản; muốn sửa thì phát hành số cao hơn.
- Đóng gói không cần `npm install`: lấy `adm-zip` từ `resources/app.asar` vào thư mục tạm và đặt `NODE_PATH`.

## 10. Tối ưu độ nhẹ (04/12/2026, chưa phát hành)

Mục này đã sửa mã nguồn, chưa đưa vào gói `updates/` và chưa deploy web.

- Viền nhấp nháy của việc quá hạn đổi theo nấc (`steps(4,jump-none)`) thay vì mọi khung hình (`renderer/styles.css`).
- Cửa sổ Windows ẩn ở khay hoặc thu nhỏ: `app-main.js` báo qua `window:awake` (`preload.js`, `renderer/app/core.js`), giao diện dừng hoạt ảnh, đồng hồ lưới giờ và linh vật. Nhắc việc và đồng bộ không đổi. Phần chạy định kỳ chỉ để nhìn nên kiểm `windowAwake`.
- Xoá CSS `.project-detail-header/body/content/aside` không còn dùng; nén lại 4 ảnh PNG, điểm ảnh giữ nguyên.
- Đo trên máy phát triển, hồ sơ mẫu có 10 việc quá hạn, % một nhân CPU: đang hiện 8,7 → khoảng 1,6; ẩn ở khay 7,1 → khoảng 0.
- Đã thử: 210/210 kiểm thử; bản Electron thật thu nhỏ, khôi phục, ẩn khay, mở lại, không lỗi trang. Chưa thử trên máy cài đặt và iPad.
- Bản trước khi sửa: `_luu-tru/backup-truoc-toi-uu-2026-12-04/`.

## 11. Phát hành Windows 1.3.2 (04/12/2026)

Phần tối ưu ở mục 10 đã nằm trong gói này (dòng "chưa phát hành" ở mục 10 không còn đúng với kênh Windows). Web/iPad chưa deploy.

- Gói: `updates/update-1.3.2.zip`, 418119 byte, SHA-256 `9ed8c9617935de745099ba779aa92d76ff5a068bbc0e6f7f36e92711bfe1206b`.
- Người thực hiện: Claude, theo yêu cầu của chủ dự án.
- Đã thử: khoá ký hợp lệ; 210/210 kiểm thử đạt sau khi tăng phiên bản; chữ ký khớp khoá nhúng trong bản build 1.3.0; 74 tệp, không tệp nào khác nguồn. Bản portable 1.3.0 trên hồ sơ mẫu nâng lần lượt lên 1.3.1 rồi 1.3.2: dữ liệu cục bộ giữ nguyên, mở lại được, không lỗi trang; ẩn khay, mở lại, thu nhỏ, khôi phục đúng.
- Chưa thử: các máy đã cài thật, dữ liệu thật, bản cài bằng Setup. Bộ cài trong `dist/` vẫn là 1.3.0.
- Quay lui: bản lưu ở `_luu-tru/backup-truoc-phat-hanh-1.3.2-2026-12-04/`. Máy đã nhận 1.3.2 không tự hạ phiên bản; muốn sửa thì phát hành số cao hơn.

## 12. Cala đọc thư Outlook (04/12/2026, đã phát hành ở mục 13)

Chủ dự án chọn: phân tích thư tại máy, tự tạo lịch, hộp thư cá nhân.

- Nguồn: `src/mail.js` (đọc 3 phút một lần, danh sách thư, tạo lịch "Từ email" id `cala-mail`), `src/mail-detect.js` (quy tắc nhận diện, thận trọng), `microsoft.mail` / `mailMeeting` trong `src/providers.js`, `renderer/app/mail.js`, IPC `mail:*` trong `app-main.js` và `preload.js`, kênh giả cho web trong `web/backend.js`.
- Quyền thêm: `Mail.Read` (chỉ xin khi kết nối đọc thư). Trạng thái thư nằm ở `data.mail` trên máy, không đồng bộ. Lịch tạo ra thì đồng bộ như lịch cục bộ.
- Thư mời chuẩn có sự kiện gắn kèm không được chép thêm để tránh trùng lịch Outlook.
- Đã thử: 217/217 kiểm thử (7 mới trong `test/mail.test.js`, dùng dữ liệu giả); giao diện trên Electron thật với thư mẫu.
- Chưa thử: đăng nhập Microsoft thật và gọi Graph (cần Application client ID của chủ dự án). Hai máy Windows cùng đọc một hộp thư: lịch dùng cùng id, nhưng máy đọc muộn có thể tạo lại lịch đã xoá ở máy kia.
- Mã trước khi thêm: `_luu-tru/backup-truoc-doc-mail-2026-12-04/ma-1.3.2/`.

### 12.1 Đọc qua Outlook cổ điển trên máy (04/12/2026, chưa phát hành)

Thêm vì tài khoản của chủ dự án không đăng ký được ứng dụng Azure (401).

- `src/outlook-desktop.js`: PowerShell + COM, chỉ đọc, yêu cầu tiến trình `OUTLOOK` đang mở (không tự khởi động; Outlook mới `olk` không dùng được). Tham số truyền qua biến môi trường. Mỗi lượt tối đa 60 thư, cũ trước. Phần thư cũ trích dẫn bị cắt trước khi nhận diện.
- Hộp thư chọn lưu ở `data.mail.desktop` (trên máy). IPC `mail:desktop-accounts`, `mail:desktop-connect`.
- Khác cách Graph: thư mời chuẩn được chép sang lịch "Từ email" (lịch lặp chỉ lần đầu); thư huỷ chỉ báo, không tự xoá lịch đã chép; không có nút "Mở thư".
- Đã thử: 219/219 kiểm thử; đoạn PowerShell chạy với Outlook giả; nút trong Cài đặt trên Electron thật khi Outlook đang đóng.
- Lỗi trên máy thật: `New-Object -ComObject Outlook.Application` báo 80080005 dù Outlook đang mở cùng quyền; đã sửa bằng cách bám `GetActiveObject` trước.
- Đã thử với Outlook thật (16.0.20625): liệt kê hộp thư và đọc 3 thư trong 3 ngày, đủ trường. Chưa gặp thư mời họp thật nên nhánh đọc lời mời mới thử bằng dữ liệu giả.
- Mã trước khi thêm: `_luu-tru/backup-truoc-outlook-desktop-2026-12-04/`.

### 12.2 Thu gọn: chỉ lịch họp từ thư (04/12/2026, chưa phát hành)

Chủ dự án đọc và nhận báo thư bằng Outlook, nên Cala chỉ làm phần lịch họp.

- Chỉ lưu và báo thư loại `meeting`, `invite`, `maybe`, `cancelled`. Bỏ tùy chọn "Báo mọi thư mới" và danh sách thư thường. Không làm phân loại công việc/quảng cáo.
- Đọc thêm thư mục con trực tiếp của Inbox do người dùng tick (gồm các cấp dưới); thư công việc của chủ dự án chủ yếu ở nhánh `PhapDuyenLTD`. Lưu ở `data.mail.desktop[].folders`. IPC `mail:folders`, `mail:set-folders`. Đổi lựa chọn thì đọc lại 3 ngày, thư đã đọc được bỏ qua.
- Tên thư mục hiện trong danh sách, thông báo và mô tả lịch.
- Mã trước bước này: `_luu-tru/backup-truoc-phan-loai-thu-2026-12-04/`.

### 12.3 Tự chạy ẩn Outlook cổ điển (04/12/2026, chưa phát hành)

- Tùy chọn `data.mail.options.autoStart` (mặc định tắt). `mail.start()` mở một lần; chế độ `start` trong `src/outlook-desktop.js` mở với `/sidebysideonce` rồi ẩn cửa sổ lớp `rctrl_renwnd32`. Chế độ `show` + IPC `mail:show-outlook` hiện lại.
- Máy chủ dự án có `UseNewOutlook=1`: mở `OUTLOOK.EXE` không cờ sẽ nhảy sang Outlook mới. App không đổi thiết lập này.
- Đã thử trên máy thật: mở ẩn khoảng 11 giây, đọc được 20 thư; mở lại với cờ thì hiện cửa sổ.
- Mã trước bước này: `_luu-tru/backup-truoc-tu-mo-outlook-2026-12-04/`.
- Sửa 05/12/2026: khi máy không còn `UseNewOutlook=1`, Outlook báo "tham đối dòng lệnh không hợp lệ" với `/sidebysideonce`. Nay chỉ thêm khoá khi `UseNewOutlook=1`; trường hợp có khoá chưa được thử lại sau lần sửa này.

## 13. Phát hành Windows 1.3.3 (04/12/2026)

Gồm toàn bộ mục 12 (kể cả 12.1–12.3); các dòng "chưa phát hành" trong đó không còn đúng với kênh Windows. Web/iPad chưa deploy.

- Gói: `updates/update-1.3.3.zip`, 436162 byte, SHA-256 `49b600461855ed5d6e7da5716071a3a8493ad08dac172680ac8f1602b7f4778c`.
- Người thực hiện: Claude, theo yêu cầu của chủ dự án.
- Đã thử: khoá ký hợp lệ; 222/222 kiểm thử đạt sau khi tăng phiên bản; chữ ký khớp khoá nhúng trong bản build 1.3.0; 78 tệp, không tệp nào khác nguồn. Bản portable 1.3.0 trên hồ sơ tạm nâng lên 1.3.2 rồi 1.3.3: sự kiện mẫu giữ nguyên, mở lại được, không lỗi trang; nút đọc qua Outlook chạy từ gói đã cài và thấy hộp thư.
- Chưa thử: các máy đã cài thật, dữ liệu thật, bản cài bằng Setup; đồng bộ lịch "Từ email" sang iPad. Bộ cài trong `dist/` vẫn là 1.3.0.
- Quay lui: bản lưu ở `_luu-tru/backup-truoc-phat-hanh-1.3.3-2026-12-04/`. Máy đã nhận 1.3.3 không tự hạ phiên bản; muốn sửa thì phát hành số cao hơn.

## 14. Từ 1.3.4 đến 1.3.13 (04–05/12/2026)

Mục 1.3.4 và 1.3.9–1.3.11 ghi theo việc so các gói đã phát hành, không có ghi chép của lần sửa đó.

| Bản | Nội dung |
|---|---|
| 1.3.4 | Hàng cả ngày hiện đủ mọi dòng, bỏ giới hạn chiều cao 132 px và thanh cuộn riêng (`time-grid.js`, `styles.css`). |
| 1.3.5 | Chọn hình linh vật (Tròn, Robot, Cú, Tờ lịch, Cánh cụt) và đồng bộ hình đã chọn giữa các thiết bị ghép. |
| (chỉ web) | Bản web tự tải lại khi có bản mới và người dùng đang rảnh. |
| 1.3.6 | Thêm bốn mẫu: Xanh lá, Xanh dương, Đeo kính, Tai nghe. |
| 1.3.7 | Cala nhắc việc quá hạn. |
| 1.3.8 | Sửa lỗi Outlook "tham đối dòng lệnh không hợp lệ" (mục 12.3). |
| 1.3.9, 1.3.10 | Nhãn trên thanh cả ngày giữ trong phần đang nhìn thấy, ưu tiên cột hôm nay, đi theo khi vuốt ngang (`allDayCaptionInsets` trong `time-grid.js`). |
| 1.3.12 | Dự án: giữ chuột ở vùng trống của bảng rồi kéo để cuộn ngang (`bindBoardPan` trong `project-board.js`). Đã thử bằng chuột giả lập trên Electron: kéo cuộn hai chiều, kéo thẻ, kéo cột, mở thẻ, đóng bảng lọc. |
| 1.3.11 | Sự kiện và việc đã xong kết thúc trước đầu ngày hôm kia chuyển sang màu xám (`updateCalendarAging` trong `data.js`, lớp `.calendar-aged`). |

| 1.3.13 | Ctrl+Z hoàn tác (mục 14.4) và Windows tự khởi động lại khi có bản mới (mục 14.5). |
| 1.3.14 (chỉ Windows) | Màn hình lịch: cột trái 200 px, thêm cột ứng dụng bên phải (mục 14.6). |
| 1.3.15 (chỉ Windows) | Nới cột trái từ 200 lên 232 px. |
| 1.3.16 (chỉ Windows) | Bỏ nút Mở nhanh trên thanh trên (`html:not(.web) .top-launcher`). Ở màn hình Công việc, Dự án và cửa sổ hẹp hơn 1000 px không còn lối mở nhanh. |
| 1.3.17 (chỉ Windows) | Màn hình thứ tư **Kho tri thức**, đợt 1 (mục 14.7). |
| 1.3.18 (chỉ Windows) | Ngăn Tiêu chuẩn thêm ngách Việt Nam, Châu Âu (EN), Mỹ, Nước khác (mục 14.7). |
| 1.3.19 (chỉ Windows) | Bốn màn hình đổi từ nhóm nút thành thanh tab kiểu trình duyệt trên cùng (`.mode-tabs`, chuyển nhóm `.seg` trong `navigation.js`; web giữ nguyên). Thanh trên cao 90 px, bỏ chữ *Lịch* cạnh logo. |
| 1.3.20 (chỉ Windows) | Sửa lỗi gắn nhầm *bản scan* cho PDF có chữ chỉ vì vài trang bìa, trang trắng: chỉ gắn khi từ 20% số trang không có chữ (`statusOf`); chỉ mục cũ được xếp lại khi nạp. |
| 1.3.21 (chỉ Windows) | Kho tri thức: chọn ngăn mà chưa gõ từ tìm thì liệt kê tài liệu của ngăn (`kbBrowse`, `list({shelf,type})`), bấm tài liệu để xem và mở. |
| 1.3.22 (chỉ Windows) | Tự khởi động lại không còn bị chặn bởi con trỏ nằm trong ô tìm của kho, ô trống hay ô chọn; mở lại đúng màn hình đang đứng (mục 14.5). |
| 1.3.23 (chỉ Windows) | Kho tri thức ẩn các thư mục đã liên kết; nút *Quản lý thư mục* để hiện và gỡ; thư mục không còn thấy vẫn luôn hiện. |
| 1.3.24 (chỉ Windows) | Đổi **tên hiển thị** tài liệu trong kho (`kb:rename`, `config.names` theo đường dẫn, nhận lại theo nội dung khi tệp đổi chỗ); không đổi tên tệp. |
| 1.3.25 (chỉ Windows) | Ngăn Tiêu chuẩn tách **mã** và **tên** (`src/knowledge/standard.js`): mã từ tên tệp, tên từ bìa hoặc dòng "TIÊU CHUẨN QUỐC GIA"; suy lúc hiển thị, không cần quét lại; sửa tay từng ô (`config.names` thêm `code`; tên gộp kiểu "TCVN x-Tên" của 1.3.24 được tách). |
| 1.3.26 (chỉ Windows) | Mã và tên tiêu chuẩn nằm **cùng một hàng** (`.kb-line`), tên dài tự xuống dòng. |
| 1.3.27 (chỉ Windows) | **Quét theo ngăn**: `kb:scan(shelf)` chỉ đọc và dọn trong ngăn/ngách đang chọn; "Tất cả" không quét. Thời điểm quét từng ngăn ở `index.scans`; `scan()` không tham số vẫn quét hết (dùng trong test). |
| 1.3.28 (chỉ Windows) | Các dòng tình trạng đọc ("Đã đọc"…) đếm và liệt kê theo ngăn/ngách đang chọn (`info().shelves[].status`, `kb:list {status, shelf}`); "Tất cả" không hiện. |
| 1.3.29 (chỉ Windows) | Khung xem tiêu chuẩn (khi không mở từ đoạn khớp) hiện **mã, tên, lần xuất bản, Lời nói đầu, Lời giới thiệu** (`kb:standard`); chỉ lấy đúng mục có trong tiêu chuẩn, không thay mục này bằng mục kia. |
| 1.3.30 (chỉ Windows) | Ẩn dòng bản quyền và dấu cấp phép của bản mua trong Lời nói đầu/Lời giới thiệu (`stripLicence`, chủ dự án đồng ý 06/12/2026). Chỉ ẩn ở thẻ tóm tắt; trang xem từ kết quả tìm và tệp gốc giữ nguyên. |
| 1.3.31 (chỉ Windows) | Ngăn Dự án: mỗi dự án là mục con `projects/<mã băm đường dẫn>`, quét riêng chỉ đi vào thư mục đó. Bấm + chọn "một dự án" hay "thư mục nhiều dự án" (`config.folders[].many`; bộ ngăn mẫu đặt `many`). |
| 1.3.32 (chỉ Windows) | Số cạnh dòng **Dự án** là số dự án (không phải số tệp); mục con vẫn đếm tệp. |
| 1.3.33 (chỉ Windows) | Dự án con xem theo **cây thư mục** (`kb:browse`, đọc đĩa một cấp), không liệt kê phẳng mọi tệp. Lối tắt `.lnk` (vd `02-WORKING.lnk` của dự án thật) mở trong Explorer qua `kb:open-folder`, chỉ khi đích là thư mục; **nội dung sau lối tắt không được quét** (chưa được yêu cầu). |
| 1.3.34 (chỉ Windows) | Quét dự án **đi theo lối tắt** `.lnk` tới thư mục (chủ dự án đồng ý): tiến trình chính đọc đích, lưu `config.links`; bỏ ổ đĩa và đích bao trùm dự án. **Cố định ba cột** Kho tri thức: khung xem luôn hiện (trừ cửa sổ hẹp). |
| 1.3.35 (chỉ Windows) | **Đổi tên thư mục đã link** thì kho tự nhận lại (`relocate`: mã thư mục `config.folders[].ino`, liên kết cũ chưa có mã thì khớp theo tệp đã đọc); giữ chỉ mục, tên đặt, lối tắt, giờ quét. Chuyển đi nơi khác thì gạch đỏ và khoá nút quét. |
| 1.3.36 (chỉ Windows) | Cột trái Kho tri thức rộng 300px (cửa sổ hẹp 240px) để tên dự án vừa một hàng. |
| 1.3.37 (chỉ Windows) | Kho ghi **tên** tệp `.dwg`, `.edb`, `.fdb`, `.rvt` (loại `cad`/`model`, tình trạng `drawing`): hiện, tìm theo tên, mở bằng phần mềm; không đọc nội dung. Bỏ bản dự phòng Revit `.0001.rvt`. |
| 1.3.38 (Windows + web) | Ngăn **Dự án** của Kho tri thức đi theo tab Dự án: cùng tên, phân loại, nhóm con; thư mục gắn theo `config.bindings` (`kb:match` tự gắn khi trùng tên không kể dấu, `kb:bind`, `kb:unbind`). Thẻ đính kèm **tên tệp hoặc đường dẫn** (`task.project.files`, tối đa 20); `src/attachments.js` chỉ mở thư mục và tài liệu trên ổ đĩa, không nhận đường dẫn mạng `\\`. Máy chạy bản cũ hơn sẽ làm mất `files` khi sửa thẻ. |
| 1.3.39 (chỉ Windows) | Khung xem tiêu chuẩn có nút **Bổ sung thông tin**: lần xuất bản, Lời nói đầu, Lời giới thiệu, Ghi chú (`kb:annotate`), lưu cùng bản ghi tên trong `config.names`; mục người dùng điền thay cho mục đọc được. |
| 1.3.40–1.3.56 | Do công cụ hoặc phiên khác phát hành (04–07/12/2026). Các dòng dưới ghi theo việc so từng cặp gói liền nhau (còn trong `_luu-tru/truoc-phat-hanh-1.3.57/updates/`, không có gói 1.3.49) và đọc phần mã đã đổi; **chưa kiểm hành vi trên giao diện**. |
| 1.3.40 | Màu của sự kiện/việc thu vào mục mở-đóng **Màu sắc** có chấm xem trước (`colorPicker(..., previewColor)` trong `editors.js`; ô màu tuỳ chọn `input type=color`). |
| 1.3.41 | Thẻ trùng giờ trên lưới: `layoutColumns(segs, minLaneDuration)` tính làn theo thời lượng tối thiểu được vẽ; khi có tham số này bỏ kiểu "thẻ sau dùng phần dưới cột" (`sharedEnd`). |
| 1.3.42 | Chế độ 7 ngày: `offsetCustomViewDay` (`core.js`, `navigation.js`) dịch hai ngày hiển thị thay vì một khi lùi/tiến, thay `showPreviousCustomDay`. |
| 1.3.43 | Tạo nhanh: ô **Cả ngày** có cho cả sự kiện, thêm **Ngày kết thúc** (`allDayEnd`) cho sự kiện cả ngày nhiều ngày (`quick-create.js`). |
| 1.3.44, 1.3.45 | Màn Công việc: khung **Thống kê công việc** (đã hoàn thành / chưa đến hạn / quá hạn / chưa ấn định; `summarizeTaskView` trong `projects.js`), từ 1.3.45 vẽ thành vòng `conic-gradient` kèm bảng. |
| 1.3.46 | Bộ màu giao diện đổi sang các biến `--theme-night/steel/graphite/ivory/amber/brick` (nền đêm, nhấn hổ phách). Đã bị thay bằng bộ màu của 1.3.67. |
| 1.3.47 | Cuối tuần nổi hơn: nền, đầu cột và viền trên (`--weekend-tint/head/edge`, `.dayh.tg-weekend`). |
| 1.3.48 | `layoutColumns(segs, minLaneDuration, minCardDuration)`: thẻ chỉ nới sang cột bên cạnh khi cột đó trống trong suốt chiều cao vẽ của thẻ. |
| 1.3.50 | Lưới giờ: thẻ đã qua xếp vào dải hẹp mép phải (`layoutTimedCards`, `.grid-history-rail`). Đã gỡ ở 1.3.51. |
| 1.3.51 | Kéo mép trái/phải của thẻ để đổi **bề ngang**, bấm đúp để đặt lại; lưu tại máy ở `localStorage` `taskncalendar.gridCardWidths` (`.grid-width-grip`). |
| 1.3.52, 1.3.53 | Chỉnh rồi bỏ nét vạch trang trí của tay nắm bề ngang; tay nắm vẫn kéo được. |
| 1.3.54 | **Màu dự án**: dự án có `project.color` (hex 6 ký tự, `src/projectsvc.js` báo "Màu dự án không hợp lệ." khi sai). Việc của dự án đi theo màu đó (`taskProjectColor` trong `data.js`), thẻ dự án có vạch màu bên trái, chọn trong Cài đặt dự án; tạo nhanh lấy màu dự án của danh sách. |
| 1.3.55 | Sự kiện gắn dự án cũng dùng màu dự án (`projectItemColor`, `projectId`). Bỏ ô chọn màu riêng từng sự kiện/việc và các ô màu trong menu chuột phải (chỉ còn ghi chú "Lịch chỉ đọc"). Bảng Danh sách dự án thêm cột **Màu**; thanh dự án có nút màu (`projectColorMark`). |
| 1.3.56 | Chọn màu dự án chuyển thành `projectColorPicker` (nút trên thanh dự án mở thẳng phần màu: `data-project-settings="color"`); gỡ `task-color-picker` khỏi `editors.js`. 1.3.57 thêm bảng pha màu, 1.3.58 bỏ tab Phổ màu. |
| 1.3.57 (Windows + web) | Màu dự án có thêm **bảng pha màu** (`input type=color`) để chọn màu bất kỳ, trong `projectColorPicker` (`renderer/app/projects.js`). |
| 1.3.58 (Windows + web) | Màu dự án bỏ tab **Phổ màu** (ô màu có sẵn), chỉ còn **RGB** và **HEX**, giữ bảng pha màu. |
| 1.3.59 (07/12/2026) | Cài đặt dự án bỏ ô chuyển sang kiểu Trello, danh sách “Các cột” và ô “Thêm cột”. Cột quản lý ngay trên bảng; lưu cài đặt giữ nguyên các cột đang có. |
| 1.3.60 (07/12/2026) | Tab **Danh sách** của dự án thành bảng tiến độ theo ngày kiểu MS Project (`projectTableView` trong `app/project-views.js`, `taskSpan`/`daySegments` trong `project-stats.js`). Thẻ ghi thêm `project.doneAt` khi đánh dấu xong (`src/projectsvc.js`). Thiết bị chạy bản cũ sửa thẻ sẽ làm mất ngày này. |
| 1.3.61 (07/12/2026) | Bảng tiến độ bỏ hàng ô chọn lọc và nút Ngày/Tuần/Tháng (chỉ còn chia theo ngày). Lọc bằng nút **Lọc** đầu bảng; đang lọc thì hiện **Bỏ lọc**. |
| 1.3.62 (07/12/2026) | Bảng tiến độ bỏ ba nút ‹, Hôm nay, ›. Bảng vẫn tự mở ở đoạn có ngày hôm nay; xem đoạn khác bằng thanh cuộn ngang. |
| 1.3.63 (07/12/2026) | Bấm bất kỳ đâu trong ô ngày (mọi hộp thoại) là mở bảng chọn ngày (`showPicker`, `app/core.js`). |
| 1.3.64 (07/12/2026) | Mục việc trong thẻ: sửa tại chỗ, kéo đổi thứ tự, mỗi mục có `date` riêng (`project-card.js`, `cardChecklists`). Gỡ `showPicker` của 1.3.63 (mở chồng bảng hệ thống lên bảng chọn ngày của ứng dụng); bảng của ứng dụng (`preview.js`) áp thêm cho `.tl-pop`. Thiết bị bản cũ sửa thẻ sẽ làm mất ngày của mục. Lưu ý: không dùng thuộc tính `onfocusout` (Chromium không hỗ trợ). |
| 1.3.65 (07/12/2026) | Bảng tiến độ liệt kê việc con (mục trong danh sách việc của thẻ) dưới công việc, đóng mở được; mục có ngày vẽ thành mốc (`ganttSubRows`). |
| 1.3.66 (07/12/2026) | Mục việc có `start` (bắt đầu), `date` (hạn), `doneAt` (ghi khi đánh dấu); bảng tiến độ đếm ngày và vẽ thanh cho việc con. |
| 1.3.67 (07/12/2026) | Bộ màu giao diện mới người dùng chọn từ 5 bản thảo (`_luu-tru/phac-thao-mau/`): chế độ tối theo bản 1 “Biển đêm”, chế độ sáng theo bản 2 “Giấy kem”. Màu gốc `#0F2C33 #21616A #2E9CA0 #EFA00F #533946 #E6D1B4`; biến ở đầu `styles.css` (thanh tiến độ dùng `--gantt-*`). Sao lưu trước khi đổi: `_luu-tru/truoc-doi-bo-mau/`. |
| 1.3.68 (07/12/2026) | Thẻ trên lịch đậm hơn (mức B người dùng chọn): tối 70% sự kiện / 55% công việc, sáng 46% / 35% (trước 50/36 và 32/24). Biến `--calendar-fill`, `--calendar-task-fill` trong `styles.css`. |
| 1.3.95 (11/12/2026, Windows + web) | **Nhật ký tự động.** Tệp mới `renderer/app/changelog.js` (mảng `appChangelog`, mới nhất ở đầu; mục `{ date, version, kind, text }`, `kind` ∈ `feature/fix/decision/issue`, nạp trước `app-studio.js` trong `index.html`). **Claude tự thêm mục cuối mỗi lần làm việc** (chủ dự án không tự ghi); đã ghi bù 1.3.1–1.3.95 theo mục 9–14 và ngày của gói. Tab Ứng dụng: hồ sơ TasknCalendar ghép các mục này (nhãn "Tự động", chỉ đọc, có số bản) với ghi chú tay (`studioJournalOf`), lọc thêm Tính năng / Sửa lỗi. `test/changelog.test.js` kiểm dạng, thứ tự ngày và **bắt buộc có mục cho bản trong `package.json`**. 301/301 kiểm thử. Gói 105 tệp, SHA-256 `cb0f4baf8b208c2cda30061fe1c22428b08d06e9ee4f104b7d3f09675e4197a1`, 1108171 B. Web 71/71 tệp khớp; Version ID `b047076f-50ab-4b06-8e64-55aa68fe6e01`. Bản lưu `_luu-tru/truoc-phat-hanh-1.3.95/`. |
| 1.3.94 (11/12/2026, Windows + web + máy chủ) | **Tab Ứng dụng: Nhật ký và danh sách thay đổi.** Hồ sơ có trường mới `journal` (tối đa 200 mục `{ id, date, kind, text }`, `kind` ∈ `note/decision/issue/idea`, `text` ≤ 2000 ký tự); kênh `app-journal:save`, `app-journal:delete` (`src/app-profiles.js`, đã thêm vào `preload.js`, `WRITE_CHANNELS` của `core.js`, danh sách hoàn tác `undo.js`). `validProfile` kiểm `journal` nếu có (hồ sơ cũ không có vẫn hợp lệ); `app-profile:save` giữ `journal` cũ. Giao diện (`app-studio.js`, `app-studio.css`): mục **Nhật ký** (gom theo ngày, lọc theo loại kèm số đếm, Sửa/Xoá), Tổng quan hiện 3 ghi chú gần nhất; hồ sơ TasknCalendar gắn sẵn tự được lưu khi ghi chú đầu tiên (`studioSavedApp`). Ô "Thay đổi chính" của phiên bản: mỗi dòng một mục, hiện thành danh sách (`studioNotes`). **Lưu ý tương thích:** máy bản 1.3.89–1.3.93 bấm Sửa hồ sơ sẽ làm mất `journal` (hàm `profile()` cũ không giữ trường lạ); hết khi các máy lên 1.3.94. Kiểm thử 300/300 (thêm 2 bài trong `test/app-profiles.test.js`); đã thử trên web cục bộ. Gói 104 tệp, SHA-256 `e91fb816ca3343647850699c01615649cd3e58922ecbb4fb7c3917011f3fac8f`, 1104083 B. Web 70/71 tệp khớp, riêng `release-info.json` do máy chủ ghép thêm `"source":"folder"` (cả ba nền tảng 1.3.94); Version ID `8e72ac3a-9895-4ad4-adb5-da53fb2d0e13`. Bản lưu: `_luu-tru/truoc-nhat-ky-ung-dung-20261211/`, `_luu-tru/truoc-phat-hanh-1.3.94/`. |
| 1.3.99 (11/12/2026, Windows) | Sửa lỗi mọi nút Sao chép trên Windows báo không chép được: `src/permissions.js` từ chối `clipboard-sanitized-write`. Nay cho ghi chữ vào bộ nhớ tạm, vẫn không cho đọc. Đã tái hiện và xác nhận bằng Electron 45.5 chạy ẩn. |
| 1.3.98 (11/12/2026, Windows + web) | **Ứng dụng khác tự cập nhật** từ tệp `app-status.json` ở gốc thư mục mã nguồn của hồ sơ (`{updated, version, releases[], journal[], backlog[]}`; nút "Sao chép lời dặn Claude" ở Tổng quan ghi đủ dạng tệp). `src/app-status.js` (chỉ Windows) đọc mỗi 60 giây và khi mở tab (kênh `app-profile:read-status`), chỉ đọc đúng tệp đó, lưu vào trường mới `feed` của hồ sơ `appProfiles` để đồng bộ; `src/app-feed.js` làm sạch và giới hạn 60000 ký tự (dùng chung với máy chủ). Bản `updated` cũ hơn không ghi đè bản mới. Mục đọc được hiện nhãn Tự động, không sửa được. Đổi thư mục mã nguồn thì bỏ `feed`. TasknCalendar vẫn dùng `changelog.js`. Chưa thử với dự án thật và iPad thật. Máy bản cũ hơn bấm Sửa hồ sơ sẽ làm mất `feed`, máy Windows bản mới tự đọc lại. |
| 1.3.96–1.3.97 (11/12/2026, Windows + web) | Mục **Công việc** của hồ sơ TasknCalendar (tab Ứng dụng) có bảng **Việc phát triển** do Claude ghi, chỉ đọc: bốn cột Đang làm/làm dở, Đã làm chờ thử thật, Chưa làm, Đề xuất chưa duyệt (4, 2 hoặc 1 cột theo bề rộng). Dữ liệu `appBacklog`, `appBacklogDate` trong `renderer/app/changelog.js`; vẽ ở `app-studio.js` `studioBacklog`; kiểu trong `app-studio.css`. Đã xem ảnh dựng trong Chrome ẩn, chưa xem trong cửa sổ app thật. |
| 1.3.84–1.3.93 | Phát hành ngày 11/12/2026 (18:57–20:04) bởi phiên/công cụ khác. Các dòng dưới ghi ngày 11/12 theo việc so từng cặp gói liền nhau trong `updates/` và đọc phần mã đổi; **chưa kiểm hành vi trên giao diện**. Gói 1.3.93 trùng mã nguồn (104 tệp), chữ ký hợp lệ, 298/298 kiểm thử đạt, web trên Cloudflare khớp `web-dist/` (so `sw.js`, `backend.js`). |
| 1.3.93 | **Kho tri thức dùng thư mục OneDrive chung giữa các máy.** Mới `src/knowledge-folders.js` (`knowledgeFolder`, `validKnowledgeFolder`, `oneDriveShelf`: chỉ các ngăn `standards[/vn\|eu\|us\|other]`, `templates`, `experience`). Thư mục nhập dạng `OneDrive\...` được lưu thành bộ sưu tập đồng bộ mới **`knowledgeFolders`** (`records.js`, `data.js`, `backup.js`, `cloud-sync.js` với cờ `knowledgeFoldersSync`, `local-sync.js` trường mở rộng). `knowledge/service.js` + `library.js` dò đường dẫn OneDrive trên từng máy (`createOneDriveResolver` trong `profile-folder.js`) rồi quét; giao diện có nút thêm thư mục OneDrive, thư mục hiện hậu tố "· OneDrive". |
| 1.3.92 | Hồ sơ ứng dụng nhận đường dẫn mã nguồn dạng `OneDrive\...` (`src/onedrive-path.js` `oneDriveParts`, lưu ở trường `oneDriveSource`), mở được trên máy nào có OneDrive. Kênh mới `app-profile:open-folder` (`src/profile-folder.js` `createProfileFolderOpener`, chỉ mở thư mục nằm trong OneDrive hoặc thư mục người dùng). |
| 1.3.91 | Theo dõi phiên bản Windows: `src/release-manifest.js` (`manifestFields`, `signedText`) kiểm `update.json` đã ký; `desktop-release.js` thêm `watchWindowsRelease` chạy trên Windows, gửi phiên bản lên Cloudflare (`server/windows-release.mjs`, đường `/api/windows-release`, cần đăng nhập). Bảng phiên bản tự làm mới mỗi phút và khi quay lại cửa sổ; nguồn hiện "Thư mục cập nhật Windows", "Đồng bộ từ thư mục Windows" hoặc "Bản ghi Windows trên Cloudflare". |
| 1.3.90 | Kênh `app-release:status` (`src/desktop-release.js` `releaseStatus`) đọc `update.json` của thư mục cập nhật (hoặc `updates/` khi chạy từ mã nguồn) và kiểm chữ ký. Tab Ứng dụng có sẵn hồ sơ **TasknCalendar** (id `taskncalendar`) và khung "Phiên bản theo nền tảng" Windows/Web/iPad (`renderer/app/release-feed.js`, lưu `localStorage` `taskncalendar.release-status`). |
| 1.3.89 | **Tab Ứng dụng** (nút `#modeApps`, `S.mode = 'apps'`): quản lý hồ sơ ứng dụng đang phát triển, gồm trạng thái, liên kết (kho mã, bản chạy, bản cài, bàn giao, quản trị), phiên bản và công việc. Mới `src/app-profiles.js`, `renderer/app/app-studio.js`, `renderer/app-studio.css`; kênh `app-profile:*`, `app-release:*`. Bộ sưu tập đồng bộ mới **`appProfiles`** (`records.js`, `data.js`, `undo.js`, `backup.js`, `cloud-sync.js` cờ `appProfilesSync` — lần đầu đồng bộ lại từ `since: 0`, `local-sync.js` ghi trong trường `appProfiles` riêng để bản cũ vẫn đọc `records`). Sao lưu/khôi phục đếm thêm hồ sơ ứng dụng. |
| 1.3.88 | Kéo việc/sự kiện **vào Việc chưa ấn định**: kéo thẻ trên lưới giờ hoặc chip ở chế độ Tháng sang mục "Việc chưa ấn định" ở thanh bên; khi thanh bên bị ẩn có ô thả nổi "Thả vào Việc chưa ấn định" ở góc dưới (`pendingDropZone`, `layout.js`). Ngược lại, kéo việc chưa ấn định từ thanh bên lên lịch để đặt ngày (`schedulePendingTask`, `startPendingCalendarDrag`). |
| 1.3.87 | Menu chuột phải và xem trước có **"Chuyển thành việc chưa ấn định"**: công việc mở bị bỏ ngày/giờ (`item:convert` với `unscheduled`); sự kiện cục bộ được đổi thành công việc không ngày (`eventsvc.convertLocal`, `projectsvc.taskProject(..., { unscheduled })`). Sau khi chuyển, mở mục Việc chưa ấn định và báo. |
| 1.3.84–1.3.86 | Chỉ đổi số phiên bản trong `package.json` (gói giống hệt 1.3.83 ngoài số bản). Có thể dùng để thử cơ chế tự khởi động lại. |
| 1.3.83 (11/12/2026, Windows + web) | Cala nhắc việc con quá hạn đang mở. Việc con có hạn chót dùng mốc kết thúc của buổi cuối trong ngày hạn, hoặc hết ngày hạn nếu không có buổi cùng ngày. Mục chỉ có lịch dùng mốc kết thúc của buổi cuối. Mỗi mục tính một lần dù có nhiều buổi. Danh sách nhắc hiển thị tên việc con, việc cha và dự án; bấm mở đúng mục trong checklist. |
| 1.3.82 (chỉ Windows) | **Tìm kiếm Kho tri thức thông minh hơn** (`src/knowledge/search.js`, nối trong `library.js`): (1) xếp hạng BM25 theo trang, từ hiếm nặng hơn, mỗi tệp giữ 5 trang điểm cao nhất; (2) thưởng khi các từ nằm gần nhau (≤80 ký tự +35, ≤250 +18) và khi cả cụm gõ nằm nguyên trên trang; (3) từ đồng nghĩa ngành (BTCT, MPa = N/mm2, TCVN, EC2…) và nhóm riêng của người dùng ở `knowledge\synonyms.json` (`[["btct","bê tông cốt thép"],…]`), số kèm đơn vị (20MPa = 20 N/mm2), điều/bảng/hình/phụ lục (`dieu 10.2`), mã tiêu chuẩn (2737, `99:2020`) đưa đúng tiêu chuẩn lên đầu, sửa lỗi gõ một ký tự cho từ dài không có trong kho; (4) **chỉ mục từ** `knowledge\terms\<hash>.txt` (dòng đầu số trang, số từ, số ký tự; dòng sau các từ khác nhau) ghép trong bộ nhớ để lọc tệp trước khi đọc, bỏ các từ có mặt ở hơn nửa số tệp; dựng ở nền khi mở kho (`warmup`) và sau mỗi lần quét, tệp chưa vào chỉ mục vẫn luôn được đọc. Đo trên 600 tệp giả: tìm 1,7 giây xuống còn 5–13 ms. Chưa thử trên kho thật của chủ dự án (không đọc tài liệu khi chưa được yêu cầu); lần đầu mở kho cần dựng tệp từ cho các tài liệu đã quét trước đây, chạy ngầm. Từ khoá rất phổ biến trên nhiều tệp vẫn chậm hơn (khoảng 1,5 giây ở bộ thử). |
| 1.3.81 (chỉ Windows hiện giao diện) | **Hỏi Cala**: tab thứ hai trong hộp thoại Cala. Máy khách (`buildAskContext` trong `renderer/app/ai-draft.js`) gom tiêu đề, ngày giờ, trạng thái của sự kiện (3 ngày trước đến 30 ngày sau, tối đa 200), việc (chưa xong và xong trong 7 ngày, tối đa 200), tóm tắt dự án; **không gửi ghi chú, mô tả, địa điểm, thư hay tệp**. Kênh `ai:ask` → `POST /api/ai/ask` (`server/ai-ask.mjs`, `gpt-4.1-mini`, trả `{answer, refs}`, `refs` chỉ giữ mã có trong dữ liệu gửi; giới hạn 80 câu/ngày, bảng `ai_ask_usage`). Cala chỉ trả lời, không sửa gì; mỗi mục nhắc tới có chip bấm mở đúng thẻ. Web/iPad chưa hiện tab (`askSupported()`); chưa gửi trích Kho tri thức (chủ dự án chọn mức lịch + việc + dự án, 10/12/2026). Chưa thử với OpenAI thật (tài khoản từng báo 429). |
| 1.3.80 | Kéo thả và đổi kích thước trên cảm ứng: tay cầm đổi giờ kết thúc to hơn (22px) và kéo được ngay không cần giữ; tay cầm đổi bề ngang rộng hơn; giữ thẻ 0,32 giây thì thẻ nổi lên và rung nhẹ (nếu thiết bị hỗ trợ) rồi mới kéo; vuốt dọc nhanh qua thẻ vẫn chỉ cuộn. |
| 1.3.79 | Vuốt ngang trên màn hình cảm ứng cho cả Tuần, Ngày, Tháng và Năm (trước chỉ có 7 ngày). Tuần/Ngày nạp thêm một trang mỗi bên, lật cả trang khi vuốt đủ xa hoặc hất nhanh, không đủ thì trượt về chỗ cũ. Tháng/Năm trượt theo ngón tay rồi lật. |
| 1.3.78 (10/12/2026, Windows + web) | Vuốt ngang trên lưới giờ mượt hơn (iPad, chuột): lớp đồ hoạ được báo trước khi chạm; nhấc tay thì trượt nốt tới đúng cột (theo đà nếu hất nhanh, `PAN_FLING_MS`) rồi mới dựng lại lưới, không còn nhảy giật; vuốt chưa đủ thì trượt về chỗ cũ; có việc khác dựng lại lưới giữa chừng thì bỏ cú trượt. Tôn trọng `prefers-reduced-motion`. Thử bằng Chrome ẩn giả lập iPad (vuốt dài, hất nhanh, vuốt ngắn, dọc, ngược, chéo, bị dựng lại giữa chừng, chuột); chưa thử trên iPad thật. Sao lưu: `_luu-tru/truoc-muot-vuot-ngang/`. |
| 1.3.77 (09/12/2026, Windows + web) | Một mục checklist có tối đa 40 `sessions` có mã riêng. Sau khi thêm hoặc chỉnh buổi đầu qua giao diện mới, giờ cũ (nếu có) trở thành một buổi và các mốc kế hoạch của mục giữ lại. Mỗi buổi có thẻ riêng trên lịch, cùng trạng thái của một mục. `project:checklist-session` thêm/sửa/gỡ buổi; `project:checklist-schedule` dời buổi, kéo mép hoặc sao chép với `copy: true`. Ctrl + kéo tạo mục chưa xong mới, mang một khung vừa kéo. Mỗi thiết bị cần bản 1.3.77 trở lên khi sửa thẻ đã có nhiều buổi; bộ chuẩn hóa của bản cũ bỏ trường `sessions`. Chưa thử trực tiếp trên iPad. |
| 1.3.76 (09/12/2026, Windows + web) | Thẻ việc con hiển thị ba dòng theo thứ tự mã/tên dự án, tên việc cha, tên việc con. Lưới giờ dành ít nhất 44 px cho thẻ con và tính phần đó khi chia cột. Hàng Cả ngày nới riêng các hàng có việc con. Đã thử kéo mép và thẻ 15 phút sát cuối ngày bằng Chrome; chưa thử trực tiếp trên iPad. |
| 1.3.75 (09/12/2026, Windows + web) | Việc con hiện mã và tên dự án từ tên dự án đang lưu, cùng tên việc cha. Với thẻ Cả ngày trong Tuần/7 ngày, mép trái đổi ngày bắt đầu, mép phải đổi hạn chót. Chỉ hiện vùng kéo ở đầu mốc đang nằm trong khung nhìn. Dùng kênh `project:checklist-schedule` với trường `dateEdge`, giữ lịch cha và tiến độ. Với thẻ có giờ, hai mép chỉ chỉnh bề ngang được lưu theo thiết bị; bấm đúp mép để đặt lại. Đã kiểm thử Chrome bằng chuột, chưa thử cảm ứng trực tiếp trên iPad. |
| 1.3.74 (09/12/2026, Windows + web) | Thẻ cha Cả ngày trải từ ngày bắt đầu đến hạn chót, gồm cả hai đầu, hiện số ngày. Lịch Ngày/Tuần/7 ngày hỗ trợ kéo việc con đổi ngày và giờ, kéo mép dưới để đổi giờ kết thúc, thả lên hàng Cả ngày để gỡ giờ. Tháng dời ngày và giữ giờ có sẵn. Kênh `project:checklist-schedule` ghi vào checklist hiện tại theo mã mục, kiểm tra lịch cũ trước khi ghi và có hoàn tác. Dời việc con giữ thời gian riêng của việc cha. Đã thử thao tác chuột trên Chrome, chưa thử trên iPad thật. |
| 1.3.73 (09/12/2026, Windows + web) | Việc con dùng dữ liệu checklist trên thẻ dự án. Mỗi mục có mã ổn định sau khi lưu, hỗ trợ giờ bắt đầu và giờ kết thúc. Lịch hiển thị việc con có ngày, nhận diện tên việc cha, dùng màu dự án và hỗ trợ đánh dấu trực tiếp. Kênh `project:checklist-done` cập nhật một việc con và suy ra trạng thái cha trong cùng lần ghi, dùng chung Windows/web và có hoàn tác. Thẻ cha có giờ giữ vị trí riêng. Để hiện thẻ cha ở hàng Cả ngày, bật trong mục Ngày của thẻ. Việc con không có ngày vẫn tính tiến độ. Đã thử Chrome bằng dữ liệu mẫu, chưa thử trực tiếp trên iPad hoặc hai thiết bị cùng chỉnh một thẻ. |
| 1.3.72 (09/12/2026) | **Gỡ toàn bộ cách vẽ việc con của 1.3.71** (quay mã lịch về như 1.3.70; bản lưu `_luu-tru/truoc-quay-lai-1.3.70-1796815364720/`): bỏ `datedItems`/`subtaskRange`, `tasks(..., { family })`, dải `.calendar-family`/`.calendar-subtask` và phần rê chuột/Enter cho `data-sub-task`. Việc con trên lịch được làm lại theo cách khác từ 1.3.73 (mã mục ổn định, kéo đổi ngày, tick trực tiếp). Mô tả 1.3.71 bên dưới chỉ còn giá trị lịch sử. Ghi ngày 11/12 theo so gói. |
| 1.3.71 (09/12/2026, Windows + web) | **Việc con có ngày hiện trên lịch** (dạng Ngày, Tuần, 7 ngày). Việc con là mục trong checklist của thẻ (`project.checklists[].items[]`, có `start`/`date`). `project-stats.js` thêm `datedItems(task)` và `subtaskRange(task)` (mục chỉ một mốc → khoảng một ngày; khoảng ngược được đảo; mục không ngày bỏ qua). `data.js`: `tasks(from, to, { family: true })` giữ thẻ có khoảng việc con chạm vào khoảng đang xem và gắn `_family`. `time-grid.js`: thẻ có `_family` không vẽ ở lưới giờ hay theo hạn riêng nữa, mà vẽ **dải cha** (`.calendar-family`, kèm `x/y` tiến độ) trải hết khoảng các việc con và từng **mốc con** (`.calendar-subtask`, nhãn "Tên cha › việc con") ở hàng cả ngày, cùng màu dự án. Các mục này mang `data-sub-task="<khoá thẻ cha>"`: bấm hoặc Enter mở xem trước thẻ cha (`navigation.js`, `search-keys.js`), rê chuột làm sáng cả nhóm, **không kéo thả được** để khỏi đổi ngày cha. Chế độ nhiều lịch cạnh nhau (`spread`) giữ cách vẽ cũ. Chỉ hiển thị từ dữ liệu có sẵn, không đổi cấu trúc dữ liệu hay đồng bộ. **Chưa làm:** Tháng/Năm/Lịch biểu vẫn hiện cha theo hạn như cũ; tick xong việc con ngay trên lịch và `id` cho từng việc con (mục chưa có `id`, `listIndex`/`index` chỉ đúng lúc tính). Chưa thử sửa đồng thời Windows + iPad. Đã thử trên web với dữ liệu mẫu. Gói 1.3.71: 94 tệp, SHA-256 `de0449df6484984c780871003a1a5757979a13aea3da1abedfd60d7327cc3e4f`, 1060545 B; 272/272 kiểm thử; web 67/67 khớp (Version ID `1913072d-762a-484a-801b-7e920520a473`). Bản lưu: `_luu-tru/truoc-phat-hanh-1.3.71/`, `_luu-tru/truoc-viec-con-tren-lich-20261209/`. Gói 1.3.70 để quay lui ở `truoc-phat-hanh-1.3.71/updates/`. |
| 1.3.70 (09/12/2026, Windows + web) | Màn hình lịch **ẩn thanh cuộn nhưng vẫn cuộn được**: cuối `renderer/styles.css` thêm `scrollbar-width:none; scrollbar-gutter:auto` và `::-webkit-scrollbar{display:none}` cho `#sidebar`, `#appRailList`, `.tg-body`, `#main .scroll` (lưới giờ, lịch biểu/năm/kết quả tìm, cột trái, cột ứng dụng). `--sb` trong `time-grid.js` tự về 0 nên đầu cột không chừa chỗ. Áp dụng cả web. Gói 1.3.70: 94 tệp, chỉ `package.json` và `styles.css` đổi so với 1.3.69; SHA-256 `b05c1bb190e1dda933c6967641db9dc7782c6d783bdd2e984bc5014937d29af0`, 1058706 B. Web: 67/67 tệp khớp sau deploy (Version ID `f2c606bf-1ccc-40af-bbf1-13d06b59e9b7`). Chưa thử lịch biểu/năm/tìm kiếm trên giao diện, chưa thử iPad. Bản lưu: `_luu-tru/truoc-phat-hanh-1.3.70/`, `_luu-tru/truoc-an-thanh-cuon-20261209-1551/`. Các tệp trong `updates/` còn `update-1.3.70.zip` (gói 1.3.68, 1.3.69 nằm trong bản lưu). |
| 1.3.69 (08/12/2026, Windows + web) | Sửa thẻ trên lưới giờ che tiêu đề thẻ khác (bản lưu: `_luu-tru/truoc-sua-the-che-tieu-de-1796700666304/`). `time-grid.js` bỏ hẳn kiểu `sharedEnd` (thẻ thứ hai cùng giờ kết thúc dùng phần dưới cột): mọi thẻ trùng giờ chia cột đều, `left:calc(offset% + 1px); width:calc(width% - 3px)`. `styles.css`: thẻ đã mở rộng (`.ev-expanded`) có `z-index` cao hơn một nấc so với `--stack-front` để vẫn thấy khi rà chuột qua thẻ phía sau. Ghi theo việc so với gói 1.3.68; chưa kiểm hành vi trên giao diện. |

### 14.1 Linh vật

- `renderer/app/mascot-shapes.js`: danh sách mẫu, ô chọn, lưu `settings.mascotShape`. Máy chủ chỉ nhận mã khớp `/^[a-z]{0,20}$/`; mã rỗng là mẫu Tròn mặc định.
- Đồng bộ: `src/cloud-sync.js` và `server/worker.mjs` (bảng D1 `shared_mascot`, trường `mascot` trong yêu cầu và trả lời đồng bộ). Thiết bị chỉ gửi sau lần trả lời đầu tiên. Đây là ngoại lệ cho câu "không đồng bộ cài đặt".
- Kiểm thử: `test/mascot-sync.test.js` (gồm việc máy chủ nhận mọi mẫu trong ô chọn).

### 14.2 Tự tải lại trên web

`web/auto-update.js`: khi service worker mới đang chờ và người dùng rảnh 20 giây, chưa thao tác, hoặc trang đang ẩn thì tải lại; kiểm khi quay lại ứng dụng và mỗi 30 phút. `web/sw.js` nhận tin `skip-waiting`. Kiểm thử: `test/web-update.test.js`. Câu ở mục 2.3 về việc phải đóng hẳn tab/PWA không còn đúng với bản này trở đi.

### 14.3 Cala nhắc việc quá hạn

- `renderer/app/mascot-overdue.js`: tính việc quá hạn (hết thời lượng, hoặc hết ngày nếu không ghi giờ; bỏ việc đã xong, đã lưu trữ, lịch ẩn), chấm đỏ có số, danh sách, nhảy tới ngày của việc, tuỳ chọn "Cala nhắc việc quá hạn" (lưu tại thiết bị, `taskncalendar.assistantOverdue`).
- `renderer/app/ai-draft.js` (`runToOverdue`): Cala chỉ chạy tới thẻ **đang nhìn thấy**, quá hạn lâu nhất trước; mỗi thẻ cách ít nhất 1 giờ, hai lần ghé cách nhau ít nhất 2 phút; không chạy khi đang kéo thả, mở hộp thoại hay ô tạo nhanh, hoặc đã tắt hoạt ảnh.
- Máy tắt hiệu ứng hoạt hình của Windows: thẻ không rung, chỉ có viền đỏ đậm.
- Ở chế độ số ngày tuỳ chọn, ngày hôm trước nằm trong vùng đệm ngoài khung nên Cala không chạy tới; chấm số vẫn đếm.
- Kiểm thử: `test/overdue.test.js`; đã chạy thử trên Electron thật với hồ sơ riêng.

### 14.4 Hoàn tác (Ctrl+Z)

- `src/undo.js` bọc các lệnh ghi trong `createHandlers` (dùng chung Windows và web), ghi khác biệt từng mục của `data.local`; kênh `history:undo`. Giao diện: `undoLast` trong `actions.js`, phím trong `search-keys.js`.
- Tối đa 50 bước, chỉ trong bộ nhớ, không có làm lại (redo). Không áp dụng cho Google/Outlook (đặt mốc chặn) và Cài đặt. Mục đã đổi tiếp từ nơi khác thì không ghi đè. Trong ô nhập chữ, Ctrl+Z vẫn là hoàn tác chữ.
- Thêm lệnh ghi dữ liệu mới thì thêm tên kênh vào `CHANNELS` trong `src/undo.js`.
- Kiểm thử: `test/undo.test.js`; đã chạy ẩn trên Electron với hồ sơ riêng.

### 14.5 Windows tự khởi động lại khi có bản mới

- `src/auto-restart.js` thay hộp hỏi "Khởi động lại ngay / Để sau" bằng cách chặn `dialog.showMessageBox` (hộp hỏi nằm trong `app.asar`, gói cập nhật không đổi được). **Đổi tiêu đề hay nhãn nút của hộp đó trong `update.js`, `local-source.js` thì phải sửa theo.**
- Điều kiện: `renderer/app/auto-restart.js` (`restartState`) báo không làm dở; cửa sổ đang mở thì ngừng tay 20 giây. Thêm kiểu hộp hay chế độ nhập mới thì bổ sung vào đó.
- Từ 1.3.22: chỉ coi là đang gõ khi ô nhập **có chữ** (trừ ô tìm của kho); `saveView`/`restoreView` giữ lại màn hình và từ đang tìm. Thêm ô nhập hay chế độ mới thì kiểm tra nó không chặn việc khởi động lại mãi.
- Trạng thái cửa sổ và phiên bản đích ghi ở `auto-restart.json` trong thư mục dữ liệu; mỗi phiên bản chỉ tự khởi động lại một lần.
- Chạy từ mã nguồn: chỉ tự khởi động lại khi số phiên bản tăng.
- Máy đang chạy 1.3.12 trở về trước còn hỏi một lần cuối khi nhận 1.3.13.
- Kiểm thử: `test/auto-restart.test.js`; đã chạy ẩn trên Electron ở chế độ mã nguồn (đợi khi có hộp mở, đợi ngừng tay, chạy bản mới, giữ ẩn).

### 14.6 Cột ứng dụng trên màn hình lịch (chỉ Windows)

- `#appRail` trong `index.html`; vẽ bằng `drawAppRail` (`launcher.js`), cùng dữ liệu với *Mở nhanh*; thu gọn nhớ tại máy (`localStorage` `taskncalendar.appRail`).
- Chủ dự án yêu cầu (05/12/2026) bố cục này **chỉ cho Windows**: mọi quy tắc nằm dưới `html:not(.web)` trong `styles.css`, `drawAppRail` bỏ qua khi có lớp `web`. Deploy web sau này vẫn mang mã nhưng không hiện.
- Đã chạy ẩn trên Electron với hồ sơ riêng, gồm cả việc giả lớp `web` để xem bố cục cũ còn nguyên. Chưa thử mở liên kết web thật từ cột.

### 14.7 Kho tri thức, đợt 1 (chỉ Windows)

- Mã: `src/knowledge/` (`extract.js` đọc tệp, `library.js` ngăn, chỉ mục và tìm, `worker.js` chạy ở luồng riêng, `service.js` các kênh `kb:*`), giao diện `renderer/app/knowledge.js`. Đọc PDF bằng pdf.js 6.5.438 chép vào `src/vendor/pdfjs/` (Apache-2.0).
- Bốn ngăn: Tiêu chuẩn, Dự án, Bảng tính mẫu, Kinh nghiệm; thư mục `99_LuuTru` bị bỏ qua. *Tạo bộ ngăn mẫu* tạo các thư mục này trong thư mục người dùng chọn.
- Ngách của ngăn Tiêu chuẩn (`SHELVES[0].niches`): xếp theo tên thư mục con cấp một (`VietNam`, `ChauAu`, `My`, `NuocKhac`; không phân biệt dấu, khoảng trắng) hoặc thư mục chỉ riêng vào ngách; tệp ngoài các ngách vẫn thuộc ngăn Tiêu chuẩn.
- Chỉ mục ở `%APPDATA%\CS Lich Cong Viec\knowledge\`, không đồng bộ, không nằm trong bản sao lưu. Tệp gốc chỉ được đọc.
- **Chỉ quét khi bấm nút Quét của ngăn đang chọn** (từ 1.3.27). Chủ dự án đang sắp xếp lại kho tài liệu và sẽ tự chỉ thư mục; không quét hay đọc tài liệu thật khi chưa được yêu cầu.
- Giới hạn: bản scan chỉ được liệt kê chờ nhận dạng (chưa có OCR); `.doc`, `.xls`, `.ppt` chưa đọc; xem đoạn trích là chữ trích ra, không phải ảnh trang; *Mở tệp* không nhảy tới trang. Nhận biết tệp OneDrive "chỉ trên mạng" dựa vào `blocks === 0`, **chưa kiểm trên OneDrive thật**.
- Đợt sau đã bàn: xem trang gốc, ghi chú, ghim vào dự án (nhận tệp theo nội dung để không mất khi dời chỗ); OCR bằng Tesseract thử trên 3–5 bản scan do chủ dự án chọn (tải phải hỏi trước).
- Kiểm thử: `test/knowledge.test.js` với tài liệu giả (`test/knowledge-files.js`); đã chạy ẩn trên Electron với hồ sơ riêng.
