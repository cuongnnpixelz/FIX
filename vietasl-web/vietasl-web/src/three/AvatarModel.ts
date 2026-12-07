import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { restingPose, restLocal } from '@three-ws/sign-language';
import { AvatarConfig } from '../types';
import { addCuongLegs } from '../avatar/cuong.js';

/**
 * Official 3D Character Model (Ícaro)
 * Sourced directly from BLENDER_PADRAO_VLIBRAS/padrao.blend
 */
export class AvatarModel {
  public rootGroup: THREE.Group;
  public bones: Map<string, THREE.Bone> = new Map();
  public isLoaded: boolean = false;

  private restRotations: Map<string, THREE.Quaternion> = new Map();
  private materials: Map<string, THREE.Material> = new Map();

  // Face / Eyelids / Brow bones for expressions
  private leftUpperLid: THREE.Bone | null = null;
  private rightUpperLid: THREE.Bone | null = null;
  private headMesh: THREE.SkinnedMesh | null = null;

  // Blinking & breathing timers
  private blinkTimer: number = 0;
  private isBlinking: boolean = false;
  private breathPhase: number = 0;

  constructor(config?: AvatarConfig) {
    this.rootGroup = new THREE.Group();
    this.rootGroup.name = 'AvatarRoot';
  }

  public async load(
    url: string = `${import.meta.env.BASE_URL || '/'}avatars/avatar.glb`.replace(/\/\//g, '/'),
    config?: AvatarConfig
  ): Promise<void> {
    const loader = new GLTFLoader();

    return new Promise((resolve, reject) => {
      loader.load(
        url,
        (gltf) => {
          const model = gltf.scene;
          const isCuong = config?.id === 'cuong';
          model.name = isCuong ? 'Cường' : 'VLibrasCharacter';
          if (isCuong) addCuongLegs(model);

          // Traverse and collect bones, meshes, and materials
          model.traverse((child) => {
            if ((child as THREE.Bone).isBone) {
              const bone = child as THREE.Bone;
              this.bones.set(bone.name, bone);
              this.restRotations.set(bone.name, bone.quaternion.clone());

              // Facial bones identification
              if (bone.name === 'BnPalpebSuper.L') this.leftUpperLid = bone;
              if (bone.name === 'BnPalpebSuper.R') this.rightUpperLid = bone;
            }

            if ((child as THREE.SkinnedMesh).isSkinnedMesh) {
              const skinned = child as THREE.SkinnedMesh;
              if (skinned.name === 'cabecaModifAlisson' || (skinned.morphTargetDictionary && Object.keys(skinned.morphTargetDictionary).length > 0)) {
                this.headMesh = skinned;
              }
            }

            if ((child as THREE.Mesh).isMesh) {
              const mesh = child as THREE.Mesh;
              mesh.castShadow = false;
              mesh.receiveShadow = false;

              // Hide non-character helper meshes & accessories
              const name = mesh.name.toLowerCase();
              if (
                name.includes('oculos') ||
                name.includes('cube') ||
                name.includes('mirar') ||
                name.includes('ctrl') ||
                name === 'sphere.001'
              ) {
                mesh.visible = false;
              }

              // Store material for live color customization
              if (Array.isArray(mesh.material)) {
                mesh.material.forEach((m) => this.materials.set(m.name, m));
              } else if (mesh.material) {
                this.materials.set(mesh.material.name, mesh.material);
              }
            }
          });

          // Frame Ícaro from the waist up and Cường at full height.
          model.scale.setScalar(isCuong ? 0.19 : 0.235);
          model.position.set(0, isCuong ? 0.40 : 0.085, 0);

          this.rootGroup.add(model);
          this.isLoaded = true;

          // Apply initial colors and set signature rest pose
          if (config) {
            this.updateColors(config);
          }
          this.resetToRestPose();

          resolve();
        },
        undefined,
        (err) => reject(err)
      );
    });
  }

  /**
   * Computes the constant retargeting quaternion between Mixamo canonical shoulder frames
   * and Ícaro's bind pose shoulders. This allows arms to achieve authentic ASL world orientations
   * while keeping shoulders and shirt completely untwisted and smooth at their natural bind pose.
   */
  public getArmRetargetQuaternions(): { retargetL: THREE.Quaternion; retargetR: THREE.Quaternion } {
    const bindL = this.restRotations.get('LeftShoulder') || new THREE.Quaternion();
    const bindR = this.restRotations.get('RightShoulder') || new THREE.Quaternion();
    const qMixL = new THREE.Quaternion(...restLocal('LeftShoulder'));
    const qMixR = new THREE.Quaternion(...restLocal('RightShoulder'));
    const retargetL = bindL.clone().invert().multiply(qMixL);
    const retargetR = bindR.clone().invert().multiply(qMixR);
    return { retargetL, retargetR };
  }

  /**
   * Sets character into canonical bind rest pose:
   * All bones are safely reset to their original rest rotations.
   * Clavicles, shoulders, collar and shirt remain 100% pristine.
   */
  public resetToRestPose(): void {
    if (!this.isLoaded) return;

    this.bones.forEach((bone, name) => {
      const restQ = this.restRotations.get(name);
      if (restQ) {
        bone.quaternion.copy(restQ);
      }
    });
  }

  /**
   * Updates materials based on user customization settings
   */
  public updateColors(config: AvatarConfig): void {
    if (!this.isLoaded || config.id === 'cuong') return;

    // Navy Shirt
    const shirtMat = this.materials.get('defaultMat') as THREE.MeshStandardMaterial;
    if (shirtMat && 'color' in shirtMat) {
      shirtMat.color.set(config.shirtColor);
      shirtMat.roughness = 0.75;
    }

    // Pants
    const pantsMat = this.materials.get('defaultMat.001') as THREE.MeshStandardMaterial;
    if (pantsMat && 'color' in pantsMat) {
      pantsMat.color.set(config.pantsColor);
      pantsMat.roughness = 0.85;
    }

    // Hair: Stylized locks with specular highlights to reveal volume and hair strands
    const hairColor = config.hairColor || '#343238';
    this.rootGroup.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        if (mesh.name === 'CABELO__MAPEADO' || mesh.name.toLowerCase().includes('cabelo')) {
          if (mesh.material && !Array.isArray(mesh.material)) {
            const mat = mesh.material as THREE.MeshStandardMaterial;
            mat.color.set(hairColor);
            mat.roughness = 0.32;
            mat.metalness = 0.08;
          }
        }
      }
    });

    const hairMat = this.materials.get('CABELO') as THREE.MeshStandardMaterial;
    if (hairMat && 'color' in hairMat) {
      hairMat.color.set(hairColor);
      hairMat.roughness = 0.32;
      hairMat.metalness = 0.08;
    }

    // Skin & Hands: Maintain optimal roughness so fingernails and palm lines are sharp
    const bodyMat = this.materials.get('MatCORPO') as THREE.MeshStandardMaterial;
    if (bodyMat) {
      bodyMat.roughness = 0.48;
      bodyMat.metalness = 0.0;
    }

    const headMat = this.materials.get('CABECA') as THREE.MeshStandardMaterial;
    if (headMat) {
      headMat.roughness = 0.48;
      headMat.metalness = 0.0;
    }
  }

  /**
   * Sets facial expressions (blinking, eyebrows)
   */
  public setFacialExpression(blink: number, smile: number): void {
    if (!this.isLoaded) return;

    if (this.leftUpperLid) {
      this.leftUpperLid.rotation.x = blink * 0.35;
    }
    if (this.rightUpperLid) {
      this.rightUpperLid.rotation.x = blink * 0.35;
    }

    if (this.headMesh && this.headMesh.morphTargetInfluences && this.headMesh.morphTargetDictionary) {
      const idx = this.headMesh.morphTargetDictionary['Sorriso'];
      if (idx !== undefined) {
        this.headMesh.morphTargetInfluences[idx] = THREE.MathUtils.clamp(smile * 0.85, 0, 1);
      }
    }
  }

  public dispose(): void {
    const textures = new Set<THREE.Texture>();
    const materials = new Set<THREE.Material>();
    this.rootGroup.traverse(child => {
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
        const meshMaterials = Array.isArray(child.material) ? child.material : [child.material];
        meshMaterials.forEach(material => materials.add(material));
      }
      if (child instanceof THREE.SkinnedMesh) child.skeleton.dispose();
    });
    for (const material of materials) {
      for (const value of Object.values(material)) {
        if (value instanceof THREE.Texture) textures.add(value);
      }
      material.dispose();
    }
    for (const texture of textures) {
      texture.dispose();
      texture.image?.close?.();
    }
    this.rootGroup.removeFromParent();
  }

  public updateIdleAnimation(delta: number, enable: boolean = true): void {
    if (!enable) return;
    this.update(delta);
  }

  /**
   * Updates breathing cycle during playback and idle.
   * Eyelid blinking and facial morph targets are managed with full NMM responsiveness by RetargetedIcaro.
   */
  public update(delta: number): void {
    if (!this.isLoaded) return;

    // 1. Subtle rhythmic breathing on Spine bones
    this.breathPhase += delta * 1.5;
    const breathOffset = Math.sin(this.breathPhase) * 0.008;
    const spine2 = this.bones.get('Spine2');
    if (spine2) {
      const restQ = this.restRotations.get('Spine2');
      if (restQ) {
        spine2.quaternion.copy(restQ);
        spine2.rotation.x += breathOffset * 0.05;
      }
    }
  }
}
