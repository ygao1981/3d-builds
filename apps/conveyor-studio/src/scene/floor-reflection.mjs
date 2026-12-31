import {Color} from "three";
import {Reflector} from "three/addons/objects/Reflector.js";

// Low-resolution planar pass. Keep the regular PBR floor and its shadow
// receiver. Blend only reflected objects, never a second sky or editor grid.
export function floorReflection(ground,base) {
  const pass=new Reflector(base.geometry,{
    textureWidth:512,textureHeight:320,multisample:0,
    shader:{
      ...Reflector.ReflectorShader,
      fragmentShader:`
        uniform sampler2D tDiffuse;
        varying vec4 vUv;
        void main(){
          vec2 uv = vUv.xy/vUv.w;
          vec4 reflection = vec4(0.);
          for(int i=-1;i<=1;i++) for(int j=-1;j<=1;j++){
            reflection += texture2D(tDiffuse,uv+vec2(float(i)*0.0022,float(j)*0.005));
          }
          reflection /= 9.;
          gl_FragColor = vec4(reflection.rgb/max(0.001,reflection.a),reflection.a*0.24);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    },
  });
  pass.material.transparent=true;
  pass.material.depthWrite=false;
  pass.renderOrder=-1;
  pass.rotation.copy(base.rotation);
  pass.position.y=base.position.y+0.001;
  const render=pass.onBeforeRender,clear=new Color();
  pass.onBeforeRender=(renderer,scene,camera)=>{
    const background=scene.background,alpha=renderer.getClearAlpha();
    renderer.getClearColor(clear);
    try {
      ground.visible=false;
      scene.background=null;
      renderer.setClearColor(0,0);
      render.call(pass,renderer,scene,camera);
    } finally {
      renderer.setClearColor(clear,alpha);
      scene.background=background;
      ground.visible=true;
    }
  };
  ground.add(pass);
  return pass;
}
