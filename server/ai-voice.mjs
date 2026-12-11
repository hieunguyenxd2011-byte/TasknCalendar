import { DraftError, draftProperties, openAiFailure, validDraftClock } from './ai-draft.mjs';

export const validVoiceOffer = (input) => validDraftClock(input) &&
  typeof input.sdp === 'string' && /^v=0\r?\n/.test(input.sdp) && input.sdp.length <= 28000;

const { question, ...voiceFields } = draftProperties;
const draftTool = {
  type: 'function',
  name: 'prepare_calendar_draft',
  description: 'Chuẩn bị một sự kiện hoặc công việc để người dùng mở, kiểm tra và lưu.',
  parameters: {
    type: 'object', additionalProperties: false, required: ['kind', 'title'],
    properties: { ...voiceFields, kind: { type: 'string', enum: ['event', 'task'] } },
  },
};

export async function calaVoiceAnswer({ sdp, date, time }, apiKey) {
  const form = new FormData();
  form.set('sdp', sdp);
  form.set('session', JSON.stringify({
    type: 'realtime', model: 'gpt-realtime-mini', output_modalities: ['audio'],
    audio: { output: { voice: 'marin' }, input: { turn_detection: { type: 'semantic_vad' } } },
    max_output_tokens: 320,
    tools: [draftTool],
    instructions: [
      'Bạn là Cala, trợ lý giọng nói của TasknCalendar. Trả lời ngắn và nói tiếng Việt.',
      'Thời gian địa phương lúc mở phiên là ' + date + ' lúc ' + time + '.',
      'Bạn có thể trò chuyện và tạo một bản nháp lịch bằng công cụ prepare_calendar_draft khi người dùng yêu cầu.',
      'Hỏi rõ ngày và giờ cho sự kiện; chỉ dùng allDay=true khi người dùng nói rõ cả ngày. Công việc có thể chưa có ngày.',
      'Ngày dùng YYYY-MM-DD và giờ dùng HH:mm. Dùng null cho thông tin vắng. Tách nội dung, dự án, thời lượng và nhắc trước.',
      'Bạn không có quyền đọc lịch hay lưu dữ liệu. Sau khi tạo nháp, nhắc người dùng mở bản nháp để kiểm tra.',
    ].join(' '),
  }));

  let response;
  try {
    response = await fetch('https://api.openai.com/v1/realtime/calls', {
      method: 'POST', headers: { Authorization: 'Bearer ' + apiKey.trim() },
      body: form, signal: AbortSignal.timeout(16000),
    });
  } catch {
    throw new DraftError(502, 'Không kết nối được dịch vụ giọng nói của OpenAI.');
  }
  if (!response.ok) throw await openAiFailure(response, 'OpenAI chưa mở được phiên trò chuyện. Hãy thử lại.', 'Realtime API');
  const answer = await response.text();
  if (!/^v=0\r?\n/.test(answer) || answer.length > 28000) throw new DraftError(502, 'Tín hiệu từ dịch vụ giọng nói không hợp lệ.');
  return { sdp: answer };
}
