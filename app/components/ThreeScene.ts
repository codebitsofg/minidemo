import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as TWEEN from '@tweenjs/tween.js';

export class ThreeScene {
  private container: HTMLDivElement;
  private canvas: HTMLCanvasElement;

  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private renderer!: THREE.WebGLRenderer;
  private dirLight!: THREE.DirectionalLight;
  private rimLight!: THREE.PointLight;
  private scanUniforms: { value: number }[] = [];
  private scanUniforms2: { value: number }[] = [];
  private scanTimeUniforms: { value: number }[] = [];
  private model: THREE.Group | null = null;
  private pivot: THREE.Group | null = null;
  private isScanning: boolean = false;
  private scanStartTime: number = 0;
  private scanDuration: number = 4500; // 4.5 seconds
  private modelHeight: number = 0;
  private modelWidth: number = 0;
  private modelDepth: number = 0;

  // Drawing lines properties
  private drawLines: THREE.Mesh[] = [];
  private drawBgLines: THREE.Mesh[] = [];
  private drawGlowPoints: THREE.Mesh[] = [];
  private lineLengths: number[] = [];
  private isDrawingLines: boolean = false;
  private drawLinesStartTime: number = 0;
  private drawLinesDuration: number = 24000; // 24 seconds
  private lineTargets: THREE.Vector3[] = [];

  private animationFrameId: number | null = null;
  private resizeObserver: ResizeObserver | null = null;

  private isWireframe: boolean = false;

  // Offer transition properties
  private isOfferActive: boolean = false;
  private modelRadius: number = 0;
  private defaultCameraPosition = new THREE.Vector3();
  private tweenGroup = new TWEEN.Group();

  // Viewport cube / gizmo properties
  private gizmoScene!: THREE.Scene;
  private gizmoCamera!: THREE.OrthographicCamera;
  private gizmoGroup!: THREE.Group;
  private gizmoCube!: THREE.Mesh;
  private highlightMesh!: THREE.Mesh;
  private raycaster!: THREE.Raycaster;
  private gizmoZones: {
    name: string;
    localPos: THREE.Vector3;
    size: THREE.Vector3;
    targetRot: THREE.Vector3;
  }[] = [];
  private hoveredZone: any = null;
  public onGizmoClickCallback: (() => void) | null = null;
  private gizmoOffsetInv = new THREE.Quaternion();

  // Mouse drag rotation
  private isDragging: boolean = false;
  private dragEnabled: boolean = true;
  private prevMouse = { x: 0, y: 0 };
  // Velocity (radians/frame) with inertia decay
  private rotVelocity = { x: 0, y: 0 };
  private readonly DRAG_SPEED = 0.005;
  private readonly INERTIA = 0.92;

  constructor(
    container: HTMLDivElement,
    canvas: HTMLCanvasElement,
    onProgress: (progress: number) => void,
    onSuccess: () => void,
    onError: (error: any) => void
  ) {
    this.container = container;
    this.canvas = canvas;

    this.init();
    this.loadModel(onProgress, onSuccess, onError);
    this.setupResizeObserver();
    this.setupMouseEvents();
    this.animate();
  }

  private init() {
    // 1. Create Scene
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xd8dde6); // Light blue-gray to match UI

    // 2. Camera Setup
    this.camera = new THREE.PerspectiveCamera(
      45,
      this.container.clientWidth / this.container.clientHeight,
      0.1,
      1000
    );
    this.camera.position.set(0, 0, 10);

    // 3. Renderer Setup
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.autoClear = false; // Disable autoClear for viewport/scissor rendering
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(this.container.clientWidth, this.container.clientHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    // 4. Lights
    const ambientLight = new THREE.AmbientLight(0xffffff, 1.2);
    this.scene.add(ambientLight);

    const hemisphereLight = new THREE.HemisphereLight(0xffffff, 0x444444, 1.0);
    this.scene.add(hemisphereLight);

    this.dirLight = new THREE.DirectionalLight(0xffffff, 2.5);
    this.dirLight.name = 'main-dir-light';
    this.dirLight.position.set(5, 8, 5);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.width = 2048;
    this.dirLight.shadow.mapSize.height = 2048;
    this.dirLight.shadow.camera.near = 0.5;
    this.dirLight.shadow.camera.far = 25;
    this.dirLight.shadow.bias = -0.0001;
    this.scene.add(this.dirLight);

    // Add a secondary fill directional light from the opposite side
    const fillLight = new THREE.DirectionalLight(0xffffff, 1.5);
    fillLight.position.set(-5, 4, -5);
    this.scene.add(fillLight);

    this.rimLight = new THREE.PointLight(0xaaddff, 2.0, 30);
    this.rimLight.position.set(-5, -3, -5);
    this.scene.add(this.rimLight);

    // Initialize the WebGL 3D orientation viewport cube
    this.initGizmo();
  }

  private loadModel(
    onProgress: (progress: number) => void,
    onSuccess: () => void,
    onError: (error: any) => void
  ) {
    const loader = new GLTFLoader();
    loader.load(
      '/model/scene.gltf',
      (gltf) => {
        this.model = gltf.scene;

        this.scanUniforms = [];
        this.scanUniforms2 = [];
        this.scanTimeUniforms = [];

        // 1. First compute bounding box and size to know the scale of the model
        const tempScene = new THREE.Scene();
        tempScene.add(this.model);
        tempScene.updateMatrixWorld(true);

        // Refresh aspect in case the container was resized while the model loaded
        const w = this.container.clientWidth || 1;
        const h = this.container.clientHeight || 1;
        this.camera.aspect = w / h;
        this.camera.updateProjectionMatrix();

        const box = new THREE.Box3().setFromObject(this.model);
        const center = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());
        const modelHeight = size.y;

        // Wrap the model in a pivot group. Moving the model inside the pivot
        // by -center means the pivot's origin IS the model's bounding-box center.
        this.pivot = new THREE.Group();
        this.model.position.sub(center);
        this.pivot.add(this.model);

        // Rotate the model horizontally by 90 degrees (in radians)
        this.pivot.rotation.y = 90 * (Math.PI / 180);
        this.pivot.rotation.z = 0;

        this.scene.add(this.pivot);
        this.scene.updateMatrixWorld(true);

        this.scanUniforms = [];
        this.scanUniforms2 = [];
        this.scanTimeUniforms = [];

        // 2. Traverse meshes to apply materials, shadows, and custom scan shaders
        this.model.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            const mesh = child as THREE.Mesh;
            mesh.castShadow = true;
            mesh.receiveShadow = true;

            if (mesh.material) {
              const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
              mats.forEach((mat) => {
                if ('wireframe' in mat) {
                  (mat as any).wireframe = this.isWireframe;
                }

                if (mat instanceof THREE.MeshStandardMaterial) {
                  // If there is a texture map, make sure the base color color doesn't tint it black
                  if (mat.map) {
                    mat.color.setHex(0xffffff);
                  }
                  // Standard PBR metals look pitch black without an envMap.
                  // Adjust metalness/roughness slightly so it reflects directional lights nicely.
                  if (mat.metalness > 0) {
                    mat.metalness = 0.2; // Tone down metalness to show diffuse color under light
                  }
                  mat.roughness = Math.max(mat.roughness, 0.4); // Ensure it's not too shiny/black

                  // Inject custom scan shader modification
                  mat.onBeforeCompile = (shader) => {
                    const uScanY = { value: -999.0 };
                    const uScanY2 = { value: -999.0 };
                    const uScanColor = { value: new THREE.Color(0x00f0ff) }; // Neon cyan scan line
                    const uTime = { value: 0.0 };

                    // Set scan range to exactly 24% of the model's height for a thicker glow
                    const uScanRange = { value: modelHeight * 0.24 };

                    shader.uniforms.uScanY = uScanY;
                    shader.uniforms.uScanY2 = uScanY2;
                    shader.uniforms.uScanColor = uScanColor;
                    shader.uniforms.uScanRange = uScanRange;
                    shader.uniforms.uTime = uTime;

                    this.scanUniforms.push(uScanY);
                    this.scanUniforms2.push(uScanY2);
                    this.scanTimeUniforms.push(uTime);

                    // Vertex shader: pass world Y position AND world normal to fragment shader
                    shader.vertexShader = shader.vertexShader.replace(
                      '#include <common>',
                      `#include <common>
                       varying vec3 vScanWorldPosition;
                       varying vec3 vScanWorldNormal;`
                    );
                    shader.vertexShader = shader.vertexShader.replace(
                      '#include <begin_vertex>',
                      `#include <begin_vertex>
                       vScanWorldPosition = (modelMatrix * vec4(position, 1.0)).xyz;
                       vScanWorldNormal = normalize((modelMatrix * vec4(normal, 0.0)).xyz);`
                    );

                    // Fragment shader: mix original color with neon cyan based on proximity to uScanY
                    shader.fragmentShader = shader.fragmentShader.replace(
                      '#include <common>',
                      `#include <common>
                       varying vec3 vScanWorldPosition;
                       varying vec3 vScanWorldNormal;
                       uniform float uScanY;
                       uniform float uScanY2;
                       uniform vec3 uScanColor;
                       uniform float uScanRange;
                       uniform float uTime;`
                    );
                    shader.fragmentShader = shader.fragmentShader.replace(
                      '#include <dithering_fragment>',
                      `#include <dithering_fragment>
                       // Liquid organic wave: multiple overlapping sine/cosine waves animated with time
                       float waveAmp = uScanRange * 0.55;
                       float waveOffset = sin(vScanWorldPosition.x * 4.2 + uTime * 1.6) * waveAmp * 0.55
                                        + sin(vScanWorldPosition.x * 9.5 + uTime * 2.8) * waveAmp * 0.28
                                        + cos(vScanWorldPosition.x * 6.1 + uTime * 2.1) * waveAmp * 0.17;
                       
                       // Two lines: top sweeps down, bottom sweeps up, both meet at center
                       float waveCenter1 = uScanY  + waveOffset;
                       float waveCenter2 = uScanY2 - waveOffset; // mirror wave for bottom line
                       float dist1 = abs(vScanWorldPosition.y - waveCenter1);
                       float dist2 = abs(vScanWorldPosition.y - waveCenter2);
                       float scanDist = min(dist1, dist2);
                       
                       if (scanDist < uScanRange) {
                         float baseDistRatio = scanDist / uScanRange;
                         
                         // Soft outer glow with slight pulse
                         float pulse = 1.0 + 0.1 * sin(uTime * 12.0);
                         float outerGlow = pow(1.0 - baseDistRatio, 2.5) * pulse;
                         
                         // Bright white-hot laser core
                         float coreRange = uScanRange * 0.12;
                         float coreGlow = 0.0;
                         if (scanDist < coreRange) {
                           coreGlow = pow(1.0 - (scanDist / coreRange), 2.5) * 2.0;
                         }
                         
                         vec3 finalGlowColor = mix(uScanColor, vec3(1.0), coreGlow * 0.8);
                         float totalGlowIntensity = clamp(outerGlow + coreGlow, 0.0, 1.0);
                         
                         gl_FragColor.rgb = mix(gl_FragColor.rgb, finalGlowColor, totalGlowIntensity * 0.97);
                       }`
                    );
                  };
                }
              });
            }
          }
        });

        // Fit the camera to the bounding sphere of the model.
        // Account for both vertical and horizontal FOV so wide/tall models
        // are never clipped on either axis.
        const sphere = box.getBoundingSphere(new THREE.Sphere());
        const radius = sphere.radius;

        const vFov = this.camera.fov * (Math.PI / 180);
        const hFov = 2 * Math.atan(Math.tan(vFov / 2) * this.camera.aspect);
        const fovMin = Math.min(vFov, hFov);

        // Distance so the sphere just fits inside the frustum, with 2× padding
        const cameraDistance = (radius / Math.sin(fovMin / 2)) * 2.0;

        this.camera.near = cameraDistance * 0.01;
        this.camera.far = cameraDistance * 10;
        this.camera.updateProjectionMatrix();

        this.modelRadius = radius;
        this.camera.position.set(0, 0, cameraDistance);
        this.defaultCameraPosition.set(0, 0, cameraDistance);
        this.camera.lookAt(0, 0, 0);

        // Start scanning animation
        this.modelHeight = size.y;
        this.modelWidth = size.x;
        this.modelDepth = size.z;
        this.scanStartTime = Date.now();
        this.isScanning = true;

        onSuccess();
      },
      (xhr) => {
        if (xhr.total > 0) {
          const progress = Math.round((xhr.loaded / xhr.total) * 100);
          onProgress(progress);
        } else {
          onProgress(-1);
        }
      },
      (error) => {
        onError(error);
      }
    );
  }

  private setupResizeObserver() {
    this.resizeObserver = new ResizeObserver((entries) => {
      if (!entries || entries.length === 0) return;
      const { width, height } = entries[0].contentRect;

      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();

      this.renderer.setSize(width, height);
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    });

    this.resizeObserver.observe(this.container);
  }

  private setupMouseEvents() {
    const onPointerDown = (e: PointerEvent) => {
      const rect = this.canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;

      // Intercept clicks on the 3D viewport cube (only when offer is not active)
      if (!this.isOfferActive) {
        const gizmoSize = 140;
        const gizmoLeft = 32;
        const gizmoTop = 120;
        if (mx >= gizmoLeft && mx <= gizmoLeft + gizmoSize && my >= gizmoTop && my <= gizmoTop + gizmoSize) {
          this.handleGizmoClick(mx, my);
          return;
        }
      }

      if (!this.dragEnabled) return;
      this.isDragging = true;
      this.prevMouse.x = e.clientX;
      this.prevMouse.y = e.clientY;
      this.rotVelocity.x = 0;
      this.rotVelocity.y = 0;
      this.canvas.setPointerCapture(e.pointerId);
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = this.canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;

      // Check hover states on the 3D viewport cube (only when offer is not active)
      if (!this.isOfferActive) {
        this.handleGizmoHover(mx, my);
      } else if (this.hoveredZone) {
        // Clear highlight and reset cursor if offer becomes active
        this.hoveredZone = null;
        this.highlightMesh.visible = false;
        this.canvas.style.cursor = 'default';
      }

      if (!this.isDragging || !this.pivot || !this.dragEnabled) return;
      const dx = e.clientX - this.prevMouse.x;
      const dy = e.clientY - this.prevMouse.y;
      this.prevMouse.x = e.clientX;
      this.prevMouse.y = e.clientY;

      // Accumulate velocity so inertia continues after release
      this.rotVelocity.y = dx * this.DRAG_SPEED;
      this.rotVelocity.x = dy * this.DRAG_SPEED;

      this.pivot.rotation.y += this.rotVelocity.y;
      this.pivot.rotation.x += this.rotVelocity.x;
    };

    const onPointerUp = () => {
      this.isDragging = false;
    };

    this.canvas.addEventListener('pointerdown', onPointerDown);
    this.canvas.addEventListener('pointermove', onPointerMove);
    this.canvas.addEventListener('pointerup', onPointerUp);
    this.canvas.addEventListener('pointercancel', onPointerUp);

    // Store for cleanup
    this._pointerDown = onPointerDown;
    this._pointerMove = onPointerMove;
    this._pointerUp = onPointerUp;
  }

  // Event handler refs for cleanup
  private _pointerDown?: (e: PointerEvent) => void;
  private _pointerMove?: (e: PointerEvent) => void;
  private _pointerUp?: () => void;

  private animate = (time?: number) => {
    this.animationFrameId = requestAnimationFrame(this.animate);
    this.tweenGroup.update(time ?? performance.now());

    if (this.scanTimeUniforms.length > 0) {
      const timeSec = (time ?? performance.now()) * 0.001;
      this.scanTimeUniforms.forEach((u) => {
        u.value = timeSec;
      });
    }

    // Apply inertia rotation to pivot when not tweening and not actively dragging
    if (!this.isDragging && !this.isOfferActive && this.pivot) {
      if (Math.abs(this.rotVelocity.x) > 0.00001 || Math.abs(this.rotVelocity.y) > 0.00001) {
        this.pivot.rotation.x += this.rotVelocity.x;
        this.pivot.rotation.y += this.rotVelocity.y;
        this.rotVelocity.x *= this.INERTIA;
        this.rotVelocity.y *= this.INERTIA;
      }
    }

    // Sync 3D orientation viewport cube rotation using quaternion multiplication
    if (this.gizmoGroup && this.pivot) {
      this.gizmoGroup.quaternion.multiplyQuaternions(this.pivot.quaternion, this.gizmoOffsetInv);
    }

    if (this.isScanning) {
      const elapsed = Date.now() - this.scanStartTime;
      const progress = Math.min(elapsed / this.scanDuration, 1.0);

      if (progress >= 1.0) {
        this.isScanning = false;
        // Move both scanlines far out of view range when finished
        this.scanUniforms.forEach((u) => { u.value = -999.0; });
        this.scanUniforms2.forEach((u) => { u.value = -999.0; });
      } else {
        // Two lines converging from top and bottom to center
        const halfHeight = this.modelHeight * 0.6;
        const scanY1 =  halfHeight * (1.0 - progress); // top line sweeps down to 0
        const scanY2 = -halfHeight * (1.0 - progress); // bottom line sweeps up to 0
        this.scanUniforms.forEach((u) => { u.value = scanY1; });
        this.scanUniforms2.forEach((u) => { u.value = scanY2; });
      }
    }

    if (this.isDrawingLines && this.drawLines.length > 0) {
      const elapsed = Date.now() - this.drawLinesStartTime;
      const progress = Math.min(elapsed / this.drawLinesDuration, 1.0);

      // Scale each cylinder to its target length sequentially with overlap for continuity
      const numLines = this.drawLines.length;
      const overlap = 0.1; // 20% overlap (starts when the previous line is 80% completed)
      const lineDurationFraction = 1.0 / ((numLines - 1) * (1.0 - overlap) + 1.0);
      const step = lineDurationFraction * (1.0 - overlap);

      this.drawLines.forEach((cylinder, i) => {
        const targetLen = this.lineLengths[i];
        const segmentStart = i * step;
        const segmentEnd = segmentStart + lineDurationFraction;
        const material = cylinder.material as THREE.ShaderMaterial;

        if (progress < segmentStart) {
          cylinder.scale.set(1, 0, 1);
          if (material.uniforms) {
            if (material.uniforms.uGlowIntensity) material.uniforms.uGlowIntensity.value = 0.0;
            if (material.uniforms.uProgress) material.uniforms.uProgress.value = 0.0;
          }
        } else if (progress > segmentEnd) {
          cylinder.scale.set(1, targetLen, 1);
          if (material.uniforms) {
            if (material.uniforms.uGlowIntensity) material.uniforms.uGlowIntensity.value = 0.0; // Glow goes away when completed
            if (material.uniforms.uProgress) material.uniforms.uProgress.value = 1.0;
          }
        } else {
          const localProgress = (progress - segmentStart) / (segmentEnd - segmentStart);
          cylinder.scale.set(1, localProgress * targetLen, 1);
          if (material.uniforms) {
            if (material.uniforms.uGlowIntensity) material.uniforms.uGlowIntensity.value = 1.0; // Glow active during drawing progress
            if (material.uniforms.uProgress) material.uniforms.uProgress.value = localProgress;
          }
        }
      });

      if (progress >= 1.0) {
        // Reset start time to loop infinitely
        this.drawLinesStartTime = Date.now();
      }
    }

    // Double viewport scissor rendering
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;

    this.renderer.setViewport(0, 0, w, h);
    this.renderer.setScissor(0, 0, w, h);
    this.renderer.setScissorTest(false);
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);

    if (this.gizmoScene && this.gizmoCamera) {
      const gizmoSize = 140;
      this.renderer.setViewport(32, h - 120 - gizmoSize, gizmoSize, gizmoSize);
      this.renderer.setScissor(32, h - 120 - gizmoSize, gizmoSize, gizmoSize);
      this.renderer.setScissorTest(true);
      this.renderer.clearDepth();
      this.renderer.render(this.gizmoScene, this.gizmoCamera);
    }
  };

  // Public handlers to modify ThreeScene state from React UI

  public triggerScan() {
    if (this.isScanning || !this.modelHeight) return;
    this.scanStartTime = Date.now();
    this.isScanning = true;
  }

  public clearLines() {
    this.isDrawingLines = false;
    this.drawLines.forEach((cylinder) => {
      if (this.pivot) this.pivot.remove(cylinder);
      cylinder.geometry.dispose();
      if (Array.isArray(cylinder.material)) {
        cylinder.material.forEach((m) => m.dispose());
      } else {
        cylinder.material.dispose();
      }
    });
    this.drawLines = [];

    this.drawBgLines.forEach((cylinder) => {
      if (this.pivot) this.pivot.remove(cylinder);
      cylinder.geometry.dispose();
      if (Array.isArray(cylinder.material)) {
        cylinder.material.forEach((m) => m.dispose());
      } else {
        cylinder.material.dispose();
      }
    });
    this.drawBgLines = [];
    this.lineLengths = [];
  }

  public toggleOffer(show: boolean) {
    this.isOfferActive = show;
    if (!this.pivot) return;

    this.tweenGroup.removeAll();
    const duration = 600;

    if (show) {
      this.clearLines();

      // Disable drag while the offer is displayed
      this.dragEnabled = false;
      this.isDragging = false;
      this.rotVelocity.x = 0;
      this.rotVelocity.y = 0;

      // Shift left, scale up, tilt to offer pose
      const t1 = new TWEEN.Tween(this.pivot.position)
        .to({ x: -this.modelRadius * 0.75, y: 0, z: 0 }, duration)
        .easing(TWEEN.Easing.Cubic.Out);
      this.tweenGroup.add(t1);
      t1.start();

      const t2 = new TWEEN.Tween(this.pivot.scale)
        .to({ x: 1.6, y: 1.6, z: 1.6 }, duration)
        .easing(TWEEN.Easing.Cubic.Out);
      this.tweenGroup.add(t2);
      t2.start();

      const rotProxy = {
        x: this.pivot.rotation.x,
        y: this.pivot.rotation.y,
        z: this.pivot.rotation.z,
      };
      const t3 = new TWEEN.Tween(rotProxy)
        .to({ x: -20 * (Math.PI / 180), y: 45 * (Math.PI / 180), z: 5 * (Math.PI / 180) }, duration)
        .easing(TWEEN.Easing.Cubic.Out)
        .onUpdate(() => {
          this.pivot!.rotation.set(rotProxy.x, rotProxy.y, rotProxy.z);
        });
      this.tweenGroup.add(t3);
      t3.start();

    } else {
      // Slide back to center, reset scale and rotation, then re-enable drag
      const t1 = new TWEEN.Tween(this.pivot.position)
        .to({ x: 0, y: 0, z: 0 }, duration)
        .easing(TWEEN.Easing.Cubic.Out);
      this.tweenGroup.add(t1);
      t1.start();

      const t2 = new TWEEN.Tween(this.pivot.scale)
        .to({ x: 1, y: 1, z: 1 }, duration)
        .easing(TWEEN.Easing.Cubic.Out);
      this.tweenGroup.add(t2);
      t2.start();

      const rotProxy = {
        x: this.pivot.rotation.x,
        y: this.pivot.rotation.y,
        z: this.pivot.rotation.z,
      };
      const t3 = new TWEEN.Tween(rotProxy)
        .to({ x: 0, y: 90 * (Math.PI / 180), z: 0 }, duration)
        .easing(TWEEN.Easing.Cubic.Out)
        .onUpdate(() => {
          this.pivot!.rotation.set(rotProxy.x, rotProxy.y, rotProxy.z);
        })
        .onComplete(() => {
          // Re-enable drag once the model is back in its resting pose
          this.dragEnabled = true;
        });
      this.tweenGroup.add(t3);
      t3.start();
    }
  }

  public rotatePivotTo(targetX: number, targetY: number, targetZ: number) {
    if (!this.pivot) return;

    this.tweenGroup.removeAll();
    const duration = 600;

    const rotProxy = {
      x: this.pivot.rotation.x,
      y: this.pivot.rotation.y,
      z: this.pivot.rotation.z,
    };

    // Calculate shortest path for rotations
    let diffY = targetY - rotProxy.y;
    diffY = Math.atan2(Math.sin(diffY), Math.cos(diffY));
    const finalY = rotProxy.y + diffY;

    let diffX = targetX - rotProxy.x;
    diffX = Math.atan2(Math.sin(diffX), Math.cos(diffX));
    const finalX = rotProxy.x + diffX;

    let diffZ = targetZ - rotProxy.z;
    diffZ = Math.atan2(Math.sin(diffZ), Math.cos(diffZ));
    const finalZ = rotProxy.z + diffZ;

    const t = new TWEEN.Tween(rotProxy)
      .to({ x: finalX, y: finalY, z: finalZ }, duration)
      .easing(TWEEN.Easing.Cubic.Out)
      .onUpdate(() => {
        if (this.pivot) {
          this.pivot.rotation.set(rotProxy.x, rotProxy.y, rotProxy.z);
        }
      });
    this.tweenGroup.add(t);
    t.start();
  }

  public triggerDrawLines() {
    if (this.isDrawingLines || !this.pivot || !this.model) return;

    this.clearLines();
    const h = this.modelHeight;
    const d = this.modelDepth; // Clean depth of model, which becomes screen-space width after 90 deg rotation

    // Define direction pointing to the right (along +Z, towards the model)
    const direction = new THREE.Vector3(0, 0, 1);

    // Quaternion to orient the cylinders along the direction vector (from default +Y to +Z)
    const quaternion = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      direction
    );

    // Calculate starting Z and lengths dynamically so they all end at the same Z level
    const uniformColor = new THREE.Color(0x2e4a6b); // Slate-blue matching UI palette
    const gap = h * 0.05; // Increased gap for more padding
    const startZ = -d / 2 - gap; // Outer left reference
    const lineLength = d / 2 + gap;
    const endZ = startZ - lineLength; // Leftmost boundary

    // Thickness of the lines (made thicker for better visibility)
    const radiusBg = h * 0.008;
    const radiusFg = h * 0.0088; // Slightly thicker to fully cover the background track without Z-fighting

    this.lineLengths = [];
    const startYs: number[] = [];
    const startZs: number[] = [];
    for (let i = 0; i < 35; i++) {
      // Distribute fully from top to bottom along Y
      const currentY = (h / 2) - i * (h / 34);
      startYs.push(currentY);

      // Determine left edge starting Z based on Y level (accounting for bottom overhang)
      let lineStartZ = -d / 2 - gap; // Main body left edge
      if (currentY < -h * 0.18) {
        lineStartZ = -0.19 * d - gap; // Overhang left edge
      }
      startZs.push(lineStartZ);
      this.lineLengths.push(lineStartZ - endZ);
    }

    for (let i = 0; i < 35; i++) {
      const targetLen = this.lineLengths[i];
      const currentY = startYs[i];
      const offsetPos = new THREE.Vector3(0, currentY, endZ);

      // 1. Create Background Cylinder (low opacity background track)
      const bgGeometry = new THREE.CylinderGeometry(radiusBg, radiusBg, 1, 8);
      bgGeometry.translate(0, 0.5, 0);
      const bgMaterial = new THREE.MeshBasicMaterial({
        color: uniformColor,
        transparent: true,
        opacity: 0.12
      });
      const bgCylinder = new THREE.Mesh(bgGeometry, bgMaterial);
      bgCylinder.position.copy(offsetPos);
      bgCylinder.setRotationFromQuaternion(quaternion);
      bgCylinder.scale.set(1, targetLen, 1); // Full height from the start
      this.pivot.add(bgCylinder);
      this.drawBgLines.push(bgCylinder);

      // 2. Create Foreground Cylinder (with a beautiful progressing glow tip via ShaderMaterial)
      const fgGeometry = new THREE.CylinderGeometry(radiusFg, radiusFg, 1, 8);
      fgGeometry.translate(0, 0.5, 0);
      const fgMaterial = new THREE.ShaderMaterial({
        uniforms: {
          uColor: { value: uniformColor },
          uGlowColor: { value: new THREE.Color(0x88ddff) },
          uGlowIntensity: { value: 0.0 },
          uProgress: { value: 0.0 }
        },
        vertexShader: `
          varying float vY;
          void main() {
            vY = position.y;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform vec3 uColor;
          uniform vec3 uGlowColor;
          uniform float uGlowIntensity;
          uniform float uProgress;
          varying float vY;
          void main() {
            // Glow width is 35% of the total line length
            float glowWidth = 0.35;
            float distFromTip = (1.0 - vY) * uProgress;
            float glowFactor = smoothstep(glowWidth, 0.0, distFromTip) * uGlowIntensity;
            vec3 finalColor = mix(uColor, uGlowColor * 1.8, glowFactor);
            float alpha = mix(0.95, 1.0, glowFactor);
            gl_FragColor = vec4(finalColor, alpha);
          }
        `,
        transparent: true
      });
      const fgCylinder = new THREE.Mesh(fgGeometry, fgMaterial);
      fgCylinder.position.copy(offsetPos);
      fgCylinder.setRotationFromQuaternion(quaternion);
      fgCylinder.scale.set(1, 0, 1); // Start at zero length
      this.pivot.add(fgCylinder);
      this.drawLines.push(fgCylinder);
    }

    this.drawLinesStartTime = Date.now();
    this.isDrawingLines = true;
  }

  public setDrawLinesDuration(duration: number) {
    if (this.isDrawingLines && this.drawLinesStartTime > 0) {
      const elapsed = Date.now() - this.drawLinesStartTime;
      const progress = Math.min(elapsed / this.drawLinesDuration, 1.0);
      this.drawLinesDuration = duration;
      // Adjust start time so the current progress is preserved
      this.drawLinesStartTime = Date.now() - (progress * duration);
    } else {
      this.drawLinesDuration = duration;
    }
  }

  public setWireframe(enabled: boolean) {
    this.isWireframe = enabled;
    if (this.model) {
      this.model.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const mesh = child as THREE.Mesh;
          if (mesh.material) {
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            mats.forEach((mat) => {
              if ('wireframe' in mat) {
                (mat as any).wireframe = enabled;
              }
            });
          }
        }
      });
    }
  }

  public setLightingMood(mood: string) {
    if (mood === 'warm') {
      this.dirLight.color.setHex(0xffddaa);
      this.dirLight.intensity = 2.8;
    } else if (mood === 'cool') {
      this.dirLight.color.setHex(0xaaddff);
      this.dirLight.intensity = 2.8;
    } else if (mood === 'neon') {
      this.dirLight.color.setHex(0xff00ff);
      this.dirLight.intensity = 3.5;
    } else {
      this.dirLight.color.setHex(0xffffff);
      this.dirLight.intensity = 2.5;
    }
  }

  private initGizmo() {
    this.gizmoScene = new THREE.Scene();
    this.gizmoCamera = new THREE.OrthographicCamera(-1.8, 1.8, 1.8, -1.8, 0.1, 100);
    this.gizmoCamera.position.set(0, 0, 5);
    this.gizmoCamera.lookAt(0, 0, 0);

    this.raycaster = new THREE.Raycaster();
    this.gizmoGroup = new THREE.Group();
    this.gizmoScene.add(this.gizmoGroup);

    const RAD = Math.PI / 180;

    // Set the initial/resting rotation offset (Y=90, Z=0)
    const qInitial = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(0, 90 * RAD, 0)
    );
    this.gizmoOffsetInv.copy(qInitial).invert();

    const createFaceTexture = (text: string) => {
      const canvas = document.createElement('canvas');
      canvas.width = 128;
      canvas.height = 128;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, 128, 128);

        ctx.strokeStyle = '#2e4a6b';
        ctx.lineWidth = 4;
        ctx.strokeRect(0, 0, 128, 128);

        ctx.font = '900 28px Inter, Arial, sans-serif';
        ctx.fillStyle = '#2e4a6b';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, 64, 64);
      }
      const texture = new THREE.CanvasTexture(canvas);
      return texture;
    };

    // Create a single solid cube
    const materials = [
      new THREE.MeshBasicMaterial({ map: createFaceTexture('RIGHT') }),
      new THREE.MeshBasicMaterial({ map: createFaceTexture('LEFT') }),
      new THREE.MeshBasicMaterial({ map: createFaceTexture('TOP') }),
      new THREE.MeshBasicMaterial({ map: createFaceTexture('BOTTOM') }),
      new THREE.MeshBasicMaterial({ map: createFaceTexture('FRONT') }),
      new THREE.MeshBasicMaterial({ map: createFaceTexture('BACK') }),
    ];
    this.gizmoCube = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.6, 1.6), materials);
    this.gizmoGroup.add(this.gizmoCube);

    // Create a single transparent highlight box
    this.highlightMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshBasicMaterial({
        color: 0x2e4a6b,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -4,
      })
    );
    this.highlightMesh.visible = false;
    this.gizmoGroup.add(this.highlightMesh);

    // Define coordinates & sizes for the 26 snapping sections (faces, edges, corners)
    // Offset all positions inward so highlights fit strictly within the cube bounds
    this.gizmoZones = [
      // 6 Faces (thickness 0.05, centered flat against face surfaces)
      { name: 'FRONT', pos: [0, 0, 0.775], size: [1.0, 1.0, 0.05], rot: [0, 90, 0] },
      { name: 'BACK', pos: [0, 0, -0.775], size: [1.0, 1.0, 0.05], rot: [0, -90, 0] },
      { name: 'LEFT', pos: [-0.775, 0, 0], size: [0.05, 1.0, 1.0], rot: [0, 180, 0] },
      { name: 'RIGHT', pos: [0.775, 0, 0], size: [0.05, 1.0, 1.0], rot: [0, 0, 0] },
      { name: 'TOP', pos: [0, 0.775, 0], size: [1.0, 0.05, 1.0], rot: [90, 90, 0] },
      { name: 'BOTTOM', pos: [0, -0.775, 0], size: [1.0, 0.05, 1.0], rot: [-90, 90, 0] },

      // 12 Edges (size 0.3 beveled edge highlights shifted inward)
      { name: 'FRONT-TOP', pos: [0, 0.65, 0.65], size: [1.0, 0.3, 0.3], rot: [45, 90, 0] },
      { name: 'FRONT-BOTTOM', pos: [0, -0.65, 0.65], size: [1.0, 0.3, 0.3], rot: [-45, 90, 0] },
      { name: 'FRONT-LEFT', pos: [-0.65, 0, 0.65], size: [0.3, 1.0, 0.3], rot: [0, 135, 0] },
      { name: 'FRONT-RIGHT', pos: [0.65, 0, 0.65], size: [0.3, 1.0, 0.3], rot: [0, 45, 0] },
      { name: 'BACK-TOP', pos: [0, 0.65, -0.65], size: [1.0, 0.3, 0.3], rot: [45, -90, 0] },
      { name: 'BACK-BOTTOM', pos: [0, -0.65, -0.65], size: [1.0, 0.3, 0.3], rot: [-45, -90, 0] },
      { name: 'BACK-LEFT', pos: [-0.65, 0, -0.65], size: [0.3, 1.0, 0.3], rot: [0, -135, 0] },
      { name: 'BACK-RIGHT', pos: [0.65, 0, -0.65], size: [0.3, 1.0, 0.3], rot: [0, -45, 0] },
      { name: 'TOP-LEFT', pos: [-0.65, 0.65, 0], size: [0.3, 0.3, 1.0], rot: [45, 180, 0] },
      { name: 'TOP-RIGHT', pos: [0.65, 0.65, 0], size: [0.3, 0.3, 1.0], rot: [45, 0, 0] },
      { name: 'BOTTOM-LEFT', pos: [-0.65, -0.65, 0], size: [0.3, 0.3, 1.0], rot: [-45, 180, 0] },
      { name: 'BOTTOM-RIGHT', pos: [0.65, -0.65, 0], size: [0.3, 0.3, 1.0], rot: [-45, 0, 0] },

      // 8 Corners (size 0.3 block highlights shifted inward)
      { name: 'FRONT-TOP-LEFT', pos: [-0.65, 0.65, 0.65], size: [0.3, 0.3, 0.3], rot: [45, 135, 0] },
      { name: 'FRONT-TOP-RIGHT', pos: [0.65, 0.65, 0.65], size: [0.3, 0.3, 0.3], rot: [45, 45, 0] },
      { name: 'FRONT-BOTTOM-LEFT', pos: [-0.65, -0.65, 0.65], size: [0.3, 0.3, 0.3], rot: [-45, 135, 0] },
      { name: 'FRONT-BOTTOM-RIGHT', pos: [0.65, -0.65, 0.65], size: [0.3, 0.3, 0.3], rot: [-45, 45, 0] },
      { name: 'BACK-TOP-LEFT', pos: [-0.65, 0.65, -0.65], size: [0.3, 0.3, 0.3], rot: [45, -135, 0] },
      { name: 'BACK-TOP-RIGHT', pos: [0.65, 0.65, -0.65], size: [0.3, 0.3, 0.3], rot: [45, -45, 0] },
      { name: 'BACK-BOTTOM-LEFT', pos: [-0.65, -0.65, -0.65], size: [0.3, 0.3, 0.3], rot: [-45, -135, 0] },
      { name: 'BACK-BOTTOM-RIGHT', pos: [0.65, -0.65, -0.65], size: [0.3, 0.3, 0.3], rot: [-45, -45, 0] },
    ].map(z => ({
      name: z.name,
      localPos: new THREE.Vector3(z.pos[0], z.pos[1], z.pos[2]),
      size: new THREE.Vector3(z.size[0], z.size[1], z.size[2]),
      targetRot: new THREE.Vector3(z.rot[0] * RAD, z.rot[1] * RAD, z.rot[2] * RAD)
    }));
  }

  private handleGizmoHover(mx: number, my: number) {
    if (!this.gizmoScene || !this.gizmoCamera) return;

    const gizmoSize = 140;
    const gizmoLeft = 32;
    const gizmoTop = 120;

    if (mx >= gizmoLeft && mx <= gizmoLeft + gizmoSize && my >= gizmoTop && my <= gizmoTop + gizmoSize) {
      const gx = ((mx - gizmoLeft) / gizmoSize) * 2 - 1;
      const gy = -(((my - gizmoTop) / gizmoSize) * 2 - 1);

      this.raycaster.setFromCamera(new THREE.Vector2(gx, gy), this.gizmoCamera);
      const intersects = this.raycaster.intersectObject(this.gizmoCube);

      if (intersects.length > 0) {
        const localPoint = intersects[0].point.clone();
        this.gizmoCube.worldToLocal(localPoint);

        // Find the nearest classified zone (face, edge, or corner)
        let minDist = Infinity;
        let nearestZone = null;
        for (const zone of this.gizmoZones) {
          const dist = localPoint.distanceTo(zone.localPos);
          if (dist < minDist) {
            minDist = dist;
            nearestZone = zone;
          }
        }

        if (nearestZone) {
          this.hoveredZone = nearestZone;
          this.highlightMesh.position.copy(nearestZone.localPos);
          this.highlightMesh.scale.copy(nearestZone.size);
          this.highlightMesh.visible = true;
          this.canvas.style.cursor = 'pointer';
          return;
        }
      }
    }

    if (this.hoveredZone) {
      this.hoveredZone = null;
      this.highlightMesh.visible = false;
      this.canvas.style.cursor = 'default';
    }
  }

  private handleGizmoClick(mx: number, my: number) {
    if (!this.gizmoScene || !this.gizmoCamera) return;

    const gizmoSize = 140;
    const gizmoLeft = 32;
    const gizmoTop = 120;

    const gx = ((mx - gizmoLeft) / gizmoSize) * 2 - 1;
    const gy = -(((my - gizmoTop) / gizmoSize) * 2 - 1);

    this.raycaster.setFromCamera(new THREE.Vector2(gx, gy), this.gizmoCamera);
    const intersects = this.raycaster.intersectObject(this.gizmoCube);

    if (intersects.length > 0) {
      const localPoint = intersects[0].point.clone();
      this.gizmoCube.worldToLocal(localPoint);

      let minDist = Infinity;
      let nearestZone = null;
      for (const zone of this.gizmoZones) {
        const dist = localPoint.distanceTo(zone.localPos);
        if (dist < minDist) {
          minDist = dist;
          nearestZone = zone;
        }
      }

      if (nearestZone) {
        this.rotatePivotTo(nearestZone.targetRot.x, nearestZone.targetRot.y, nearestZone.targetRot.z);
        if (this.onGizmoClickCallback) {
          this.onGizmoClickCallback();
        }
      }
    }
  }

  public dispose() {
    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId);
    }

    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
    }

    // Remove mouse event listeners
    if (this._pointerDown) this.canvas.removeEventListener('pointerdown', this._pointerDown);
    if (this._pointerMove) this.canvas.removeEventListener('pointermove', this._pointerMove);
    if (this._pointerUp) {
      this.canvas.removeEventListener('pointerup', this._pointerUp);
      this.canvas.removeEventListener('pointercancel', this._pointerUp);
    }

    // Dispose drawn lines
    this.drawLines.forEach((line) => {
      line.geometry.dispose();
      if (Array.isArray(line.material)) {
        line.material.forEach((m) => m.dispose());
      } else {
        line.material.dispose();
      }
    });
    this.drawLines = [];

    // Dispose background lines
    this.drawBgLines.forEach((line) => {
      line.geometry.dispose();
      if (Array.isArray(line.material)) {
        line.material.forEach((m) => m.dispose());
      } else {
        line.material.dispose();
      }
    });
    this.drawBgLines = [];

    // Dispose glow points
    this.drawGlowPoints.forEach((point) => {
      point.geometry.dispose();
      if (Array.isArray(point.material)) {
        point.material.forEach((m) => m.dispose());
      } else {
        point.material.dispose();
      }
    });
    this.drawGlowPoints = [];

    if (this.gizmoCube) {
      this.gizmoCube.geometry.dispose();
      if (Array.isArray(this.gizmoCube.material)) {
        this.gizmoCube.material.forEach((mat) => {
          if ((mat as any).map) (mat as any).map.dispose();
          mat.dispose();
        });
      } else if (this.gizmoCube.material) {
        if ((this.gizmoCube.material as any).map) (this.gizmoCube.material as any).map.dispose();
        this.gizmoCube.material.dispose();
      }
    }

    if (this.highlightMesh) {
      this.highlightMesh.geometry.dispose();
      if (Array.isArray(this.highlightMesh.material)) {
        this.highlightMesh.material.forEach((mat) => mat.dispose());
      } else if (this.highlightMesh.material) {
        this.highlightMesh.material.dispose();
      }
    }

    if (this.gizmoScene) this.gizmoScene.clear();

    if (this.model) {
      this.model.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const mesh = child as THREE.Mesh;
          mesh.geometry.dispose();
          if (Array.isArray(mesh.material)) {
            mesh.material.forEach((mat) => mat.dispose());
          } else if (mesh.material) {
            mesh.material.dispose();
          }
        }
      });
    }
    this.pivot = null;
    this.model = null;

    this.scene.clear();
    this.renderer.dispose();
  }
}
