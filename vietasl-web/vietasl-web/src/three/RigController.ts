import * as THREE from 'three';
import { PlaybackSpeed, AvatarConfig } from '../types';
import { SigningDriver } from './SigningDriver';
import { RetargetedIcaro } from './RetargetedIcaro';
import { SignAnimationEngine, GlossToken } from '../asl/SignAnimationEngine';
import { usePlayerStore } from '../stores/playerStore';
import { useSettingsStore } from '../stores/settingsStore';
import { useAppStore } from '../stores/appStore';
import { useTranslationStore } from '../stores/translationStore';

export interface BaseAvatar {
  rootGroup: THREE.Group;
  resetToRestPose: () => void;
  setFacialExpression: (blink: number, smile: number) => void;
  update: (delta: number) => void;
  updateIdleAnimation?: (delta: number, enable?: boolean) => void;
  updateColors?: (config: AvatarConfig) => void;
}

export interface RigControllerCallbacks {
  onProgress?: (progress: number, currentTime: number, duration: number) => void;
  onWordChange?: (wordIndex: number) => void;
  onFinish?: () => void;
}

export class RigController {
  private avatar: BaseAvatar;
  private driver: SigningDriver;
  private retargeted: RetargetedIcaro | null = null;
  private signEngine: SignAnimationEngine;
  private callbacks: RigControllerCallbacks = {};

  private speed: PlaybackSpeed = 1;
  private currentTokens: GlossToken[] = [];

  constructor(avatar: BaseAvatar) {
    this.avatar = avatar;
    this.driver = new SigningDriver();
    this.signEngine = new SignAnimationEngine(this.driver);

    if (avatar.rootGroup.children.length) {
      this.retargeted = new RetargetedIcaro(avatar.rootGroup, this.driver);
    }

    this.signEngine.onProgress = (progress, currentTime, duration) => {
      this.callbacks.onProgress?.(progress, currentTime, duration);
    };

  }

  public setCallbacks(callbacks: RigControllerCallbacks) {
    this.callbacks = callbacks;
  }

  public setAvatar(avatar: BaseAvatar) {
    this.avatar = avatar;
    this.driver.applyNeutralRestPose();
    this.retargeted = new RetargetedIcaro(avatar.rootGroup, this.driver);
    this.retargeted.update(0.016);
  }

  /**
   * Plays a structured sign token sequence (from sign-studio NLP pipeline)
   */
  public playTokens(tokens: GlossToken[], speed: PlaybackSpeed = 1) {
    if (!tokens || !tokens.length) return;
    this.speed = speed;
    const selected = useSettingsStore.getState().settings.signLanguage ?? 'vsl';
    this.currentTokens = tokens.map(token => token.signLang ? token : { ...token, signLang: selected });
    this.signEngine.setSpeed(speed);
    this.signEngine.playSequence(this.currentTokens, (token, index) => {
      const segment = index - 1;
      this.callbacks.onWordChange?.(segment);
      usePlayerStore.getState().setSubtitles(token.text || token.gloss, token.gloss);
      useTranslationStore.getState().setActiveSegmentIndex(segment);
      if (token.type === 'UNSUPPORTED') {
        useAppStore.getState().showToast(`Chưa có ký hiệu ${token.signLang?.toUpperCase()} cho “${token.text}”.`);
      }
    }, () => this.callbacks.onFinish?.());
  }

  /**
   * Plays tokens or clip payload with full backwards compatibility
   */
  public playClip(payload: any, speed: PlaybackSpeed = 1) {
    if (!payload) return;

    // Check if tokens were passed directly or via playerStore
    const pendingTokens = usePlayerStore.getState().pendingTokens;
    if (Array.isArray(payload) && payload.length > 0 && payload[0].clipKey) {
      this.playTokens(payload, speed);
      return;
    }

    if (payload.tokens && Array.isArray(payload.tokens) && payload.tokens.length > 0) {
      this.playTokens(payload.tokens, speed);
      return;
    }

    if (pendingTokens && pendingTokens.length > 0) {
      this.playTokens(pendingTokens, speed);
      return;
    }

    // Fallback: If only a text/word is known, synthesize a single token
    const word = (payload.name || payload.rawWord || 'HELLO').replace(/^sign-/, '').toUpperCase();
    const fallbackToken: GlossToken = {
      id: `${word}_0`,
      clipKey: word,
      text: word,
      gloss: word,
      type: 'SIGN',
      duration: 1200
    };
    this.playTokens([fallbackToken], speed);
  }

  public pause() {
    this.signEngine.isPaused = true;
  }

  public resume() {
    this.signEngine.isPaused = false;
  }

  public stop() {
    this.signEngine.stop(false);
    this.driver.applyNeutralRestPose();
    if (this.retargeted) {
      this.retargeted.update(0.016);
    }
    this.callbacks.onProgress?.(0, 0, 1);
  }

  public replay() {
    if (this.currentTokens.length > 0) {
      this.playTokens(this.currentTokens, this.speed);
    }
  }

  public setSpeed(speed: PlaybackSpeed) {
    this.speed = speed;
    this.signEngine.setSpeed(speed);
  }

  public update(delta: number) {
    if (this.signEngine.isPaused) return;
    // 1. Advance the kinematic sign animation engine
    this.signEngine.update(delta);

    // 2. Transfer exact physical world rotations to Ícaro's actual bones
    if (this.retargeted) {
      const progress = this.signEngine.isPlaying ? this.signEngine.currentClipTime / this.signEngine.clipDuration : 0;
      this.retargeted.update(delta, progress);
    }
  }

  public getIsPlaying(): boolean {
    return this.signEngine.isPlaying;
  }

  public getIsPaused(): boolean {
    return this.signEngine.isPaused;
  }
}
