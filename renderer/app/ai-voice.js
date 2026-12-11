'use strict';

const calaMicButton = $('#btnCalaVoice');
const calaWakePreference = 'taskncalendar.calaWake';
function readCalaWakePreference() {
  try { return localStorage.getItem(calaWakePreference) === 'on'; }
  catch { return false; }
}
function rememberCalaWakePreference(enabled) {
  try { localStorage.setItem(calaWakePreference, enabled ? 'on' : 'off'); }
  catch { /* Thiết lập vẫn dùng được trong phiên hiện tại. */ }
}
let wakeRequested = readCalaWakePreference();
let wakeTimer;
let wakeMessage = '';
let wakeListening = false;

function updateCalaWake() {
  calaMicButton.classList.toggle('wake-armed', wakeListening);
  calaMicButton.title = wakeListening ? 'Cala đang chờ “Hi! Cala”' : 'Nói chuyện với Cala';
  const toggle = $('#cala_wake');
  if (toggle) toggle.checked = wakeRequested;
  const status = $('#cala_wake_status');
  if (status) status.textContent = wakeMessage;
}

function stopCalaWake() {
  clearTimeout(wakeTimer);
  stopCalaLocalWake();
  updateCalaWake();
}

function canCalaWake() {
  return wakeRequested && !document.hidden && !$('#modalRoot').hasChildNodes() && !settingsPage;
}

function acceptCalaWake() {
  if (!canCalaWake()) return;
  stopCalaWake();
  wakeTimer = setTimeout(() => {
    if (canCalaWake()) openCalaVoice({ fromWake: true });
    else startCalaWake();
  }, 300);
}

// Câu gọi chỉ nhận bằng mẫu giọng ngay trên thiết bị, âm thanh lúc chờ không gửi đi đâu.
const calaTrainFirst = 'Bấm Luyện câu gọi một lần để Cala nhận “Hi! Cala” bằng giọng của bạn.';

function startCalaWake() {
  if (!wakeRequested || calaVoice || calaTraining || document.hidden) return;
  if (!calaWakeProfile) {
    wakeRequested = false;
    wakeMessage = calaTrainFirst;
    updateCalaWake();
    return;
  }
  if (navigator.userActivation?.hasBeenActive === false) {
    wakeMessage = 'Chạm vào lịch một lần để kích hoạt mic trên thiết bị này.';
    updateCalaWake();
    return;
  }
  startCalaLocalWake();
}

function mountCalaWakeOption(panel) {
  const toggle = $('#cala_wake', panel);
  const train = $('#cala_wake_train', panel);
  train.textContent = calaWakeProfile ? 'Luyện lại câu gọi' : 'Luyện câu gọi';
  train.onclick = openCalaWakeTraining;
  if (!calaWakeProfile) wakeMessage = calaTrainFirst;
  toggle.onchange = () => {
    wakeRequested = toggle.checked && !!calaWakeProfile;
    rememberCalaWakePreference(wakeRequested);
    wakeMessage = calaWakeProfile ? '' : calaTrainFirst;
    localMicDenied = false;
    if (wakeRequested) startCalaWake();
    else stopCalaWake();
    updateCalaWake();
  };
  updateCalaWake();
}

function parseCalaVoiceDraft(value) {
  if (!value || !['event', 'task'].includes(value.kind)) return null;
  const text = (field, limit) => typeof field === 'string' ? field.trim().slice(0, limit) : '';
  const title = text(value.title, 200);
  const date = typeof value.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.date) &&
    ymd(parseYmd(value.date)) === value.date ? value.date : null;
  const time = typeof value.time === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value.time) ? value.time : null;
  if (!title || (value.date != null && !date) || (value.time != null && !time) || (time && !date) ||
      (value.kind === 'event' && (!date || (!time && value.allDay !== true)))) return null;
  return {
    kind: value.kind, title, date, time,
    durationMinutes: validTaskDuration(value.durationMinutes) ? value.durationMinutes : null,
    reminderMinutes: Number.isInteger(value.reminderMinutes) && value.reminderMinutes >= 0 && value.reminderMinutes <= 10080
      ? value.reminderMinutes : null,
    project: text(value.project, 150), location: text(value.location, 200), notes: text(value.notes, 500),
  };
}

function openCalaVoice({ fromWake = false } = {}) {
  stopCalaWake();
  modal(`<header class="ai-draft-heading">
    <span class="ai-draft-avatar"><span class="assistant-mascot" aria-hidden="true">${mascotGear}</span></span>
    <h2>Cala</h2></header>
    <p class="cala-voice-state note" id="cala_voice_state" role="status">${fromWake ? 'Cala đã nghe bạn gọi. Đang kết nối…' : 'Đang kết nối mic…'}</p>
    <p class="ai-draft-privacy">Mic bật trong phiên trò chuyện. Âm thanh được gửi đến OpenAI để Cala trả lời.</p>
    <p class="cala-voice-preview" id="cala_voice_draft" hidden></p>
    <div class="actions cala-voice-actions">
      <button type="button" class="btn ghost" id="cala_voice_close">Đóng</button>
      <button type="button" class="btn ghost" id="cala_voice_audio" hidden>Bật loa</button>
      <button type="button" class="btn ghost" id="cala_voice_stop">Dừng mic</button>
      <button type="button" class="btn" id="cala_voice_review" hidden>Xem bản nháp</button>
    </div>`, (panel) => {
    const state = $('#cala_voice_state', panel);
    const stopButton = $('#cala_voice_stop', panel);
    const review = $('#cala_voice_review', panel);
    const preview = $('#cala_voice_draft', panel);
    const play = $('#cala_voice_audio', panel);
    const audio = document.createElement('audio');
    audio.autoplay = true;
    audio.playsInline = true;
    panel.append(audio);
    let stream, peer, events, timeout, ended = false, draft;

    function stop(message) {
      if (ended) return;
      ended = true;
      clearTimeout(timeout);
      for (const track of stream?.getTracks() || []) track.stop();
      events?.close();
      peer?.close();
      audio.srcObject = null;
      stopButton.hidden = play.hidden = true;
      calaMicButton.classList.remove('voice-active');
      if (message) state.textContent = message;
    }

    function send(event) {
      if (events?.readyState === 'open') events.send(JSON.stringify(event));
    }

    const handled = new Set();
    function handleMessage(message) {
      if (ended) return;
      let event;
      try { event = JSON.parse(message.data); }
      catch { return; }
      if (event.type === 'input_audio_buffer.speech_started') state.textContent = 'Cala đang nghe…';
      if (event.type === 'response.output_audio.delta' || event.type === 'output_audio_buffer.started') state.textContent = 'Cala đang trả lời…';
      if (event.type === 'output_audio_buffer.stopped') state.textContent = 'Cala đang chờ bạn nói.';
      if (event.type === 'error') state.textContent = 'Cala gặp lỗi khi xử lý lời nói. Bạn có thể đóng và thử lại.';
      if (event.type !== 'response.done' || event.response?.status !== 'completed') return;
      let answeredTool = false;
      for (const item of event.response.output || []) {
        if (item.type !== 'function_call' || item.name !== 'prepare_calendar_draft' || !item.call_id || handled.has(item.call_id)) continue;
        handled.add(item.call_id);
        let candidate;
        try { candidate = parseCalaVoiceDraft(JSON.parse(item.arguments)); }
        catch { /* Hỏi lại nếu dữ liệu của bản nháp không hợp lệ. */ }
        if (candidate) {
          draft = candidate;
          preview.textContent = 'Bản nháp · ' + draft.title;
          preview.hidden = review.hidden = false;
        }
        send({ type: 'conversation.item.create', item: {
          type: 'function_call_output', call_id: item.call_id,
          output: JSON.stringify({ ready: Boolean(candidate), message: candidate ? 'Bản nháp đã sẵn sàng để mở.' : 'Cần hỏi lại ngày, giờ hoặc tên mục.' }),
        } });
        answeredTool = true;
      }
      if (answeredTool) send({ type: 'response.create', response: { tool_choice: 'none' } });
    }

    calaVoice = { dispose() {
      stop();
      calaVoice = undefined;
      if (wakeRequested && !document.hidden) wakeTimer = setTimeout(startCalaWake, 4000);
    } };
    $('#cala_voice_close', panel).onclick = closeModal;
    stopButton.onclick = () => stop('Đã tắt mic.');
    review.onclick = () => { if (draft) reviewAiDraft(draft); };
    play.onclick = () => audio.play().then(() => { play.hidden = true; }).catch(() => { state.textContent = 'Hãy kiểm tra loa của thiết bị.'; });
    $('#cala_voice_close', panel).focus();

    async function connect() {
      if (!navigator.mediaDevices?.getUserMedia || typeof RTCPeerConnection !== 'function') {
        stop('Thiết bị này chưa hỗ trợ trò chuyện qua mic trong trình duyệt.');
        return;
      }
      try {
        const mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true }, video: false });
        if (ended) { for (const track of mic.getTracks()) track.stop(); return; }
        stream = mic;
        calaMicButton.classList.add('voice-active');
        peer = new RTCPeerConnection();
        peer.ontrack = (event) => {
          if (ended) return;
          audio.srcObject = event.streams[0] || new MediaStream([event.track]);
          audio.play().catch(() => { if (!ended) play.hidden = false; });
        };
        peer.onconnectionstatechange = () => {
          if (!ended && peer.connectionState === 'failed') stop('Kết nối giọng nói bị gián đoạn.');
        };
        for (const track of stream.getAudioTracks()) peer.addTrack(track, stream);
        events = peer.createDataChannel('oai-events');
        events.onmessage = handleMessage;
        events.onopen = () => {
          if (ended) return;
          clearTimeout(timeout);
          if (fromWake) {
            state.textContent = 'Cala đang chào bạn…';
            send({ type: 'response.create', response: {
              tool_choice: 'none', output_modalities: ['audio'],
              instructions: 'Hãy nói một câu chào ngắn bằng tiếng Việt: “Cala đây. Bạn cần gì?”',
            } });
          } else state.textContent = 'Cala đang chờ bạn nói.';
          timeout = setTimeout(() => stop('Phiên giọng nói đã kết thúc.'), 4 * MINUTE);
        };
        events.onclose = () => { if (!ended) stop('Phiên trò chuyện đã ngắt.'); };
        timeout = setTimeout(() => stop('Chưa kết nối được Cala. Hãy đóng và thử lại.'), 25000);
        const offer = await peer.createOffer();
        await peer.setLocalDescription(offer);
        if (ended) return;
        const now = new Date();
        const answer = await ipc('ai:voice', { sdp: peer.localDescription.sdp, date: ymd(now), time: hhmm(now) });
        if (!ended) await peer.setRemoteDescription({ type: 'answer', sdp: answer.sdp });
      } catch (error) {
        stop(error.name === 'NotAllowedError' ? 'Hãy cấp quyền dùng mic để nói chuyện với Cala.' : error.message);
      }
    }
    void connect();
  });
}

calaMicButton.onclick = () => openCalaVoice();
window.addEventListener('load', startCalaWake, { once: true });
document.addEventListener('pointerdown', () => {
  if (wakeRequested && calaWakeProfile && !document.hidden && !$('#modalRoot').hasChildNodes()) startCalaWake();
}, true);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    stopCalaWake();
    if (calaVoice || calaTraining) closeModal();
  } else startCalaWake();
});
window.addEventListener('pagehide', () => {
  if (calaVoice || calaTraining) closeModal();
  stopCalaWake();
});
