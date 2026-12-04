import FirstPersonCamera from './FirstPersonCamera.js';

const VERTEX = `
attribute vec3 position;
attribute vec4 color;
uniform vec3 eye, right, up, forward;
uniform vec2 zoom;
varying vec4 tint;
varying float distanceToEye;
varying vec3 worldPosition;
void main() {
  vec3 offset = position - eye;
  float z = dot(offset, forward);
  float near = ${FirstPersonCamera.NEAR.toFixed(2)};
  float far = ${FirstPersonCamera.FAR.toFixed(1)};
  gl_Position = vec4(dot(offset, right) * zoom.x, dot(offset, up) * zoom.y,
    ((far + near) * z - 2.0 * far * near) / (far - near), z);
  tint = color;
  distanceToEye = length(offset);
  worldPosition = position;
}`;

const FRAGMENT = `
precision mediump float;
varying vec4 tint;
varying float distanceToEye;
varying vec3 worldPosition;
uniform float time;
void main() {
  float x = worldPosition.x;
  float y = worldPosition.y;
  float bands = sin(2.0 * x + 1.1 * y + sin(y * 1.5 + time * .24));
  float light = pow(max(0.0, bands * sin(x * 1.15 - y * .92 - time * .37)), 4.0);
  vec3 color = tint.rgb + vec3(.024, .061, .041) * light * (1.0 - smoothstep(.001, .011, worldPosition.z));
  float haze = 1.0 - exp(-distanceToEye * .032);
  gl_FragColor = vec4(mix(color, vec3(.07, .31, .36), haze * .84), tint.a);
}`;

export default class WorldRenderer {
  #gl;
  #program;
  #position;
  #color;
  #uniforms;
  #buffers = [];
  #opaque;
  #glass;
  #dynamic;
  #overlay;

  constructor(canvas, opaque, glass) {
    const gl = canvas.getContext('webgl', { antialias: true });
    if (!gl) throw new Error('WebGL is unavailable');
    this.#gl = gl;
    this.#program = this.#createProgram();
    this.#position = gl.getAttribLocation(this.#program, 'position');
    this.#color = gl.getAttribLocation(this.#program, 'color');
    this.#uniforms = Object.fromEntries(['eye', 'right', 'up', 'forward', 'zoom', 'time'].map(key =>
      [key, gl.getUniformLocation(this.#program, key)]));
    this.#opaque = this.#buffer(opaque.vertices);
    this.#glass = this.#buffer(glass.vertices);
    this.#dynamic = this.#buffer();
    this.#overlay = this.#buffer();
  }

  #createProgram() {
    const gl = this.#gl;
    const compile = (type, source) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
      const error = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error(error);
    };
    const vertex = compile(gl.VERTEX_SHADER, VERTEX);
    const fragment = compile(gl.FRAGMENT_SHADER, FRAGMENT);
    const program = gl.createProgram();
    gl.attachShader(program, vertex); gl.attachShader(program, fragment);
    gl.linkProgram(program);
    gl.deleteShader(vertex); gl.deleteShader(fragment);
    if (gl.getProgramParameter(program, gl.LINK_STATUS)) return program;
    const error = gl.getProgramInfoLog(program);
    gl.deleteProgram(program);
    throw new Error(error);
  }

  #buffer(vertices) {
    const gl = this.#gl, buffer = gl.createBuffer();
    this.#buffers.push(buffer);
    if (vertices) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.STATIC_DRAW);
    }
    return { buffer, count: (vertices?.length ?? 0) / 7 };
  }

  #draw({ buffer, count }, vertices) {
    const gl = this.#gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    if (vertices) {
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.DYNAMIC_DRAW);
      count = vertices.length / 7;
    }
    gl.vertexAttribPointer(this.#position, 3, gl.FLOAT, false, 28, 0);
    gl.vertexAttribPointer(this.#color, 4, gl.FLOAT, false, 28, 12);
    gl.drawArrays(gl.TRIANGLES, 0, count);
  }

  render(camera, opaque, overlay, time) {
    const gl = this.#gl;
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.useProgram(this.#program);
    gl.enableVertexAttribArray(this.#position);
    gl.enableVertexAttribArray(this.#color);
    for (const key of ['eye', 'right', 'up', 'forward']) gl.uniform3fv(this.#uniforms[key], camera[key]);
    gl.uniform2fv(this.#uniforms.zoom, camera.zoom);
    gl.uniform1f(this.#uniforms.time, time);
    this.#draw(this.#opaque);
    this.#draw(this.#dynamic, opaque.vertices);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    this.#draw(this.#overlay, overlay.vertices);
    this.#draw(this.#glass);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  dispose() {
    for (const buffer of this.#buffers) this.#gl.deleteBuffer(buffer);
    this.#gl.deleteProgram(this.#program);
  }
}
