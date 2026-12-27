// Cycles 3D - the high-quality still (Mark, 2026-12-27). Runs only when asked, refines on screen, never downloads by itself.
// Light is followed ray by ray (three-gpu-pathtracer), so it really passes through the lenses, mixes where they overlap,
// and lands on the plexi floor. Default = Mark's photo setup: an LED-lit white panel behind, a white plexi floor, nothing else.
import * as THREE from 'three';
let lib = null;
// the path tracer reads a scene setting that came after three 0.160; an unturned one is what 0.160 does anyway
for (const k of ['environmentRotation', 'backgroundRotation']) if (!(k in THREE.Scene.prototype)) THREE.Scene.prototype[k] = new THREE.Euler();
export const RENDER_OPTIONS = {
    time: { 15: 'Quick (15 seconds)', 60: 'Good (1 minute)', 240: 'Best (4 minutes)' },
    size: { 1000: 'Small (1000 px tall)', 1536: 'Medium (1536 px tall)', 2400: 'Large (2400 px tall)' },
    shape: { portrait: 'Portrait 4:5', square: 'Square', view: 'Same as the window' },
    view: { photo: 'Front, like your photos', orbit: 'As you have it turned now' },
    light: { panel: 'Lit panel behind (your photo setup)', lamp: 'Panel and a lamp (soft shadows on the floor)' },
    back: { white: 'White', gray: 'Soft gray', dark: 'Dark, with a glow behind the piece' },
    focus: { off: 'Everything sharp', soft: 'Slightly soft', strong: 'Very soft' },
};
export const RENDER_DEFAULTS = { time: '60', size: '1536', shape: 'portrait', view: 'photo', light: 'panel', back: 'white', focus: 'off', soft: 50, smooth: true };
export const lensGlass = (color) => Object.assign(new THREE.MeshPhysicalMaterial({ color, roughness: 0, metalness: 0, transmission: 1, ior: 1.49, side: THREE.DoubleSide }), { thinFilm: true });
export const printed = (color) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.55, metalness: 0 });

/**
 * o: { piece: THREE.Group, camera, focusAt: Vector3, floorY, backZ, width, height, set: the chosen options, host: element,
 *      onProgress({ seconds, share, passes, stage }) }. Returns { canvas, stop(), dispose(), done }.
 */
export async function startRender(o) {
    lib = lib || await import('three-gpu-pathtracer');
    const { WebGLPathTracer, PhysicalCamera, DenoiseMaterial } = lib, q = o.set;
    const r = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
    r.setPixelRatio(1); r.setSize(o.width, o.height, false); r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.SRGBColorSpace;
    const sc = new THREE.Scene(), bin = []; sc.background = new THREE.Color(0x000000);
    const plane = (w, h, mat) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); bin.push(m); sc.add(m); return m; };
    const glow = q.back === 'white' ? 1 : q.back === 'gray' ? 0.42 : 0.015, lampOn = q.light === 'lamp';
    const wallZ = o.backZ - 420, far = 6000;
    const wall = plane(far, 3000, new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 1, emissive: 0xffffff, emissiveIntensity: glow }));
    wall.position.set(0, o.floorY + 1500, wallZ);
    if (q.back === 'dark') {      // a round pool of light on the wall behind the piece
        const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d'), g = x.createRadialGradient(256, 256, 0, 256, 256, 256);
        for (let k = 0; k <= 10; k++) g.addColorStop(k / 10, `rgb(${Array(3).fill(Math.round(255 * Math.cos(k / 10 * Math.PI / 2) ** 1.6)).join()})`); x.fillStyle = g; x.fillRect(0, 0, 512, 512);
        const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const pool = plane(760, 760, new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 1, emissive: 0xffffff, emissiveIntensity: 1, emissiveMap: t }));
        const e = o.camera.position, v = new THREE.Vector3(0, o.floorY + 145, o.backZ / 2).sub(e), k = v.z < -1 ? (wallZ + 2 - e.z) / v.z : 1;      // straight behind the piece, seen from the camera
        pool.position.set(Math.max(-2000, Math.min(2000, e.x + v.x * k)), Math.max(o.floorY + 120, e.y + v.y * k), wallZ + 2);
    }
    // Mark's plexi floor, as measured in his C4D renders: mostly a mirror (black frames reflect nearly black), a gray that
    // runs from about 233 at the horizon to 183 near the camera, and a little body of its own to catch colored light
    const floor = plane(far, 4000, new THREE.MeshPhysicalMaterial({ color: new THREE.Color().setRGB(...(q.back === 'dark' ? [0.1, 0.1, 0.11] : q.view === 'orbit' ? [0.47, 0.49, 0.54] : lampOn ? [0.3, 0.31, 0.34] : [0.13, 0.14, 0.17])), roughness: 0.03, metalness: lampOn ? 0.25 : 0.86, clearcoat: lampOn ? 1 : 0, clearcoatRoughness: 0.02 }));
    floor.rotation.x = -Math.PI / 2; floor.position.set(0, o.floorY, wallZ + 2000);
    if (lampOn) {
        const s = 12 + (q.soft / 100) ** 2 * 420, lamp = new THREE.RectAreaLight(0xffffff, 1, s, s); lamp.intensity = 1900000 / (s * s);
        lamp.position.set(-140, o.floorY + 620, wallZ + 40); lamp.lookAt(0, o.floorY + 60, o.focusAt.z); sc.add(lamp);
    }
    sc.add(o.piece);
    const cam = new PhysicalCamera(o.camera.fov, o.width / o.height, 1, 20000); cam.position.copy(o.camera.position); cam.quaternion.copy(o.camera.quaternion);
    cam.focusDistance = Math.max(1, o.focusAt.clone().sub(cam.position).dot(new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion)));
    const mm = { off: 0, soft: 22, strong: 60 }[q.focus]; if (mm) cam.bokehSize = mm * 1000; else cam.fStop = 1e9;      // the library counts in meters, the piece in mm
    cam.updateProjectionMatrix(); cam.updateMatrixWorld(true); sc.updateMatrixWorld(true);
    const pt = new WebGLPathTracer(r); pt.tiles.set(3, 3); pt.bounces = 12; pt.transmissiveBounces = 20; pt.filterGlossyFactor = 0.25; pt.renderDelay = 0; pt.minSamples = 1; pt.fadeDuration = 0; pt.rasterizeScene = false; pt.synchronizeRenderSize = true;
    pt.setScene(sc, cam);
    o.host.replaceChildren(r.domElement);
    let raf = 0, over = false, gone = false, t0 = 0, resolve; const done = new Promise(k => { resolve = k; }), total = +q.time;
    const finish = () => {
        if (over) return; over = true; cancelAnimationFrame(raf);
        if (q.smooth && pt.samples >= 1) {
            const m = new DenoiseMaterial({ map: pt.target.texture }); m.sigma = 2.5; m.threshold = 0.04; m.kSigma = 1;
            const s2 = new THREE.Scene(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); s2.add(quad); r.setRenderTarget(null); r.render(s2, new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1)); quad.geometry.dispose(); m.dispose();
        }
        resolve({ passes: Math.floor(pt.samples), seconds: t0 ? (performance.now() - t0) / 1000 : 0 });
    };
    const tick = () => {
        if (over || gone) return;
        try { pt.renderSample(); } catch (e) { over = true; resolve({ error: e }); return; }
        if (!pt.isCompiling && !t0 && pt.samples > 0) t0 = performance.now();
        const s = t0 ? (performance.now() - t0) / 1000 : 0; o.onProgress({ seconds: s, share: Math.min(1, s / total), passes: Math.floor(pt.samples), stage: t0 ? 'render' : 'prepare' });
        if (s >= total && pt.samples >= 2) finish(); else raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return { canvas: r.domElement, stop: finish, done, dispose() { gone = true; cancelAnimationFrame(raf); if (!over) { over = true; resolve({ cancelled: true }); } pt._renderQuad = pt._quad;      /* the library's own cleanup looks for the wrong name */ try { pt.dispose(); } catch (e) { console.warn('render cleanup', e); } bin.forEach(m => { m.geometry.dispose(); m.material.dispose(); }); r.dispose(); r.forceContextLoss(); r.domElement.remove(); } };
}
