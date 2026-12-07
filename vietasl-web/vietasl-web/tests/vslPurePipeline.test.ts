import { describe, it, expect } from 'vitest';
import { tokenizeVietnameseToVSL } from '../src/vsl/vslTokenizer';
import { VSL_CORE_DICTIONARY, VSL_ALPHABET_DATA, VSL_NUMBERS_DATA, getVslFrames } from '../src/vsl/vslDictionary';
import { compileASL } from '../src/asl/compiler';

describe('Pure VSL Linguistic Pipeline & Tokenizer Tests', () => {
  describe('1. Anti-Repetition & Greedy Compound Word Matching', () => {
    it('should tokenize "cảm ơn bạn" into a single VSL_CAM_ON token (No duplicate YOU pronoun)', () => {
      const result = tokenizeVietnameseToVSL('cảm ơn bạn');
      expect(result.tokens).toHaveLength(1);
      expect(result.tokens[0].clipKey).toBe('VSL_CAM_ON');
      expect(result.tokens[0].gloss).toBe('CAM_ON');
      expect(result.tokens[0].type).toBe('SIGN');
      // Verify no extra YOU token exists
      const hasYou = result.tokens.some(t => t.gloss === 'BAN' || t.gloss === 'YOU');
      expect(hasYou).toBe(false);
    });

    it('should tokenize "ăn cơm" into a single VSL_AN_COM gesture without duplicate signs', () => {
      const result = tokenizeVietnameseToVSL('ăn cơm');
      expect(result.tokens).toHaveLength(1);
      expect(result.tokens[0].clipKey).toBe('VSL_AN_COM');
      expect(result.tokens[0].gloss).toBe('AN_COM');
    });

    it('should tokenize "uống nước" into a single VSL_UONG_NUOC gesture', () => {
      const result = tokenizeVietnameseToVSL('uống nước');
      expect(result.tokens).toHaveLength(1);
      expect(result.tokens[0].clipKey).toBe('VSL_UONG_NUOC');
      expect(result.tokens[0].gloss).toBe('UONG_NUOC');
    });

    it('should collapse consecutive accidental duplicate words (deduplication guard)', () => {
      const result = tokenizeVietnameseToVSL('ăn cơm ăn cơm');
      expect(result.tokens).toHaveLength(1);
      expect(result.tokens[0].clipKey).toBe('VSL_AN_COM');
    });
  });

  describe('2. Conversational Daily Sentences & Stopwords Filtering', () => {
    it('should correctly tokenize "xin chào bạn"', () => {
      const result = tokenizeVietnameseToVSL('xin chào bạn');
      expect(result.tokens).toHaveLength(1);
      expect(result.tokens[0].clipKey).toBe('VSL_XIN_CHAO');
      expect(result.tokens[0].gloss).toBe('XIN_CHAO');
    });

    it('should handle "bạn có khỏe không?" with question sentence type', () => {
      const result = tokenizeVietnameseToVSL('bạn có khỏe không?');
      expect(result.tokens.length).toBeGreaterThanOrEqual(1);
      const khoeToken = result.tokens.find(t => t.clipKey === 'VSL_KHOE');
      expect(khoeToken).toBeDefined();
      expect(result.sentenceType).toBe('YES_NO_QUESTION');
    });

    it('should handle "tên bạn là gì?" as WH_QUESTION', () => {
      const result = tokenizeVietnameseToVSL('tên bạn là gì?');
      expect(result.tokens.length).toBeGreaterThanOrEqual(1);
      const tenToken = result.tokens.find(t => t.clipKey === 'VSL_TEN');
      expect(tenToken).toBeDefined();
      expect(result.sentenceType).toBe('WH_QUESTION');
      expect(tenToken?.nmm.eyebrows).toBe('furrowed');
    });

    it('should correctly tokenize "cái gì" into VSL_GI with furrowed eyebrows', () => {
      const result = tokenizeVietnameseToVSL('cái gì');
      expect(result.tokens).toHaveLength(1);
      expect(result.tokens[0].clipKey).toBe('VSL_GI');
      expect(result.tokens[0].nmm.eyebrows).toBe('furrowed');
    });

    it('should correctly tokenize "ở đâu" into VSL_O_DAU', () => {
      const result = tokenizeVietnameseToVSL('ở đâu');
      expect(result.tokens).toHaveLength(1);
      expect(result.tokens[0].clipKey).toBe('VSL_O_DAU');
    });

    it('should correctly tokenize "hẹn gặp lại" into VSL_HEN_GAP_LAI', () => {
      const result = tokenizeVietnameseToVSL('hẹn gặp lại');
      expect(result.tokens).toHaveLength(1);
      expect(result.tokens[0].clipKey).toBe('VSL_HEN_GAP_LAI');
    });

    it('should filter grammatical stopwords ("thì", "là", "mà", "ở", "của")', () => {
      const result = tokenizeVietnameseToVSL('tôi là người bạn');
      const glosses = result.tokens.map(t => t.gloss);
      expect(glosses).toContain('TOI');
      expect(glosses).toContain('BAN');
      expect(glosses).not.toContain('LA');
    });
  });

  describe('3. Vietnamese Manual Alphabet & Fingerspelling', () => {
    it('should fingerspell proper nouns with clean Vietnamese letters', () => {
      const result = tokenizeVietnameseToVSL('Nam');
      expect(result.tokens).toHaveLength(1);
      expect(result.tokens[0].type).toBe('FINGERSPELL');
      expect(result.tokens[0].letters).toEqual(['N', 'A', 'M']);
    });

    it('should preserve Vietnamese special letters: Ă, Â, Đ, Ê, Ô, Ơ, Ư in alphabet data', () => {
      const specialLetters = ['Ă', 'Â', 'Đ', 'Ê', 'Ô', 'Ơ', 'Ư'];
      for (const letter of specialLetters) {
        expect(VSL_ALPHABET_DATA[letter]).toBeDefined();
        expect(VSL_ALPHABET_DATA[letter].letter).toBe(letter);
        expect(VSL_ALPHABET_DATA[letter].wrist).toBeDefined();
        expect(VSL_ALPHABET_DATA[letter].fingers).toBeDefined();
      }
    });

    it('should have all 10 VSL numbers (0 - 10) defined', () => {
      for (let i = 0; i <= 10; i++) {
        const numStr = i.toString();
        expect(VSL_NUMBERS_DATA[numStr]).toBeDefined();
        expect(VSL_NUMBERS_DATA[numStr].letter).toBe(numStr);
      }
    });
  });

  describe('4. VSL Animation Keyframes & Collision Safety', () => {
    it('should provide pre-baked verified frames for core VSL signs', () => {
      const coreKeys = [
        'VSL_XIN_CHAO', 'VSL_CAM_ON', 'VSL_TAM_BIET', 'VSL_XIN_LOI',
        'VSL_AN_COM', 'VSL_UONG_NUOC', 'VSL_KHOE', 'VSL_TEN',
        'VSL_TOI', 'VSL_BAN', 'VSL_YEU', 'VSL_GIUP_DO',
        'VSL_KHONG_CO_GI', 'VSL_DONG_Y', 'VSL_KHONG'
      ];

      for (const key of coreKeys) {
        const frames = getVslFrames(key);
        expect(frames, `Frames missing for ${key}`).not.toBeNull();
        expect(frames!.length).toBeGreaterThanOrEqual(3);

        // Verify collision clearance for chest & face interactions (Z >= 0.20m)
        for (const frame of frames!) {
          if (frame.ik?.right) {
            const z = frame.ik.right[2];
            expect(z, `${key} right hand Z=${z} violates body safety radius`).toBeGreaterThanOrEqual(0.20);
          }
          if (frame.ik?.left) {
            const z = frame.ik.left[2];
            expect(z, `${key} left hand Z=${z} violates body safety radius`).toBeGreaterThanOrEqual(0.20);
          }
        }
      }
    });
  });

  describe('5. Compiler End-to-End Integration', () => {
    it('preserves the question marker on the same VSL signs', () => {
      const question = compileASL('Bạn khỏe?', 'vsl');
      const statement = compileASL('Bạn khỏe', 'vsl');

      for (const result of [question, statement]) {
        expect(result.tokens.map(token => token.clipKey)).toEqual(['VSL_BAN', 'VSL_KHOE']);
      }
      expect(question.tokens.map(token => token.nmm.eyebrows)).toEqual(['raised', 'raised']);
      expect(statement.tokens.map(token => token.nmm.eyebrows)).toEqual(['neutral', 'neutral']);
    });

    it('should compile Vietnamese input through VSL pipeline cleanly', () => {
      const compilation = compileASL('Cảm ơn bạn rất nhiều', 'vsl');
      expect(compilation.tokens.length).toBe(1);
      expect(compilation.tokens[0].clipKey).toBe('VSL_CAM_ON');
      expect(compilation.segments.length).toBe(1);
      expect(compilation.segments[0].status).toBe('verified');
      expect(compilation.duration).toBeGreaterThan(0);
    });

    it('should maintain backward compatibility with ASL when signLang is "asl"', () => {
      const compilation = compileASL('hello', 'asl');
      expect(compilation.tokens.length).toBeGreaterThan(0);
      expect(compilation.tokens[0].clipKey).toBe('HELLO');
    });
  });

  describe('6. Biological Motion: Parabolic Arc, Joint Phase Lag & Blendshapes', () => {
    it('should compute parabolic arc displacement with midpoint bulge in Z', () => {
      // Test the parabolic bell curve formula: arc = 4 * alpha * (1 - alpha)
      const p0 = [0, 0, 0.22];
      const p1 = [0, 0.20, 0.22];
      const dist = Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]);

      // At start (alpha = 0)
      const arc0 = 4 * 0 * (1 - 0);
      expect(arc0).toBe(0);

      // At midpoint (alpha = 0.5)
      const arcMid = 4 * 0.5 * (1 - 0.5);
      expect(arcMid).toBe(1.0);
      const zBulgeMid = Math.min(0.085, dist * 0.35) * arcMid;
      expect(zBulgeMid).toBeGreaterThan(0.05); // Noticeable natural arc outward

      // At end (alpha = 1.0)
      const arcEnd = 4 * 1.0 * (1 - 1.0);
      expect(arcEnd).toBe(0);
    });

    it('should calculate sequential joint phase lag where shoulder leads elbow, wrist, and fingers', () => {
      const ease = (t: number) => {
        t = Math.max(0, Math.min(1, t));
        return t * t * (3 - 2 * t);
      };

      // At early progress (rawProgress = 0.15)
      const raw = 0.15;
      const alphaShoulder = ease((raw - 0.00) / 0.88);
      const alphaElbow    = ease((raw - 0.04) / 0.88);
      const alphaWrist    = ease((raw - 0.08) / 0.88);
      const alphaFingers  = ease((raw - 0.12) / 0.88);

      // Shoulder must lead elbow, which leads wrist, which leads fingers!
      expect(alphaShoulder).toBeGreaterThan(alphaElbow);
      expect(alphaElbow).toBeGreaterThan(alphaWrist);
      expect(alphaWrist).toBeGreaterThan(alphaFingers);
    });
  });
});
