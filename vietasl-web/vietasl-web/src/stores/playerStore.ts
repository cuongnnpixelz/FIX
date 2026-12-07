import { create } from 'zustand';
import { subtitleRanges } from '../asl/subtitleRanges';
import { useSettingsStore } from './settingsStore';
import { PlaybackStatus, PlaybackSpeed, AvatarId, AvatarConfig } from '../types';
import { getStoredAvatarConfig, saveStoredAvatarConfig } from '../services/db';

export const DEFAULT_AVATARS: Record<AvatarId, AvatarConfig> = {
  'icaro': {
    id: 'icaro',
    name: 'Ícaro (VLibras)',
    gender: 'male',
    skinColor: '#D29471', // Warm tan skin matching VLibras Ícaro
    hairColor: '#343238', // Rich dark espresso hair with specular sheen revealing 3D strands
    shirtColor: '#1A296B', // Signature Navy Blue shirt
    pantsColor: '#16161A', // Charcoal black trousers
    eyeColor: '#1A1A1A'
  },
  cuong: {
    id: 'cuong',
    name: 'Cường',
    gender: 'male',
    skinColor: '#D29471',
    hairColor: '#343238',
    shirtColor: '#1A296B',
    pantsColor: '#16161A',
    eyeColor: '#1A1A1A'
  }
};

interface PlayerState {
  status: PlaybackStatus;
  speed: PlaybackSpeed;
  progress: number; // 0 to 100
  currentSubtitle: string;
  subtitleSentence: string;
  subtitleSignLanguage: 'asl' | 'vsl';
  subtitleRanges: ReturnType<typeof subtitleRanges>;
  currentGloss: string;
  currentAvatar: AvatarId;
  avatarConfig: AvatarConfig;
  avatarConfigs: Record<AvatarId, AvatarConfig>;
  showSubtitle: boolean;
  isSpeedPopoverOpen: boolean;
  pendingClip: any | null;
  pendingTokens: any[] | null;
  playTrigger: number;

  // Actions
  setStatus: (status: PlaybackStatus) => void;
  setSpeed: (speed: PlaybackSpeed) => void;
  setProgress: (progress: number) => void;
  setSubtitles: (text: string, gloss?: string) => void;
  setCurrentAvatar: (id: AvatarId) => void;
  loadStoredAvatar: () => Promise<void>;
  updateAvatarConfig: (patch: Partial<AvatarConfig>) => void;
  toggleSubtitle: () => void;
  toggleSpeedPopover: () => void;
  closeSpeedPopover: () => void;
  resetProgress: () => void;
  playClipNow: (clip: any, text?: string, gloss?: string, tokens?: any[] | null) => void;
}

export const usePlayerStore = create<PlayerState>((set, get) => ({
  status: 'idle',
  speed: 1,
  progress: 0,
  currentSubtitle: '',
  subtitleSentence: '',
  subtitleSignLanguage: 'vsl',
  subtitleRanges: [],
  currentGloss: '',
  currentAvatar: 'icaro',
  avatarConfig: DEFAULT_AVATARS['icaro'],
  avatarConfigs: DEFAULT_AVATARS,
  showSubtitle: true,
  isSpeedPopoverOpen: false,
  pendingClip: null,
  pendingTokens: null,
  playTrigger: 0,

  setStatus: (status) => set({ status }),
  setSpeed: (speed) => set({ speed, isSpeedPopoverOpen: false }),
  setProgress: (progress) => set({ progress: Math.min(100, Math.max(0, progress)) }),
  setSubtitles: (text, gloss = '') => set({ currentSubtitle: text, currentGloss: gloss }),

  playClipNow: (clip, text = '', gloss = '', tokens: any[] | null = null) => {
    const sequence = clip?.tokens ?? tokens ?? [];
    const sentence = text || sequence.map((token: { text: string }) => token.text).join(' ');
    set((state) => ({
      pendingClip: clip,
      pendingTokens: tokens,
      playTrigger: state.playTrigger + 1,
      currentSubtitle: text,
      subtitleSentence: sentence,
      subtitleSignLanguage: sequence[0]?.signLang ?? useSettingsStore.getState().settings.signLanguage ?? 'vsl',
      subtitleRanges: subtitleRanges(sentence, sequence),
      currentGloss: gloss,
      status: 'playing',
      progress: 0
    }));
  },

  setCurrentAvatar: (id) => {
    const config = get().avatarConfigs[id];
    set({ currentAvatar: id, avatarConfig: config });
    saveStoredAvatarConfig(config);
  },

  loadStoredAvatar: async () => {
    const initial = get().avatarConfig;
    try {
      const stored = await getStoredAvatarConfig();
      if (!stored || !Object.prototype.hasOwnProperty.call(DEFAULT_AVATARS, stored.id) || get().avatarConfig !== initial) return;
      const config = { ...DEFAULT_AVATARS[stored.id], ...stored };
      set({ currentAvatar: config.id, avatarConfig: config, avatarConfigs: { ...get().avatarConfigs, [config.id]: config } });
    } catch (error) {
      console.warn('Failed to load avatar preference', error);
    }
  },

  updateAvatarConfig: (patch) => {
    const updated = { ...get().avatarConfig, ...patch };
    set({ avatarConfig: updated, avatarConfigs: { ...get().avatarConfigs, [updated.id]: updated } });
    saveStoredAvatarConfig(updated);
  },

  toggleSubtitle: () => set((state) => ({ showSubtitle: !state.showSubtitle })),
  toggleSpeedPopover: () => set((state) => ({ isSpeedPopoverOpen: !state.isSpeedPopoverOpen })),
  closeSpeedPopover: () => set({ isSpeedPopoverOpen: false }),
  resetProgress: () => set({ progress: 0, status: 'idle', pendingClip: null })
}));
