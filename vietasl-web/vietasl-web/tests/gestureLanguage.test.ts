import { expect, it } from 'vitest';
import { compileASLUtterance } from '../src/asl/compiler';
import { resolveGesture, spellingPose } from '../src/asl/resolveGesture';
import { SignLearner } from '../src/asl/signLearner';
import { VSL_ALPHABET_DATA } from '../src/vsl/vslDictionary';
import { FINGERSPELL_POSES } from '../src/asl/fingerspelling';

it('does not borrow a clip when only the other language has it', () => {
  for (const [lang, key] of [['vsl', 'HELLO'], ['asl', 'VSL_CAM_ON']] as const) {
    const result = resolveGesture({ id: '1', type: 'SIGN', signLang: lang, clipKey: key, text: 'Bim', gloss: key });
    expect(result.token.type).toBe('FINGERSPELL');
    expect(result.token.letters).toEqual(['B', 'I', 'M']);
    expect(result.frames).toEqual([]);
  }
  expect(spellingPose('A', 'asl')).toBe(FINGERSPELL_POSES.A);
  expect(spellingPose('A', 'vsl').index).toEqual(VSL_ALPHABET_DATA.A.fingers.index);
});

it('reports the entire word as unsupported when one letter has no pose', () => {
  for (const lang of ['asl', 'vsl'] as const) {
    const result = compileASLUtterance('Mai漢', lang);
    expect(result.segments[0]).toMatchObject({ rawWord: 'mai漢', status: 'unsupported', gloss: 'Chưa có ký hiệu' });
    expect(result.spelledWords).toEqual([]);
  }
  expect(compileASLUtterance('Jazz', 'vsl').segments[0].status).toBe('unsupported');
  expect(compileASLUtterance('Jazz', 'asl').segments[0].status).toBe('fingerspelled');
});

it('keeps learned signs with the same key independent across import, cache and deletion', () => {
  const learner = new SignLearner();
  const entry = learner.teachSign({ word: 'example', signLang: 'vsl', motion: 'tap' });
  learner.importJson(JSON.stringify({ EXAMPLE: entry }));
  const vsl = learner.resolveFrames('EXAMPLE', 'vsl');
  expect(learner.resolveFrames('EXAMPLE', 'asl')).toBeNull();
  learner.teachSign({ word: 'example', signLang: 'asl', motion: 'wave' });
  const copy = new SignLearner();
  copy.importJson(learner.exportJson());
  expect(copy.resolveFrames('EXAMPLE', 'asl')).not.toEqual(vsl);
  copy.deleteSign('EXAMPLE', 'asl');
  expect(copy.resolveFrames('EXAMPLE', 'asl')).toBeNull();
  expect(copy.resolveFrames('EXAMPLE', 'vsl')).toEqual(vsl);
});
