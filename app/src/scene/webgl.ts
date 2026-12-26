export type GraphicsStatus = 'starting' | 'ready' | 'lost' | 'unavailable' | 'too-slow';

/** Checks for WebGL 2 before three.js is started, so a failure is a normal state and not a crash. */
export function isWebGLAvailable(): boolean {
  try {
    const context = document.createElement('canvas').getContext('webgl2');
    context?.getExtension('WEBGL_lose_context')?.loseContext();
    return context !== null;
  } catch {
    return false;
  }
}

export function readRendererName(gl: WebGLRenderingContext | WebGL2RenderingContext): string {
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
}

/** Chrome wraps the name on Windows: "ANGLE (NVIDIA, NVIDIA GeForce RTX 4050 (0x28A1) Direct3D11 vs_5_0 ps_5_0, D3D11)". */
export function shortRendererName(name: string): string {
  const device = /^ANGLE \([^,]+, (.+), [^,]+\)$/.exec(name)?.[1] ?? name;
  return device.replace(/ (Direct3D|OpenGL|vs_)\S*( .*)?$/, '').replace(/ \(0x[0-9a-f]+\)$/i, '');
}

/** True for integrated or software graphics, which may miss the 60 FPS target. */
export const isLowPowerRenderer = (name: string): boolean =>
  /intel|swiftshader|llvmpipe|basic render/i.test(name) && !/nvidia|geforce|rtx/i.test(name);
