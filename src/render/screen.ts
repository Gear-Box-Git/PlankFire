import * as THREE from 'three';

/**
 * The picture is drawn small, reduced to a limited palette and blown up with hard pixels:
 * that is what gives solid models the look of late-1990s sprites.
 */
export class Screen {
  private target = new THREE.WebGLRenderTarget(4, 4, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, type: THREE.HalfFloatType });
  private flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private skyScene = new THREE.Scene();
  private postScene = new THREE.Scene();
  private sky: THREE.ShaderMaterial;
  private post: THREE.ShaderMaterial;
  width = 4;
  height = 4;

  constructor(private gl: THREE.WebGLRenderer) {
    const quad = new THREE.PlaneGeometry(2, 2);
    const vertexShader = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
    this.sky = new THREE.ShaderMaterial({
      vertexShader, depthTest: false, depthWrite: false,
      uniforms: { time: { value: 0 }, offset: { value: new THREE.Vector2() }, span: { value: new THREE.Vector2(1, 1) }, dry: { value: 0 } },
      fragmentShader: `
        varying vec2 vUv; uniform float time, dry; uniform vec2 offset, span;
        float h(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
        float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
          return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
        float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*n(p); p=mat2(1.6,1.1,-1.1,1.6)*p+7.; a*=.5; } return s; }
        void main(){
          vec2 p = (vUv-.5)*span*.13 + offset*.09;
          p.x += time*.012;
          vec2 w = vec2(fbm(p*vec2(1.3,2.)), fbm(p*vec2(1.3,2.)+19.));
          float bank = smoothstep(.2,.74,fbm(p*vec2(1.2,1.9) + w*1.5));
          // Combed wisps lie over the big banks, with bright threads where they fold.
          float wisp = fbm(p*vec2(5.,21.)+w*4.);
          float thread = pow(1.-abs(2.*fbm(p*vec2(1.6,3.2)+w*3.2+31.)-1.), 7.);
          float c = bank*.8 + (wisp-.47)*.8 + thread*.16*(.3+bank);
          vec3 deep=vec3(.080,.120,.300), blue=vec3(.225,.305,.545), pale=vec3(.500,.560,.745), white=vec3(.765,.790,.885);
          vec3 col = mix(deep,blue,smoothstep(.02,.34,c));
          col = mix(col,pale,smoothstep(.32,.66,c));
          col = mix(col,white,smoothstep(.6,.95,c));
          col = mix(col, col*vec3(1.22,.93,.72)+vec3(.05,.015,0.), dry*.75);
          gl_FragColor = vec4(pow(col, vec3(2.2)), 1.);
        }`,
    });
    this.post = new THREE.ShaderMaterial({
      vertexShader, depthTest: false, depthWrite: false,
      uniforms: { map: { value: this.target.texture }, size: { value: new THREE.Vector2() } },
      fragmentShader: `
        varying vec2 vUv; uniform sampler2D map; uniform vec2 size;
        float bayer(vec2 p){ vec2 q=mod(p,4.); float a=mod(q.x,2.), b=mod(q.y,2.), c=floor(q.x/2.), d=floor(q.y/2.);
          float lo = mod(a+b,2.)*2.+b, hi = mod(c+d,2.)*2.+d; return (lo*4.+hi)/16.-.47; }
        void main(){
          vec3 c = texture2D(map, vUv).rgb;
          c = pow(clamp(c,0.,1.), vec3(1./2.2));
          c = mix(vec3(dot(c,vec3(.3,.59,.11))), c, 1.04);
          c = (c-.5)*1.08+.5;
          float steps = 17.;
          c = floor(c*steps + .5 + bayer(floor(vUv*size))*.55)/steps;
          gl_FragColor = vec4(c,1.);
        }`,
    });
    this.skyScene.add(new THREE.Mesh(quad, this.sky));
    this.postScene.add(new THREE.Mesh(quad, this.post));
  }

  resize(w: number, h: number, pixel: number) {
    this.width = Math.max(2, Math.ceil(w / pixel));
    this.height = Math.max(2, Math.ceil(h / pixel));
    this.target.setSize(this.width, this.height);
    this.post.uniforms.size.value.set(this.width, this.height);
  }

  draw(scene: THREE.Scene, camera: THREE.OrthographicCamera, time: number, pan: THREE.Vector2, dry: number) {
    const u = this.sky.uniforms;
    u.time.value = time;
    u.dry.value = dry;
    u.offset.value.copy(pan);
    u.span.value.set((camera.right - camera.left) / camera.zoom, (camera.top - camera.bottom) / camera.zoom);
    this.gl.setRenderTarget(this.target);
    this.gl.autoClear = false;
    this.gl.clear();
    this.gl.render(this.skyScene, this.flat);
    this.gl.render(scene, camera);
    this.gl.setRenderTarget(null);
    this.gl.render(this.postScene, this.flat);
  }
}
