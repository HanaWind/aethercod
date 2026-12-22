// One instanced strip per quadratic curve. Camera changes only update uniforms.
// The transparent surface stays viewport-sized regardless of world coordinates.
const segments = 24;
const vertexSource = `#version 300 es
layout(location=0) in vec2 start;
layout(location=1) in vec2 control;
layout(location=2) in vec2 end;
layout(location=3) in float weight;
uniform vec2 center;
uniform vec2 viewport;
uniform float scale;
out float distancePx;
flat out float emphasis;
void main() {
  emphasis = weight;
  float t = float(gl_VertexID / 2) / ${segments}.0;
  vec2 a = mix(start, control, t);
  vec2 b = mix(control, end, t);
  vec2 tangent = b - a;
  vec2 normal = vec2(-tangent.y, tangent.x) / max(length(tangent), 0.00001);
  float side = (gl_VertexID % 2 == 0) ? -1.0 : 1.0;
  distancePx = side * (max(0.675 * scale, 0.32) + 0.5);
  vec2 point = (mix(a, b, t) - center) * scale + normal * distancePx;
  gl_Position = vec4(point * vec2(2.0, -2.0) / viewport, 0.0, 1.0);
}`;
const fragmentSource = `#version 300 es
precision highp float;
uniform float scale;
uniform vec3 color;
uniform float opacity;
in float distancePx;
flat in float emphasis;
out vec4 pixel;
void main() {
  float width = max(1.35 * scale, 0.64);
  float coverage = clamp(width * 0.5 + 0.5 - abs(distancePx), 0.0, min(1.0, width));
  float alpha = opacity * emphasis * coverage;
  pixel = vec4(color * alpha, alpha);
}`;

// Shared by the batched Canvas and instanced WebGL paths.
export const edgeWeights = [1, .78, .56, .39];

export type Curve = {
  density: number;
  source: { x: number; y: number };
  target: { x: number; y: number };
  controlX: number;
  controlY: number;
};

function programFor(gl: WebGL2RenderingContext) {
  const program = gl.createProgram();
  if (!program) return null;
  for (const [type, code] of [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, fragmentSource]] as const) {
    const shader = gl.createShader(type);
    if (!shader) {
      gl.deleteProgram(program);
      return null;
    }
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }
  return program;
}

export function createEdgeRenderer(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext("webgl2", {
    powerPreference: "high-performance", antialias: false, depth: false, stencil: false,
    failIfMajorPerformanceCaveat: true,
  });
  if (!gl) return null;
  const program = programFor(gl);
  const buffer = gl.createBuffer();
  if (!program || !buffer) {
    if (program) gl.deleteProgram(program);
    if (buffer) gl.deleteBuffer(buffer);
    return null;
  }
  gl.useProgram(program);
  gl.enable(gl.BLEND);
  // The base layer uses one color. Keep the strongest coverage at crossings
  // instead of accumulating hundreds of translucent lines into a solid patch.
  gl.blendEquation(gl.MAX);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  for (let i = 0; i < 4; i++) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, i === 3 ? 1 : 2, gl.FLOAT, false, 28, i * 8);
    gl.vertexAttribDivisor(i, 1);
  }
  const origin = gl.getUniformLocation(program, "center");
  const viewport = gl.getUniformLocation(program, "viewport");
  const scale = gl.getUniformLocation(program, "scale");
  const color = gl.getUniformLocation(program, "color");
  const opacity = gl.getUniformLocation(program, "opacity");
  let data = new Float32Array(0);
  return {
    upload(edges: Curve[]) {
      if (data.length !== edges.length * 7) data = new Float32Array(edges.length * 7);
      let i = 0;
      for (const edge of edges) {
        data[i++] = edge.source.x;
        data[i++] = edge.source.y;
        data[i++] = edge.controlX;
        data[i++] = edge.controlY;
        data[i++] = edge.target.x;
        data[i++] = edge.target.y;
        data[i++] = edgeWeights[edge.density];
      }
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    },
    draw(center: { x: number; y: number }, zoom: number, hex: string, alpha: number) {
      const rgb = Number.parseInt(hex.slice(1), 16);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(origin, center.x, center.y);
      gl.uniform2f(viewport, canvas.width, canvas.height);
      gl.uniform1f(scale, zoom);
      gl.uniform1f(opacity, alpha);
      gl.uniform3f(color, (rgb >> 16) / 255, ((rgb >> 8) & 255) / 255, (rgb & 255) / 255);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (segments + 1) * 2, data.length / 7);
    },
    dispose() {
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
