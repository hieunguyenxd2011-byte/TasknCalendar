// Đọc Hộp thư đến qua Outlook bản cổ điển đang mở trên máy (COM, chỉ đọc). Không cần đăng ký ứng dụng Azure.
const { execFile } = require('node:child_process');

// Tham số truyền qua biến môi trường để nội dung không bao giờ trở thành mã lệnh.
const SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
function Format-Utc($value) { ([DateTime]$value).ToString('yyyy-MM-ddTHH:mm:ssZ', [Globalization.CultureInfo]::InvariantCulture) }
function Write-Result($value) { [Console]::Out.Write((ConvertTo-Json -InputObject $value -Depth 5 -Compress)) }
try {
  if ($env:TNC_MODE -eq 'start' -or $env:TNC_MODE -eq 'show') {
    # Chỉ ẩn cửa sổ của Outlook do chính lệnh này mở; Outlook người dùng đang mở thì để nguyên.
    if ($env:TNC_MODE -eq 'start' -and (Get-Process -Name OUTLOOK -ErrorAction SilentlyContinue)) { Write-Result @{ started = $false }; exit 0 }
    $path = (Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\OUTLOOK.EXE' -ErrorAction SilentlyContinue).'(default)'
    if (-not $path) { Write-Result @{ error = 'absent' }; exit 0 }
    # Máy đã chuyển sang Outlook mới thì OUTLOOK.EXE tự nhảy sang đó rồi thoát; cờ này giữ bản cổ điển cho lượt mở này.
    # Chỉ thêm khi đúng là máy đã chuyển: máy khác báo "tham đối dòng lệnh không hợp lệ" và không mở được Outlook.
    $open = @{ FilePath = $path }
    $preferences = Get-ItemProperty 'HKCU:\Software\Microsoft\Office\16.0\Outlook\Preferences' -ErrorAction SilentlyContinue
    if ($preferences.UseNewOutlook -eq 1) { $open.ArgumentList = '/sidebysideonce' }
    # Đang chạy ẩn thì lần mở này tạo một cửa sổ mới.
    if ($env:TNC_MODE -eq 'show') { Start-Process @open; Write-Result @{ shown = $true }; exit 0 }
    Add-Type -Namespace Tnc -Name Win -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool ShowWindow(System.IntPtr h, int command);
[DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(System.IntPtr h, System.Text.StringBuilder name, int size);
delegate bool Visit(System.IntPtr h, System.IntPtr data);
[DllImport("user32.dll")] static extern bool EnumWindows(Visit visit, System.IntPtr data);
[DllImport("user32.dll")] static extern int GetWindowThreadProcessId(System.IntPtr h, out int id);
[DllImport("user32.dll")] static extern bool IsWindowVisible(System.IntPtr h);
// Khung chú thích nổi và bóng viền của Office vẫn hiện dù cửa sổ chính đã ẩn.
public static void HidePopups(int process) {
  EnumWindows(delegate(System.IntPtr h, System.IntPtr data) {
    int id; GetWindowThreadProcessId(h, out id);
    if (id != process || !IsWindowVisible(h)) return true;
    var name = new System.Text.StringBuilder(64); GetClassName(h, name, 64);
    if (name.ToString() == "Net UI Tool Window" || name.ToString() == "MSO_BORDEREFFECT_WINDOW_CLASS") ShowWindow(h, 0);
    return true;
  }, System.IntPtr.Zero);
}
'@
    $process = Start-Process @open -WindowStyle Minimized -PassThru
    $deadline = (Get-Date).AddSeconds(60); $hiddenAt = $null
    while ((Get-Date) -lt $deadline) {
      Start-Sleep -Milliseconds 150
      $process.Refresh()
      if ($process.HasExited) { break }
      $window = $process.MainWindowHandle
      if ($window -ne [IntPtr]::Zero) {
        $name = New-Object System.Text.StringBuilder 64
        [void][Tnc.Win]::GetClassName($window, $name, 64)
        # Chỉ ẩn cửa sổ chính; hộp thoại đăng nhập hay báo lỗi vẫn hiện để người dùng xử lý.
        if ($name.ToString() -eq 'rctrl_renwnd32') { [void][Tnc.Win]::ShowWindow($window, 0); if (-not $hiddenAt) { $hiddenAt = Get-Date } }
      }
      if ($hiddenAt) { [Tnc.Win]::HidePopups($process.Id) }
      if ($hiddenAt -and ((Get-Date) - $hiddenAt).TotalSeconds -gt 15) { break }
    }
    if ($process.HasExited) { Write-Result @{ error = 'exited' }; exit 0 }
    Write-Result @{ started = $true; hidden = [bool]$hiddenAt }; exit 0
  }
  if (-not (Get-Process -Name OUTLOOK -ErrorAction SilentlyContinue)) { Write-Result @{ error = 'closed' }; exit 0 }
  # Bám vào Outlook đang mở; trên một số máy New-Object báo 80080005 dù Outlook vẫn chạy bình thường.
  $app = $null
  try { $app = [Runtime.InteropServices.Marshal]::GetActiveObject('Outlook.Application') } catch {}
  if (-not $app) { $app = New-Object -ComObject Outlook.Application }
  $ns = $app.GetNamespace('MAPI')
  if ($env:TNC_MODE -eq 'accounts') {
    $list = @(foreach ($a in $ns.Accounts) { if ($a.SmtpAddress) { @{ email = [string]$a.SmtpAddress } } })
    Write-Result @{ accounts = $list }; exit 0
  }
  $account = $null
  foreach ($a in $ns.Accounts) { if ($a.SmtpAddress -eq $env:TNC_ACCOUNT) { $account = $a } }
  if (-not $account) { Write-Result @{ error = 'missing' }; exit 0 }
  $inbox = $account.DeliveryStore.GetDefaultFolder(6)
  if ($env:TNC_MODE -eq 'folders') {
    $list = @(foreach ($f in $inbox.Folders) { [string]$f.Name })
    Write-Result @{ folders = $list }; exit 0
  }
  $since = [DateTime]::Parse($env:TNC_SINCE, [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::RoundtripKind).ToUniversalTime()
  $found = New-Object System.Collections.ArrayList
  function Add-Mail($folder, $label) {
    $items = $folder.Items
    $items.Sort('[ReceivedTime]', $true)
    $item = $items.GetFirst(); $count = 0
    while ($item -and $count -lt 600) {
      $count++
      $class = [int]$item.Class
      if ($class -eq 43 -or ($class -ge 53 -and $class -le 57)) {
        $received = [DateTime]::SpecifyKind($item.ReceivedTime, [DateTimeKind]::Local).ToUniversalTime()
        if ($received -lt $since) { break }
        [void]$found.Add(@{ mail = $item; folder = $label; at = $received })
      }
      $item = $items.GetNext()
    }
  }
  function Add-Tree($folder) {
    Add-Mail $folder ([string]$folder.Name)
    foreach ($child in $folder.Folders) { Add-Tree $child }
  }
  Add-Mail $inbox ''
  # Thư mục được chọn nằm ngay dưới Inbox, đọc cả các thư mục con của nó.
  if ($env:TNC_FOLDERS) {
    $wanted = $env:TNC_FOLDERS | ConvertFrom-Json
    foreach ($f in $inbox.Folders) { if ($wanted -contains [string]$f.Name) { Add-Tree $f } }
  }
  # Cũ trước và giới hạn mỗi lượt; phần còn lại được đọc ở lượt sau.
  $out = @(foreach ($entry in @($found | Sort-Object { $_.at } | Select-Object -First 60)) {
    $m = $entry.mail
    $class = [int]$m.Class
    $key = ''
    try { $key = [string]$m.PropertyAccessor.GetProperty('http://schemas.microsoft.com/mapi/proptag/0x1035001F') } catch {}
    if (-not $key) { $key = [string]$m.EntryID }
    $body = [string]$m.Body
    if ($body.Length -gt 12000) { $body = $body.Substring(0, 12000) }
    $row = @{
      id = [string]$m.EntryID; key = $key; conversation = [string]$m.ConversationID
      subject = [string]$m.Subject; sender = [string]$m.SenderName; address = [string]$m.SenderEmailAddress
      receivedAt = Format-Utc $entry.at
      body = $body; class = $class; folder = [string]$entry.folder
    }
    if ($class -eq 53) {
      try {
        $e = $m.GetAssociatedAppointment($false)
        if ($e) {
          $row.event = @{
            title = [string]$e.Subject; location = [string]$e.Location; allDay = [bool]$e.AllDayEvent; recurring = [bool]$e.IsRecurring
            start = Format-Utc $e.StartUTC; end = Format-Utc $e.EndUTC
            startDay = $e.Start.ToString('yyyy-MM-dd'); endDay = $e.End.ToString('yyyy-MM-dd')
          }
        }
      } catch {}
    }
    $row
  })
  Write-Result @{ messages = $out }
} catch { Write-Result @{ error = 'failed'; detail = [string]$_.Exception.Message } }
`;

const ERRORS = {
  closed: 'Hãy mở Outlook bản cổ điển (không phải Outlook mới) rồi thử lại.',
  missing: 'Outlook cổ điển trên máy không còn hộp thư này.',
  absent: 'Không tìm thấy Outlook bản cổ điển trên máy này.',
  exited: 'Outlook cổ điển tự đóng ngay sau khi mở. Hãy mở nó bằng tay một lần để xem thông báo.',
  busy: 'Chưa kết nối được với Outlook. Chờ Outlook mở xong, đóng các hộp thoại của nó rồi thử lại. Nếu vẫn lỗi, đóng hẳn Outlook và mở lại bình thường (không chạy bằng quyền quản trị).',
};

function runPowerShell(env) {
  return new Promise((resolve, reject) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(SCRIPT, 'utf16le').toString('base64')],
      { env: { ...process.env, ...env }, timeout: 90000, maxBuffer: 20 * 1024 * 1024, windowsHide: true, encoding: 'utf8' },
      (error, stdout) => {
        if (error) reject(new Error(error.killed ? 'Outlook phản hồi quá lâu. Kiểm tra xem Outlook có đang hỏi quyền truy cập không.' : 'Không chạy được PowerShell để đọc Outlook.'));
        else resolve(stdout);
      });
  });
}

const QUOTE_START = [
  /^\s*-{2,}\s*(?:original message|forwarded message|thư gốc|thư chuyển tiếp)\s*-{2,}/imu,
  /^\s*_{10,}\s*$/mu,
  /^\s*(?:from|từ)\s*:.*\r?\n(?:.*\r?\n){0,2}?\s*(?:sent|date|đã gửi|ngày)\s*:/imu,
  /^\s*(?:on .{5,200} wrote|vào .{5,200} đã viết)\s*:\s*$/imu,
  /^\s*>/mu,
];
// Chỉ giữ phần mới viết, bỏ thư cũ được trích dẫn bên dưới.
function newText(body) {
  let end = body.length;
  for (const pattern of QUOTE_START) {
    const match = pattern.exec(body);
    if (match && match.index < end) end = match.index;
  }
  return body.slice(0, end).trim();
}

function createOutlookDesktop({ run = runPowerShell } = {}) {
  const meetings = new Map();
  async function call(env) {
    let result;
    const output = await run(env);
    try { result = JSON.parse(String(output).replace(/^﻿/, '')); }
    catch { throw new Error('Outlook trả về dữ liệu không đọc được.'); }
    if (/80080005/.test(result.detail)) result.error = 'busy';
    if (result.error) throw new Error(ERRORS[result.error] || 'Outlook báo lỗi: ' + (result.detail || result.error));
    return result;
  }
  return {
    // Mở Outlook cổ điển chạy ẩn nếu chưa chạy.
    start: () => call({ TNC_MODE: 'start' }),
    show: () => call({ TNC_MODE: 'show' }),
    async accounts() {
      const { accounts } = await call({ TNC_MODE: 'accounts' });
      return [accounts].flat().filter((a) => a?.email).map((a) => a.email);
    },
    async folders(email) {
      const { folders } = await call({ TNC_MODE: 'folders', TNC_ACCOUNT: email });
      return [folders].flat().filter(Boolean);
    },
    async mail(email, since, folders = []) {
      const { messages } = await call({ TNC_MODE: 'mail', TNC_ACCOUNT: email, TNC_SINCE: since, TNC_FOLDERS: folders.length ? JSON.stringify(folders) : '' });
      meetings.clear();
      return [messages].flat().filter(Boolean).map((m) => {
        const meeting = m.class === 54 ? { type: 'meetingCancelled', event: null }
          : m.class === 53 ? { type: 'meetingRequest', event: m.event || null }
            : m.class > 54 ? { type: 'meetingResponse', event: null } : null;
        if (meeting) meetings.set(m.id, meeting);
        const body = newText(m.body || '');
        return {
          id: m.id, key: m.key, conversation: m.conversation, subject: m.subject || '(Không có tiêu đề)',
          sender: m.sender || m.address, address: m.address || '', receivedAt: m.receivedAt,
          preview: body.replace(/\s+/g, ' ').slice(0, 200), body, link: '', other: false, meetingType: !!meeting, folder: m.folder || '',
        };
      });
    },
    async mailMeeting(email, id) { return meetings.get(id) || { type: '', event: null }; },
  };
}

module.exports = { createOutlookDesktop, newText, SCRIPT };
