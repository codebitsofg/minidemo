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
  private model: THREE.Group | null = null;
  private pivot: THREE.Group | null = null;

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

        // Traverse to enable shadows and apply initial wireframe state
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
                }
              });
            }
          }
        });

        // Use a temporary scene attachment to evaluate world matrices,
        // then compute the bounding box to find the true center.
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

        // Wrap the model in a pivot group. Moving the model inside the pivot
        // by -center means the pivot's origin IS the model's bounding-box center.
        // The animate loop can then safely move the pivot without touching model.position.
        this.pivot = new THREE.Group();
        this.model.position.sub(center);
        this.pivot.add(this.model);
        this.scene.add(this.pivot);
        this.scene.updateMatrixWorld(true);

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
    this.renderer.render(this.scene, this.camera);
  };

  // Public handlers to modify ThreeScene state from React UI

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
