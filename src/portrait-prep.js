import { BackSide, DoubleSide, FrontSide, Group, Mesh, MeshDepthMaterial, RGBADepthPacking, Scene, WebGLRenderTarget } from 'three';

// A completed entry returns synchronously, so an already-seen look never
// waits a frame. Share pending work between idle, pointer and shortcut requests.
export function compileCache() {
  const entries = new Map();
  return (key, start) => {
    if (!entries.has(key)) {
      const complete = () => { entries.set(key,null); };
      const fallback = error => {
        // A preflight error should not prevent the normal first draw.
        complete();
        console.warn('Portrait will finish linking on first draw',error);
      };
      try {
        const job = start();
        if (!job) return;
        entries.set(key,job.then(complete, fallback));
      } catch(error) {
        fallback(error);
      }
    }
    return entries.get(key);
  };
}

export function whenPending(jobs) {
  const pending = jobs.filter(Boolean);
  return pending.length ? Promise.all(pending) : null;
}

// Compile against the live lights, skeleton and actual render-target format.
// Use shallow draw descriptors. Never reparent the rig or reveal hidden outfits
// on screen, even while a request is being superseded.
export function portraitPrep({ renderer, camera, scene, rig, composer, outfits,
    eyes, materialFor, backdrop, inkPass }) {
  const request = compileCache();
  const original = [];
  const supported = renderer.extensions.has('KHR_parallel_shader_compile');

  // Even after asynchronous linking, some drivers defer reflection, buffer
  // uploads and texture allocation until the first draw. Prime these offscreen
  // in small batches. Do not consume the live pose's pending shadow refresh.
  const staging = new Scene();
  const tiny = new WebGLRenderTarget(2,2);
  staging.matrixWorldAutoUpdate = false;
  const pending = [];
  const depths = new Map();
  const warmDepth = new Set();
  function shadowMaterial(mesh, base) {
    const side = base.shadowSide ?? (base.side===FrontSide ? BackSide : base.side===BackSide ? FrontSide : DoubleSide);
    const key = [!!mesh.isSkinnedMesh,side,!!mesh.geometry.morphAttributes.position,mesh.customDepthMaterial?.id].join(':');
    if (warmDepth.has(key)) return;
    warmDepth.add(key);
    if (mesh.customDepthMaterial) return mesh.customDepthMaterial;
    if (!depths.has(side)) depths.set(side,new MeshDepthMaterial({depthPacking:RGBADepthPacking,side}));
    return depths.get(side);
  }
  let working = false;

  function pump() {
    if (working) return;
    working = true;
    const frame = () => {
      const start = performance.now();
      const previous = renderer.getRenderTarget();
      const shadow = renderer.shadowMap.needsUpdate;
      const lights = staging.children.length;
      try {
        renderer.shadowMap.needsUpdate = false;
        renderer.setRenderTarget(tiny);
        do {
          const job = pending[0];
          staging.children.length = lights;
          staging.children.push(job.draws.shift());
          try {
            renderer.render(staging,camera);
            if (!job.draws.length) pending.shift().resolve();
          } catch(error) {
            pending.shift().reject(error);
          }
        } while (pending.length && performance.now()-start < 3);
      } finally {
        staging.children.length = lights;
        renderer.setRenderTarget(previous);
        renderer.shadowMap.needsUpdate = shadow;
      }
      if (pending.length) requestAnimationFrame(frame);
      else working = false;
    };
    requestAnimationFrame(frame);
  }

  function prime(draws) {
    return new Promise((resolve,reject) => {
      pending.push({draws,resolve,reject});
      pump();
    });
  }

  // Large batches can stall ANGLE on the next unrelated draw, even with
  // KHR_parallel_shader_compile. Bound the number of new programs per job.
  async function link(draws, target, first) {
    const batch = new Group();
    for(let i=0; i<draws.length;) {
      const jobs = [];
      const previous = renderer.getRenderTarget();
      try {
        if (i === 0 && first) {
          renderer.setRenderTarget(null);
          jobs.push(renderer.compileAsync(new Mesh(backdrop.geometry,first.material),camera));
          renderer.setRenderTarget(tiny);
          const final = composer.passes[composer.passes.length-1];
          jobs.push(renderer.compileAsync(new Mesh(backdrop.geometry,final.material),camera));
        }
        batch.children.length = 0;
        const count = renderer.info.programs.length;
        renderer.setRenderTarget(target);
        do {
          batch.children.push(draws[i++]);
          if(batch.children.length<3 && i<draws.length) continue;
          jobs.push(renderer.compileAsync(batch,camera,scene));
          batch.children.length = 0;
        } while (i < draws.length && renderer.info.programs.length-count<4);
      } finally {
        renderer.setRenderTarget(previous);
      }
      await Promise.all(jobs);
      if (i<draws.length) await new Promise(requestAnimationFrame);
    }
    if (target && draws.length) await prime(draws);
  }

  function capture() {
    staging.environment = scene.environment;
    scene.traverseVisible(node => { if (node.isLight) staging.children.push(node); });
    rig.root.traverseVisible(mesh => {
      if (mesh.isMesh) original.push(mesh);
    });
  }

  function prepare(mode, cel) {
    if (!supported || !original.length || (!cel && mode === 1)) return;
    const meshes = mode === 1 ? original : outfits[mode-2].meshes;
    if (!meshes.length) return;
    const shadowed = renderer.shadowMap.enabled;
    const key = [mode,cel,shadowed].join('/');
    return request(key, () => {
      const { ink, weather } = cel ? inkPass() : {};
      const draws = [];
      const add = (mesh, base) => {
        if (!base?.visible) return;
        const variant = cel && materialFor(mesh,base,rig.headMesh);
        if (variant?.visible === false) return;
        const draw = Object.create(mesh);
        draw.children = [];
        draw.visible = true;
        draw.frustumCulled = false;
        draw.material = variant || base;
        draws.push(draw);
      };
      for (const mesh of meshes) {
        const eye = mode === 1 && eyes.find(entry => entry.mesh === mesh);
        add(mesh,eye ? eye.original : mesh.material);
        if (shadowed && mode !== 1 && !mesh.userData.furLayer &&
            (mode !== 4 || mesh.userData.gufengCastsShadow)) {
          add(mesh,shadowMaterial(mesh,mesh.material));
        }
      }
      if (mode === 4) for (const eye of eyes) add(eye.mesh,eye.gufeng);
      const first = cel && mode === 1;
      if (first) {
        add(weather.points,weather.points.material);
        add(backdrop,weather.material);
      }
      const target = cel ? ink.plate : shadowed ? composer.readBuffer : null;
      return link(draws,target,first ? ink : null);
    });
  }
  return { capture, prepare, supported };
}
