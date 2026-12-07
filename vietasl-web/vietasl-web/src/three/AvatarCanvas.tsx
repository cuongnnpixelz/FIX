import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { usePlayerStore } from '../stores/playerStore';
import { AvatarModel } from './AvatarModel';
import { RigController } from './RigController';
import { canvasStreamer } from './CanvasStreamer';
import { useAppStore } from '../stores/appStore';

interface AvatarCanvasProps {
  className?: string;
  onRigReady?: (controller: RigController) => void;
}

// Global controller ref for external playback triggers
export let globalRigController: RigController | null = null;

export const AvatarCanvas: React.FC<AvatarCanvasProps> = ({ className, onRigReady }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const avatarConfig = usePlayerStore((s) => s.avatarConfig);
  const speed = usePlayerStore((s) => s.speed);
  const playTrigger = usePlayerStore((s) => s.playTrigger);
  const pendingClip = usePlayerStore((s) => s.pendingClip);

  const rigControllerRef = useRef<RigController | null>(null);
  const avatarModelRef = useRef<AvatarModel | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);

  useEffect(() => {
    if (!canvasRef.current || !containerRef.current) return;

    const width = containerRef.current.clientWidth || window.innerWidth;
    const height = containerRef.current.clientHeight || window.innerHeight;

    // 1. Scene
    const scene = new THREE.Scene();
    sceneRef.current = scene;
    scene.background = new THREE.Color('#E5E5E5'); // VLibras exact player background

    // 2. Camera - Optimized ASL signing space framing:
    // Captures full head + hair with generous headroom, full raised hand gestures overhead,
    // and both arms down to waist/hips without clipping.
    const isPortrait = height > width;
    const initialDist = isPortrait ? 3.45 : 3.15;
    const initialCamY = 0.50;
    const initialLookY = 0.44;

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 50);
    camera.position.set(0, initialCamY, initialDist);
    camera.lookAt(0, initialLookY, 0);

    // 3. Renderer with ACESFilmic Tone Mapping for rich studio colors (Shadows disabled for maximum FPS)
    const renderer = new THREE.WebGLRenderer({
      canvas: canvasRef.current,
      antialias: true,
      powerPreference: 'high-performance'
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = false; // Disabled shadows for zero lag
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;

    // 4. VLibras-Style Studio 4-Point Lighting & Hair/Hand Highlights
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.65);
    scene.add(ambientLight);

    // Key Light (Main soft sunlight from top-right)
    const dirLight = new THREE.DirectionalLight(0xfff8f0, 1.25);
    dirLight.position.set(1.8, 3.5, 2.5);
    dirLight.castShadow = false;
    scene.add(dirLight);

    // Fill Light (Soft ambient bounce from lower left)
    const fillLight = new THREE.DirectionalLight(0xdce9ff, 0.65);
    fillLight.position.set(-2.0, 1.5, 1.8);
    scene.add(fillLight);

    // Hair Top Light (Highlights 3D hair strands and locks)
    const hairLight = new THREE.DirectionalLight(0xffffff, 1.1);
    hairLight.position.set(0.2, 4.0, 1.2);
    scene.add(hairLight);

    // Rim Backlight (Highlighting character silhouette, hair edges and finger outlines)
    const rimLight = new THREE.DirectionalLight(0xffffff, 1.3);
    rimLight.position.set(0, 2.8, -2.5);
    scene.add(rimLight);

    // 6. Rig Controller with throttled callbacks
    const controller = new RigController(new AvatarModel());

    let lastProgressTime = 0;
    let lastReportedProgress = -1;

    controller.setCallbacks({
      onProgress: (progress, currentTime, duration) => {
        const now = performance.now();
        // Throttle progress state updates to ~12 updates/sec max
        if (Math.abs(progress - lastReportedProgress) >= 1 && now - lastProgressTime > 80) {
          lastProgressTime = now;
          lastReportedProgress = progress;
          usePlayerStore.getState().setProgress(progress);
        }

      },
      onFinish: () => {
        usePlayerStore.getState().setProgress(100);
        usePlayerStore.getState().setStatus('finished');
      }
    });

    rigControllerRef.current = controller;
    globalRigController = controller;
    onRigReady?.(controller);

    // 7. Interactive Orbit (Mouse & Touch Drag)
    const canvas = canvasRef.current;
    const pointers = new Map<number, THREE.Vector2>();
    // Zoom only the phone's preview. The TFT captures the unscaled canvas pixels.
    let previewZoom = 1;
    const setZoom = (zoom: number) => {
      previewZoom = THREE.MathUtils.clamp(zoom, 0.75, 1.65);
      canvas.style.transform = `scale(${previewZoom})`;
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (pointers.size >= 2) return;
      pointers.set(e.pointerId, new THREE.Vector2(e.clientX, e.clientY));
      canvas.setPointerCapture(e.pointerId);
    };

    const handlePointerMove = (e: PointerEvent) => {
      const point = pointers.get(e.pointerId);
      if (!point) return;
      const deltaX = e.clientX - point.x;
      const deltaY = e.clientY - point.y;
      if (pointers.size === 2) {
        const [first, second] = pointers.values();
        const before = first.distanceTo(second);
        point.set(e.clientX, e.clientY);
        const after = first.distanceTo(second);
        if (before > 1 && after > 1) setZoom(previewZoom * after / before);
        return;
      }
      point.set(e.clientX, e.clientY);
      const current = avatarModelRef.current;
      if (!current?.rootGroup) return;
      current.rootGroup.rotation.y += deltaX * 0.008;

      // Slight camera height adjustment
      camera.position.y = THREE.MathUtils.clamp(camera.position.y - deltaY * 0.002, 0.25, 0.85);
      camera.lookAt(0, 0.44, 0);

    };

    const handlePointerUp = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
    };

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      setZoom(previewZoom * Math.exp(-e.deltaY * 0.001));
    };

    canvas.addEventListener('pointerdown', handlePointerDown);
    canvas.addEventListener('pointermove', handlePointerMove);
    canvas.addEventListener('lostpointercapture', handlePointerUp);
    canvas.addEventListener('pointercancel', handlePointerUp);
    canvas.addEventListener('pointerup', handlePointerUp);
    canvas.addEventListener('wheel', handleWheel, { passive: false });

    // 8. Resize Handler
    const handleResize = () => {
      if (!containerRef.current) return;
      const w = containerRef.current.clientWidth;
      const h = containerRef.current.clientHeight;
      if (!w || !h) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const observer = new ResizeObserver(handleResize);
    observer.observe(containerRef.current);

    // 9. Animation Loop
    let animationFrameId: number;
    let lastTime = performance.now();

    const animate = (time: number) => {
      animationFrameId = requestAnimationFrame(animate);
      const delta = Math.min((time - lastTime) / 1000, 0.1);
      lastTime = time;

      avatarModelRef.current?.update(delta);
      controller.update(delta);
      renderer.render(scene, camera);
      canvasStreamer.captureAndSend(renderer.domElement);
    };
    animationFrameId = requestAnimationFrame(animate);

    // Cleanup
    return () => {
      cancelAnimationFrame(animationFrameId);
      observer.disconnect();
      canvas.removeEventListener('pointerdown', handlePointerDown);
      canvas.removeEventListener('pointermove', handlePointerMove);
      canvas.removeEventListener('lostpointercapture', handlePointerUp);
      canvas.removeEventListener('pointercancel', handlePointerUp);
      canvas.removeEventListener('pointerup', handlePointerUp);
      canvas.removeEventListener('wheel', handleWheel);
      avatarModelRef.current?.dispose();
      avatarModelRef.current = null;
      sceneRef.current = null;
      rigControllerRef.current = null;
      if (globalRigController === controller) globalRigController = null;
      renderer.dispose();
    };
  }, []);

  useEffect(() => {
    const scene = sceneRef.current;
    const controller = rigControllerRef.current;
    if (!scene || !controller) return;
    let cancelled = false;
    const config = usePlayerStore.getState().avatarConfig;
    const model = new AvatarModel(config);
    const file = config.id === 'cuong' ? 'vlibras.glb' : 'avatars/avatar.glb';
    model.load(`${import.meta.env.BASE_URL}${file}`, config).then(() => {
      if (cancelled) {
        model.dispose();
        return;
      }
      model.updateColors(usePlayerStore.getState().avatarConfig);
      controller.setAvatar(model);
      avatarModelRef.current?.dispose();
      scene.add(model.rootGroup);
      avatarModelRef.current = model;
    }).catch(error => {
      model.dispose();
      if (cancelled) return;
      console.error(`Failed to load ${file}`, error);
      useAppStore.getState().showToast(`Không thể tải nhân vật ${config.name}.`);
    });
    return () => { cancelled = true; };
  }, [avatarConfig.id]);

  // Handle PlayTrigger from any page
  useEffect(() => {
    if (playTrigger > 0 && pendingClip && rigControllerRef.current) {
      rigControllerRef.current.playClip(pendingClip, usePlayerStore.getState().speed);
    }
  }, [playTrigger, pendingClip]);

  // Update colors when config changes
  useEffect(() => {
    if (avatarModelRef.current?.updateColors) {
      avatarModelRef.current.updateColors(avatarConfig);
    }
  }, [avatarConfig]);

  // Update playback speed
  useEffect(() => {
    if (rigControllerRef.current) {
      rigControllerRef.current.setSpeed(speed);
    }
  }, [speed]);

  return (
    <div ref={containerRef} className={`relative w-full h-full overflow-hidden select-none ${className || ''}`}>
      <canvas ref={canvasRef} className="w-full h-full block origin-[50%_28%] cursor-grab active:cursor-grabbing touch-none" />
    </div>
  );
};
