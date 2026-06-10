import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as TWEEN from '@tweenjs/tween.js';

export class ThreeScene {
  private container: HTMLDivElement;
  private canvas: HTMLCanvasElement;

  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private renderer!: THREE.WebGLRenderer;
  private controls!: OrbitControls;
  private dirLight!: THREE.DirectionalLight;
  private rimLight!: THREE.PointLight;
  private scanUniforms: { value: number }[] = [];
  private model: THREE.Group | null = null;
  private pivot: THREE.Group | null = null;
  private isScanning: boolean = false;
  private scanStartTime: number = 0;
  private scanDuration: number = 2500; // 2.5 seconds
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
  private targetPivotPosition = new THREE.Vector3();
  private targetPivotScale = new THREE.Vector3(1, 1, 1);
  private targetPivotRotation = new THREE.Euler(0, 90 * (Math.PI / 180), 10 * (Math.PI / 180));
  private targetCameraPos = new THREE.Vector3();
  private targetControlsTar = new THREE.Vector3();
  private tweenGroup = new TWEEN.Group();
  private isTweeningCamera: boolean = false;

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
    this.animate();
  }

  private init() {
    // 1. Create Scene
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xffffff); // Set scene background to solid white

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

    // 5. Controls Setup
    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.05;
    this.controls.maxPolarAngle = Math.PI / 1.8;
    this.controls.minDistance = 0.5;
    this.controls.maxDistance = 50;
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
        this.pivot.rotation.z = 10 * (Math.PI / 180);

        this.scene.add(this.pivot);
        this.scene.updateMatrixWorld(true);

        this.scanUniforms = [];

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
                    const uScanColor = { value: new THREE.Color(0x00f0ff) }; // Beautiful cyan neon line

                    // Set scan range to exactly 4% of the model's height so it scales perfectly
                    const uScanRange = { value: modelHeight * 0.04 };

                    shader.uniforms.uScanY = uScanY;
                    shader.uniforms.uScanColor = uScanColor;
                    shader.uniforms.uScanRange = uScanRange;

                    this.scanUniforms.push(uScanY);

                    // Vertex shader: pass world Y position to fragment shader
                    shader.vertexShader = shader.vertexShader.replace(
                      '#include <common>',
                      `#include <common>
                       varying vec3 vScanWorldPosition;`
                    );
                    shader.vertexShader = shader.vertexShader.replace(
                      '#include <begin_vertex>',
                      `#include <begin_vertex>
                       vScanWorldPosition = (modelMatrix * vec4(position, 1.0)).xyz;`
                    );

                    // Fragment shader: mix original color with neon cyan based on proximity to uScanY
                    shader.fragmentShader = shader.fragmentShader.replace(
                      '#include <common>',
                      `#include <common>
                       varying vec3 vScanWorldPosition;
                       uniform float uScanY;
                       uniform vec3 uScanColor;
                       uniform float uScanRange;`
                    );
                    shader.fragmentShader = shader.fragmentShader.replace(
                      '#include <dithering_fragment>',
                      `#include <dithering_fragment>
                       float scanDist = abs(vScanWorldPosition.y - uScanY);
                       if (scanDist < uScanRange) {
                         float scanIntensity = 1.0 - (scanDist / uScanRange);
                         scanIntensity = pow(scanIntensity, 2.0); // sharp laser peak
                         gl_FragColor.rgb = mix(gl_FragColor.rgb, uScanColor, scanIntensity * 0.95);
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
        this.targetCameraPos.copy(this.defaultCameraPosition);
        this.targetControlsTar.set(0, 0, 0);
        this.camera.lookAt(0, 0, 0);

        this.controls.target.set(0, 0, 0);
        this.controls.minDistance = radius * 1.2;
        this.controls.maxDistance = cameraDistance * 4;
        this.controls.update();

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

  private animate = (time?: number) => {
    this.animationFrameId = requestAnimationFrame(this.animate);
    
    if (!this.isTweeningCamera) {
      this.controls.update();
    }
    this.tweenGroup.update(time ?? performance.now());

    if (this.isScanning) {
      const elapsed = Date.now() - this.scanStartTime;
      const progress = Math.min(elapsed / this.scanDuration, 1.0);

      if (progress >= 1.0) {
        this.isScanning = false;
        // Move scanline far out of view range when finished
        this.scanUniforms.forEach((u) => {
          u.value = -999.0;
        });
      } else {
        // Scan starts from top (+height/2) and sweeps to bottom (-height/2)
        // Add extra buffer on either side so the line sweeps fully into/out of view
        const range = this.modelHeight * 1.2;
        const currentY = (range / 2) - progress * range;
        this.scanUniforms.forEach((u) => {
          u.value = currentY;
        });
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

    this.renderer.render(this.scene, this.camera);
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

      // Lock OrbitControls so user can't interact during offer view
      this.controls.enableRotate = false;
      this.controls.enableZoom = false;
      this.controls.enablePan = false;

      // Shift the model to the left by moving it in world space
      const t1 = new TWEEN.Tween(this.pivot.position)
        .to({ x: -this.modelRadius * 0.75, y: 0, z: 0 }, duration)
        .easing(TWEEN.Easing.Cubic.Out);
      this.tweenGroup.add(t1);
      t1.start();

      // Scale up
      const t2 = new TWEEN.Tween(this.pivot.scale)
        .to({ x: 1.6, y: 1.6, z: 1.6 }, duration)
        .easing(TWEEN.Easing.Cubic.Out);
      this.tweenGroup.add(t2);
      t2.start();

      // Rotate — tween via plain proxy to correctly trigger THREE.Euler setters
      const rotProxy = {
        x: this.pivot.rotation.x,
        y: this.pivot.rotation.y,
        z: this.pivot.rotation.z,
      };
      const t3 = new TWEEN.Tween(rotProxy)
        .to({ x: 20 * (Math.PI / 180), y: 130 * (Math.PI / 180), z: 0 }, duration)
        .easing(TWEEN.Easing.Cubic.Out)
        .onUpdate(() => {
          this.pivot!.rotation.set(rotProxy.x, rotProxy.y, rotProxy.z);
        });
      this.tweenGroup.add(t3);
      t3.start();

    } else {
      // Slide model back to center
      const t1 = new TWEEN.Tween(this.pivot.position)
        .to({ x: 0, y: 0, z: 0 }, duration)
        .easing(TWEEN.Easing.Cubic.Out);
      this.tweenGroup.add(t1);
      t1.start();

      // Reset scale
      const t2 = new TWEEN.Tween(this.pivot.scale)
        .to({ x: 1, y: 1, z: 1 }, duration)
        .easing(TWEEN.Easing.Cubic.Out);
      this.tweenGroup.add(t2);
      t2.start();

      // Reset rotation via proxy
      const rotProxy = {
        x: this.pivot.rotation.x,
        y: this.pivot.rotation.y,
        z: this.pivot.rotation.z,
      };
      const t3 = new TWEEN.Tween(rotProxy)
        .to({ x: 0, y: 90 * (Math.PI / 180), z: 10 * (Math.PI / 180) }, duration)
        .easing(TWEEN.Easing.Cubic.Out)
        .onUpdate(() => {
          this.pivot!.rotation.set(rotProxy.x, rotProxy.y, rotProxy.z);
        })
        .onComplete(() => {
          // Unlock OrbitControls
          this.controls.enableRotate = true;
          this.controls.enableZoom = true;
          this.controls.enablePan = true;
        });
      this.tweenGroup.add(t3);
      t3.start();
    }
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
    const uniformColor = new THREE.Color(0x0055ff);
    const gap = h * 0.05; // Increased gap for more padding
    const startZ = -d / 2 - gap; // Outer left reference
    const lineLength = d / 2 + gap;
    const endZ = startZ - lineLength; // Leftmost boundary

    // Thickness of the lines (made thicker for better visibility)
    const radiusBg = h * 0.005;
    const radiusFg = h * 0.0055; // Slightly thicker to fully cover the background track without Z-fighting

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

  public dispose() {
    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId);
    }

    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
    }

    this.controls.dispose();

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
