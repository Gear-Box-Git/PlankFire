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
          vec2 w = vec2(fbm(p*vec2(1.,1.9)), fbm(p*vec2(1.,1.9)+19.));
          float c = fbm(p*vec2(.9,2.2) + w*1.7);
          // Stretched wisps lie over the big banks.
          c = c*.78 + .3*fbm(p*vec2(2.6,11.)+w*3.) ;
          c = smoothstep(.27,.80,c);
          vec3 deep=vec3(.075,.115,.300), blue=vec3(.205,.300,.560), pale=vec3(.470,.545,.760), white=vec3(.770,.805,.900);
          vec3 col = mix(deep,blue,smoothstep(0.,.36,c));
          col = mix(col,pale,smoothstep(.34,.68,c));
          col = mix(col,white,smoothstep(.66,1.,c));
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
          c = mix(vec3(dot(c,vec3(.3,.59,.11))), c, 1.12);
          c = (c-.5)*1.06+.5;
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
