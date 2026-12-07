import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import { AvatarModel } from '../src/three/AvatarModel';
import { RigController } from '../src/three/RigController';
import { DEFAULT_AVATARS } from '../src/stores/playerStore';
import { compileASLUtterance } from '../src/asl/compiler';
import type { SkinnedMesh } from 'three';

it.each(['cuong', 'icaro'] as const)('animates the face and signing hand of %s', async avatar => {
  // The Node test runner has no browser image decoder.
  vi.stubGlobal('self', globalThis);
  vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1 }));
  vi.stubGlobal('ProgressEvent', Event);
  const bytes = readFileSync(avatar === 'cuong' ? 'public/vlibras.glb' : 'public/avatars/avatar.glb');
  const url = URL.createObjectURL(new Blob([bytes]));
  const model = new AvatarModel();
  try {
    await model.load(url, DEFAULT_AVATARS[avatar]);
    for (const side of ['Left', 'Right']) {
      for (const joint of ['Hand', 'HandIndex3']) {
        expect(model.bones.has(side + joint)).toBe(true);
      }
      if (avatar !== 'cuong') continue;
      const suffix = side === 'Left' ? 'L' : 'R';
      for (const part of ['Trouser', 'Sneaker', 'Sole']) {
        expect(model.rootGroup.getObjectByName(`${part}_${suffix}`)?.visible).toBe(true);
      }
    }
    const controller = new RigController(new AvatarModel());
    controller.setAvatar(model);
    const finger = model.bones.get('RightHandIndex1')!;
    const idle = finger.quaternion.clone();
    controller.playTokens([{ id: 'A', text: 'A', gloss: 'A', clipKey: 'A', letters: ['A'], type: 'FINGERSPELL' }]);
    for (let i = 0; i < 20; i++) controller.update(1 / 60);
    expect(finger.quaternion.angleTo(idle)).toBeGreaterThan(0.05);

    const faceParts = model.rootGroup.getObjectByName('cabecaModifAlisson')!.children as SkinnedMesh[];
    const advance = (frames: number) => {
      for (let i = 0; i < frames; i++) controller.update(1 / 60);
    };
    const jaw = model.bones.get('BnMandibula')!;
    const restJaw = jaw.quaternion.clone();
    controller.playTokens(compileASLUtterance('Ăn cơm', 'vsl').tokens!);
    advance(24);
    expect(jaw.quaternion.angleTo(restJaw)).toBeGreaterThan(0.03);
    for (const part of faceParts) {
      expect(part.morphTargetInfluences![part.morphTargetDictionary!.Sorriso]).toBeGreaterThan(0.3);
    }
    controller.pause();
    const heldJaw = jaw.quaternion.clone();
    advance(20);
    expect(jaw.quaternion.equals(heldJaw)).toBe(true);
    controller.stop();
    advance(35);
    expect(jaw.quaternion.angleTo(restJaw)).toBeLessThan(0.001);
  } finally {
    model.dispose();
    URL.revokeObjectURL(url);
    vi.unstubAllGlobals();
  }
});
