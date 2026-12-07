import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { convertTextToGloss } from '../src/nlp/textToGloss.js';
import { SignLearner, signLearnerInstance as learner } from '../src/nlp/signLearner.js';
import { isWhisperHallucination } from '../src/hardware/esp32Bridge.js';
import { createHybridApi } from '../server/hybridApi.js';
import { escapeHtml } from '../src/ui/safeHtml.js';
import { SpeechHandler } from '../src/audio/speechRecognition.js';

test('local gloss retains numbers and possession, recognizes Vietnamese questions and negation', () => {
  for (const [text, lang] of [['I need 2 books','asl'], ['Tôi cần 2 quyển sách','vsl']]) {
    assert(convertTextToGloss(text, lang).tokens.some(t => t.text === '2' && t.letters.length));
  }
  assert(convertTextToGloss('I have a book').tokens.some(t => t.text === 'have'));
  assert.equal(convertTextToGloss('Bạn tên là gì?', 'vsl').sentenceType, 'WH_QUESTION');
  assert(convertTextToGloss('I am not happy').tokens.every(t => t.nmm.smile === 0));
  const numbers = convertTextToGloss('At 12:30 on 19/11/2026 it was -2.5').tokens;
  for (const value of ['12:30', '19/11/2026', '-2.5']) assert(numbers.some(t => t.text === value && t.letters.length));
  assert.equal(numbers.find(t => t.text === '-2.5').letters.join(''), 'MINUSTWOPOINTFIVE');
});

test('custom signs survive import/reload, isolate languages and disappear after deletion', () => {
  const memory = new Map();
  globalThis.localStorage = { getItem: k => memory.get(k), setItem: (k,v) => memory.set(k,v) };
  const a = learner.teachSign({ word: 'zebratest', signLang: 'asl' });
  const v = learner.teachSign({ word: 'zebratest', signLang: 'vsl' });
  assert.notEqual(a.key, v.key);
  assert.equal(new SignLearner().findWord('zebratest','asl').key, a.key);
  assert.equal(convertTextToGloss('zebratest','asl').tokens[0].clipKey, a.key);
  learner.deleteSign(a.key);
  assert.equal(convertTextToGloss('zebratest','asl').tokens[0].type,'FINGERSPELL');
  learner.importJson(JSON.stringify({ old: a }));
  assert.equal(convertTextToGloss('zebratest','asl').tokens[0].type,'SIGN');
  assert.equal(learner.resolveFrames(a.key, 'vsl'), null);
  const before = learner.exportJson();
  assert.throws(() => learner.importJson('[null]'));
  assert.equal(learner.exportJson(), before);
  localStorage.setItem = () => { throw Error('quota'); };
  assert.throws(() => learner.teachSign({word:'unsaved'}), /quota/);
  assert.equal(learner.exportJson(), before);
  delete globalThis.localStorage;
});

test('HTML is escaped and legitimate speech is not rejected on keywords alone', () => {
  assert.equal(escapeHtml('<img src=x onerror="alert(1)">'), '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');
  assert.equal(isWhisperHallucination('Tôi muốn biết cách đăng ký kênh học ngôn ngữ ký hiệu'), false);
  assert.equal(isWhisperHallucination('subscribe', {noSpeechProbability:.95,averageLogProbability:-2}), true);
});

test('audio API validates types and shares limits with gloss', async t => {
  let count = 0;
  const api = createHybridApi({env:{GEMINI_API_KEY:'test'}, fetchImpl: async () => {
    count++; return Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:'hello'}]}}]});
  }});
  const server = createServer((req,res) => api(req,res,() => res.end()));
  server.listen(0,'127.0.0.1'); await once(server,'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  const url = `http://127.0.0.1:${server.address().port}/api/hybrid/`;
  const post = (path, body) => fetch(url+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  for (const input of [{audio:'!!!'}, {audio:'dGVzdA==',mimeType:7}, {audio:'dGVzdA==',sourceLanguage:'xx'}]) assert.equal((await post('transcribe',input)).status,400);
  assert.equal(count,0);
  for(let i=0;i<12;i++) assert.equal((await post('transcribe',{audio:'dGVzdA=='})).status,200);
  assert.equal((await post('gloss',{text:'hello',sourceLanguage:'en',targetSign:'asl'})).status,429);
  assert.equal((await post('transcribe',{audio:'dGVzdA=='})).status,429);
  assert.equal(count,12);
});

test('cancelling transcription suppresses stale completion', async () => {
  globalThis.window = {};
  let complete;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = () => new Promise(resolve => { complete = resolve; });
  const output = [];
  const speech = new SpeechHandler({onFinal:x=>output.push(x)});
  speech.blobToBase64 = async () => 'dGVzdA==';
  const pending = speech.transcribeAudioBlob(new Blob(['test']), 'audio/webm');
  await new Promise(resolve=>setTimeout(resolve,0));
  speech.cancelListening();
  complete(Response.json({text:'old result'}));
  await pending;
  assert.deepEqual(output,[]);
  globalThis.fetch = originalFetch; delete globalThis.window;
});

function mockSpeech(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const sessions = [], finals = [], errors = [], statuses = [];
  class Recognition {
    constructor() { sessions.push(this); this.stopCount = 0; this.abortCount = 0; }
    start() {
      if (Recognition.startError) throw Recognition.startError;
      if (!Recognition.silentStart) this.onstart();
    }
    stop() { this.stopCount++; }
    abort() { this.abortCount++; this.onerror({error:'aborted'}); this.onend(); }
    result(text, isFinal = false) {
      const result = [{transcript:text}];
      result.isFinal = isFinal;
      this.onresult({resultIndex:0, results:[result]});
    }
  }
  globalThis.window = { isSecureContext: true, webkitSpeechRecognition: Recognition };
  const speech = new SpeechHandler({lang:'vi-VN', onFinal:x=>finals.push(x),
    onError:x=>errors.push(x), onStatusChange:x=>statuses.push(x)});
  t.after(() => {
    speech.cancelListening();
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else delete globalThis.window;
  });
  return {speech, Recognition, sessions, finals, errors, statuses};
}

test('repeated mic sessions release normally before delivering each final result', t => {
  const {speech, sessions, finals, errors, statuses} = mockSpeech(t);
  const phrases = ['Xin chào', 'Bạn tên là gì', 'Cảm ơn', 'Xin chào'];
  for (const [i, phrase] of phrases.entries()) {
    speech.startListening();
    const current = sessions.at(-1);
    assert.equal(current.lang, 'vi-VN');
    assert.equal(current.continuous, false);
    assert.equal(statuses.at(-1), 'LISTENING');
    current.result(phrase, true);
    assert.equal(current.stopCount, 1);
    assert.equal(current.abortCount, 0, 'a final result must not abort the native service');
    assert.equal(statuses.at(-1), 'MIC_STOPPING');
    t.mock.timers.tick(1000);
    assert.equal(finals.length, i, 'wait for the service to disconnect');
    current.result('late interim');
    current.onend();
    current.onend();
    assert.equal(speech.isListening, false);
    assert.equal(finals.at(-1), phrase);
  }
  t.mock.timers.tick(60000);
  assert.deepEqual(finals, phrases);
  assert.deepEqual(errors, []);
});

test('manual stop retains interim speech if the browser never sends end', t => {
  const {speech, sessions, finals, errors, statuses} = mockSpeech(t);
  speech.startListening();
  const old = sessions.at(-1);
  old.result('Tôi cần giúp đỡ');
  speech.stopListening();
  speech.stopListening();
  assert.equal(old.stopCount, 1);
  t.mock.timers.tick(2000);
  assert.equal(speech.isListening, false);
  assert.equal(old.abortCount, 1);
  assert.deepEqual(finals, ['Tôi cần giúp đỡ']);
  speech.startListening();
  old.onend(); old.onaudioend(); old.onerror({error:'network'});
  old.result('stale', true);
  assert.equal(statuses.at(-1), 'LISTENING');
  assert.equal(sessions.at(-1).stopCount, 0);
  assert.deepEqual(errors, []);
  assert.deepEqual(finals, ['Tôi cần giúp đỡ']);
});

test('missing start and missing recognition results time out and allow a retry', t => {
  const {speech, Recognition, sessions, errors, statuses} = mockSpeech(t);
  Recognition.silentStart = true;
  speech.startListening();
  t.mock.timers.tick(12000);
  assert.equal(speech.isListening, false);
  assert.equal(statuses.at(-1), 'IDLE');
  assert.equal(sessions.at(-1).abortCount, 1);
  Recognition.silentStart = false;
  speech.startListening();
  assert.equal(statuses.at(-1), 'LISTENING');
  t.mock.timers.tick(60000);
  assert.equal(speech.isListening, false);
  assert.deepEqual(errors, ['recognition-timeout', 'recognition-timeout']);
  speech.startListening();
  assert.equal(statuses.at(-1), 'LISTENING');
});

test('speech/audio end waits for a delayed final without losing the utterance', t => {
  const {speech, sessions, finals, errors} = mockSpeech(t);
  speech.startListening();
  const current = sessions.at(-1);
  current.result('xin');
  current.onspeechend(); current.onaudioend();
  assert.equal(current.stopCount, 1);
  t.mock.timers.tick(1500);
  current.result('Xin chào bạn', true);
  current.onend();
  t.mock.timers.tick(60000);
  assert.deepEqual(finals, ['Xin chào bạn']);
  assert.deepEqual(errors, []);
  assert.equal(current.abortCount, 0);
});

test('language change cancels stop timers and ignores old callbacks', t => {
  const {speech, sessions, finals, errors, statuses} = mockSpeech(t);
  speech.startListening();
  const old = sessions.at(-1);
  old.result('Xin chào', true);
  speech.setLanguage('en-US');
  speech.startListening();
  t.mock.timers.tick(2000);
  old.onstart(); old.onend(); old.result('stale', true);
  assert.equal(sessions.at(-1).lang, 'en-US');
  assert.equal(statuses.at(-1), 'LISTENING');
  assert.deepEqual(finals, []);
  assert.deepEqual(errors, []);
});

test('permission errors and synchronous start failures reset mic for a new attempt', t => {
  const {speech, Recognition, sessions, errors, statuses} = mockSpeech(t);
  Recognition.startError = {name:'NotAllowedError'};
  speech.startListening();
  assert.equal(speech.isListening, false);
  Recognition.startError = null;
  speech.startListening();
  sessions.at(-1).onerror({error:'not-allowed'});
  assert.equal(speech.isListening, false);
  t.mock.timers.tick(60000);
  assert.deepEqual(errors, ['not-allowed', 'not-allowed']);
  speech.startListening();
  assert.equal(statuses.at(-1), 'LISTENING');
});

test('continuous native recognition delivers each final immediately without reopening the mic', t => {
  const {speech, sessions, finals, errors} = mockSpeech(t);
  speech.continuous = true;
  speech.startListening();
  const session = sessions[0];
  const results = [];
  const phrases = ['Xin chào', 'Cảm ơn', 'Xin chào'];
  for (const phrase of phrases) {
    const result = [{transcript:phrase}]; result.isFinal = true;
    results.push(result);
    session.onresult({resultIndex:results.length-1, results});
    session.onresult({resultIndex:0, results});
    session.onspeechend();
    assert.equal(finals.at(-1), phrase);
    assert.equal(session.stopCount, 0);
    assert.equal(session.abortCount, 0);
    assert.equal(speech.isListening, true);
    t.mock.timers.tick(2000);
  }
  assert.deepEqual(finals, phrases);
  assert.equal(sessions.length, 1);
  speech.stopListening(); session.onend();
  t.mock.timers.tick(60000);
  assert.equal(speech.isListening, false);
  assert.deepEqual(finals, phrases, 'end must not deliver the final phrase again');
  assert.deepEqual(errors, []);
});

test('continuous stop preserves only the unfinished utterance and ignores old events', t => {
  const {speech, sessions, finals} = mockSpeech(t);
  speech.continuous = true;
  speech.startListening();
  const old = sessions[0];
  const first = [{transcript:'Xin chào'}]; first.isFinal = true;
  const interim = [{transcript:'Tôi cần giúp đỡ'}]; interim.isFinal = false;
  old.onresult({resultIndex:0, results:[first]});
  old.onresult({resultIndex:1, results:[first, interim]});
  speech.stopListening();
  t.mock.timers.tick(2000);
  assert.deepEqual(finals, ['Xin chào', 'Tôi cần giúp đỡ']);
  speech.startListening();
  old.onresult({resultIndex:0, results:[first, interim]}); old.onend();
  assert.equal(speech.session, sessions[1]);
  assert.deepEqual(finals, ['Xin chào', 'Tôi cần giúp đỡ']);
});

test('continuous recognition detects silent starts and refreshes the idle limit on results', t => {
  const {speech, sessions, finals, errors} = mockSpeech(t);
  speech.continuous = true;
  speech.startListening();
  t.mock.timers.tick(15000);
  assert.equal(speech.isListening, false);
  assert.deepEqual(errors, ['recognition-timeout']);
  speech.startListening();
  t.mock.timers.tick(14000);
  sessions[1].result('Xin chào', true);
  t.mock.timers.tick(2000);
  assert.equal(speech.isListening, true);
  sessions[1].onend();
  assert.deepEqual(finals, ['Xin chào']);
  assert.deepEqual(errors, ['recognition-timeout']);
});

function mockRecordedSpeech(t) {
  const state = mockSpeech(t);
  const originals = ['navigator', 'MediaRecorder', 'fetch'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]);
  const recordings = [], streams = [], uploads = [];
  const devices = {getUserMedia: async () => {
    const track = {readyState:'live', stop() { this.readyState = 'ended'; }};
    const stream = {getTracks:()=>[track]};
    streams.push(stream);
    return stream;
  }};
  class Recorder {
    static isTypeSupported(type) { return type === 'audio/mp4'; }
    constructor(stream, {mimeType}) {
      this.stream = stream; this.mimeType = mimeType; this.state = 'inactive';
      recordings.push(this);
    }
    start() { this.state = 'recording'; this.onstart(); }
    stop() { this.state = 'inactive'; }
    async complete(text = 'audio') {
      this.ondataavailable?.({data:new Blob([text], {type:this.mimeType})});
      await this.onstop?.();
    }
  }
  Object.defineProperty(globalThis, 'navigator', {configurable:true, value:{userAgent:'iPhone',mediaDevices:devices}});
  globalThis.MediaRecorder = Recorder;
  globalThis.fetch = async (_url, options) => {
    uploads.push(JSON.parse(options.body));
    return Response.json({text:'Xin chào'});
  };
  state.speech.preferRecording = true;
  state.speech.blobToBase64 = async blob => Buffer.from(await blob.arrayBuffer()).toString('base64');
  t.after(() => {
    for (const [key, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  });
  return {...state, recordings, streams, uploads, devices};
}

test('iPhone defaults to continuous native speech; explicitly enabled recordings release every track', async t => {
  const {speech, sessions, recordings, streams, uploads, finals, statuses} = mockRecordedSpeech(t);
  assert.equal(new SpeechHandler().preferRecording, false);
  assert.equal(new SpeechHandler().continuous, true);
  for (let i = 0; i < 3; i++) {
    await speech.startListening();
    assert.equal(sessions.length, 0, 'do not enter Safari SpeechRecognition');
    assert.equal(statuses.at(-1), 'RECORDING');
    speech.stopListening();
    assert.equal(statuses.at(-1), 'MIC_STOPPING');
    await recordings.at(-1).complete('audio-' + i);
    assert.equal(speech.isListening, false);
    assert.equal(streams.at(-1).getTracks()[0].readyState, 'ended');
    assert.equal(uploads[i].mimeType, 'audio/mp4');
    assert.equal(uploads[i].sourceLanguage, 'vi-VN');
    assert.equal(Buffer.from(uploads[i].audio,'base64').toString(), 'audio-' + i);
  }
  assert.deepEqual(finals, ['Xin chào','Xin chào','Xin chào']);
});

test('cancelled recorder callbacks cannot upload or corrupt a new recording', async t => {
  const {speech, recordings, streams, uploads, errors, statuses} = mockRecordedSpeech(t);
  await speech.startListening();
  const old = recordings[0];
  const late = {data:old.ondataavailable, end:old.onstop, error:old.onerror, start:old.onstart};
  speech.cancelListening();
  assert.equal(streams[0].getTracks()[0].readyState, 'ended');
  await speech.startListening();
  late.data({data:new Blob(['stale'])}); late.error(); late.start(); await late.end();
  assert.equal(statuses.at(-1), 'RECORDING');
  assert.equal(streams[1].getTracks()[0].readyState, 'live');
  speech.stopListening();
  await recordings[1].complete('new');
  assert.equal(uploads.length, 1);
  assert.equal(Buffer.from(uploads[0].audio,'base64').toString(), 'new');
  assert.deepEqual(errors, []);
});

test('late microphone permission releases its stream after cancellation', async t => {
  const {speech, devices, recordings, uploads} = mockRecordedSpeech(t);
  let grant, stopped = false;
  devices.getUserMedia = () => new Promise(resolve => { grant = resolve; });
  const pending = speech.startListening();
  speech.cancelListening();
  grant({getTracks:()=>[{stop:()=>{stopped=true;}}]});
  await pending;
  assert.equal(stopped, true);
  assert.equal(speech.isListening, false);
  assert.equal(recordings.length, 0);
  assert.equal(uploads.length, 0);
});

test('recording failure and missing stop event reset mic and permit retry', async t => {
  const {speech, recordings, streams, uploads, errors, statuses} = mockRecordedSpeech(t);
  await speech.startListening();
  recordings[0].onerror();
  assert.equal(statuses.at(-1), 'IDLE');
  assert.equal(streams[0].getTracks()[0].readyState, 'ended');
  await speech.startListening();
  speech.stopListening();
  t.mock.timers.tick(5000);
  assert.equal(statuses.at(-1), 'IDLE');
  assert.equal(speech.isListening, false);
  assert.equal(streams[1].getTracks()[0].readyState, 'ended');
  assert.deepEqual(errors, ['audio-capture','audio-capture']);
  assert.equal(uploads.length, 0);
  await speech.startListening();
  assert.equal(statuses.at(-1), 'RECORDING');
});

test('recording auto-stops at sixty seconds and reports empty audio', async t => {
  const {speech, recordings, uploads, errors, statuses} = mockRecordedSpeech(t);
  await speech.startListening();
  t.mock.timers.tick(60000);
  assert.equal(statuses.at(-1), 'MIC_STOPPING');
  await recordings[0].complete('');
  assert.equal(statuses.at(-1), 'IDLE');
  assert.equal(speech.isListening, false);
  assert.deepEqual(errors, ['no-speech']);
  assert.equal(uploads.length, 0);
});

test('a missing browser recognizer never silently uploads audio', async t => {
  const {speech, recordings, uploads, errors} = mockRecordedSpeech(t);
  speech.Recognition = null;
  speech.preferRecording = false;
  assert.equal(speech.usesRecordedAudio, false);
  await speech.startListening();
  assert.deepEqual(errors, ['unsupported']);
  assert.equal(recordings.length, 0);
  assert.equal(uploads.length, 0);
});

test('recorded audio API failures reset status and the next utterance succeeds', async t => {
  const {speech, recordings, finals, errors, statuses} = mockRecordedSpeech(t);
  const success = globalThis.fetch;
  globalThis.fetch = async () => Response.json({error:'Provider unavailable'}, {status:503});
  await speech.startListening(); speech.stopListening(); await recordings[0].complete();
  assert.equal(statuses.at(-1), 'IDLE');
  assert.equal(speech.isListening, false);
  assert.equal(errors[0].status, 503);
  globalThis.fetch = success;
  await speech.startListening(); speech.stopListening(); await recordings[1].complete();
  assert.deepEqual(finals, ['Xin chào']);
});

test('permission timeout cannot leave a recording active after a late grant', async t => {
  const {speech, devices, errors} = mockRecordedSpeech(t);
  let grant, stopped = false;
  devices.getUserMedia = () => new Promise(resolve => { grant = resolve; });
  const pending = speech.startListening();
  t.mock.timers.tick(15000);
  assert.equal(speech.isListening, false);
  assert.deepEqual(errors, ['recognition-timeout']);
  grant({getTracks:()=>[{stop:()=>{stopped=true;}}]});
  await pending;
  assert.equal(stopped, true);
});
