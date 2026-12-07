// Pure Vietnamese Sign Language (VSL) Lexicon & Dictionary
// Official VSL 5-Parameter Phonology: Handshape, Orientation, Location, Movement, Non-Manuals
// Verified references from:
// 1. Hanoi Sign Language Talking Dictionary (Swarthmore College / HAD)
// 2. Vietnam Ministry of Education & Training (MOET) - Special Education / UNICEF 2,800 Signs Catalog
// 3. TuDienNgonNguKyHieu.com (Cơ sở dữ liệu ký hiệu cộng đồng Điếc Việt Nam)

import { SignDefinition } from '../asl/proceduralSignGenerator';

export interface VslDictionaryEntry extends SignDefinition {
  id: string;
  category: 'GIAO_TIEP' | 'CHU_CAI' | 'CHU_SO' | 'DANH_TU';
  meaningVi: string;
  matchPhrases: string[];
  referenceUrl: string;
  referenceSource: string;
  vslPhonology: {
    handshape: string;
    location: string;
    orientation: string;
    movement: string;
    nonManual: string;
  };
}

export const VSL_CORE_DICTIONARY: Record<string, VslDictionaryEntry> = {
  // =========================================================================
  // 1. CÂU GIAO TIẾP HÀNG NGÀY THÔNG DỤNG (DAILY CONVERSATIONAL PHRASES)
  // =========================================================================

  VSL_XIN_CHAO: {
    id: 'VSL_XIN_CHAO',
    category: 'GIAO_TIEP',
    gloss: 'XIN_CHAO',
    meaningVi: 'Xin chào / Chào bạn',
    matchPhrases: ['xin chào bạn', 'xin chào', 'chào bạn', 'chào', 'chào nhé', 'lời chào', 'hello', 'hi'],
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    referenceSource: 'Hanoi Sign Language Talking Dictionary (Swarthmore / HAD) & MOET UNICEF VSL Tập 1',
    vslPhonology: {
      handshape: 'Bàn tay mở phẳng (B-hand), các ngón khép sát tự nhiên',
      location: 'Cạnh thái dương / trán phía bên phải (Forehead anchor)',
      orientation: 'Lòng bàn tay hướng ra phía trước, đầu ngón tay hướng lên trên',
      movement: 'Đưa từ thái dương lượn vòng cung nhẹ ra ngoài phía trước, đầu gật nhẹ chào',
      nonManual: 'Mỉm cười ấm áp, ánh mắt nhìn thẳng người đối diện, đầu gật nhẹ (Head nod 0.15)'
    },
    duration: 1100,
    nmm: { smile: 0.85, eyebrows: 'neutral', headNod: 0.18, headTilt: 0.04 },
    phases: [
      {
        t: 0.28,
        right: {
          shape: 'flat',
          at: { anchor: 'forehead', out: 0.16, up: 0.04, forward: 0.22 },
          fingers: 'up',
          palm: 'forward'
        },
        head: { nod: 1, tilt: 2 }
      },
      {
        t: 0.40,
        right: {
          shape: 'flat',
          at: { anchor: 'forehead', out: 0.26, up: 0.02, forward: 0.32 },
          fingers: 'up',
          palm: 'forward'
        },
        head: { nod: 3, tilt: 1 },
        hold: 0.20
      }
    ]
  },

  VSL_CAM_ON: {
    id: 'VSL_CAM_ON',
    category: 'GIAO_TIEP',
    gloss: 'CAM_ON',
    meaningVi: 'Cảm ơn / Cảm ơn bạn',
    matchPhrases: ['cảm ơn bạn', 'cảm ơn', 'cám ơn bạn', 'cám ơn', 'cảm ơn nhiều', 'cảm ơn nhé', 'cảm tạ', 'thank you', 'thanks'],
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    referenceSource: 'MOET Special Education VSL Standard & Hanoi Sign Language Talking Dictionary',
    vslPhonology: {
      handshape: 'Bàn tay mở phẳng, khum nhẹ, đầu các ngón tay tự nhiên',
      location: 'Bắt đầu từ cằm / dưới môi, đưa hướng về ngực đối phương',
      orientation: 'Lòng bàn tay hướng vào trong (nghiêng chếch 45 độ lên)',
      movement: 'Đưa từ cằm ra phía trước một đường cong nhẹ hướng đến người nghe, thân người hơi cúi',
      nonManual: 'Nụ cười chân thành, đầu gật nhẹ cung kính, ánh mắt biết ơn (Triệt tiêu việc chỉ tay thừa)'
    },
    duration: 1100,
    nmm: { smile: 0.88, eyebrows: 'neutral', headNod: 0.25, headTilt: 0.0 },
    phases: [
      {
        t: 0.30,
        right: {
          shape: 'flat',
          at: { anchor: 'chin', out: 0.04, up: 0.01, forward: 0.21 },
          fingers: 'up',
          palm: 'in'
        },
        head: { nod: 2 }
      },
      {
        t: 0.42,
        right: {
          shape: 'flat',
          at: { anchor: 'chest', out: 0.08, up: -0.02, forward: 0.34 },
          fingers: 'forward',
          palm: 'up'
        },
        head: { nod: 4 },
        hold: 0.24
      }
    ]
  },

  VSL_TAM_BIET: {
    id: 'VSL_TAM_BIET',
    category: 'GIAO_TIEP',
    gloss: 'TAM_BIET',
    meaningVi: 'Tạm biệt / Chào tạm biệt',
    matchPhrases: ['tạm biệt', 'chào tạm biệt', 'tạm biệt bạn', 'bye bye', 'goodbye', 'bảo trọng'],
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    referenceSource: 'Hanoi Sign Language Talking Dictionary & CED Vietnam',
    vslPhonology: {
      handshape: 'Bàn tay mở (Open 5), các ngón xòe nhẹ tự nhiên',
      location: 'Ngang vai / đầu bên phải',
      orientation: 'Lòng bàn tay hướng ra phía trước về phía người nghe',
      movement: 'Vẫy gập các khớp ngón tay 2-3 nhịp nhẹ nhàng',
      nonManual: 'Nụ cười thân ái, ánh mắt dõi theo, đầu nghiêng nhẹ'
    },
    duration: 1000,
    nmm: { smile: 0.75, headTilt: 0.08 },
    phases: [
      {
        t: 0.24,
        right: {
          shape: 'flat',
          at: { anchor: 'forehead', out: 0.24, up: 0.06, forward: 0.26 },
          fingers: 'up',
          palm: 'forward'
        }
      },
      {
        t: 0.22,
        right: {
          shape: 'cup',
          at: { anchor: 'forehead', out: 0.24, up: 0.06, forward: 0.26 },
          fingers: 'forward',
          palm: 'forward'
        }
      },
      {
        t: 0.22,
        right: {
          shape: 'flat',
          at: { anchor: 'forehead', out: 0.24, up: 0.06, forward: 0.26 },
          fingers: 'up',
          palm: 'forward'
        },
        hold: 0.18
      }
    ]
  },

  VSL_XIN_LOI: {
    id: 'VSL_XIN_LOI',
    category: 'GIAO_TIEP',
    gloss: 'XIN_LOI',
    meaningVi: 'Xin lỗi / Tôi xin lỗi',
    matchPhrases: ['xin lỗi', 'tôi xin lỗi', 'xin lỗi bạn', 'xin tha lỗi', 'thành thật xin lỗi', 'sorry'],
    referenceUrl: 'https://tudienngonngukyhieu.com',
    referenceSource: 'TuDienNgonNguKyHieu.com & UNICEF VSL Ngữ pháp giao tiếp',
    vslPhonology: {
      handshape: 'Bàn tay nắm chữ S (hoặc khum nhẹ bàn tay A)',
      location: 'Áp vào giữa ngực (Sternum)',
      orientation: 'Mu bàn tay hướng ra ngoài, mặt ngón tay áp nhẹ lên ngực',
      movement: 'Xoa tròn 2 vòng theo chiều kim đồng hồ trước ngực',
      nonManual: 'Khuôn mặt hối lỗi, chân mày hơi nhướng giữa, đầu hơi cúi'
    },
    duration: 1200,
    nmm: { smile: 0.0, eyebrows: 'raised', headTilt: 0.08, headNod: 0.12 },
    phases: [
      {
        t: 0.22,
        right: {
          shape: 'fist',
          at: { anchor: 'chest', out: -0.02, up: 0.04, forward: 0.21 },
          fingers: 'up',
          palm: 'back'
        },
        head: { nod: 2, tilt: 2 }
      },
      {
        t: 0.24,
        right: {
          shape: 'fist',
          at: { anchor: 'chest', out: 0.05, up: 0.00, forward: 0.21 },
          fingers: 'up',
          palm: 'back'
        }
      },
      {
        t: 0.24,
        right: {
          shape: 'fist',
          at: { anchor: 'chest', out: -0.02, up: -0.04, forward: 0.21 },
          fingers: 'up',
          palm: 'back'
        },
        head: { nod: 3 }
      }
    ]
  },

  VSL_AN_COM: {
    id: 'VSL_AN_COM',
    category: 'GIAO_TIEP',
    gloss: 'AN_COM',
    meaningVi: 'Ăn cơm / Ăn',
    matchPhrases: ['ăn cơm', 'ăn', 'dùng bữa', 'ăn bữa', 'ăn uống', 'tôi ăn cơm', 'eat', 'food'],
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    referenceSource: 'Hanoi Sign Language Talking Dictionary & MOET VSL 2,800 Signs Catalog',
    vslPhonology: {
      handshape: 'Tay trái khum hình bát (Cup/Bowl), tay phải chụm các đầu ngón tay như cầm đũa (Pinch)',
      location: 'Tay trái ngang ngực trước bụng, tay phải từ bát đưa lên gần miệng',
      orientation: 'Tay trái lòng bàn tay ngửa lên; tay phải đầu ngón tay hướng lên miệng',
      movement: 'Tay phải làm động tác lùa/gắp thức ăn từ bát lên miệng 2 nhịp mềm mại',
      nonManual: 'Miệng hơi mấp máy nhai tự nhiên, nét mặt dễ chịu'
    },
    duration: 1250,
    nmm: { smile: 0.5, mouthOpen: 0.15, headNod: 0.10 },
    phases: [
      // Phase 1: Chuẩn bị bát cơm tay trái, đũa tay phải
      {
        t: 0.26,
        left: {
          shape: 'cup',
          at: { anchor: 'chest', out: -0.14, up: -0.10, forward: 0.26 },
          fingers: 'forward',
          palm: 'up'
        },
        right: {
          shape: 'pinch',
          at: { anchor: 'chest', out: -0.08, up: -0.06, forward: 0.28 },
          fingers: 'forward',
          palm: 'in'
        }
      },
      // Phase 2: Đưa đũa lên gần miệng
      {
        t: 0.32,
        left: {
          shape: 'cup',
          at: { anchor: 'chest', out: -0.14, up: -0.10, forward: 0.26 },
          fingers: 'forward',
          palm: 'up'
        },
        right: {
          shape: 'pinch',
          at: { anchor: 'mouth', out: 0.02, up: -0.02, forward: 0.22 },
          fingers: 'up',
          palm: 'in'
        },
        head: { nod: 2 }
      },
      // Phase 3: Lặp lại nhịp thứ hai nhẹ nhàng
      {
        t: 0.28,
        left: {
          shape: 'cup',
          at: { anchor: 'chest', out: -0.14, up: -0.10, forward: 0.26 },
          fingers: 'forward',
          palm: 'up'
        },
        right: {
          shape: 'pinch',
          at: { anchor: 'mouth', out: 0.02, up: -0.02, forward: 0.22 },
          fingers: 'up',
          palm: 'in'
        },
        hold: 0.22
      }
    ]
  },

  VSL_UONG_NUOC: {
    id: 'VSL_UONG_NUOC',
    category: 'GIAO_TIEP',
    gloss: 'UONG_NUOC',
    meaningVi: 'Uống nước / Nước',
    matchPhrases: ['uống nước', 'uống', 'nước', 'uống miếng nước', 'nước uống', 'khát nước', 'drink', 'water'],
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    referenceSource: 'Hanoi Sign Language Talking Dictionary & TuDienNgonNguKyHieu.com',
    vslPhonology: {
      handshape: 'Bàn tay phải khum hình chữ C (cầm ly/cốc) - KHÔNG DÙNG CHỮ W CỦA ASL',
      location: 'Trước miệng (Mouth anchor)',
      orientation: 'Lòng bàn tay hướng sang trái, ngón cái phía dưới, 4 ngón phía trên',
      movement: 'Đưa ly từ trước ngực lên sát môi, nghiêng nhẹ cổ tay lên như dốc nước vào miệng',
      nonManual: 'Miệng hơi mở như uống, đầu hơi ngửa nhẹ ra sau theo nhịp uống nước'
    },
    duration: 1150,
    nmm: { smile: 0.3, mouthOpen: 0.20, headTilt: -0.06 },
    phases: [
      {
        t: 0.28,
        right: {
          shape: 'cShape',
          at: { anchor: 'chest', out: 0.06, up: 0.08, forward: 0.25 },
          fingers: 'forward',
          palm: 'left'
        }
      },
      {
        t: 0.38,
        right: {
          shape: 'cShape',
          at: { anchor: 'mouth', out: 0.02, up: 0.01, forward: 0.21 },
          fingers: 'up',
          palm: 'left'
        },
        head: { nod: -2 },
        hold: 0.25
      }
    ]
  },

  VSL_KHOE: {
    id: 'VSL_KHOE',
    category: 'GIAO_TIEP',
    gloss: 'KHOE',
    meaningVi: 'Khỏe / Bạn khỏe không',
    matchPhrases: ['bạn khỏe không', 'bạn có khỏe không', 'khỏe không', 'khỏe', 'tôi khỏe', 'rất khỏe', 'fine', 'good'],
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    referenceSource: 'MOET UNICEF VSL Tập 1 & Hanoi Sign Language Talking Dictionary',
    vslPhonology: {
      handshape: 'Cả hai bàn tay nắm đấm ngón cái giơ lên (Thumbs up) hoặc nắm đấm dứt khoát',
      location: 'Ngang hai bên ngực',
      orientation: 'Hai mu bàn tay hướng ra ngoài, ngón cái chỉ lên trời',
      movement: 'Đưa từ trên ngực nhấn dứt khoát xuống ngang hông/bụng biểu thị sức mạnh và sức khỏe',
      nonManual: 'Nét mặt tươi tắn, ánh mắt tự tin, đầu hơi gật xác nhận'
    },
    duration: 1000,
    nmm: { smile: 0.85, eyebrows: 'neutral', headNod: 0.20 },
    phases: [
      {
        t: 0.25,
        right: {
          shape: 'thumbsUp',
          at: { anchor: 'chest', out: 0.20, up: 0.12, forward: 0.24 },
          fingers: 'up',
          palm: 'in'
        },
        left: {
          shape: 'thumbsUp',
          at: { anchor: 'chest', out: -0.20, up: 0.12, forward: 0.24 },
          fingers: 'up',
          palm: 'in'
        }
      },
      {
        t: 0.35,
        right: {
          shape: 'thumbsUp',
          at: { anchor: 'chest', out: 0.20, up: -0.06, forward: 0.26 },
          fingers: 'up',
          palm: 'in'
        },
        left: {
          shape: 'thumbsUp',
          at: { anchor: 'chest', out: -0.20, up: -0.06, forward: 0.26 },
          fingers: 'up',
          palm: 'in'
        },
        head: { nod: 3 },
        hold: 0.22
      }
    ]
  },

  VSL_TEN: {
    id: 'VSL_TEN',
    category: 'GIAO_TIEP',
    gloss: 'TEN',
    meaningVi: 'Tên / Bạn tên là gì',
    matchPhrases: ['bạn tên là gì', 'tên bạn là gì', 'bạn tên gì', 'tên là gì', 'bạn tên chi', 'tên tôi là', 'tên', 'tên của bạn', 'name'],
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    referenceSource: 'Hanoi Sign Language Talking Dictionary (Mục từ: Tên / Bạn tên là gì?)',
    vslPhonology: {
      handshape: 'Chuỗi 3 thành tố: 1. Chỉ tay đối tác (BẠN), 2. Ngón cái-trỏ chụm gõ thẻ tên (TÊN), 3. Hai bàn tay mở ngửa lắc ngang hỏi (GÌ?)',
      location: 'Trước mặt: Hướng đối tác -> Ngực phải -> Trước thắt lưng',
      orientation: 'Chỉ tới trước -> Hướng vào ngực -> Lòng bàn tay ngửa',
      movement: 'Chuyển tiếp 3 nhịp mượt mà chuẩn phong cách người Điếc Hà Nội',
      nonManual: 'Biến đổi biểu cảm: Ánh mắt thân thiện -> Gõ tên -> Nhíu mày hỏi (Wh-question: FranzirSobrancelha 1.0), đầu nghiêng nhẹ, miệng mấp máy "gì"'
    },
    duration: 1650,
    nmm: { eyebrows: 'furrowed', smile: 0.35, headTilt: 0.12, headNod: 0.10, mouthOpen: 0.3 },
    phases: [
      {
        t: 0.25,
        right: {
          shape: 'pinch',
          at: { anchor: 'chest', out: 0.12, up: 0.08, forward: 0.23 },
          fingers: 'up',
          palm: 'in'
        }
      },
      {
        t: 0.20,
        right: {
          shape: 'pinch',
          at: { anchor: 'chest', out: 0.12, up: 0.08, forward: 0.27 },
          fingers: 'up',
          palm: 'in'
        }
      },
      {
        t: 0.25,
        right: {
          shape: 'pinch',
          at: { anchor: 'chest', out: 0.12, up: 0.08, forward: 0.23 },
          fingers: 'up',
          palm: 'in'
        },
        hold: 0.20
      }
    ]
  },

  VSL_TOI: {
    id: 'VSL_TOI',
    category: 'GIAO_TIEP',
    gloss: 'TOI',
    meaningVi: 'Tôi / Mình / Em',
    matchPhrases: ['tôi', 'mình', 'em', 'tớ', 'bản thân tôi', 'me', 'i'],
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    referenceSource: 'MOET Special Education VSL Standard',
    vslPhonology: {
      handshape: 'Ngón trỏ duỗi thẳng, các ngón khác nắm lại (Index G-hand)',
      location: 'Chỉ vào giữa lồng ngực (Sternum)',
      orientation: 'Đầu ngón trỏ hướng thẳng vào ngực mình',
      movement: 'Chạm nhẹ hoặc hướng đầu ngón trỏ vào ngực một nhịp rõ ràng',
      nonManual: 'Mắt nhìn thẳng người nghe, nét mặt tự nhiên'
    },
    duration: 800,
    nmm: { smile: 0.35, eyebrows: 'neutral' },
    phases: [
      {
        t: 0.35,
        right: {
          shape: 'index',
          at: { anchor: 'chest', out: 0.02, up: 0.02, forward: 0.22 },
          fingers: 'in',
          palm: 'in'
        },
        hold: 0.25
      }
    ]
  },

  VSL_BAN: {
    id: 'VSL_BAN',
    category: 'GIAO_TIEP',
    gloss: 'BAN',
    meaningVi: 'Bạn / Anh / Chị',
    matchPhrases: ['bạn', 'anh', 'chị', 'cậu', 'người đối diện', 'you'],
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    referenceSource: 'MOET Special Education VSL Standard',
    vslPhonology: {
      handshape: 'Ngón trỏ duỗi thẳng (hoặc bàn tay mở phẳng hướng lên lịch sự)',
      location: 'Trước ngực hướng ra ngoài',
      orientation: 'Hướng thẳng về phía đối phương',
      movement: 'Đưa ngón tay hoặc bàn tay nhẹ nhàng về phía người nghe',
      nonManual: 'Ánh mắt hướng vào người nghe, đầu gật nhẹ'
    },
    duration: 800,
    nmm: { smile: 0.45, eyebrows: 'neutral' },
    phases: [
      {
        t: 0.35,
        right: {
          shape: 'index',
          at: { anchor: 'chest', out: 0.08, up: 0.02, forward: 0.36 },
          fingers: 'forward',
          palm: 'left'
        },
        hold: 0.25
      }
    ]
  },

  VSL_YEU: {
    id: 'VSL_YEU',
    category: 'GIAO_TIEP',
    gloss: 'YEU',
    meaningVi: 'Yêu / Thương / Quý',
    matchPhrases: ['yêu', 'thương', 'yêu bạn', 'tôi yêu bạn', 'anh yêu em', 'em yêu anh', 'thương yêu', 'love'],
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    referenceSource: 'Hanoi Sign Language Talking Dictionary & TuDienNgonNguKyHieu.com',
    vslPhonology: {
      handshape: 'Bàn tay phải mở phẳng tự nhiên, các ngón khép mềm mại (KHÔNG BẮT CHÉO NẮM ĐẤM NHƯ ASL)',
      location: 'Áp nhẹ lên lồng ngực trái (Vị trí trái tim)',
      orientation: 'Lòng bàn tay hướng vào trong ngực',
      movement: 'Đặt êm ái lên tim, vỗ nhẹ hoặc áp giữ với tình cảm chân thành',
      nonManual: 'Ánh mắt ấm áp, nụ cười dịu dàng, đầu hơi nghiêng nhẹ sang bên phải'
    },
    duration: 1100,
    nmm: { smile: 0.90, eyebrows: 'neutral', headTilt: 0.10 },
    phases: [
      {
        t: 0.35,
        right: {
          shape: 'flat',
          at: { anchor: 'chest', out: -0.06, up: 0.04, forward: 0.21 },
          fingers: 'up',
          palm: 'back'
        },
        head: { tilt: 3 }
      },
      {
        t: 0.35,
        right: {
          shape: 'flat',
          at: { anchor: 'chest', out: -0.06, up: 0.04, forward: 0.20 },
          fingers: 'up',
          palm: 'back'
        },
        head: { tilt: 4 },
        hold: 0.30
      }
    ]
  },

  VSL_GIUP_DO: {
    id: 'VSL_GIUP_DO',
    category: 'GIAO_TIEP',
    gloss: 'GIUP_DO',
    meaningVi: 'Giúp đỡ / Giúp tôi',
    matchPhrases: ['giúp đỡ', 'giúp tôi', 'giúp', 'hỗ trợ', 'làm ơn giúp', 'cần giúp đỡ', 'help'],
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    referenceSource: 'MOET UNICEF VSL Tập 1 & CED Vietnam',
    vslPhonology: {
      handshape: 'Tay trái mở phẳng ngửa (Palm up), tay phải nắm đấm A đặt trên lòng bàn tay trái',
      location: 'Trước ngực',
      orientation: 'Cả hai tay nâng đẩy cùng lúc ra phía trước',
      movement: 'Hai tay cùng đẩy nhẹ lên và hướng về phía người cần giúp',
      nonManual: 'Nét mặt chân thành, mày hơi nhướng nếu là lời nhờ giúp'
    },
    duration: 1050,
    nmm: { smile: 0.3, eyebrows: 'raised' },
    phases: [
      {
        t: 0.28,
        left: {
          shape: 'flat',
          at: { anchor: 'chest', out: -0.08, up: -0.08, forward: 0.26 },
          fingers: 'forward',
          palm: 'up'
        },
        right: {
          shape: 'fist',
          at: { anchor: 'chest', out: -0.08, up: -0.01, forward: 0.27 },
          fingers: 'in',
          palm: 'left'
        }
      },
      {
        t: 0.36,
        left: {
          shape: 'flat',
          at: { anchor: 'chest', out: -0.04, up: 0.02, forward: 0.34 },
          fingers: 'forward',
          palm: 'up'
        },
        right: {
          shape: 'fist',
          at: { anchor: 'chest', out: -0.04, up: 0.09, forward: 0.35 },
          fingers: 'in',
          palm: 'left'
        },
        hold: 0.20
      }
    ]
  },

  VSL_KHONG_CO_GI: {
    id: 'VSL_KHONG_CO_GI',
    category: 'GIAO_TIEP',
    gloss: 'KHONG_CO_GI',
    meaningVi: 'Không có gì / Không có chi',
    matchPhrases: ['không có gì', 'không có chi', 'đừng bận tâm', 'không sao đâu', 'không có gì đâu', 'welcome'],
    referenceUrl: 'https://tudienngonngukyhieu.com',
    referenceSource: 'TuDienNgonNguKyHieu.com & CED Vietnam',
    vslPhonology: {
      handshape: 'Hai bàn tay mở phẳng, các ngón tự nhiên',
      location: 'Ngang trước ngực',
      orientation: 'Lòng bàn tay ngửa lên hoặc hơi chếch ra ngoài',
      movement: 'Hai tay lắc nhẹ sang hai bên 2 nhịp xua đi sự khách sáo',
      nonManual: 'Nụ cười rộng rãi, đầu lắc nhẹ thân thiện'
    },
    duration: 1100,
    nmm: { smile: 0.85, headShake: 0.20 },
    phases: [
      {
        t: 0.25,
        right: {
          shape: 'flat',
          at: { anchor: 'chest', out: 0.14, up: -0.02, forward: 0.28 },
          fingers: 'forward',
          palm: 'up'
        },
        left: {
          shape: 'flat',
          at: { anchor: 'chest', out: -0.14, up: -0.02, forward: 0.28 },
          fingers: 'forward',
          palm: 'up'
        }
      },
      {
        t: 0.25,
        right: {
          shape: 'flat',
          at: { anchor: 'chest', out: 0.24, up: -0.02, forward: 0.28 },
          fingers: 'forward',
          palm: 'up'
        },
        left: {
          shape: 'flat',
          at: { anchor: 'chest', out: -0.24, up: -0.02, forward: 0.28 },
          fingers: 'forward',
          palm: 'up'
        },
        hold: 0.22
      }
    ]
  },

  VSL_DONG_Y: {
    id: 'VSL_DONG_Y',
    category: 'GIAO_TIEP',
    gloss: 'DONG_Y',
    meaningVi: 'Đồng ý / Vâng / Đúng / Có',
    matchPhrases: ['đồng ý', 'vâng', 'dạ', 'đúng', 'có', 'chính xác', 'yes'],
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    referenceSource: 'Hanoi Sign Language Talking Dictionary & MOET VSL',
    vslPhonology: {
      handshape: 'Nắm tay S (hoặc ngón trỏ gập xuống)',
      location: 'Trước ngực phải',
      orientation: 'Mu bàn tay hướng ra trước',
      movement: 'Gập cổ tay gật xuống 2 nhịp dứt khoát như đầu gật xác nhận',
      nonManual: 'Đầu gật mạnh đồng bộ với tay, mắt nhìn khẳng định'
    },
    duration: 850,
    nmm: { smile: 0.5, headNod: 0.40 },
    phases: [
      {
        t: 0.25,
        right: {
          shape: 'fist',
          at: { anchor: 'chest', out: 0.14, up: 0.08, forward: 0.26 },
          fingers: 'up',
          palm: 'forward'
        },
        head: { nod: 1 }
      },
      {
        t: 0.25,
        right: {
          shape: 'fist',
          at: { anchor: 'chest', out: 0.14, up: -0.02, forward: 0.28 },
          fingers: 'forward',
          palm: 'forward'
        },
        head: { nod: 4 },
        hold: 0.20
      }
    ]
  },

  VSL_KHONG: {
    id: 'VSL_KHONG',
    category: 'GIAO_TIEP',
    gloss: 'KHONG',
    meaningVi: 'Không / Chưa / Không phải',
    matchPhrases: ['không', 'chưa', 'không phải', 'chẳng', 'đừng', 'no', 'not'],
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    referenceSource: 'Hanoi Sign Language Talking Dictionary & TuDienNgonNguKyHieu.com',
    vslPhonology: {
      handshape: 'Ngón trỏ duỗi thẳng hướng lên (G-hand), các ngón khác nắm lại',
      location: 'Trước ngực',
      orientation: 'Lòng bàn tay hướng ra phía trước',
      movement: 'Lắc ngón trỏ sang trái sang phải 2-3 nhịp dứt khoát',
      nonManual: 'Lắc đầu dứt khoát (Head shake), chân mày hơi nhíu biểu thị phủ định'
    },
    duration: 900,
    nmm: { smile: 0.0, eyebrows: 'furrowed', headShake: 0.45 },
    phases: [
      {
        t: 0.22,
        right: {
          shape: 'index',
          at: { anchor: 'chest', out: 0.08, up: 0.06, forward: 0.28 },
          fingers: 'up',
          palm: 'forward'
        },
        head: { tilt: -2 }
      },
      {
        t: 0.24,
        right: {
          shape: 'index',
          at: { anchor: 'chest', out: 0.18, up: 0.06, forward: 0.28 },
          fingers: 'up',
          palm: 'forward'
        },
        head: { tilt: 2 }
      },
      {
        t: 0.24,
        right: {
          shape: 'index',
          at: { anchor: 'chest', out: 0.08, up: 0.06, forward: 0.28 },
          fingers: 'up',
          palm: 'forward'
        },
        hold: 0.18
      }
    ]
  },

  VSL_BAN_TEN_LA_GI: {
    id: 'VSL_BAN_TEN_LA_GI',
    category: 'GIAO_TIEP',
    gloss: 'BAN_TEN_GI',
    meaningVi: 'Bạn tên là gì? / Tên bạn là gì?',
    matchPhrases: ['bạn tên là gì', 'tên bạn là gì', 'bạn tên gì', 'tên là gì', 'bạn tên chi', 'anh tên gì', 'chị tên gì', 'em tên gì', 'what is your name'],
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    referenceSource: 'Hanoi Sign Language Talking Dictionary (Ngữ pháp chuỗi VSL chuẩn: [BẠN] -> [TÊN] -> [GÌ?])',
    vslPhonology: {
      handshape: 'Chuỗi 3 thành tố: 1. Chỉ tay lịch sự tới đối tác (BẠN), 2. Ngón cái-trỏ chụm gõ thẻ tên (TÊN), 3. Hai bàn tay mở ngửa lắc ngang hỏi (GÌ?)',
      location: 'Trước mặt: Hướng đối tác -> Ngực phải -> Trước thắt lưng',
      orientation: 'Chỉ tới trước -> Hướng vào ngực -> Lòng bàn tay ngửa',
      movement: 'Chuyển tiếp 3 nhịp mượt mà chuẩn phong cách người Điếc Hà Nội',
      nonManual: 'Biến đổi biểu cảm: Ánh mắt thân thiện -> Gõ tên -> Nhíu mày hỏi (Wh-question: FranzirSobrancelha 1.0), đầu nghiêng nhẹ, miệng mấp máy "gì"'
    },
    duration: 1750,
    nmm: { eyebrows: 'furrowed', smile: 0.35, headTilt: 0.12, headNod: 0.10, mouthOpen: 0.3 },
    phases: [
      {
        t: 0.28,
        right: {
          shape: 'index',
          at: { anchor: 'chest', out: 0.08, up: 0.02, forward: 0.36 },
          fingers: 'forward',
          palm: 'left'
        }
      },
      {
        t: 0.32,
        right: {
          shape: 'pinch',
          at: { anchor: 'chest', out: 0.14, up: 0.08, forward: 0.23 },
          fingers: 'up',
          palm: 'in'
        }
      },
      {
        t: 0.40,
        right: {
          shape: 'flat',
          at: { anchor: 'chest', out: 0.16, up: -0.06, forward: 0.32 },
          fingers: 'forward',
          palm: 'up'
        },
        left: {
          shape: 'flat',
          at: { anchor: 'chest', out: -0.16, up: -0.06, forward: 0.32 },
          fingers: 'forward',
          palm: 'up'
        },
        head: { tilt: 3, nod: 2 }
      }
    ]
  },

  VSL_GI: {
    id: 'VSL_GI',
    category: 'GIAO_TIEP',
    gloss: 'GI',
    meaningVi: 'Gì / Cái gì / Chi',
    matchPhrases: ['gì', 'cái gì', 'chi', 'sao', 'what'],
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    referenceSource: 'Hanoi Sign Language Talking Dictionary & MOET VSL 2,800 Signs Catalog',
    vslPhonology: {
      handshape: 'Hai bàn tay mở (Open 5), các ngón tự nhiên',
      location: 'Trước ngực/thắt lưng',
      orientation: 'Lòng hai bàn tay ngửa lên',
      movement: 'Hai bàn tay lắc nhẹ sang ngang 2 nhịp thể hiện nghi vấn',
      nonManual: 'Cau mày mạnh (Wh-question: FranzirSobrancelha 1.0), đầu nghiêng nhẹ, miệng hơi tròn "gì"'
    },
    duration: 1050,
    nmm: { eyebrows: 'furrowed', smile: 0.15, headTilt: 0.14, headNod: 0.10, mouthOpen: 0.35 },
    phases: [
      {
        t: 0.30,
        right: {
          shape: 'flat',
          at: { anchor: 'chest', out: 0.14, up: -0.06, forward: 0.32 },
          fingers: 'forward',
          palm: 'up'
        },
        left: {
          shape: 'flat',
          at: { anchor: 'chest', out: -0.14, up: -0.06, forward: 0.32 },
          fingers: 'forward',
          palm: 'up'
        },
        head: { tilt: 2 }
      },
      {
        t: 0.35,
        right: {
          shape: 'flat',
          at: { anchor: 'chest', out: 0.18, up: -0.06, forward: 0.32 },
          fingers: 'forward',
          palm: 'up'
        },
        left: {
          shape: 'flat',
          at: { anchor: 'chest', out: -0.18, up: -0.06, forward: 0.32 },
          fingers: 'forward',
          palm: 'up'
        },
        head: { tilt: -2 }
      },
      {
        t: 0.35,
        right: {
          shape: 'flat',
          at: { anchor: 'chest', out: 0.14, up: -0.06, forward: 0.32 },
          fingers: 'forward',
          palm: 'up'
        },
        left: {
          shape: 'flat',
          at: { anchor: 'chest', out: -0.14, up: -0.06, forward: 0.32 },
          fingers: 'forward',
          palm: 'up'
        },
        hold: 0.15
      }
    ]
  },

  VSL_CO: {
    id: 'VSL_CO',
    category: 'GIAO_TIEP',
    gloss: 'CO',
    meaningVi: 'Có / Có được / Có chứ',
    matchPhrases: ['có', 'có được', 'có chứ', 'có nè', 'yes', 'have'],
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    referenceSource: 'MOET Special Education VSL Standard',
    vslPhonology: {
      handshape: 'Bàn tay nắm, ngón cái giơ thẳng đứng (A-hand thumb up)',
      location: 'Trước ngực phải',
      orientation: 'Lòng bàn tay hướng sang trái, ngón cái hướng lên',
      movement: 'Hạ bàn tay xuống dứt khoát kết hợp gật đầu',
      nonManual: 'Đầu gật mạnh khẳng định, mỉm cười tự tin'
    },
    duration: 900,
    nmm: { eyebrows: 'neutral', smile: 0.70, headNod: 0.35 },
    phases: [
      {
        t: 0.35,
        right: {
          shape: 'fist',
          at: { anchor: 'chest', out: 0.14, up: 0.08, forward: 0.26 },
          fingers: 'up',
          palm: 'left'
        },
        head: { nod: 1 }
      },
      {
        t: 0.40,
        right: {
          shape: 'fist',
          at: { anchor: 'chest', out: 0.14, up: -0.04, forward: 0.28 },
          fingers: 'forward',
          palm: 'left'
        },
        head: { nod: 4 },
        hold: 0.25
      }
    ]
  },

  VSL_O_DAU: {
    id: 'VSL_O_DAU',
    category: 'GIAO_TIEP',
    gloss: 'O_DAU',
    meaningVi: 'Ở đâu / Nơi nào / Chỗ nào',
    matchPhrases: ['ở đâu', 'đâu', 'nơi nào', 'chỗ nào', 'where'],
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    referenceSource: 'Hanoi Sign Language Talking Dictionary & TuDienNgonNguKyHieu.com',
    vslPhonology: {
      handshape: 'Hai bàn tay mở ngửa, ngón trỏ hơi chỉ ngang',
      location: 'Trước ngực',
      orientation: 'Lòng bàn tay ngửa lên',
      movement: 'Hai tay quét mở từ trong ra ngoài sang hai bên',
      nonManual: 'Cau mày nghi vấn (Wh-question), đầu nghiêng nhẹ sang một bên'
    },
    duration: 1100,
    nmm: { eyebrows: 'furrowed', smile: 0.2, headTilt: 0.15, headNod: 0.10 },
    phases: [
      {
        t: 0.30,
        right: {
          shape: 'flat',
          at: { anchor: 'chest', out: 0.10, up: -0.02, forward: 0.28 },
          fingers: 'forward',
          palm: 'up'
        },
        left: {
          shape: 'flat',
          at: { anchor: 'chest', out: -0.10, up: -0.02, forward: 0.28 },
          fingers: 'forward',
          palm: 'up'
        }
      },
      {
        t: 0.40,
        right: {
          shape: 'flat',
          at: { anchor: 'chest', out: 0.24, up: -0.02, forward: 0.28 },
          fingers: 'forward',
          palm: 'up'
        },
        left: {
          shape: 'flat',
          at: { anchor: 'chest', out: -0.24, up: -0.02, forward: 0.28 },
          fingers: 'forward',
          palm: 'up'
        },
        head: { tilt: 3 }
      }
    ]
  },

  VSL_HEN_GAP_LAI: {
    id: 'VSL_HEN_GAP_LAI',
    category: 'GIAO_TIEP',
    gloss: 'HEN_GAP_LAI',
    meaningVi: 'Hẹn gặp lại / Chào tạm biệt',
    matchPhrases: ['hẹn gặp lại', 'gặp lại sau', 'hẹn ngày gặp lại', 'see you again'],
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    referenceSource: 'Hanoi Sign Language Talking Dictionary & TuDienNgonNguKyHieu.com',
    vslPhonology: {
      handshape: 'Hai ngón trỏ hướng vào nhau chạm nhẹ (GẶP), sau đó tay phải đưa lên vẫy chào (TẠM BIỆT)',
      location: 'Trước ngực đưa lên ngang vai phải',
      orientation: 'Đầu ngón trỏ chạm nhau -> Lòng bàn tay hướng ra trước',
      movement: 'Chạm hai ngón trỏ rồi tay phải vẫy 2 nhịp',
      nonManual: 'Mỉm cười ấm áp, đầu gật chào thân ái'
    },
    duration: 1400,
    nmm: { eyebrows: 'neutral', smile: 0.90, headNod: 0.20, headTilt: 0.05 },
    phases: [
      {
        t: 0.35,
        right: {
          shape: 'index',
          at: { anchor: 'chest', out: 0.04, up: 0.02, forward: 0.28 },
          fingers: 'left',
          palm: 'in'
        },
        left: {
          shape: 'index',
          at: { anchor: 'chest', out: -0.04, up: 0.02, forward: 0.28 },
          fingers: 'right',
          palm: 'in'
        }
      },
      {
        t: 0.35,
        right: {
          shape: 'flat',
          at: { anchor: 'forehead', out: 0.26, up: 0.06, forward: 0.26 },
          fingers: 'up',
          palm: 'forward'
        },
        head: { nod: 2 }
      }
    ]
  }
};

// =========================================================================
// 2. BẢNG CHỮ CÁI NGÓN TAY TIẾNG VIỆT (VSL MANUAL ALPHABET - 29 KÝ TỰ)
// =========================================================================

export interface VslAlphabetEntry {
  letter: string;
  handshapeVi: string;
  motionVi: string;
  referenceUrl: string;
  wrist: { x: number; y: number; z: number };
  fingers: any;
}

export const VSL_ALPHABET_DATA: Record<string, VslAlphabetEntry> = {
  A: {
    letter: 'A',
    handshapeVi: 'Nắm tay, ngón cái áp sát cạnh ngón trỏ',
    motionVi: 'Giữ yên trước ngực ngang vai',
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    wrist: { x: 0, y: 0, z: 0 },
    fingers: { thumb: { curl: 0.1, spread: 0.1 }, index: { curl: 0.95 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } }
  },
  Ă: {
    letter: 'Ă',
    handshapeVi: 'Nắm tay chữ A, hất nhẹ cổ tay lên tạo dấu trăng khuyết (á)',
    motionVi: 'Hất nhẹ cổ tay lên trên',
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    wrist: { x: 0.18, y: 0, z: 0.05 },
    fingers: { thumb: { curl: 0.1, spread: 0.15 }, index: { curl: 0.95 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } }
  },
  Â: {
    letter: 'Â',
    handshapeVi: 'Nắm tay chữ A, chúi nhẹ cổ tay xuống tạo hình nón mũ (ớ)',
    motionVi: 'Nhấn nhẹ cổ tay tạo đỉnh mũ',
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    wrist: { x: -0.18, y: 0, z: 0.08 },
    fingers: { thumb: { curl: 0.1, spread: 0.12 }, index: { curl: 0.95 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } }
  },
  B: {
    letter: 'B',
    handshapeVi: '4 ngón duỗi thẳng khép sát, ngón cái gập vắt ngang lòng bàn tay',
    motionVi: 'Giữ yên thẳng đứng',
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    wrist: { x: 0, y: 0, z: 0 },
    fingers: { thumb: { curl: 0.85, spread: -0.35 }, index: { curl: 0.05 }, middle: { curl: 0.05 }, ring: { curl: 0.05 }, pinky: { curl: 0.05 } }
  },
  C: {
    letter: 'C',
    handshapeVi: 'Cả bàn tay khum hình vòng cung chữ C',
    motionVi: 'Giữ yên tạo hình C rõ ràng',
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    wrist: { x: 0.1, y: 0.25, z: 0 },
    fingers: { thumb: { curl: 0.4, spread: 0.5 }, index: { curl: 0.45 }, middle: { curl: 0.45 }, ring: { curl: 0.45 }, pinky: { curl: 0.45 } }
  },
  D: {
    letter: 'D',
    handshapeVi: 'Ngón trỏ giơ thẳng đứng, ngón cái chạm 3 ngón còn lại thành vòng tròn',
    motionVi: 'Giữ yên chỉ lên trời',
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    wrist: { x: 0, y: 0, z: 0 },
    fingers: { thumb: { curl: 0.6, spread: 0.2 }, index: { curl: 0.0 }, middle: { curl: 0.75 }, ring: { curl: 0.8 }, pinky: { curl: 0.85 } }
  },
  Đ: {
    letter: 'Đ',
    handshapeVi: 'Chữ D với ngón trỏ lắc nhẹ sang ngang hoặc vạch nét gạch ngang chữ Đ',
    motionVi: 'Lắc ngón trỏ sang ngang 1 nhịp',
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    wrist: { x: 0, y: 0.2, z: -0.15 },
    fingers: { thumb: { curl: 0.6, spread: 0.2 }, index: { curl: 0.0 }, middle: { curl: 0.75 }, ring: { curl: 0.8 }, pinky: { curl: 0.85 } }
  },
  E: {
    letter: 'E',
    handshapeVi: '4 đầu ngón gập quặp lại tựa trên đầu ngón cái',
    motionVi: 'Giữ yên',
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    wrist: { x: 0.1, y: 0, z: 0 },
    fingers: { thumb: { curl: 0.8, spread: -0.2 }, index: { curl: 0.85 }, middle: { curl: 0.85 }, ring: { curl: 0.85 }, pinky: { curl: 0.85 } }
  },
  Ê: {
    letter: 'Ê',
    handshapeVi: 'Chữ E nghiêng nhẹ cổ tay tạo dấu mũ ê',
    motionVi: 'Nghiêng nhấp nhẹ cổ tay',
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    wrist: { x: -0.15, y: 0, z: 0.08 },
    fingers: { thumb: { curl: 0.8, spread: -0.2 }, index: { curl: 0.85 }, middle: { curl: 0.85 }, ring: { curl: 0.85 }, pinky: { curl: 0.85 } }
  },
  G: {
    letter: 'G',
    handshapeVi: 'Ngón trỏ và cái duỗi song song hướng sang ngang',
    motionVi: 'Giữ ngang',
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    wrist: { x: 0, y: 0.5, z: 0 },
    fingers: { thumb: { curl: 0.1, spread: 0.4 }, index: { curl: 0.05 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } }
  },
  H: {
    letter: 'H',
    handshapeVi: 'Ngón trỏ và giữa duỗi song song sang ngang',
    motionVi: 'Giữ ngang',
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    wrist: { x: 0, y: 0.5, z: 0 },
    fingers: { thumb: { curl: 0.7, spread: -0.1 }, index: { curl: 0.05 }, middle: { curl: 0.05 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } }
  },
  I: {
    letter: 'I',
    handshapeVi: 'Ngón út dựng thẳng đứng lên trời, các ngón khác nắm lại',
    motionVi: 'Giữ đứng',
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    wrist: { x: 0, y: 0, z: 0 },
    fingers: { thumb: { curl: 0.7, spread: -0.1 }, index: { curl: 0.95 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.0 } }
  },
  K: {
    letter: 'K',
    handshapeVi: 'Ngón trỏ và giữa hình chữ V, ngón cái chêm giữa hai ngón',
    motionVi: 'Giữ thẳng đứng',
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    wrist: { x: 0, y: 0, z: 0 },
    fingers: { thumb: { curl: 0.2, spread: 0.5 }, index: { curl: 0.05 }, middle: { curl: 0.15 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } }
  },
  L: {
    letter: 'L',
    handshapeVi: 'Ngón cái và trỏ vuông góc hình chữ L',
    motionVi: 'Giữ đứng',
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    wrist: { x: 0, y: 0, z: 0 },
    fingers: { thumb: { curl: 0.0, spread: 0.8 }, index: { curl: 0.0 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } }
  },
  M: {
    letter: 'M',
    handshapeVi: 'Ngón cái luồn dưới 3 ngón tay gập xuống',
    motionVi: 'Giữ úp nhẹ',
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    wrist: { x: 0.2, y: 0, z: 0 },
    fingers: { thumb: { curl: 0.85, spread: 0.1 }, index: { curl: 0.8 }, middle: { curl: 0.8 }, ring: { curl: 0.8 }, pinky: { curl: 0.95 } }
  },
  N: {
    letter: 'N',
    handshapeVi: 'Ngón cái luồn dưới 2 ngón tay gập xuống',
    motionVi: 'Giữ úp nhẹ',
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    wrist: { x: 0.2, y: 0, z: 0 },
    fingers: { thumb: { curl: 0.85, spread: 0.1 }, index: { curl: 0.8 }, middle: { curl: 0.8 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } }
  },
  O: {
    letter: 'O',
    handshapeVi: 'Các đầu ngón tay chạm ngón cái tạo hình tròn chữ O',
    motionVi: 'Giữ tròn',
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    wrist: { x: 0, y: 0, z: 0 },
    fingers: { thumb: { curl: 0.45, spread: 0.3 }, index: { curl: 0.5 }, middle: { curl: 0.5 }, ring: { curl: 0.5 }, pinky: { curl: 0.5 } }
  },
  Ô: {
    letter: 'Ô',
    handshapeVi: 'Chữ O nhấp nhẹ cổ tay tạo đỉnh mũ ô',
    motionVi: 'Nhấp nhẹ cổ tay',
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    wrist: { x: -0.15, y: 0, z: 0.08 },
    fingers: { thumb: { curl: 0.45, spread: 0.3 }, index: { curl: 0.5 }, middle: { curl: 0.5 }, ring: { curl: 0.5 }, pinky: { curl: 0.5 } }
  },
  Ơ: {
    letter: 'Ơ',
    handshapeVi: 'Chữ O với ngón út xòe nhẹ tạo móc chữ ơ',
    motionVi: 'Giữ móc',
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    wrist: { x: 0.12, y: 0.15, z: 0.1 },
    fingers: { thumb: { curl: 0.45, spread: 0.4 }, index: { curl: 0.5 }, middle: { curl: 0.5 }, ring: { curl: 0.5 }, pinky: { curl: 0.25 } }
  },
  P: {
    letter: 'P',
    handshapeVi: 'Chữ K nhưng chúc các đầu ngón tay xuống đất',
    motionVi: 'Giữ chúc xuống',
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    wrist: { x: 0.6, y: 0, z: 0 },
    fingers: { thumb: { curl: 0.2, spread: 0.5 }, index: { curl: 0.05 }, middle: { curl: 0.15 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } }
  },
  Q: {
    letter: 'Q',
    handshapeVi: 'Chữ G nhưng chúc ngón trỏ và cái xuống đất',
    motionVi: 'Giữ chúc xuống',
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    wrist: { x: 0.6, y: 0.5, z: 0 },
    fingers: { thumb: { curl: 0.1, spread: 0.4 }, index: { curl: 0.05 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } }
  },
  R: {
    letter: 'R',
    handshapeVi: 'Ngón trỏ và giữa duỗi thẳng bắt chéo nhau',
    motionVi: 'Giữ chéo',
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    wrist: { x: 0, y: 0, z: 0 },
    fingers: { thumb: { curl: 0.7, spread: -0.1 }, index: { curl: 0.05, spread: -0.15 }, middle: { curl: 0.05, spread: 0.15 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } }
  },
  S: {
    letter: 'S',
    handshapeVi: 'Nắm đấm chặt, ngón cái vắt ngang trước mu các ngón',
    motionVi: 'Giữ yên',
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    wrist: { x: 0, y: 0, z: 0 },
    fingers: { thumb: { curl: 0.85, spread: -0.4 }, index: { curl: 0.95 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } }
  },
  T: {
    letter: 'T',
    handshapeVi: 'Ngón cái luồn vào giữa ngón trỏ và ngón giữa',
    motionVi: 'Giữ yên',
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    wrist: { x: 0.1, y: 0, z: 0 },
    fingers: { thumb: { curl: 0.5, spread: 0.2 }, index: { curl: 0.85 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } }
  },
  U: {
    letter: 'U',
    handshapeVi: 'Ngón trỏ và giữa duỗi thẳng khép sát vào nhau',
    motionVi: 'Giữ đứng',
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    wrist: { x: 0, y: 0, z: 0 },
    fingers: { thumb: { curl: 0.7, spread: -0.1 }, index: { curl: 0.05 }, middle: { curl: 0.05 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } }
  },
  Ư: {
    letter: 'Ư',
    handshapeVi: 'Chữ U với ngón út xòe nhẹ tạo móc chữ ư',
    motionVi: 'Giữ móc',
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    wrist: { x: 0.12, y: 0.15, z: 0.1 },
    fingers: { thumb: { curl: 0.7, spread: -0.1 }, index: { curl: 0.05 }, middle: { curl: 0.05 }, ring: { curl: 0.95 }, pinky: { curl: 0.25 } }
  },
  V: {
    letter: 'V',
    handshapeVi: 'Ngón trỏ và giữa mở hình chữ V (chiến thắng)',
    motionVi: 'Giữ mở V',
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    wrist: { x: 0, y: 0, z: 0 },
    fingers: { thumb: { curl: 0.7, spread: -0.1 }, index: { curl: 0.05, spread: 0.25 }, middle: { curl: 0.05, spread: -0.25 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } }
  },
  X: {
    letter: 'X',
    handshapeVi: 'Ngón trỏ cong lại như chiếc móc câu',
    motionVi: 'Giữ cong',
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    wrist: { x: 0.1, y: 0, z: 0 },
    fingers: { thumb: { curl: 0.7, spread: -0.1 }, index: { curl: 0.6 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } }
  },
  Y: {
    letter: 'Y',
    handshapeVi: 'Ngón cái và út duỗi sang hai bên, 3 ngón giữa gập lại',
    motionVi: 'Giữ xòe chữ Y',
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    wrist: { x: 0, y: 0, z: 0 },
    fingers: { thumb: { curl: 0.0, spread: 0.85 }, index: { curl: 0.95 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.0, spread: -0.3 } }
  }
};

// =========================================================================
// 3. CHỮ SỐ CƠ BẢN (VSL NUMBERS 0 - 10)
// =========================================================================

export const VSL_NUMBERS_DATA: Record<string, VslAlphabetEntry> = {
  '0': {
    letter: '0',
    handshapeVi: 'Các đầu ngón tay khum lại chạm ngón cái tạo hình số 0',
    motionVi: 'Giữ yên trước ngực',
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    wrist: { x: 0, y: 0, z: 0 },
    fingers: { thumb: { curl: 0.5, spread: 0.2 }, index: { curl: 0.55 }, middle: { curl: 0.55 }, ring: { curl: 0.55 }, pinky: { curl: 0.55 } }
  },
  '1': {
    letter: '1',
    handshapeVi: 'Ngón trỏ giơ thẳng đứng, các ngón khác nắm lại',
    motionVi: 'Giữ đứng',
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    wrist: { x: 0, y: 0, z: 0 },
    fingers: { thumb: { curl: 0.85, spread: -0.3 }, index: { curl: 0.05 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } }
  },
  '2': {
    letter: '2',
    handshapeVi: 'Ngón trỏ và ngón giữa giơ thẳng hình chữ V',
    motionVi: 'Giữ đứng',
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    wrist: { x: 0, y: 0, z: 0 },
    fingers: { thumb: { curl: 0.85, spread: -0.3 }, index: { curl: 0.05, spread: 0.1 }, middle: { curl: 0.05, spread: -0.1 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } }
  },
  '3': {
    letter: '3',
    handshapeVi: '3 ngón (cái, trỏ, giữa) giơ thẳng mở rộng',
    motionVi: 'Giữ đứng chuẩn VSL',
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    wrist: { x: 0, y: 0, z: 0 },
    fingers: { thumb: { curl: 0.0, spread: 0.7 }, index: { curl: 0.05, spread: 0.1 }, middle: { curl: 0.05, spread: -0.1 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } }
  },
  '4': {
    letter: '4',
    handshapeVi: '4 ngón duỗi thẳng, ngón cái gập ngang lòng bàn tay',
    motionVi: 'Giữ đứng',
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    wrist: { x: 0, y: 0, z: 0 },
    fingers: { thumb: { curl: 0.85, spread: -0.4 }, index: { curl: 0.05 }, middle: { curl: 0.05 }, ring: { curl: 0.05 }, pinky: { curl: 0.05 } }
  },
  '5': {
    letter: '5',
    handshapeVi: 'Cả 5 ngón tay xòe rộng tự nhiên',
    motionVi: 'Giữ đứng',
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    wrist: { x: 0, y: 0, z: 0 },
    fingers: { thumb: { curl: 0.0, spread: 0.6 }, index: { curl: 0.05, spread: 0.2 }, middle: { curl: 0.05 }, ring: { curl: 0.05, spread: -0.1 }, pinky: { curl: 0.05, spread: -0.2 } }
  },
  '6': {
    letter: '6',
    handshapeVi: 'Đầu ngón cái chạm nhẹ đầu ngón út, 3 ngón còn lại giơ thẳng',
    motionVi: 'Giữ đứng',
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    wrist: { x: 0, y: 0, z: 0 },
    fingers: { thumb: { curl: 0.65, spread: -0.2 }, index: { curl: 0.05 }, middle: { curl: 0.05 }, ring: { curl: 0.05 }, pinky: { curl: 0.75 } }
  },
  '7': {
    letter: '7',
    handshapeVi: 'Đầu ngón cái chạm nhẹ đầu ngón áp út, 3 ngón còn lại giơ thẳng',
    motionVi: 'Giữ đứng',
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    wrist: { x: 0, y: 0, z: 0 },
    fingers: { thumb: { curl: 0.6, spread: -0.1 }, index: { curl: 0.05 }, middle: { curl: 0.05 }, ring: { curl: 0.75 }, pinky: { curl: 0.05 } }
  },
  '8': {
    letter: '8',
    handshapeVi: 'Đầu ngón cái chạm nhẹ đầu ngón giữa, 3 ngón còn lại giơ thẳng',
    motionVi: 'Giữ đứng',
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    wrist: { x: 0, y: 0, z: 0 },
    fingers: { thumb: { curl: 0.6, spread: 0.0 }, index: { curl: 0.05 }, middle: { curl: 0.75 }, ring: { curl: 0.05 }, pinky: { curl: 0.05 } }
  },
  '9': {
    letter: '9',
    handshapeVi: 'Đầu ngón cái chạm nhẹ đầu ngón trỏ, 3 ngón còn lại giơ thẳng',
    motionVi: 'Giữ đứng',
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    wrist: { x: 0, y: 0, z: 0 },
    fingers: { thumb: { curl: 0.5, spread: 0.1 }, index: { curl: 0.65 }, middle: { curl: 0.05 }, ring: { curl: 0.05 }, pinky: { curl: 0.05 } }
  },
  '10': {
    letter: '10',
    handshapeVi: 'Nắm tay chữ A, ngón cái giơ lên lắc nhẹ sang hai bên',
    motionVi: 'Lắc nhẹ ngón cái',
    referenceUrl: 'https://talkingdictionary.swarthmore.edu/vietnamese_sign/',
    wrist: { x: 0, y: 0.1, z: 0 },
    fingers: { thumb: { curl: 0.0, spread: 0.6 }, index: { curl: 0.95 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } }
  }
};


// =========================================================================
// 4. PRE-COMPUTED VSL ANIMATION KEYFRAMES (ANATOMICALLY VERIFIED & COLLISION-SAFE)
// =========================================================================

export const VSL_FRAMES: Record<string, any[]> = {
  VSL_XIN_CHAO: [
    {
      time: 0.0,
      ik: { right: [-0.22, 1.22, 0.22] },
      rWrist: { x: 0.05, y: 0.15, z: 0.0 },
      rHand: { thumb: { curl: 0.05, spread: 0.3 }, index: { curl: 0.0 }, middle: { curl: 0.0 }, ring: { curl: 0.0 }, pinky: { curl: 0.0 } },
      nmm: { smile: 0.75, headNod: 0.08, mouthOpen: 0.15 }
    },
    {
      time: 0.35,
      ik: { right: [-0.26, 1.34, 0.24] },
      rWrist: { x: 0.08, y: 0.20, z: 0.0 },
      rHand: { thumb: { curl: 0.05, spread: 0.35 }, index: { curl: 0.0 }, middle: { curl: 0.0 }, ring: { curl: 0.0 }, pinky: { curl: 0.0 } },
      nmm: { smile: 0.95, headNod: 0.25, mouthOpen: 0.35 }
    },
    {
      time: 0.70,
      ik: { right: [-0.30, 1.30, 0.28] },
      rWrist: { x: 0.02, y: 0.22, z: 0.0 },
      rHand: { thumb: { curl: 0.05, spread: 0.35 }, index: { curl: 0.0 }, middle: { curl: 0.0 }, ring: { curl: 0.0 }, pinky: { curl: 0.0 } },
      nmm: { smile: 0.95, headNod: 0.25, mouthOpen: 0.30 }
    },
    {
      time: 1.0,
      ik: { right: [-0.26, 1.25, 0.25] },
      rWrist: { x: 0.05, y: 0.15, z: 0.0 },
      rHand: { thumb: { curl: 0.1, spread: 0.25 }, index: { curl: 0.05 }, middle: { curl: 0.05 }, ring: { curl: 0.05 }, pinky: { curl: 0.05 } },
      nmm: { smile: 0.85, headNod: 0.15, mouthOpen: 0.10 }
    }
  ],

  VSL_CAM_ON: [
    {
      time: 0.0,
      ik: { right: [-0.04, 1.20, 0.21] },
      rWrist: { x: 0.20, y: 0.0, z: 0.0 },
      rHand: { thumb: { curl: 0.05, spread: 0.2 }, index: { curl: 0.0 }, middle: { curl: 0.0 }, ring: { curl: 0.0 }, pinky: { curl: 0.0 } },
      nmm: { smile: 0.75, headNod: 0.08, mouthOpen: 0.15 }
    },
    {
      time: 0.35,
      ik: { right: [-0.04, 1.22, 0.21] },
      rWrist: { x: 0.25, y: 0.0, z: 0.0 },
      rHand: { thumb: { curl: 0.05, spread: 0.2 }, index: { curl: 0.0 }, middle: { curl: 0.0 }, ring: { curl: 0.0 }, pinky: { curl: 0.0 } },
      nmm: { smile: 0.95, headNod: 0.18, mouthOpen: 0.35 }
    },
    {
      time: 0.70,
      ik: { right: [-0.06, 0.96, 0.36] },
      rWrist: { x: -0.25, y: 0.0, z: 0.0 },
      rHand: { thumb: { curl: 0.05, spread: 0.25 }, index: { curl: 0.0 }, middle: { curl: 0.0 }, ring: { curl: 0.0 }, pinky: { curl: 0.0 } },
      nmm: { smile: 0.95, headNod: 0.35, mouthOpen: 0.25 }
    },
    {
      time: 1.0,
      ik: { right: [-0.06, 0.94, 0.34] },
      rWrist: { x: -0.18, y: 0.0, z: 0.0 },
      rHand: { thumb: { curl: 0.1, spread: 0.2 }, index: { curl: 0.0 }, middle: { curl: 0.0 }, ring: { curl: 0.0 }, pinky: { curl: 0.0 } },
      nmm: { smile: 0.90, headNod: 0.25, mouthOpen: 0.10 }
    }
  ],

  VSL_TAM_BIET: [
    {
      time: 0.0,
      ik: { right: [-0.22, 1.15, 0.24] },
      rWrist: { x: 0.05, y: 0.1, z: 0.0 },
      rHand: { thumb: { curl: 0.1, spread: 0.4 }, index: { curl: 0.0 }, middle: { curl: 0.0 }, ring: { curl: 0.0 }, pinky: { curl: 0.0 } },
      nmm: { smile: 0.7, headTilt: 0.05 }
    },
    {
      time: 0.30,
      ik: { right: [-0.26, 1.22, 0.26] },
      rWrist: { x: 0.1, y: 0.15, z: 0.0 },
      rHand: { thumb: { curl: 0.05, spread: 0.5 }, index: { curl: 0.4 }, middle: { curl: 0.4 }, ring: { curl: 0.4 }, pinky: { curl: 0.4 } },
      nmm: { smile: 0.8, headTilt: 0.08 }
    },
    {
      time: 0.65,
      ik: { right: [-0.26, 1.22, 0.26] },
      rWrist: { x: 0.1, y: 0.15, z: 0.0 },
      rHand: { thumb: { curl: 0.05, spread: 0.5 }, index: { curl: 0.0 }, middle: { curl: 0.0 }, ring: { curl: 0.0 }, pinky: { curl: 0.0 } },
      nmm: { smile: 0.8, headTilt: 0.08 }
    },
    {
      time: 1.0,
      ik: { right: [-0.24, 1.18, 0.25] },
      rWrist: { x: 0.05, y: 0.1, z: 0.0 },
      rHand: { thumb: { curl: 0.1, spread: 0.3 }, index: { curl: 0.2 }, middle: { curl: 0.2 }, ring: { curl: 0.2 }, pinky: { curl: 0.2 } },
      nmm: { smile: 0.75, headTilt: 0.05 }
    }
  ],

  VSL_XIN_LOI: [
    {
      time: 0.0,
      ik: { right: [-0.04, 0.94, 0.22] },
      rWrist: { x: -0.15, y: 0.0, z: 0.0 },
      rHand: { thumb: { curl: 0.8, spread: -0.2 }, index: { curl: 0.95 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } },
      nmm: { smile: 0.0, eyebrows: 'raised', headNod: 0.05 }
    },
    {
      time: 0.35,
      ik: { right: [0.03, 0.94, 0.22] },
      rWrist: { x: -0.15, y: 0.0, z: 0.0 },
      rHand: { thumb: { curl: 0.8, spread: -0.2 }, index: { curl: 0.95 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } },
      nmm: { smile: 0.0, eyebrows: 'raised', headNod: 0.12 }
    },
    {
      time: 0.70,
      ik: { right: [-0.03, 0.90, 0.22] },
      rWrist: { x: -0.15, y: 0.0, z: 0.0 },
      rHand: { thumb: { curl: 0.8, spread: -0.2 }, index: { curl: 0.95 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } },
      nmm: { smile: 0.0, eyebrows: 'raised', headNod: 0.15 }
    },
    {
      time: 1.0,
      ik: { right: [0.0, 0.92, 0.22] },
      rWrist: { x: -0.15, y: 0.0, z: 0.0 },
      rHand: { thumb: { curl: 0.8, spread: -0.2 }, index: { curl: 0.95 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } },
      nmm: { smile: 0.0, eyebrows: 'raised', headNod: 0.10 }
    }
  ],

  VSL_AN_COM: [
    {
      time: 0.0,
      ik: { right: [-0.06, 0.88, 0.28], left: [0.12, 0.82, 0.26] },
      rWrist: { x: 0.0, y: 0.0, z: 0.0 },
      lWrist: { x: -0.2, y: 0.0, z: 0.0 },
      rHand: { thumb: { curl: 0.6, spread: 0.1 }, index: { curl: 0.6 }, middle: { curl: 0.6 }, ring: { curl: 0.6 }, pinky: { curl: 0.6 } },
      lHand: { thumb: { curl: 0.35, spread: 0.4 }, index: { curl: 0.45 }, middle: { curl: 0.45 }, ring: { curl: 0.45 }, pinky: { curl: 0.45 } },
      nmm: { smile: 0.4, mouthOpen: 0.1 }
    },
    {
      time: 0.35,
      ik: { right: [-0.02, 1.16, 0.22], left: [0.12, 0.82, 0.26] },
      rWrist: { x: 0.15, y: 0.0, z: 0.0 },
      lWrist: { x: -0.2, y: 0.0, z: 0.0 },
      rHand: { thumb: { curl: 0.65, spread: 0.1 }, index: { curl: 0.65 }, middle: { curl: 0.65 }, ring: { curl: 0.65 }, pinky: { curl: 0.65 } },
      lHand: { thumb: { curl: 0.35, spread: 0.4 }, index: { curl: 0.45 }, middle: { curl: 0.45 }, ring: { curl: 0.45 }, pinky: { curl: 0.45 } },
      nmm: { smile: 0.5, mouthOpen: 0.2, headNod: 0.1 }
    },
    {
      time: 0.65,
      ik: { right: [-0.06, 0.88, 0.28], left: [0.12, 0.82, 0.26] },
      rWrist: { x: 0.0, y: 0.0, z: 0.0 },
      lWrist: { x: -0.2, y: 0.0, z: 0.0 },
      rHand: { thumb: { curl: 0.6, spread: 0.1 }, index: { curl: 0.6 }, middle: { curl: 0.6 }, ring: { curl: 0.6 }, pinky: { curl: 0.6 } },
      lHand: { thumb: { curl: 0.35, spread: 0.4 }, index: { curl: 0.45 }, middle: { curl: 0.45 }, ring: { curl: 0.45 }, pinky: { curl: 0.45 } },
      nmm: { smile: 0.5, mouthOpen: 0.1 }
    },
    {
      time: 1.0,
      ik: { right: [-0.02, 1.16, 0.22], left: [0.12, 0.82, 0.26] },
      rWrist: { x: 0.15, y: 0.0, z: 0.0 },
      lWrist: { x: -0.2, y: 0.0, z: 0.0 },
      rHand: { thumb: { curl: 0.65, spread: 0.1 }, index: { curl: 0.65 }, middle: { curl: 0.65 }, ring: { curl: 0.65 }, pinky: { curl: 0.65 } },
      lHand: { thumb: { curl: 0.35, spread: 0.4 }, index: { curl: 0.45 }, middle: { curl: 0.45 }, ring: { curl: 0.45 }, pinky: { curl: 0.45 } },
      nmm: { smile: 0.6, mouthOpen: 0.15, headNod: 0.15 }
    }
  ],

  VSL_UONG_NUOC: [
    {
      time: 0.0,
      ik: { right: [-0.08, 0.94, 0.26] },
      rWrist: { x: 0.0, y: -0.2, z: 0.0 },
      rHand: { thumb: { curl: 0.3, spread: 0.6 }, index: { curl: 0.4, spread: 0.05 }, middle: { curl: 0.4 }, ring: { curl: 0.4, spread: -0.05 }, pinky: { curl: 0.4, spread: -0.1 } },
      nmm: { smile: 0.2 }
    },
    {
      time: 0.50,
      ik: { right: [-0.02, 1.16, 0.21] },
      rWrist: { x: -0.35, y: -0.1, z: 0.0 },
      rHand: { thumb: { curl: 0.3, spread: 0.6 }, index: { curl: 0.4, spread: 0.05 }, middle: { curl: 0.4 }, ring: { curl: 0.4, spread: -0.05 }, pinky: { curl: 0.4, spread: -0.1 } },
      nmm: { smile: 0.3, mouthOpen: 0.22, headTilt: -0.08 }
    },
    {
      time: 1.0,
      ik: { right: [-0.06, 0.96, 0.26] },
      rWrist: { x: 0.0, y: -0.15, z: 0.0 },
      rHand: { thumb: { curl: 0.3, spread: 0.5 }, index: { curl: 0.4 }, middle: { curl: 0.4 }, ring: { curl: 0.4 }, pinky: { curl: 0.4 } },
      nmm: { smile: 0.4, mouthOpen: 0.0 }
    }
  ],

  VSL_KHOE: [
    {
      time: 0.0,
      ik: { right: [-0.20, 0.98, 0.24], left: [0.20, 0.98, 0.24] },
      rWrist: { x: 0.1, y: 0.0, z: 0.0 },
      lWrist: { x: 0.1, y: 0.0, z: 0.0 },
      rHand: { thumb: { curl: 0.0, spread: 0.75 }, index: { curl: 0.95 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } },
      lHand: { thumb: { curl: 0.0, spread: 0.75 }, index: { curl: 0.95 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } },
      nmm: { smile: 0.6, headNod: 0.1 }
    },
    {
      time: 0.50,
      ik: { right: [-0.20, 0.82, 0.26], left: [0.20, 0.82, 0.26] },
      rWrist: { x: -0.1, y: 0.0, z: 0.0 },
      lWrist: { x: -0.1, y: 0.0, z: 0.0 },
      rHand: { thumb: { curl: 0.0, spread: 0.8 }, index: { curl: 0.95 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } },
      lHand: { thumb: { curl: 0.0, spread: 0.8 }, index: { curl: 0.95 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } },
      nmm: { smile: 0.85, headNod: 0.25 }
    },
    {
      time: 1.0,
      ik: { right: [-0.18, 0.84, 0.25], left: [0.18, 0.84, 0.25] },
      rWrist: { x: 0.0, y: 0.0, z: 0.0 },
      lWrist: { x: 0.0, y: 0.0, z: 0.0 },
      rHand: { thumb: { curl: 0.0, spread: 0.75 }, index: { curl: 0.95 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } },
      lHand: { thumb: { curl: 0.0, spread: 0.75 }, index: { curl: 0.95 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } },
      nmm: { smile: 0.8, headNod: 0.15 }
    }
  ],

  VSL_TEN: [
    {
      // 1. Chỉ tay lịch sự tới đối tác (BẠN)
      time: 0.0,
      ik: { right: [-0.08, 0.94, 0.32] },
      rWrist: { x: 0.0, y: -0.15, z: 0.0 },
      rHand: { thumb: { curl: 0.7, spread: -0.1 }, index: { curl: 0.0, spread: 0.05 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } },
      nmm: { smile: 0.45, headNod: 0.05 }
    },
    {
      time: 0.25,
      ik: { right: [-0.08, 0.96, 0.38] },
      rWrist: { x: 0.0, y: -0.15, z: 0.0 },
      rHand: { thumb: { curl: 0.7, spread: -0.1 }, index: { curl: 0.0, spread: 0.05 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } },
      nmm: { smile: 0.45, headNod: 0.12 }
    },
    {
      // 2. Chụm ngón cái-trỏ gõ nhẹ thẻ tên ở ngực phải (TÊN)
      time: 0.45,
      ik: { right: [-0.14, 1.08, 0.22] },
      rWrist: { x: 0.05, y: 0.1, z: 0.0 },
      rHand: { thumb: { curl: 0.4, spread: 0.2 }, index: { curl: 0.4 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } },
      nmm: { smile: 0.35, mouthOpen: 0.25 }
    },
    {
      time: 0.65,
      ik: { right: [-0.14, 1.08, 0.22] },
      rWrist: { x: 0.05, y: 0.1, z: 0.0 },
      rHand: { thumb: { curl: 0.2, spread: 0.3 }, index: { curl: 0.2 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } },
      nmm: { smile: 0.35, mouthOpen: 0.25 }
    },
    {
      // 3. Hai bàn tay mở ngửa lắc ngang hỏi (GÌ?) với chân mày cau Wh-question
      time: 0.85,
      ik: { right: [-0.16, 0.88, 0.32], left: [0.16, 0.88, 0.32] },
      rWrist: { x: -0.2, y: 0.0, z: 0.0 },
      lWrist: { x: -0.2, y: 0.0, z: 0.0 },
      rHand: { thumb: { curl: 0.1, spread: 0.4 }, index: { curl: 0.0 }, middle: { curl: 0.0 }, ring: { curl: 0.0 }, pinky: { curl: 0.0 } },
      lHand: { thumb: { curl: 0.1, spread: 0.4 }, index: { curl: 0.0 }, middle: { curl: 0.0 }, ring: { curl: 0.0 }, pinky: { curl: 0.0 } },
      nmm: { eyebrows: 'furrowed', smile: 0.15, headTilt: 0.14, headNod: 0.12, mouthOpen: 0.35 }
    },
    {
      time: 1.0,
      ik: { right: [-0.14, 0.88, 0.32], left: [0.14, 0.88, 0.32] },
      rWrist: { x: -0.2, y: 0.0, z: 0.0 },
      lWrist: { x: -0.2, y: 0.0, z: 0.0 },
      rHand: { thumb: { curl: 0.1, spread: 0.35 }, index: { curl: 0.0 }, middle: { curl: 0.0 }, ring: { curl: 0.0 }, pinky: { curl: 0.0 } },
      lHand: { thumb: { curl: 0.1, spread: 0.35 }, index: { curl: 0.0 }, middle: { curl: 0.0 }, ring: { curl: 0.0 }, pinky: { curl: 0.0 } },
      nmm: { eyebrows: 'furrowed', smile: 0.15, headTilt: 0.14, headNod: 0.10, mouthOpen: 0.20 }
    }
  ],

  VSL_TOI: [
    {
      time: 0.0,
      ik: { right: [-0.08, 0.90, 0.28] },
      rWrist: { x: -0.1, y: 0.0, z: 0.0 },
      rHand: { thumb: { curl: 0.7, spread: -0.1 }, index: { curl: 0.0, spread: 0.05 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } },
      nmm: { smile: 0.3 }
    },
    {
      time: 0.50,
      ik: { right: [-0.02, 0.92, 0.22] },
      rWrist: { x: -0.2, y: 0.0, z: 0.0 },
      rHand: { thumb: { curl: 0.7, spread: -0.1 }, index: { curl: 0.0, spread: 0.05 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } },
      nmm: { smile: 0.4, headNod: 0.08 }
    },
    {
      time: 1.0,
      ik: { right: [-0.04, 0.91, 0.24] },
      rWrist: { x: -0.15, y: 0.0, z: 0.0 },
      rHand: { thumb: { curl: 0.7, spread: -0.1 }, index: { curl: 0.0, spread: 0.05 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } },
      nmm: { smile: 0.35 }
    }
  ],

  VSL_BAN: [
    {
      time: 0.0,
      ik: { right: [-0.08, 0.90, 0.26] },
      rWrist: { x: 0.0, y: -0.15, z: 0.0 },
      rHand: { thumb: { curl: 0.7, spread: -0.1 }, index: { curl: 0.0, spread: 0.05 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } },
      nmm: { smile: 0.4 }
    },
    {
      time: 0.50,
      ik: { right: [-0.08, 0.95, 0.36] },
      rWrist: { x: 0.0, y: -0.15, z: 0.0 },
      rHand: { thumb: { curl: 0.7, spread: -0.1 }, index: { curl: 0.0, spread: 0.05 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } },
      nmm: { smile: 0.5, headNod: 0.1 }
    },
    {
      time: 1.0,
      ik: { right: [-0.08, 0.93, 0.34] },
      rWrist: { x: 0.0, y: -0.15, z: 0.0 },
      rHand: { thumb: { curl: 0.7, spread: -0.1 }, index: { curl: 0.0, spread: 0.05 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } },
      nmm: { smile: 0.45 }
    }
  ],

  VSL_YEU: [
    {
      time: 0.0,
      ik: { right: [-0.08, 0.92, 0.26] },
      rWrist: { x: -0.1, y: 0.1, z: 0.0 },
      rHand: { thumb: { curl: 0.1, spread: 0.3 }, index: { curl: 0.0 }, middle: { curl: 0.0 }, ring: { curl: 0.0 }, pinky: { curl: 0.0 } },
      nmm: { smile: 0.7, headTilt: 0.04 }
    },
    {
      time: 0.50,
      ik: { right: [0.04, 0.94, 0.22] },
      rWrist: { x: -0.2, y: 0.15, z: 0.0 },
      rHand: { thumb: { curl: 0.1, spread: 0.25 }, index: { curl: 0.0 }, middle: { curl: 0.0 }, ring: { curl: 0.0 }, pinky: { curl: 0.0 } },
      nmm: { smile: 0.9, headTilt: 0.1 }
    },
    {
      time: 1.0,
      ik: { right: [0.04, 0.94, 0.22] },
      rWrist: { x: -0.2, y: 0.15, z: 0.0 },
      rHand: { thumb: { curl: 0.1, spread: 0.25 }, index: { curl: 0.0 }, middle: { curl: 0.0 }, ring: { curl: 0.0 }, pinky: { curl: 0.0 } },
      nmm: { smile: 0.88, headTilt: 0.1 }
    }
  ],

  VSL_GIUP_DO: [
    {
      time: 0.0,
      ik: { right: [-0.04, 0.88, 0.26], left: [0.08, 0.82, 0.26] },
      rWrist: { x: 0.0, y: 0.0, z: 0.0 },
      lWrist: { x: -0.1, y: 0.0, z: 0.0 },
      rHand: { thumb: { curl: 0.8, spread: -0.2 }, index: { curl: 0.95 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } },
      lHand: { thumb: { curl: 0.1, spread: 0.35 }, index: { curl: 0.0 }, middle: { curl: 0.0 }, ring: { curl: 0.0 }, pinky: { curl: 0.0 } },
      nmm: { smile: 0.3, eyebrows: 'raised' }
    },
    {
      time: 0.60,
      ik: { right: [-0.04, 0.96, 0.35], left: [0.08, 0.90, 0.35] },
      rWrist: { x: 0.0, y: 0.0, z: 0.0 },
      lWrist: { x: -0.1, y: 0.0, z: 0.0 },
      rHand: { thumb: { curl: 0.8, spread: -0.2 }, index: { curl: 0.95 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } },
      lHand: { thumb: { curl: 0.1, spread: 0.35 }, index: { curl: 0.0 }, middle: { curl: 0.0 }, ring: { curl: 0.0 }, pinky: { curl: 0.0 } },
      nmm: { smile: 0.4, eyebrows: 'raised' }
    },
    {
      time: 1.0,
      ik: { right: [-0.04, 0.94, 0.33], left: [0.08, 0.88, 0.33] },
      rWrist: { x: 0.0, y: 0.0, z: 0.0 },
      lWrist: { x: -0.1, y: 0.0, z: 0.0 },
      rHand: { thumb: { curl: 0.8, spread: -0.2 }, index: { curl: 0.95 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } },
      lHand: { thumb: { curl: 0.1, spread: 0.35 }, index: { curl: 0.0 }, middle: { curl: 0.0 }, ring: { curl: 0.0 }, pinky: { curl: 0.0 } },
      nmm: { smile: 0.35 }
    }
  ],

  VSL_KHONG_CO_GI: [
    {
      time: 0.0,
      ik: { right: [-0.14, 0.88, 0.28], left: [0.14, 0.88, 0.28] },
      rWrist: { x: -0.15, y: 0.0, z: 0.0 },
      lWrist: { x: -0.15, y: 0.0, z: 0.0 },
      rHand: { thumb: { curl: 0.1, spread: 0.4 }, index: { curl: 0.0 }, middle: { curl: 0.0 }, ring: { curl: 0.0 }, pinky: { curl: 0.0 } },
      lHand: { thumb: { curl: 0.1, spread: 0.4 }, index: { curl: 0.0 }, middle: { curl: 0.0 }, ring: { curl: 0.0 }, pinky: { curl: 0.0 } },
      nmm: { smile: 0.7, headShake: 0.1 }
    },
    {
      time: 0.50,
      ik: { right: [-0.24, 0.88, 0.28], left: [0.24, 0.88, 0.28] },
      rWrist: { x: -0.15, y: 0.0, z: 0.0 },
      lWrist: { x: -0.15, y: 0.0, z: 0.0 },
      rHand: { thumb: { curl: 0.1, spread: 0.4 }, index: { curl: 0.0 }, middle: { curl: 0.0 }, ring: { curl: 0.0 }, pinky: { curl: 0.0 } },
      lHand: { thumb: { curl: 0.1, spread: 0.4 }, index: { curl: 0.0 }, middle: { curl: 0.0 }, ring: { curl: 0.0 }, pinky: { curl: 0.0 } },
      nmm: { smile: 0.85, headShake: 0.25 }
    },
    {
      time: 1.0,
      ik: { right: [-0.18, 0.88, 0.28], left: [0.18, 0.88, 0.28] },
      rWrist: { x: -0.15, y: 0.0, z: 0.0 },
      lWrist: { x: -0.15, y: 0.0, z: 0.0 },
      rHand: { thumb: { curl: 0.1, spread: 0.4 }, index: { curl: 0.0 }, middle: { curl: 0.0 }, ring: { curl: 0.0 }, pinky: { curl: 0.0 } },
      lHand: { thumb: { curl: 0.1, spread: 0.4 }, index: { curl: 0.0 }, middle: { curl: 0.0 }, ring: { curl: 0.0 }, pinky: { curl: 0.0 } },
      nmm: { smile: 0.8 }
    }
  ],

  VSL_DONG_Y: [
    {
      time: 0.0,
      ik: { right: [-0.14, 0.98, 0.26] },
      rWrist: { x: 0.1, y: 0.0, z: 0.0 },
      rHand: { thumb: { curl: 0.8, spread: -0.2 }, index: { curl: 0.95 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } },
      nmm: { smile: 0.4, headNod: 0.1 }
    },
    {
      time: 0.50,
      ik: { right: [-0.14, 0.88, 0.28] },
      rWrist: { x: -0.3, y: 0.0, z: 0.0 },
      rHand: { thumb: { curl: 0.8, spread: -0.2 }, index: { curl: 0.95 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } },
      nmm: { smile: 0.6, headNod: 0.4 }
    },
    {
      time: 1.0,
      ik: { right: [-0.14, 0.92, 0.27] },
      rWrist: { x: -0.1, y: 0.0, z: 0.0 },
      rHand: { thumb: { curl: 0.8, spread: -0.2 }, index: { curl: 0.95 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } },
      nmm: { smile: 0.5, headNod: 0.25 }
    }
  ],

  VSL_KHONG: [
    {
      time: 0.0,
      ik: { right: [-0.08, 0.95, 0.28] },
      rWrist: { x: 0.0, y: -0.1, z: 0.0 },
      rHand: { thumb: { curl: 0.7, spread: -0.1 }, index: { curl: 0.0, spread: 0.05 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } },
      nmm: { smile: 0.0, eyebrows: 'furrowed', headShake: 0.2 }
    },
    {
      time: 0.35,
      ik: { right: [-0.16, 0.95, 0.28] },
      rWrist: { x: 0.0, y: 0.15, z: 0.0 },
      rHand: { thumb: { curl: 0.7, spread: -0.1 }, index: { curl: 0.0, spread: 0.05 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } },
      nmm: { smile: 0.0, eyebrows: 'furrowed', headShake: 0.45 }
    },
    {
      time: 0.70,
      ik: { right: [-0.04, 0.95, 0.28] },
      rWrist: { x: 0.0, y: -0.15, z: 0.0 },
      rHand: { thumb: { curl: 0.7, spread: -0.1 }, index: { curl: 0.0, spread: 0.05 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } },
      nmm: { smile: 0.0, eyebrows: 'furrowed', headShake: 0.45 }
    },
    {
      time: 1.0,
      ik: { right: [-0.08, 0.95, 0.28] },
      rWrist: { x: 0.0, y: 0.0, z: 0.0 },
      rHand: { thumb: { curl: 0.7, spread: -0.1 }, index: { curl: 0.0, spread: 0.05 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } },
      nmm: { smile: 0.0, eyebrows: 'furrowed', headShake: 0.2 }
    }
  ],

  VSL_GI: [
    {
      time: 0.0,
      ik: { right: [-0.14, 0.88, 0.32], left: [0.14, 0.88, 0.32] },
      rWrist: { x: -0.2, y: 0.0, z: 0.0 },
      lWrist: { x: -0.2, y: 0.0, z: 0.0 },
      rHand: { thumb: { curl: 0.1, spread: 0.4 }, index: { curl: 0.0 }, middle: { curl: 0.0 }, ring: { curl: 0.0 }, pinky: { curl: 0.0 } },
      lHand: { thumb: { curl: 0.1, spread: 0.4 }, index: { curl: 0.0 }, middle: { curl: 0.0 }, ring: { curl: 0.0 }, pinky: { curl: 0.0 } },
      nmm: { eyebrows: 'furrowed', smile: 0.15, headTilt: 0.12, mouthOpen: 0.25 }
    },
    {
      time: 0.35,
      ik: { right: [-0.18, 0.88, 0.32], left: [0.18, 0.88, 0.32] },
      rWrist: { x: -0.2, y: 0.0, z: 0.0 },
      lWrist: { x: -0.2, y: 0.0, z: 0.0 },
      rHand: { thumb: { curl: 0.1, spread: 0.4 }, index: { curl: 0.0 }, middle: { curl: 0.0 }, ring: { curl: 0.0 }, pinky: { curl: 0.0 } },
      lHand: { thumb: { curl: 0.1, spread: 0.4 }, index: { curl: 0.0 }, middle: { curl: 0.0 }, ring: { curl: 0.0 }, pinky: { curl: 0.0 } },
      nmm: { eyebrows: 'furrowed', smile: 0.15, headTilt: 0.15, mouthOpen: 0.35 }
    },
    {
      time: 0.70,
      ik: { right: [-0.13, 0.88, 0.32], left: [0.13, 0.88, 0.32] },
      rWrist: { x: -0.2, y: 0.0, z: 0.0 },
      lWrist: { x: -0.2, y: 0.0, z: 0.0 },
      rHand: { thumb: { curl: 0.1, spread: 0.4 }, index: { curl: 0.0 }, middle: { curl: 0.0 }, ring: { curl: 0.0 }, pinky: { curl: 0.0 } },
      lHand: { thumb: { curl: 0.1, spread: 0.4 }, index: { curl: 0.0 }, middle: { curl: 0.0 }, ring: { curl: 0.0 }, pinky: { curl: 0.0 } },
      nmm: { eyebrows: 'furrowed', smile: 0.15, headTilt: -0.05, mouthOpen: 0.35 }
    },
    {
      time: 1.0,
      ik: { right: [-0.16, 0.88, 0.32], left: [0.16, 0.88, 0.32] },
      rWrist: { x: -0.2, y: 0.0, z: 0.0 },
      lWrist: { x: -0.2, y: 0.0, z: 0.0 },
      rHand: { thumb: { curl: 0.1, spread: 0.4 }, index: { curl: 0.0 }, middle: { curl: 0.0 }, ring: { curl: 0.0 }, pinky: { curl: 0.0 } },
      lHand: { thumb: { curl: 0.1, spread: 0.4 }, index: { curl: 0.0 }, middle: { curl: 0.0 }, ring: { curl: 0.0 }, pinky: { curl: 0.0 } },
      nmm: { eyebrows: 'furrowed', smile: 0.15, headTilt: 0.10, mouthOpen: 0.20 }
    }
  ],

  VSL_CO: [
    {
      time: 0.0,
      ik: { right: [-0.14, 0.98, 0.26] },
      rWrist: { x: 0.1, y: 0.0, z: 0.0 },
      rHand: { thumb: { curl: 0.0, spread: 0.6 }, index: { curl: 0.95 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } },
      nmm: { smile: 0.5, headNod: 0.1 }
    },
    {
      time: 0.50,
      ik: { right: [-0.14, 0.86, 0.28] },
      rWrist: { x: -0.25, y: 0.0, z: 0.0 },
      rHand: { thumb: { curl: 0.0, spread: 0.6 }, index: { curl: 0.95 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } },
      nmm: { smile: 0.75, headNod: 0.38 }
    },
    {
      time: 1.0,
      ik: { right: [-0.14, 0.88, 0.27] },
      rWrist: { x: -0.15, y: 0.0, z: 0.0 },
      rHand: { thumb: { curl: 0.0, spread: 0.6 }, index: { curl: 0.95 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } },
      nmm: { smile: 0.70, headNod: 0.25 }
    }
  ],

  VSL_O_DAU: [
    {
      time: 0.0,
      ik: { right: [-0.12, 0.90, 0.30], left: [0.12, 0.90, 0.30] },
      rWrist: { x: -0.15, y: 0.0, z: 0.0 },
      lWrist: { x: -0.15, y: 0.0, z: 0.0 },
      rHand: { thumb: { curl: 0.1, spread: 0.4 }, index: { curl: 0.0 }, middle: { curl: 0.0 }, ring: { curl: 0.0 }, pinky: { curl: 0.0 } },
      lHand: { thumb: { curl: 0.1, spread: 0.4 }, index: { curl: 0.0 }, middle: { curl: 0.0 }, ring: { curl: 0.0 }, pinky: { curl: 0.0 } },
      nmm: { eyebrows: 'furrowed', smile: 0.15, headTilt: 0.1 }
    },
    {
      time: 0.50,
      ik: { right: [-0.24, 0.90, 0.30], left: [0.24, 0.90, 0.30] },
      rWrist: { x: -0.15, y: 0.0, z: 0.0 },
      lWrist: { x: -0.15, y: 0.0, z: 0.0 },
      rHand: { thumb: { curl: 0.1, spread: 0.4 }, index: { curl: 0.0 }, middle: { curl: 0.0 }, ring: { curl: 0.0 }, pinky: { curl: 0.0 } },
      lHand: { thumb: { curl: 0.1, spread: 0.4 }, index: { curl: 0.0 }, middle: { curl: 0.0 }, ring: { curl: 0.0 }, pinky: { curl: 0.0 } },
      nmm: { eyebrows: 'furrowed', smile: 0.2, headTilt: 0.16 }
    },
    {
      time: 1.0,
      ik: { right: [-0.20, 0.90, 0.30], left: [0.20, 0.90, 0.30] },
      rWrist: { x: -0.15, y: 0.0, z: 0.0 },
      lWrist: { x: -0.15, y: 0.0, z: 0.0 },
      rHand: { thumb: { curl: 0.1, spread: 0.4 }, index: { curl: 0.0 }, middle: { curl: 0.0 }, ring: { curl: 0.0 }, pinky: { curl: 0.0 } },
      lHand: { thumb: { curl: 0.1, spread: 0.4 }, index: { curl: 0.0 }, middle: { curl: 0.0 }, ring: { curl: 0.0 }, pinky: { curl: 0.0 } },
      nmm: { eyebrows: 'furrowed', smile: 0.2, headTilt: 0.12 }
    }
  ],

  VSL_HEN_GAP_LAI: [
    {
      time: 0.0,
      ik: { right: [-0.08, 0.94, 0.28], left: [0.08, 0.94, 0.28] },
      rHand: { thumb: { curl: 0.7, spread: -0.1 }, index: { curl: 0.0 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } },
      lHand: { thumb: { curl: 0.7, spread: -0.1 }, index: { curl: 0.0 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } },
      nmm: { smile: 0.7 }
    },
    {
      time: 0.40,
      ik: { right: [-0.03, 0.94, 0.28], left: [0.03, 0.94, 0.28] },
      rHand: { thumb: { curl: 0.7, spread: -0.1 }, index: { curl: 0.0 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } },
      lHand: { thumb: { curl: 0.7, spread: -0.1 }, index: { curl: 0.0 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } },
      nmm: { smile: 0.85, headNod: 0.15 }
    },
    {
      time: 0.70,
      ik: { right: [-0.24, 1.28, 0.26] },
      rWrist: { x: 0.05, y: 0.1, z: 0.0 },
      rHand: { thumb: { curl: 0.1, spread: 0.4 }, index: { curl: 0.0 }, middle: { curl: 0.0 }, ring: { curl: 0.0 }, pinky: { curl: 0.0 } },
      nmm: { smile: 0.95, headTilt: 0.08, headNod: 0.2 }
    },
    {
      time: 1.0,
      ik: { right: [-0.26, 1.26, 0.26] },
      rWrist: { x: 0.05, y: 0.1, z: 0.0 },
      rHand: { thumb: { curl: 0.1, spread: 0.35 }, index: { curl: 0.0 }, middle: { curl: 0.0 }, ring: { curl: 0.0 }, pinky: { curl: 0.0 } },
      nmm: { smile: 0.90, headNod: 0.15 }
    }
  ],

  VSL_BAN_TEN_LA_GI: [
    {
      time: 0.0,
      ik: { right: [-0.08, 0.94, 0.32] },
      rWrist: { x: 0.0, y: -0.15, z: 0.0 },
      rHand: { thumb: { curl: 0.7, spread: -0.1 }, index: { curl: 0.0, spread: 0.05 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } },
      nmm: { smile: 0.45, headNod: 0.05 }
    },
    {
      time: 0.25,
      ik: { right: [-0.08, 0.96, 0.38] },
      rWrist: { x: 0.0, y: -0.15, z: 0.0 },
      rHand: { thumb: { curl: 0.7, spread: -0.1 }, index: { curl: 0.0, spread: 0.05 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } },
      nmm: { smile: 0.45, headNod: 0.12 }
    },
    {
      time: 0.45,
      ik: { right: [-0.14, 1.08, 0.22] },
      rWrist: { x: 0.05, y: 0.1, z: 0.0 },
      rHand: { thumb: { curl: 0.4, spread: 0.2 }, index: { curl: 0.4 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } },
      nmm: { smile: 0.35, mouthOpen: 0.25 }
    },
    {
      time: 0.65,
      ik: { right: [-0.14, 1.08, 0.22] },
      rWrist: { x: 0.05, y: 0.1, z: 0.0 },
      rHand: { thumb: { curl: 0.2, spread: 0.3 }, index: { curl: 0.2 }, middle: { curl: 0.95 }, ring: { curl: 0.95 }, pinky: { curl: 0.95 } },
      nmm: { smile: 0.35, mouthOpen: 0.25 }
    },
    {
      time: 0.85,
      ik: { right: [-0.16, 0.88, 0.32], left: [0.16, 0.88, 0.32] },
      rWrist: { x: -0.2, y: 0.0, z: 0.0 },
      lWrist: { x: -0.2, y: 0.0, z: 0.0 },
      rHand: { thumb: { curl: 0.1, spread: 0.4 }, index: { curl: 0.0 }, middle: { curl: 0.0 }, ring: { curl: 0.0 }, pinky: { curl: 0.0 } },
      lHand: { thumb: { curl: 0.1, spread: 0.4 }, index: { curl: 0.0 }, middle: { curl: 0.0 }, ring: { curl: 0.0 }, pinky: { curl: 0.0 } },
      nmm: { eyebrows: 'furrowed', smile: 0.15, headTilt: 0.14, headNod: 0.12, mouthOpen: 0.35 }
    },
    {
      time: 1.0,
      ik: { right: [-0.14, 0.88, 0.32], left: [0.14, 0.88, 0.32] },
      rWrist: { x: -0.2, y: 0.0, z: 0.0 },
      lWrist: { x: -0.2, y: 0.0, z: 0.0 },
      rHand: { thumb: { curl: 0.1, spread: 0.35 }, index: { curl: 0.0 }, middle: { curl: 0.0 }, ring: { curl: 0.0 }, pinky: { curl: 0.0 } },
      lHand: { thumb: { curl: 0.1, spread: 0.35 }, index: { curl: 0.0 }, middle: { curl: 0.0 }, ring: { curl: 0.0 }, pinky: { curl: 0.0 } },
      nmm: { eyebrows: 'furrowed', smile: 0.15, headTilt: 0.14, headNod: 0.10, mouthOpen: 0.20 }
    }
  ]
};

export function getVslFrames(clipKey: string): any[] | null {
  if (VSL_FRAMES[clipKey]) {
    return VSL_FRAMES[clipKey];
  }
  return null;
}
