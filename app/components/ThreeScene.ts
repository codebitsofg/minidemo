import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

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
  private lineLengths: number[] = [];
  private isDrawingLines: boolean = false;
  private drawLinesStartTime: number = 0;
  private drawLinesDuration: number = 2000; // 2 seconds
  private lineTargets: THREE.Vector3[] = [];

  private animationFrameId: number | null = null;
  private resizeObserver: ResizeObserver | null = null;

  private isWireframe: boolean = false;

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

        this.camera.position.set(0, 0, cameraDistance);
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

  private animate = () => {
    this.animationFrameId = requestAnimationFrame(this.animate);
    this.controls.update();

    if (this.isScanning) {
      const elapsed = Date.now() - this.scanStartTime;
      const progress = Math.min(elapsed / this.scanDuration, 1.0);

      // Rotate exactly one full circle (360 degrees) during the scan,
      // ending precisely back at the initial 90 degrees starting angle.
      if (this.pivot) {
        const startAngle = 90 * (Math.PI / 180);
        this.pivot.rotation.y = startAngle + progress * (2 * Math.PI);
      }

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

      // Scale each cylinder to its target length based on progress
      this.drawLines.forEach((cylinder, i) => {
        const targetLen = this.lineLengths[i];
        cylinder.scale.set(1, progress * targetLen, 1);
      });

      if (progress >= 1.0) {
        this.isDrawingLines = false;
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

  public triggerDrawLines() {
    if (this.isDrawingLines || !this.pivot || !this.model) return;

    // Clear previous lines from pivot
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
    this.lineLengths = [];

    const h = this.modelHeight;
    const d = this.modelDepth; // Clean depth of model, which becomes screen-space width after 90 deg rotation
    
    // Define direction pointing straight up (90 degrees vertically)
    const direction = new THREE.Vector3(0, 1, 0);

    // Generate 10 target lengths (based on model height) and blue gradient colors
    this.lineLengths = [];
    const colors: THREE.Color[] = [];
    for (let i = 0; i < 10; i++) {
      // Nice alternating/dynamic pattern: length waves between 0.5h and 0.9h
      const lengthFactor = 0.5 + 0.4 * Math.abs(Math.sin((i / 9) * Math.PI * 1.5));
      this.lineLengths.push(h * lengthFactor);

      // Gradient color: Cyan-blue (HSL 0.53) at left to Deep royal blue (HSL 0.63) at right
      const hue = 0.53 + 0.10 * (i / 9);
      colors.push(new THREE.Color().setHSL(hue, 1.0, 0.5));
    }

    // Cylinder default orientation is already up (+Y), so no rotation is needed
    // Thickness of the bold lines (cylinders)
    const radius = h * 0.008;

    for (let i = 0; i < 10; i++) {
      // Create a cylinder geometry of unit height 1
      const geometry = new THREE.CylinderGeometry(radius, radius, 1, 8);
      // Shift geometry translation so the base origin sits at (0, 0, 0)
      geometry.translate(0, 0.5, 0);

      const material = new THREE.MeshBasicMaterial({
        color: colors[i],
        transparent: true,
        opacity: 0.9
      });

      const cylinder = new THREE.Mesh(geometry, material);

      // Offset position: start at the top of the model (h / 2)
      // Distribute Z coordinates (screen-space X) evenly from left (-d / 2) to right (d / 2)
      const currentZ = (-d / 2) + i * (d / 9);
      const offsetPos = new THREE.Vector3(0, h / 2, currentZ);
      cylinder.position.copy(offsetPos);

      // Start with scale Y = 0 (zero length)
      cylinder.scale.set(1, 0, 1);

      this.pivot.add(cylinder);
      this.drawLines.push(cylinder);
    }

    this.drawLinesStartTime = Date.now();
    this.isDrawingLines = true;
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
