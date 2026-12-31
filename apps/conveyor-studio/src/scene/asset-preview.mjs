import * as T from "three";
import {RoomEnvironment} from "three/addons/environments/RoomEnvironment.js";
import {loadAsset} from "./assets.mjs";
import {createMaterials,disposeMaterials} from "./models.mjs";
import {disposeGroupGeometry} from "./geometry.mjs";

// One renderer per open picker or offline batch. No animation loop.
// The static catalogue retains its original framing and physical materials.
export function createAssetPreview(canvas,width,height,catalog=false){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true,preserveDrawingBuffer:true});
  renderer.setSize(width,height,false);
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.02;
  const scene=new T.Scene(),room=new RoomEnvironment(),pmrem=new T.PMREMGenerator(renderer);
  const env=pmrem.fromScene(room,0.025,0.1,80,{size:128});
  scene.environment=env.texture;
  scene.environmentIntensity=0.64;
  const key=new T.DirectionalLight(0xfff4e6,3);
  key.position.set(-3,7,4);
  const rim=new T.DirectionalLight(0xc0e4ff,1.3);
  rim.position.set(4,3,-4);
  scene.add(key,rim,new T.HemisphereLight(0xffffff,0x94a2b0,0.35));
  const camera=new T.OrthographicCamera(-1,1,1,-1,0.05,80);
  const material=createMaterials();
  function render(id,params={},top=false){
    camera.up.set(0,top?0:1,top?-1:0);
    if(top)camera.position.set(0,20,0);
    else camera.position.set(-8,7,13);
    camera.lookAt(0,0,0);
    camera.updateMatrixWorld(true);
    const {group}=loadAsset(id,material,{params});
    try{
      scene.add(group);
      group.traverse(part=>{if(["ports","flow","highlight"].includes(part.name))part.visible=false});
      group.updateMatrixWorld(true);
      const box=new T.Box3();
      group.traverseVisible(o=>{
        if(o.isMesh) box.union(new T.Box3().setFromObject(o,true).applyMatrix4(camera.matrixWorldInverse));
      });
      const c=box.getCenter(new T.Vector3()),v=box.getSize(new T.Vector3());
      // The smallest catalogue cards allow the 240:150 viewport to extend
      // to 120% of their width. Keep the whole machine in the central 80%.
      const r=Math.max(v.x,v.y*width/height)*(catalog?0.625:0.54);
      Object.assign(camera,{left:c.x-r,right:c.x+r,top:c.y+r*height/width,bottom:c.y-r*height/width});
      camera.updateProjectionMatrix();
      renderer.render(scene,camera);
    }finally{
      group.removeFromParent();
      disposeGroupGeometry(group);
    }
  }
  function dispose(){
    disposeMaterials(material);
    room.dispose();
    env.dispose();
    pmrem.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }
  return {render,dispose};
}
