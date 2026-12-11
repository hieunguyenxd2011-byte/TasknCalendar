# CS Lịch & Công việc (app Windows, Electron)

Lịch Ngày/Tuần/Tháng/Lịch biểu + quản lý công việc, kết nối **Google (Gmail, Calendar, Tasks)** và **Outlook / Microsoft 365 (Calendar, To Do)**.

## Cài đặt
Chạy `dist\CS Lich Cong Viec Setup <phiên bản>.exe`, hoặc bản chạy thẳng `dist\CS Lich Cong Viec <phiên bản>.exe`.
(Windows SmartScreen có thể cảnh báo vì app chưa ký số → "More info" → "Run anyway".)

## Tạo bộ cài .exe (Setup) trên Windows
Cần Node.js 22.12+. Chạy `build-installer.bat` → file nằm trong thư mục `dist\`. Dùng Electron 45 và electron-builder 26.
Nếu build báo tệp đang bị khoá, tạm dừng đồng bộ OneDrive hoặc build trên bản sao mã nguồn ngoài OneDrive.

## Kết nối tài khoản (làm 1 lần)
Mở ⚙ Cài đặt – có hướng dẫn từng bước ngay trong hộp thoại.
- Google: tạo OAuth client loại *Desktop app* (bật Calendar API + Tasks API), dán Client ID + secret.
- Microsoft: đăng ký app trên Azure, redirect `http://localhost` (Mobile and desktop), dán Application (client) ID.
Đăng nhập diễn ra trong trình duyệt hệ thống (OAuth2 + PKCE); mật khẩu không đi qua app. Token lưu mã hoá bằng DPAPI Windows.

## Cala đọc thư Outlook (chỉ bản Windows)
**Cách không cần Azure:** mở **Outlook bản cổ điển** (Outlook mới không dùng được) đã đăng nhập hộp thư → ⚙ Cài đặt → Kết nối tài khoản → **Đọc qua Outlook trên máy này** → chọn hộp thư. Outlook phải đang mở thì app mới đọc được. Mặc định chỉ đọc Inbox; bấm **Chọn thư mục đọc thêm** để đọc cả thư mục con của Inbox (gồm các cấp dưới). Thư mời chuẩn theo cách này được chép sang lịch "Từ email" (lịch lặp chỉ chép lần đầu).

Cala chỉ giữ và báo thư về lịch họp; đọc và báo thư thường để Outlook làm.

Tick **Khi mở ứng dụng, tự chạy ẩn Outlook cổ điển** để không phải mở tay (chỉ mở một lần lúc app khởi động). Xem cửa sổ bằng nút **Hiện cửa sổ Outlook cổ điển**: trên máy đã chuyển sang Outlook mới, lối tắt trong menu Start có thể mở Outlook mới. Thoát TasknCalendar không đóng Outlook.

**Cách đăng nhập Microsoft (cần Client ID):**
1. Trong đăng ký app Microsoft ở trên, thêm quyền Delegated `Mail.Read`. Hộp thư cá nhân cần loại tài khoản có "personal Microsoft accounts".
2. ⚙ Cài đặt → Kết nối tài khoản → **Cala đọc thư Outlook** → Kết nối hộp thư Outlook, đăng nhập trong trình duyệt.
3. Cứ 3 phút app đọc Hộp thư đến (chỉ đọc; lần đầu lấy 3 ngày gần nhất). Thư về lịch họp xem trong cửa sổ Cala → **✉ Thư Outlook**.

Lời mời viết trong thư được phân tích ngay trên máy; chỉ tạo lịch (lịch "Từ email") khi có đúng một ngày và một giờ rõ ràng, trong tương lai. Thư huỷ/hoãn, biên bản, thư quảng bá hoặc thông tin chưa rõ chỉ được báo. Thư mời chuẩn Outlook/Teams đã nằm trên lịch Outlook nên không chép thêm. Nhận diện bằng quy tắc nên vẫn có thể sót hoặc nhầm. Nội dung thư không đồng bộ sang thiết bị khác; lịch tạo từ thư (gồm đoạn trích đầu thư trong mô tả) thì đồng bộ như lịch cục bộ.

## Trợ lý Cala
- **Hình linh vật:** mở cửa sổ Cala → **Hình dạng linh vật**. Hình đã chọn được đồng bộ giữa các thiết bị đã ghép.
- **Việc quá hạn:** chấm đỏ trên linh vật là số việc quá hạn (kể cả việc ngoài khung đang xem); bấm vào chấm để xem danh sách và nhảy tới việc. Lúc rảnh, Cala chạy tới đứng cạnh thẻ quá hạn đang nhìn thấy. Tắt bằng ô **Cala nhắc việc quá hạn** trong cửa sổ Cala.

## Màu dự án, bề ngang thẻ, thống kê công việc (từ 1.3.44–1.3.56)
- **Màu dự án**: đặt trong cài đặt dự án hoặc nút màu trên thanh dự án (chọn bảng màu, bảng pha màu, RGB hoặc HEX). Việc và sự kiện thuộc dự án đó dùng chung màu; thẻ trong bảng có vạch màu bên trái, danh sách dự án có cột **Màu**. Từ 1.3.55 không còn chọn màu riêng từng sự kiện hay việc; chọn **Mặc định** ở dự án để quay về màu lịch.
- **Bề ngang thẻ trên lưới giờ**: kéo mép trái hoặc phải của thẻ để đổi bề ngang, bấm đúp để đặt lại. Lưu tại máy đang dùng.
- **Thống kê công việc** ở màn hình Công việc: số việc đã hoàn thành, chưa đến hạn, quá hạn, chưa ấn định, dạng vòng.
- Tạo nhanh sự kiện có ô **Cả ngày** và **Ngày kết thúc** cho sự kiện nhiều ngày.

## Phím tắt
**Ctrl+Z = hoàn tác** thao tác trước (thêm, sửa, xoá, kéo dời trên lịch, công việc và dự án cục bộ; tối đa 50 bước, mất khi đóng ứng dụng; chưa áp dụng cho Google/Outlook và Cài đặt) · D/W/M/A = Ngày/Tuần/Tháng/Lịch biểu · T = Hôm nay · ←/→ = trước/sau · N = sự kiện mới · Ctrl+K = tìm · F5 = đồng bộ
Kéo trên ô trống để tạo sự kiện, kéo sự kiện để dời, kéo mép dưới để đổi độ dài.

## Khay hệ thống, lịch âm, sắp xếp dữ liệu
- Đóng cửa sổ thì ứng dụng ẩn xuống khay hệ thống và tiếp tục đồng bộ, nhắc việc. Bấm chuột phải vào biểu tượng → **Thoát** để đóng hẳn. Tắt được ở Cài đặt → Thông báo.
- Ngày âm lịch (UTC+7) hiển thị ở chế độ Tuần, Ngày, Tháng, Lịch biểu và khi rê chuột lên lịch nhỏ. Tắt được ở Cài đặt → Tùy chọn xem.
- Chế độ Tháng: kéo sự kiện hoặc công việc sang ngày khác; giữ Ctrl để sao chép.
- Xoá lịch cục bộ (Cài đặt → chọn lịch → 🗑), danh sách công việc (chế độ Công việc → ✎), dự án (⚙ của dự án) và cột (✎ ở đầu cột). Lịch và danh sách mặc định không xoá được. Trước khi xoá, dữ liệu được lưu ở `local-before-delete-<mã>.json`; nhập lại bằng **Gộp** để lấy lại mục đã xoá.

## Quản lý dự án
Giao diện theo kiểu Trello: mỗi dự án là một **bảng**, mỗi cột là một **danh sách**.

- Cột trái là **danh sách dự án** (kèm số thẻ chưa xong, nút ＋, mục Lưu trữ). Muốn đưa một việc ở mục Công việc vào dự án: sửa việc đó, đổi ô **Danh sách**.
- Trên màn hình hẹp (bản web), danh sách dự án mở bằng nút biểu tượng công trình ở đầu bảng.
- **Cây dự án ba cấp** (loại › nhóm con › dự án): đặt bằng nút **Phân loại** ở đầu bảng hoặc hai ô **Phân loại**, **Nhóm con** trong cài đặt dự án (mỗi tên tối đa 40 ký tự). Khi đã có dự án được phân loại, cột trái hiện dạng dạng cây; bấm tên nhóm để đóng mở (chỉ lưu trên máy đang dùng). Dự án chưa có nhóm con nằm ngay dưới loại. Đổi hoặc bỏ loại thì nhóm con cũ bị bỏ. Trang **Tất cả dự án** lọc theo loại. Ứng dụng không có loại gợi ý sẵn: bạn **tự khai báo** phân loại và nhóm con bằng nút khai báo (biểu tượng thanh chỉnh) đầu cột Dự án (thêm, đổi tên, xoá; xoá không làm mất dự án hay thẻ). Nhóm con **dùng chung**: tên đã khai báo ở loại này chọn lại được ở loại khác (tên gõ trực tiếp mà chưa khai báo thì mất khỏi gợi ý khi không còn dự án nào dùng); khi đổi tên có thể chọn đổi ở mọi loại. Nút ✎ cạnh mỗi nhóm đổi tên cho mọi dự án bên trong (đặt trùng tên thư mục khác thì gộp lại). Tên dự án đổi bằng cách bấm vào tên ở đầu bảng.
- **Đầu bảng**: lọc theo thành viên (bấm ảnh) hoặc bộ lọc, thẻ lưu trữ, cài đặt. Hình nền dùng chung cho cả ứng dụng, đổi ở ⚙ Cài đặt → Hình nền.
- **Cuộn bảng**: giữ chuột ở vùng trống rồi kéo sang ngang.
- **Cột ứng dụng (chỉ Windows)**: màn hình lịch có cột bên phải gồm các liên kết web và ứng dụng máy tính trong *Mở nhanh*; thêm, gỡ, sắp thứ tự bằng nút *Thêm, sắp xếp*. Bấm › để thu gọn. Cửa sổ hẹp hơn 1000 px thì ẩn. Cột trái trên Windows rộng 232 px; bản web giữ bố cục cũ.
- Từ 1.3.16, Windows không còn nút *Ứng dụng mở nhanh* (biểu tượng lưới) trên thanh trên: mở ứng dụng từ cột ở màn hình lịch. Bản web vẫn có nút này.
- **Danh sách**: bấm tên để đổi, kéo phần đầu để đổi chỗ, thu gọn, menu ⋯ (màu, chuyển trái/phải, xoá). Thu gọn chỉ lưu trên máy đang dùng.
- **Thẻ**: thành viên, nhãn, ngày bắt đầu và hết hạn, mô tả, **nhiều danh sách việc** (mỗi danh sách có tên, thanh tiến độ, nút Xoá và “Thêm một mục”; thêm bằng nút ☑ Việc cần làm trong thẻ. Bấm vào chữ để sửa tại chỗ: Enter lưu, Esc bỏ. Kéo dòng lên xuống hoặc sang danh sách khác để đổi chỗ; trên cảm ứng kéo bằng tay nắm ⠿. Mỗi mục đặt được **Bắt đầu** và **Hạn** (rê chuột vào dòng để hiện), mục quá hạn tô đỏ, nút Gỡ ngày trong bảng chọn), bìa (màu hoặc ảnh), liên kết đính kèm, **tên tệp hoặc đường dẫn đính kèm** (nút 📎 Đính kèm: gõ hoặc dán, hay **Chọn tệp…**, **Chọn thư mục…** trên Windows; thẻ không chép nội dung tệp; nút **Mở**, **Mở thư mục**, **Chép**; đường dẫn mạng `\\máy\…` chỉ chép được), **nhận xét có định dạng** (đậm, nghiêng, danh sách gạch đầu dòng và đánh số, liên kết https, ảnh; gửi bằng nút Gửi hoặc Ctrl+Enter). Bảng, danh sách và tổng quan cộng mọi danh sách của thẻ. Danh sách việc chỉ sửa trong cửa sổ chi tiết thẻ, không có trong hộp Sửa đầy đủ. Thẻ cũ chỉ có một danh sách được hiện thành “Việc cần làm” và chuyển sang kiểu mới ở lần sửa đầu tiên.
- Bảng mới đánh dấu hoàn thành trên từng thẻ. Bảng cũ vẫn dùng cột “Hoàn thành”. Cột (danh sách) được thêm, đổi tên, đổi màu, di chuyển, xoá ngay trên bảng, không nằm trong cài đặt dự án.
- **Ảnh**: dán ảnh bằng Ctrl+V vào ô nhận xét (hoặc nút 🖼, hoặc kéo thả tệp ảnh) thì ảnh nằm trong nhận xét; dán ảnh lúc đang mở thẻ nhưng không gõ trong ô nào thì ảnh thành **bìa**; dưới mỗi ảnh trong nhận xét có nút **Dùng làm bìa**. Ảnh luôn được thu nhỏ (bìa khoảng 65 KB, ảnh trong nhận xét tối đa khoảng 45 KB, tối đa 3 ảnh mỗi nhận xét) và chỉ nhận jpeg, png, webp.
- Giới hạn để đồng bộ được: cả thẻ (kể cả ảnh) tối đa khoảng 240.000 ký tự, vượt quá thì ứng dụng báo "Thẻ quá nặng" và không lưu; mỗi thẻ giữ 60 nhận xét gần nhất. Nhận xét được lưu dạng cây dữ liệu chứ không phải HTML, nên không chứa mã chạy được; chữ dán từ nơi khác chỉ lấy phần chữ thường. Cách xử lý nằm ở `renderer/rich-text.js` (dùng chung với máy chủ) và `renderer/app/comment-editor.js`.
- Thiết bị chạy bản cũ khi sửa thẻ sẽ làm mất ngày bắt đầu, bìa, nhận xét (kể cả định dạng và ảnh trong nhận xét) và các danh sách việc đã chuyển sang kiểu mới (sửa cài đặt bảng làm mất cả phân loại): cập nhật mọi thiết bị trước khi dùng.
- Chưa có so với Trello: nhiều người cùng dùng, chia sẻ, tải nội dung tệp lên thẻ, tự động hoá, nhập dữ liệu từ Trello.

**Liên thông với Lịch**:
- Mỗi thẻ chỉ có **một ngày là Hạn chót**, dùng cho cả Lịch lẫn cảnh báo quá hạn. Thẻ mới chưa chọn ngày lấy hôm nay; kéo thẻ sang ngày khác trên Lịch thì hạn chót đổi theo. Thẻ cũ có hai ngày khác nhau giữ nguyên đến khi bạn sửa ngày hoặc lưu trong hộp Sửa công việc.
- Thẻ và sự kiện đã chọn dự án **tự hiện `[Tên dự án] Tiêu đề`** trên Lịch (tháng, tuần, ngày, lịch biểu, mục Hôm nay, thông báo nhắc). Tiêu đề lưu giữ nguyên, nên đổi tên dự án thì Lịch đổi theo. Nhãn `[..]` gõ tay trùng một phần tên dự án được thay bằng tên đầy đủ, không hiện hai lần.
- Công việc tạo ở Lịch: chọn dự án ở ô **Danh sách / Dự án** thì thành thẻ.
- Sự kiện: chọn ô **Dự án** (chỉ với lịch cục bộ) thì hiện ở cột **Sự kiện trên lịch** của bảng. Sự kiện Google/Outlook chưa gắn được. Thiết bị chạy bản cũ sửa sự kiện sẽ làm mất liên kết dự án.

Mỗi dự án có ba cách xem (nút ở đầu bảng):
- **Bảng**: các danh sách kéo thả.
- **Danh sách**: bảng tiến độ theo ngày kiểu MS Project. Mỗi công việc một dòng; **việc con** (các mục trong danh sách việc của thẻ) liệt kê thụt vào bên dưới, đóng mở bằng ▾, đếm ngày theo cùng quy tắc với công việc (từ ngày bắt đầu đến ngày đánh dấu xong, chưa xong thì đến hôm nay); sự kiện của dự án trùng tên gộp một dòng. Cột **Bắt đầu**, **Kết thúc**, **Đã làm** (số ngày tính đến hôm nay). Công việc tính từ ngày bắt đầu đến ngày đánh dấu hoàn thành (chưa xong thì đến hôm nay; thẻ xong từ trước bản 1.3.60 tính đến hạn chót); chưa đặt ngày bắt đầu thì hiện “—” và một mốc hình thoi. Phần còn lại đến hạn vẽ nét đứt, phần quá hạn màu đỏ. Có ô **Không tính Chủ nhật**; lọc bằng nút **Lọc** đầu bảng (đang lọc thì chỉ hiện công việc); bấm tiêu đề để sắp xếp, bấm tên để mở.
- **Tổng quan**: phần trăm hoàn thành, thẻ quá hạn, đến hạn trong 7 ngày (kể cả hôm nay), chưa đặt hạn, tiến độ checklist, số thẻ theo cột và theo người phụ trách. Bấm vào số liệu để mở danh sách đã lọc.

**▦ Tất cả dự án** (đầu danh sách bên trái) so sánh tiến độ các dự án chưa lưu trữ và liệt kê thẻ cần chú ý. Thẻ lưu trữ không được tính. Số liệu tính theo **Hạn chót** của thẻ. Cách tính nằm ở `renderer/project-stats.js`.

## Thanh tab màn hình (chỉ bản Windows)
Từ 1.3.19, **Lịch**, **Công việc**, **Dự án**, **Kho tri thức** là các tab ở đầu cửa sổ, như tab trình duyệt. Bản web vẫn dùng nhóm nút.

## Kho tri thức (chỉ bản Windows)
Tab **Kho tri thức** ở đầu cửa sổ. Tìm chữ trong tài liệu của bạn, có dấu hoặc không dấu.

1. Bấm **+** ở một ngăn (Tiêu chuẩn, Dự án, Bảng tính mẫu, Kinh nghiệm) để chọn thư mục, hoặc **Tạo bộ ngăn mẫu**.
   Ngăn Tiêu chuẩn có ngách **Việt Nam**, **Châu Âu (EN)**, **Mỹ (ACI, ASCE)**, **Nước khác**: đặt tệp vào thư mục con `VietNam`, `ChauAu`, `My`, `NuocKhac`, hoặc bấm **+** ở ngách để chỉ thư mục riêng.
2. Chọn một ngăn (hoặc ngách) rồi bấm **Quét ngăn …**: chỉ quét đúng phạm vi đó. Mục "Tất cả" không quét.
   - Ngăn **Dự án**: bấm **+** rồi chọn **Thêm một dự án** hoặc **Thêm thư mục chứa nhiều dự án** (mỗi thư mục con cấp 1 là một dự án). Mỗi dự án hiện thành một mục con, quét và xem riêng được. Chọn một dự án thì xem theo cây thư mục như Explorer (bấm thư mục để vào trong); lối tắt `.lnk` trỏ tới một thư mục được quét cùng dự án và xem như thư mục con (đích là cả ổ đĩa hoặc thư mục bao trùm dự án thì bỏ qua; lối tắt chưa quét thì mở trong Explorer). Đổi tên thư mục đã link (vẫn ở chỗ cũ) thì kho tự nhận lại; chuyển sang chỗ khác thì dự án bị gạch đỏ, bỏ rồi thêm lại. Tệp **.dwg**, **.edb** (ETABS), **.fdb** (SAFE), **.rvt** (Revit, bỏ bản dự phòng `.0001.rvt`) được ghi tên để hiện trong kho, tìm theo tên và mở bằng phần mềm tương ứng; không đọc nội dung. Số ở dòng Dự án là số dự án; số ở mỗi dự án con là số tệp đã đọc vào kho. Danh sách này **đi theo tab Dự án**: cùng tên, phân loại và nhóm con. Dự án ghi **chưa gắn** thì bấm **+** để chọn thư mục; thư mục trùng tên dự án (không kể dấu) được tự gắn. Muốn đổi thư mục: bấm **Quản lý thư mục**, bấm **×** cạnh dự án để bỏ gắn. Đổi tên ở tab Dự án thì kho đổi theo; tên thư mục trên ổ đĩa giữ nguyên.
   - Các dòng "Đã đọc", "Chờ nhận dạng"… cũng chỉ hiện và đếm cho ngăn đang chọn. Ứng dụng không tự quét; thêm hay sửa tài liệu thì quét lại ngăn tương ứng.
   Bấm một ngăn hoặc ngách để xem danh sách tài liệu trong đó.
3. Gõ từ cần tìm (Ctrl+K), chọn kết quả để xem đoạn trích, **Mở tệp** hoặc **Chép trích dẫn**.

- Đọc được PDF có chữ, `.docx`, `.xlsx`, `.pptx`, `.txt`, `.md`, `.csv`. Bản scan (từ 1/5 số trang không có lớp chữ) và `.doc`, `.xls`, `.ppt` được liệt kê riêng.
- **Đổi tên** (ở khung xem) chỉ đổi tên hiển thị trong kho, tệp gốc giữ nguyên; để trống để dùng lại tên tệp. Tìm được theo cả hai tên.
- Ngăn **Tiêu chuẩn** hiện hai phần: **mã tiêu chuẩn** (từ tên tệp) và **tên tiêu chuẩn** (từ trang bìa). Nhận chưa đúng thì bấm **Đổi tên** để sửa từng ô; để trống để lấy lại giá trị tự nhận.
- Chọn một tiêu chuẩn trong danh sách, khung xem hiện mã, tên, lần xuất bản và đúng hai mục Lời nói đầu và Lời giới thiệu của tiêu chuẩn (bản không có mục nào thì ghi rõ là không có). Mở từ kết quả tìm thì vẫn hiện trang chứa đoạn khớp. Bấm **Bổ sung thông tin** để tự điền hoặc sửa lần xuất bản, Lời nói đầu, Lời giới thiệu và thêm Ghi chú; chỉ lưu trong kho, để trống một ô thì lấy lại chữ đọc được từ tài liệu.
- Công thức, số liệu phải đối chiếu trên tệp gốc.
- Ứng dụng chỉ đọc tài liệu. Chỉ mục nằm trên máy này, không đồng bộ. Thư mục `99_LuuTru` được bỏ qua. Bỏ thư mục khỏi kho không xoá tệp: bấm **Quản lý thư mục** để hiện các thư mục đã chọn rồi bấm **×**.

## Đồng bộ, nhắc việc, tìm kiếm
- Google/Outlook được đồng bộ khi mở ứng dụng, mỗi 5 phút, khi quay lại cửa sổ và khi nhấn F5.
- Lời nhắc trên Windows chỉ phát khi ứng dụng đang chạy (kể cả khi ẩn ở khay hệ thống); iPhone, iPad nhận được khi đã đóng ứng dụng nếu bật **Thông báo nhắc việc** (mục dưới). Công việc có giờ được nhắc đúng giờ; sự kiện cả ngày dùng nhắc mặc định được báo lúc 08:00. Ngày lễ không phát thông báo.
- Tìm kiếm: sự kiện cục bộ không lặp được tìm ở mọi thời điểm; sự kiện lặp, ngày lễ và Google/Outlook trong khoảng 1 năm trước đến 2 năm sau. Chuỗi lặp hiện 5 lần sắp tới.

## Sửa chuỗi lặp cục bộ
Dời cả chuỗi sang ngày khác sẽ dời mọi thứ trong tuần, các lần đã xoá và ngày kết thúc cùng một khoảng. Trong hộp thoại, nếu giữ "Thứ Hai – Thứ Sáu" thì chỉ giờ thay đổi.

## Dữ liệu
`%APPDATA%\CS Lich Cong Viec\` (data.json: lịch/công việc cục bộ; tokens.bin: token mã hoá).

- `data.json.bak` là bản trước lần lưu gần nhất. Nếu `data.json` hỏng hoặc mất, ứng dụng khôi phục từ bản này và giữ tệp hỏng dưới tên `data-json-hong-<thời điểm>.json`.
- Nhập sao lưu cho chọn **Gộp** hoặc **Thay thế toàn bộ**; dữ liệu trước khi nhập được lưu ở `local-before-import-<mã>.json`.

## Cấu trúc mã nguồn

| Vị trí | Nội dung |
|---|---|
| `boot.js`, `update.js`, `local-source.js` | Khởi động và tự cập nhật (nằm trong .exe) |
| `app-main.js`, `preload.js` | Tiến trình chính và cầu nối IPC |
| `src/` | Dữ liệu, đồng bộ, Google/Outlook, khay hệ thống. `data.js` và `handlers.js` dùng chung cho Windows và web |
| `src/knowledge/`, `src/vendor/pdfjs/` | Kho tri thức: đọc tệp, chỉ mục, tìm kiếm |
| `web/` | Phần riêng của bản web: lưu trong trình duyệt, hộp thoại, đóng gói |
| `renderer/app/` | Giao diện, mỗi tệp một nhóm chức năng (dòng đầu tệp ghi nội dung) |
| `renderer/*.js` | Phần tính toán dùng riêng được: lặp, âm lịch, ngày lễ, nhắc việc, tìm kiếm, đồng bộ |
| `test/` | Kiểm thử |
| `_luu-tru/` | Bản sao mã nguồn cũ, ứng dụng không dùng tới |

Các tệp trong `renderer/app/` là script thường, dùng chung một phạm vi toàn cục: không đặt trùng tên giữa các tệp. Khi thêm tệp mới, khai báo nó trong `renderer/index.html` trước `app/start.js`. Mã chạy ngay lúc nạp chỉ được gọi những gì đã khai báo ở tệp nạp trước. Giao diện gọi tiến trình chính qua `ipc(...)` (khai báo trong `app/core.js`).

## Bản web (đang làm, xem `KE-HOACH-DA-THIET-BI.md`)

Chạy `npm run web` rồi mở `http://localhost:4173` trên chính máy đó (cần Node.js 22+, không cần cài thêm gói). `npm run web:build` chỉ tạo thư mục `web-dist/`.

- Dùng chung giao diện và logic với bản Windows. Dữ liệu nằm trong trình duyệt (IndexedDB); muốn đồng bộ với thiết bị khác thì ghép với máy chủ (mục dưới). Không dùng máy chủ thì chuyển dữ liệu bằng **Xuất** / **Nhập** → **Gộp**.
- Xoá dữ liệu duyệt web của trình duyệt sẽ xoá luôn dữ liệu bản web. Nên xuất tệp sao lưu khi dùng thật.
- Mỗi lúc chỉ mở được một tab. Ứng dụng giữ 10 bản tự lưu trước khi xoá hoặc nhập; chọn lại chúng trong hộp thoại **Nhập**.
- Chưa có: tài khoản Google/Outlook, đồng bộ qua thư mục, cập nhật tự động, mở ứng dụng trên máy.
- `npm run web` chỉ phục vụ máy đang chạy, không đưa lên mạng; điện thoại chỉ mở được sau khi triển khai máy chủ.

### Điện thoại và máy tính bảng
- Màn hình hẹp: thanh chuyển Lịch / Công việc / Dự án ở đáy, nút **＋** để tạo, **☰** mở lịch nhỏ và danh sách lịch. Điện thoại mở lần đầu ở chế độ 3 ngày.
- Vuốt là cuộn. Muốn kéo sự kiện, công việc hoặc chọn khoảng giờ: **giữ ngón tay yên nửa giây** rồi kéo.
- Cài lên iPhone (sau khi có địa chỉ HTTPS): mở bằng Safari → Chia sẻ → *Thêm vào MH chính*. Ứng dụng cài đặt có thể không dùng chung dữ liệu với tab Safari, nên nhập dữ liệu sau khi cài.
- Mở được khi mất mạng nhờ service worker (`web/sw.js`). Bản mới được tải ngầm; ứng dụng tự tải lại khi bạn đang rảnh hoặc khi trang bị ẩn (`web/auto-update.js`).
- Phần riêng cho màn hình nhỏ nằm ở `web/mobile.css`, `web/mobile.js`; thao tác nhấn giữ ở `holdToDrag` trong `renderer/app/time-grid.js`.

Thêm kênh IPC mới: khai báo trong `preload.js`, xử lý trong `src/handlers.js` (dùng chung) hoặc cả `app-main.js` và `web/backend.js`. Logic dùng chung chỉ được `require` những mô-đun mà `web/build.js` biết thay thế.

## Đồng bộ thiết bị qua máy chủ riêng

Cài đặt → **Đồng bộ thiết bị** (bản Windows và bản web). Máy chủ là `server/worker.mjs` trên Cloudflare Workers, dữ liệu nằm trong D1.

- Đồng bộ: lịch cục bộ, sự kiện, công việc, danh sách, dự án. **Không** đồng bộ cài đặt giao diện, lịch ẩn và dữ liệu Google/Outlook. Riêng hình linh vật, giờ nhắc mặc định và giờ nhắc riêng từng lịch cục bộ có đồng bộ.
- Thiết bị đầu tiên ghép bằng **khoá thiết lập**; thiết bị sau dùng **mã ghép** (8 ký tự, 10 phút, một lần) tạo trên thiết bị đã ghép. Gỡ thiết bị ở cùng mục đó.
- Thay đổi được gửi sau gần 1 giây; thiết bị khác nhận trong khoảng 30 giây khi đang mở (bản web chỉ tải khi đang xem), hoặc ngay khi bấm **Đồng bộ ngay** / F5. Mất mạng thì thay đổi nằm chờ trên thiết bị.
- Hai thiết bị cùng sửa một mục khi chưa đồng bộ: một bản được giữ, bản kia mất. Xoá lịch hoặc danh sách trong khi thiết bị khác đang thêm mục vào đó thì nơi chứa được dựng lại.
- Khi ghép, dữ liệu trên máy chủ được ưu tiên cho các mục trùng mã; mục chỉ có trên thiết bị được gửi lên. Dữ liệu trước khi ghép được sao lưu. Không dùng cùng lúc với đồng bộ qua thư mục.
- Máy chủ đọc được nội dung (không mã hoá đầu cuối). Mã truy cập của thiết bị: Windows lưu mã hoá trong `tokens.bin`, bản web lưu trong trình duyệt.

### Thông báo nhắc việc trên iPhone, iPad
Mở ứng dụng từ biểu tượng trên Màn hình chính (iOS/iPadOS 16.4 trở lên) → Cài đặt → **Đồng bộ thiết bị** → **Bật thông báo trên thiết bị này** → **Gửi thử**.

- Thiết bị đã đồng bộ tính danh sách lời nhắc 45 ngày tới (`src/push-schedule.js`, tối đa 300 mục) và gửi lên; máy chủ kiểm mỗi phút rồi đẩy xuống (`server/push.mjs`). Sửa việc trên Windows thì ứng dụng Windows phải đang chạy để lịch nhắc được cập nhật.
- Giờ nhắc mặc định và giờ nhắc riêng của từng lịch cục bộ được đồng bộ giữa các thiết bị. Việc ẩn lịch không đồng bộ, nên lịch đang ẩn vẫn được đẩy.
- Không mở thiết bị nào quá 45 ngày thì các lời nhắc xa hơn chưa được gửi lên. Máy chủ trễ quá 15 phút thì bỏ lời nhắc đó.
- Khoá gửi thông báo (VAPID) được máy chủ tự tạo và giữ trong D1; nội dung được mã hoá khi đi qua dịch vụ của Apple.

### Thử trên máy này
`npm run server` rồi mở địa chỉ được in ra và ghép bằng khoá được in ra. Dữ liệu thử nằm ở `server/local.sqlite`. Chỉ máy đang chạy truy cập được.

### Triển khai lên Cloudflare
Chạy trong thư mục dự án; cần tài khoản Cloudflare và Node.js 22.12+. `npx` tải công cụ (khoảng 200 MB) vào bộ nhớ đệm của npm, không cài vào dự án. Đã triển khai lần đầu ngày 03/12/2026.

1. `npm run web:build`
2. `npx wrangler@4.170.0 login` (đăng nhập trong trình duyệt)
3. `npx wrangler@4.170.0 deploy --config server/wrangler.jsonc` (lần đầu tạo cơ sở dữ liệu, có thể hỏi đặt tên miền phụ `workers.dev`; ghi lại địa chỉ `https://….workers.dev`)
4. Tạo khoá: `node -e "console.log(require('crypto').randomBytes(24).toString('base64url'))"`
5. `npx wrangler@4.170.0 secret put SETUP_KEY --config server/wrangler.jsonc` rồi dán khoá. Không lưu khoá vào dự án hay OneDrive.
6. Mở địa chỉ ở bước 3, ghép thiết bị đầu tiên bằng khoá đó.

Sau mỗi lần sửa mã bản web hoặc máy chủ: chạy lại bước 1 và 3.

Ngày 02/12/2026 máy chủ đã chạy đạt trên giả lập của `wrangler` 4.170.0 (`workerd` và D1 tại máy). Giả lập không kiểm giới hạn CPU, tài khoản hay việc tạo cơ sở dữ liệu thật. Thử tại máy bằng công cụ này: `npx wrangler@4.170.0 dev --config server/wrangler.jsonc --var SETUP_KEY:<khoá thử>`.

## Kiểm thử
`npm test` (cần Node.js 22+, không cần cài thêm gói). Test dùng thư mục tạm, không đụng dữ liệu thật.

## Tự cập nhật từ mã nguồn trên máy phát triển

Bản `TasknCalendar.exe` trong thư mục dự án tự nạp `app-main.js`, `preload.js`, `src/` và `renderer/` khi mở nếu có tệp `.taskncalendar-local-source` cạnh EXE. Khi ứng dụng đang mở, thay đổi được kiểm tra mỗi 3 giây; khi số phiên bản trong `package.json` tăng thì ứng dụng tự khởi động lại (xem mục dưới), còn sửa mã mà chưa tăng phiên bản thì dùng ở lần mở sau. Tệp đánh dấu chỉ dùng với thư mục mã nguồn tin cậy.

Thay đổi ở `boot.js`, `update.js`, `local-source.js`, Electron hoặc các dependency cần đóng gói lại. Có thể bỏ tệp đánh dấu để dùng cơ chế cập nhật bằng gói đã ký.

## Tự cập nhật cho các máy đã cài ứng dụng
Cách hoạt động: app kiểm tra thư mục `updates\` (khi mở app và mỗi 30 phút). Nếu có bản mới hơn, app tải gói mã, kiểm tra SHA-256 + **chữ ký số ed25519**, rồi **tự khởi động lại, không cần bấm** (`src/auto-restart.js`). Nếu bản mới bị lỗi khi khởi động, lần mở sau app tự quay về bản gốc.

**Khi nào tự khởi động lại**: không có hộp thoại, trang Cài đặt hay chữ đang gõ dở; cửa sổ đang mở thì thêm điều kiện ngừng tay 20 giây, đang thu nhỏ hoặc ẩn ở khay thì làm ngay. Trạng thái cửa sổ (ẩn, thu nhỏ, phóng to, vị trí) được giữ nguyên. Lịch sử Ctrl+Z mất sau khi khởi động lại. Mỗi phiên bản chỉ tự khởi động lại một lần; nếu vẫn chạy bản cũ thì ứng dụng hỏi như trước.

**Thiết lập 1 lần**
1. Trong app: ⚙ Cài đặt → *Cập nhật ứng dụng* → chọn thư mục `updates` của dự án (nằm trong OneDrive để các máy cùng nhận).
2. Khoá ký nằm ở `keys\update-private.pem` (tạo ngày 01/12/2026) — **giữ bí mật**, sao lưu một bản ở nơi khác, không chia sẻ cùng thư mục `updates`. Khoá công khai nằm trong `update-pubkey.pem` và đã nhúng vào .exe từ bản 1.3.0. Máy cài bản cũ hơn phải cài lại bằng bộ cài 1.3.0.

**Mỗi lần sửa code xong**
Chạy `phat-hanh-cap-nhat.bat` (kiểm tra khoá → chạy test → tăng số phiên bản → đóng gói, ký, ghi vào `updates\`). Bước nào lỗi thì dừng.

**Giới hạn**: chỉ cập nhật được mã của app (main/preload/giao diện/logic). Nếu đổi phiên bản Electron hoặc thêm thư viện native, cần build lại .exe (`build-installer.bat`) và cài lại 1 lần. Mất khoá `keys\` thì phải tạo khoá mới (`npm run keygen`) và cài lại .exe.
