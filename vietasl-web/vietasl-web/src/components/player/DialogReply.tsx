import { useState } from 'react';
import { Mic } from 'lucide-react';
import { SpeechLanguageSelect } from './SpeechLanguageSelect';
import { conversation } from '../../services/conversation';

export function DialogReply() {
  const turn = conversation.state(state => state.turn);
  const speaker = conversation.state(state => state.speaker);
  const boardAvailable = conversation.state(state => state.boardMic);
  const canReserve = conversation.state(state => state.canReserve);
  const busy = conversation.state(state => state.busy);
  const playing = conversation.state(state => state.playing);
  const canReplay = conversation.state(state => state.canReplay);
  const [preferred, setPreferred] = useState<'board' | 'browser'>(() =>
    localStorage.getItem('vietasl_reply_source') === 'browser' ? 'browser' : 'board');
  if (!turn) return null;

  const source = boardAvailable ? preferred : 'browser';
  const labels = {
    warmup: 'Đang chuẩn bị găng tay', ready: turn.retry ? 'Chưa nghe rõ. Mời nói lại.' : 'Găng sẵn sàng',
    signing: 'Găng đang nhận ký hiệu', speaking: 'Găng đang đọc câu',
    board: 'Lượt micro trên găng', browser: 'Lượt micro trình duyệt',
    processing: 'Lượt xử lý trên găng', avatar: 'Đang đồng bộ màn hình găng'
  };
  const canStart = speaker === 'idle' && (source === 'board' ? canReserve : turn.phase !== 'board');
  return (
    <div className="mb-2 flex flex-wrap items-center gap-2 rounded-2xl bg-white px-3 py-2 shadow-lg text-xs text-[#373F41]">
      <span role="status" className="grow font-medium">{labels[turn.phase]}</span>
      {(busy || playing) && <button type="button" className="rounded-lg px-3 py-2 font-semibold" onClick={() => conversation.cancel()}>Hủy</button>}
      {!busy && <>
        <select aria-label="Nguồn micro" value={source}
          className="max-w-full rounded-lg border border-black/15 py-2 px-1"
          onChange={event => {
            const value = event.target.value === 'board' ? 'board' : 'browser';
            setPreferred(value);
            localStorage.setItem('vietasl_reply_source', value);
          }}>
          {boardAvailable && <option value="board">Micro trên găng</option>}
          <option value="browser">Micro trình duyệt</option>
        </select>
        {source === 'browser' && <SpeechLanguageSelect />}
        {canReplay && <button type="button"
          className="rounded-lg border border-black/15 px-3 py-2 font-semibold"
          onClick={() => conversation.replay()}>Xem lại</button>}
        <button type="button" disabled={!canStart}
          className="flex items-center gap-1.5 rounded-lg bg-[#1447A6] px-3 py-2 font-semibold text-white disabled:opacity-45"
          onClick={() => source === 'board' ? conversation.startBoard() : conversation.startBrowser()}>
          <Mic size={15}/> Nói trả lời
        </button>
      </>}
    </div>
  );
}
