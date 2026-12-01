import { BURNING_FRAGMENT_SHADER, BURNING_VERTEX_SHADER } from "./burning-shader";
import type { BurningHeatField } from "./burning-mask";
import type { BurningMorphSource } from "./burning-source";
import { hexToRgb, type BurningSettings } from "./burning-values";

export type BurningFrameInput = Readonly<{
  heat: BurningHeatField;
  heatRevision: string;
  loopLength: number;
  mask: OffscreenCanvas;
  maskRevision: string;
  /** Morph target, or null when Morph is off. */
  morph: BurningMorphSource | null;
  /** Loop weight from the source (0) to the morph target (1). */
  morphWeight: number;
  progress: number;
  settings: BurningSettings;
}>;

const UNIFORMS = [
  "uMask", "uHeat", "uRes", "uProgress", "uLoopLength", "uAmount", "uWarp", "uScale",
  "uAngle", "uBend", "uEmbers", "uSoft", "uSeed", "uGrain", "uProtect", "uBlend",
  "uTextColor", "uFireColor", "uTextAlpha", "uMaskB", "uHeatB", "uSdf", "uMorphOn", "uMorph",
  "uPulse", "uMelt", "uDissolve", "uDissolveReach", "uFireHeight",
] as const;

type UniformName = (typeof UNIFORMS)[number];

function compile(gl: WebGLRenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("Burning Type could not allocate a WebGL shader.");
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`Burning Type shader failed to compile: ${log ?? "unknown error"}`);
  }
  return shader;
}

function createTexture(gl: WebGLRenderingContext): WebGLTexture {
  const texture = gl.createTexture();
  if (!texture) throw new Error("Burning Type could not allocate a WebGL texture.");
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return texture;
}

/** One WebGL program bound to one canvas; shared by the live preview and offscreen export. */
export class BurningGlRenderer {
  readonly canvas: HTMLCanvasElement | OffscreenCanvas;
  private readonly gl: WebGLRenderingContext | WebGL2RenderingContext;
  private pending: WebGLSync | null = null;
  private readonly program: WebGLProgram;
  private readonly buffer: WebGLBuffer;
  private readonly maskTexture: WebGLTexture;
  private readonly heatTexture: WebGLTexture;
  private readonly maskTextureB: WebGLTexture;
  private readonly heatTextureB: WebGLTexture;
  private readonly sdfTexture: WebGLTexture;
  private readonly uniforms: Readonly<Record<UniformName, WebGLUniformLocation | null>>;
  private maskRevision = "";
  private heatRevision = "";
  private maskRevisionB = "";
  private heatRevisionB = "";
  private sdfRevision = "";
  private disposed = false;

  constructor(canvas: HTMLCanvasElement | OffscreenCanvas) {
    const gl: WebGL2RenderingContext | WebGLRenderingContext | null =
      canvas.getContext("webgl2", {
        alpha: true,
        antialias: false,
        premultipliedAlpha: true,
        preserveDrawingBuffer: true,
      }) ??
      canvas.getContext("webgl", {
        alpha: true,
        antialias: false,
        premultipliedAlpha: true,
        preserveDrawingBuffer: true,
      });
    if (!gl) throw new Error("Burning Type requires WebGL.");
    this.canvas = canvas;
    this.gl = gl;
    const program = gl.createProgram();
    if (!program) throw new Error("Burning Type could not allocate a WebGL program.");
    gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, BURNING_VERTEX_SHADER));
    gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, BURNING_FRAGMENT_SHADER));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(`Burning Type program failed to link: ${gl.getProgramInfoLog(program) ?? ""}`);
    }
    this.program = program;
    const buffer = gl.createBuffer();
    if (!buffer) throw new Error("Burning Type could not allocate a WebGL buffer.");
    this.buffer = buffer;
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    this.maskTexture = createTexture(gl);
    this.heatTexture = createTexture(gl);
    this.maskTextureB = createTexture(gl);
    this.heatTextureB = createTexture(gl);
    this.sdfTexture = createTexture(gl);
    this.uniforms = Object.fromEntries(
      UNIFORMS.map((name) => [name, gl.getUniformLocation(program, name)]),
    ) as Record<UniformName, WebGLUniformLocation | null>;
  }

  render(input: BurningFrameInput, width: number, height: number): void {
    if (this.disposed) throw new Error("Burning Type renderer was disposed.");
    const gl = this.gl;
    if (this.canvas.width !== width) this.canvas.width = width;
    if (this.canvas.height !== height) this.canvas.height = height;
    gl.viewport(0, 0, width, height);
    gl.useProgram(this.program);

    this.maskRevision = this.uploadMask(0, this.maskTexture, input.mask, input.maskRevision, this.maskRevision);
    this.heatRevision = this.uploadField(1, this.heatTexture, input.heat, input.heatRevision, this.heatRevision);
    const morph = input.morph;
    if (morph) {
      this.maskRevisionB = this.uploadMask(2, this.maskTextureB, morph.mask, morph.maskRevision, this.maskRevisionB);
      this.heatRevisionB = this.uploadField(3, this.heatTextureB, morph.heat, morph.heatRevision, this.heatRevisionB);
      this.sdfRevision = this.uploadField(4, this.sdfTexture, morph.distance, morph.distanceRevision, this.sdfRevision);
    } else {
      // Off: the morph samplers read the source textures; their uniforms are never mixed in.
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, this.maskTexture);
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, this.heatTexture);
      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_2D, this.heatTexture);
    }

    const { appearance, embers, fire, motion, text } = input.settings;
    const u = this.uniforms;
    gl.uniform1i(u.uMask, 0);
    gl.uniform1i(u.uHeat, 1);
    gl.uniform2f(u.uRes, width, height);
    gl.uniform1f(u.uProgress, input.progress);
    gl.uniform1f(u.uLoopLength, input.loopLength);
    gl.uniform1f(u.uAmount, fire.amount);
    gl.uniform1f(u.uWarp, fire.turbulence);
    gl.uniform1f(u.uScale, fire.scale);
    gl.uniform1f(u.uAngle, (motion.windAngle * Math.PI) / 180);
    gl.uniform1f(u.uBend, motion.bend);
    gl.uniform1f(u.uEmbers, embers);
    gl.uniform1f(u.uSoft, fire.softness);
    gl.uniform1f(u.uSeed, fire.seed);
    gl.uniform1f(u.uGrain, appearance.grain);
    gl.uniform1f(u.uProtect, appearance.blend === "xor" ? appearance.protect : 0);
    gl.uniform1f(u.uBlend, appearance.blend === "xor" ? 1 : 0);
    gl.uniform3fv(u.uTextColor, hexToRgb(text.typography.color));
    gl.uniform3fv(u.uFireColor, hexToRgb(appearance.fireColor));
    gl.uniform1f(u.uTextAlpha, Math.min(1, Math.max(0, text.typography.opacity / 100)));
    const weight = morph ? Math.min(1, Math.max(0, input.morphWeight)) : 0;
    gl.uniform1i(u.uMaskB, 2);
    gl.uniform1i(u.uHeatB, 3);
    gl.uniform1i(u.uSdf, 4);
    gl.uniform1f(u.uMorphOn, morph ? 1 : 0);
    gl.uniform1f(u.uMorph, weight);
    gl.uniform1f(u.uPulse, Math.sin(Math.PI * weight));
    gl.uniform1f(u.uMelt, input.settings.morph.melt);
    gl.uniform1f(u.uDissolve, input.settings.dissolve.amount);
    gl.uniform1f(u.uDissolveReach, input.settings.dissolve.reach);
    gl.uniform1f(u.uFireHeight, input.settings.fire.height);

    const location = gl.getAttribLocation(this.program, "p");
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, 2, gl.FLOAT, false, 0, 0);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if ("fenceSync" in gl) {
      if (this.pending) gl.deleteSync(this.pending);
      this.pending = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    }
    gl.flush();
  }

  /** Binds `texture` on `unit` and uploads the canvas mask when its revision changed. */
  private uploadMask(unit: number, texture: WebGLTexture, mask: OffscreenCanvas, revision: string, current: string): string {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    if (revision === current) return current;
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, mask);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    return revision;
  }

  /** Binds `texture` on `unit` and uploads the y-up RGBA field when its revision changed. */
  private uploadField(unit: number, texture: WebGLTexture, field: BurningHeatField, revision: string, current: string): string {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    if (revision === current) return current;
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, field.columns, field.rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, field.pixels);
    return revision;
  }

  /** True while the previous frame is still executing on the GPU (WebGL2 fence). */
  isBusy(): boolean {
    const gl = this.gl;
    if (!this.pending || !("getSyncParameter" in gl)) return false;
    if (gl.getSyncParameter(this.pending, gl.SYNC_STATUS) === gl.SIGNALED) {
      gl.deleteSync(this.pending);
      this.pending = null;
      return false;
    }
    return true;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    const gl = this.gl;
    if (this.pending && "deleteSync" in gl) gl.deleteSync(this.pending);
    this.pending = null;
    gl.deleteTexture(this.maskTexture);
    gl.deleteTexture(this.heatTexture);
    gl.deleteTexture(this.maskTextureB);
    gl.deleteTexture(this.heatTextureB);
    gl.deleteTexture(this.sdfTexture);
    gl.deleteBuffer(this.buffer);
    gl.deleteProgram(this.program);
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}
