import { ACESFilmicToneMapping, DepthTexture, Group, HalfFloatType, Mesh, PlaneGeometry, Vector2, WebGLRenderTarget, type PerspectiveCamera, type Scene, type WebGLRenderer } from 'three';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import type { QualityProfile } from './quality';

/** Brightest light that glows. */
const BLOOM_LIMIT = 5;

/**
 * Scene in linear HDR with multisampling, then ambient occlusion from the depth
 * buffer, bloom for the few light sources, and tone mapping. The scene itself is
 * drawn only once per frame.
 */
export class RenderPipeline {
  private readonly picture: WebGLRenderTarget;
  private readonly work: WebGLRenderTarget | null;
  private readonly occlusion: GTAOPass | null;
  private readonly bloom: UnrealBloomPass | null;
  private readonly output = new OutputPass();
  private compiled = false;

  constructor(
    private readonly renderer: WebGLRenderer,
    private readonly scene: Scene,
    private readonly camera: PerspectiveCamera,
    private readonly profile: QualityProfile,
  ) {
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1;
    renderer.info.autoReset = false;
    this.picture = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: profile.samples });
    this.output.renderToScreen = true;
    this.work = null;
    this.occlusion = null;
    if (profile.ambientOcclusion > 0) {
      this.picture.depthTexture = new DepthTexture(1, 1);
      this.work = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
      this.occlusion = new GTAOPass(scene, camera, 1, 1, { depthTexture: this.picture.depthTexture });
      this.occlusion.updateGtaoMaterial({ radius: 0.34, distanceExponent: 1.4, thickness: 0.6, scale: 1.15, samples: 16, distanceFallOff: 1, screenSpaceRadius: false });
      // depthPhi is a distance in metres. It keeps a rail from smearing its shade over the sheet behind it.
      this.occlusion.updatePdMaterial({ lumaPhi: 10, depthPhi: 0.03, normalPhi: 6, radius: 9, rings: 3, samples: 24 });
      this.occlusion.blendIntensity = 0.8;
    }
    this.bloom = profile.bloom ? new UnrealBloomPass(new Vector2(1, 1), 0.15, 0.5, 2.6) : null;
    if (this.bloom) {
      // The sun mirrored in the glass is hundreds of times brighter than the lamps.
      // Without a limit its glow would cover half of the picture.
      const filter = this.bloom.materialHighPassFilter;
      filter.fragmentShader = filter.fragmentShader.replace('mix( outputColor, texel, alpha )', `mix( outputColor, texel * min( 1.0, ${BLOOM_LIMIT.toFixed(1)} / max( v, 0.001 ) ), alpha )`);
    }
  }

  /** False while the graphics driver still compiles the materials. */
  get ready(): boolean {
    return this.compiled;
  }

  /** Compiles the materials in the background, so the dashboard stays responsive during a first start. */
  async prepare(): Promise<void> {
    const { renderer, scene, camera } = this;
    // Materials are compiled for the target they are drawn to.
    renderer.setRenderTarget(this.picture);
    const { occlusion, bloom } = this;
    const screen = new PlaneGeometry(2, 2).deleteAttribute('normal');
    const passes = [
      ...(occlusion ? [occlusion.gtaoMaterial, occlusion.pdMaterial, occlusion.copyMaterial, occlusion.blendMaterial] : []),
      ...(bloom ? [bloom.materialHighPassFilter, ...bloom.separableBlurMaterials, bloom.compositeMaterial, bloom.blendMaterial] : []),
    ].map((material) => new Mesh(screen, material));
    const effects = new Group();
    // The lighter profiles have no effects, and three.js reports an empty call as an error.
    if (passes.length > 0) effects.add(...passes);
    const compiling = Promise.all([renderer.compileAsync(scene, camera), renderer.compileAsync(effects, camera)]);
    renderer.setRenderTarget(null);
    await compiling;
    screen.dispose();
    this.compiled = true;
  }

  resize(width: number, height: number, pixelRatio: number): void {
    const [w, h] = [Math.max(1, Math.round(width * pixelRatio)), Math.max(1, Math.round(height * pixelRatio))];
    this.picture.setSize(w, h);
    this.work?.setSize(w, h);
    this.occlusion?.setSize(Math.ceil(w * this.profile.ambientOcclusion), Math.ceil(h * this.profile.ambientOcclusion));
    this.bloom?.setSize(w, h);
    this.output.setSize(w, h);
  }

  render(deltaSeconds: number): void {
    const { renderer } = this;
    renderer.info.reset();
    renderer.setRenderTarget(this.picture);
    renderer.clear();
    renderer.render(this.scene, this.camera);

    let result = this.picture;
    if (this.occlusion && this.work) {
      this.occlusion.render(renderer, this.work, this.picture, deltaSeconds, false);
      result = this.work;
    }
    this.bloom?.render(renderer, result, result, deltaSeconds, false);
    this.output.render(renderer, result, result, deltaSeconds, false);
    renderer.setRenderTarget(null);
  }

  dispose(): void {
    this.picture.depthTexture?.dispose();
    this.picture.dispose();
    this.work?.dispose();
    this.occlusion?.dispose();
    this.bloom?.dispose();
    this.output.dispose();
  }
}
