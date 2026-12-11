'use strict';

const calaProfileKey = 'taskncalendar.calaWakeProfile';

function readCalaWakeProfile() {
  try {
    const value = JSON.parse(localStorage.getItem(calaProfileKey));
    if (Array.isArray(value) && value.length === 3 && value.every(CalaWakeMatch.validSample)) return value;
  } catch { /* Đọc lại mẫu mới nếu dữ liệu lưu không hợp lệ. */ }
  return null;
}

let calaWakeProfile = readCalaWakeProfile();
let calaWakeCapture;
let localMicDenied = false;

function openCalaCapture(onUtterance, onState) {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio || !window.AudioWorkletNode || !navigator.mediaDevices?.getUserMedia) {
    throw new Error('Phiên bản trình duyệt này chưa hỗ trợ luyện câu gọi bằng mic.');
  }
  const context = new Audio();
  let stream, node, closed = false;
  const resume = () => {
    if (!closed && context.state !== 'running') void context.resume().catch(() => {});
  };
  context.onstatechange = () => {
    if (!closed && node) onState(context.state === 'running');
  };
  resume();

  let lead = [], utterance = [], quiet = 0, voiced = 0, noise = .003, clipped = false;
  function consume(chunk) {
    if (closed) return;
    let sum = 0;
    for (const value of chunk) sum += value * value;
    const rms = Math.sqrt(sum / chunk.length);
    const speaking = rms > Math.max(.009, Math.min(.047, noise * 3.2));
    if (speaking && !utterance.length) utterance = lead.slice();
    if (utterance.length || speaking) {
      if (utterance.length < 64) utterance.push(chunk);
      else clipped = true;
      quiet = speaking ? 0 : quiet + 1;
      if (speaking) voiced++;
      if (quiet < 5) return;
      const sample = !clipped && voiced >= 8 ? CalaWakeMatch.signature(utterance.slice(0, -4)) : null;
      utterance = [];
      lead = [];
      quiet = voiced = 0;
      clipped = false;
      if (CalaWakeMatch.validSample(sample)) onUtterance(sample);
      return;
    }
    noise = Math.min(.015, noise * .97 + rms * .03);
    lead = [...lead.slice(-1), chunk];
  }

  const ready = (async () => {
    const mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true }, video: false });
    if (closed) { mic.getTracks().forEach((track) => track.stop()); return; }
    stream = mic;
    await context.audioWorklet.addModule('cala-wake-worklet.js');
    if (closed) return;
    node = new AudioWorkletNode(context, 'cala-wake-input', { numberOfOutputs: 1, outputChannelCount: [1] });
    node.port.onmessage = ({ data }) => consume(data);
    context.createMediaStreamSource(stream).connect(node).connect(context.destination);
    onState(context.state === 'running');
  })();

  return {
    ready, resume,
    close() {
      if (closed) return;
      closed = true;
      node?.port.close();
      node?.disconnect();
      stream?.getTracks().forEach((track) => track.stop());
      void context.close().catch(() => {});
    },
  };
}

function stopCalaLocalWake() {
  wakeListening = false;
  calaWakeCapture?.close();
  calaWakeCapture = undefined;
}

function startCalaLocalWake() {
  if (calaWakeCapture) return calaWakeCapture.resume();
  if (localMicDenied) return;
  function report(error) {
    stopCalaLocalWake();
    localMicDenied = true;
    wakeMessage = error.name === 'NotAllowedError'
      ? 'Cala đang tạm dừng. Hãy kiểm tra quyền mic rồi bật lại chế độ gọi.'
      : 'Không mở được bộ nhận câu gọi. Hãy mở lại Cala và thử luyện câu gọi.';
    updateCalaWake();
  }
  try {
    const capture = openCalaCapture((sample) => {
      if (calaWakeCapture !== capture || !canCalaWake()) return;
      if (CalaWakeMatch.matches(sample, calaWakeProfile)) acceptCalaWake();
    }, (active) => {
      wakeListening = active;
      wakeMessage = active ? 'Cala đang chờ “Hi! Cala”.' : 'Chạm vào lịch một lần để Cala bắt đầu nghe.';
      updateCalaWake();
    });
    calaWakeCapture = capture;
    capture.ready.catch((error) => { if (calaWakeCapture === capture) report(error); });
  } catch (error) { report(error); }
}

function openCalaWakeTraining() {
  stopCalaWake();
  modal(`<h2>Luyện câu gọi “Hi! Cala”</h2>
    <p class="note">Nói ba lần với cách phát âm và khoảng cách mic bạn thường dùng. Mẫu nhận âm được giữ trên thiết bị này.</p>
    <p id="cala_training_status" role="status">Bấm Bắt đầu, rồi đợi lời nhắc nói.</p>
    <div class="actions"><button type="button" class="btn ghost" id="cala_training_close">Đóng</button>
    <button type="button" class="btn" id="cala_training_go">Bắt đầu</button></div>`, (panel) => {
    const samples = [];
    let capture, complete = false;
    const status = $('#cala_training_status', panel);
    const go = $('#cala_training_go', panel);
    const close = $('#cala_training_close', panel);
    const prompt = () => { status.textContent = 'Nói “Hi! Cala” · lần ' + (samples.length + 1) + '/3'; };
    calaTraining = { dispose() {
      if (!complete) capture?.close();
      calaTraining = undefined;
      if (wakeRequested && !document.hidden) wakeTimer = setTimeout(startCalaWake, 300);
    } };
    close.onclick = closeModal;
    go.onclick = () => {
      samples.length = 0;
      go.disabled = true;
      status.textContent = 'Đang mở mic…';
      const fail = (error) => {
        if (!panel.isConnected) return;
        capture?.close();
        capture = undefined;
        go.disabled = false;
        status.textContent = error.name === 'NotAllowedError' ? 'Hãy cấp quyền mic rồi bấm Bắt đầu lại.' : error.message;
      };
      try {
        capture = openCalaCapture((sample) => {
          if (complete) {
            if (canCalaWake() && CalaWakeMatch.matches(sample, calaWakeProfile)) acceptCalaWake();
            return;
          }
          if (samples.some((previous) => CalaWakeMatch.distance(previous, sample) > .34)) {
            status.textContent = 'Mẫu chưa giống lần trước. Nói lại “Hi! Cala” · lần ' + (samples.length + 1) + '/3';
            return;
          }
          samples.push(sample);
          if (samples.length < 3) { prompt(); return; }
          calaWakeProfile = samples;
          try { localStorage.setItem(calaProfileKey, JSON.stringify(samples)); }
          catch { /* Mẫu đã sẵn sàng trong phiên hiện tại. */ }
          wakeRequested = true;
          rememberCalaWakePreference(true);
          wakeMessage = 'Cala đang chờ “Hi! Cala”.';
          complete = true;
          wakeListening = true;
          localMicDenied = false;
          calaWakeCapture = capture;
          status.textContent = 'Đã luyện xong. Đóng cửa sổ, rồi gọi “Hi! Cala” trên lịch.';
          close.textContent = 'Về lịch';
          go.hidden = true;
          updateCalaWake();
        }, (active) => {
          if (!complete) {
            if (active) prompt();
            else status.textContent = 'Đang chờ mic sẵn sàng…';
          }
        });
        capture.ready.catch(fail);
      } catch (error) { fail(error); }
    };
  });
}
