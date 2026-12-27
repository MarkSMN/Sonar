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
    const q = o.set, r = rendererOf(o.width, o.height), { sc, cam, bin } = photoSet(o, q), pt = tracerOf(r, 3);
    pt.setScene(sc, cam);
    o.host.replaceChildren(r.domElement);
    let raf = 0, over = false, gone = false, t0 = 0, resolve; const done = new Promise(k => { resolve = k; }), total = +q.time;
    const finish = () => {
        if (over) return; over = true; cancelAnimationFrame(raf);
        if (q.smooth && pt.samples >= 1) smoothOut(r, pt);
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
    return { canvas: r.domElement, stop: finish, done, dispose() { gone = true; cancelAnimationFrame(raf); if (!over) { over = true; resolve({ cancelled: true }); } bin.forEach(m => { m.geometry.dispose(); m.material.dispose(); }); endTracer(r, pt); } };
}

function rendererOf(w, h) {
    const r = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
    r.setPixelRatio(1); r.setSize(w, h, false); r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.SRGBColorSpace;
    return r;
}
function tracerOf(r, tiles) {
    const pt = new lib.WebGLPathTracer(r); pt.tiles.set(tiles, tiles); pt.bounces = 12; pt.transmissiveBounces = 20; pt.filterGlossyFactor = 0.25; pt.renderDelay = 0; pt.minSamples = 1; pt.fadeDuration = 0; pt.rasterizeScene = false; pt.synchronizeRenderSize = true;
    return pt;
}
// takes the last grain out of the finished picture
function smoothOut(r, pt) {
    const m = new lib.DenoiseMaterial({ map: pt.target.texture }); m.sigma = 2.5; m.threshold = 0.04; m.kSigma = 1;
    const s2 = new THREE.Scene(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); s2.add(quad); r.setRenderTarget(null); r.render(s2, new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1)); quad.geometry.dispose(); m.dispose();
}
const endTracer = (r, pt) => { pt._renderQuad = pt._quad;      /* the library's own cleanup looks for the wrong name */ try { pt.dispose(); } catch (e) { console.warn('render cleanup', e); } r.dispose(); r.forceContextLoss(); r.domElement.remove(); };

/** The photo setup around one piece: wall, floor, light, and the camera that sees it. */
function photoSet(o, q) {
    const { PhysicalCamera } = lib, sc = new THREE.Scene(), bin = []; sc.background = new THREE.Color(0x000000);
    const plane = (w, h, mat) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); bin.push(m); sc.add(m); return m; };
    const glow = q.back === 'white' ? 1 : q.back === 'gray' ? 0.42 : 0.015, lampOn = q.light === 'lamp';
    const wallZ = o.backZ - 420, far = 6000, shelf = o.shelf;
    const wall = plane(far, 3000, new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 1, emissive: 0xffffff, emissiveIntensity: glow }));
    wall.position.set(0, o.floorY + 1500, wallZ);
    if (shelf) { wall.scale.set(3, 5, 1); wall.position.y = o.floorY; }
    if (q.back === 'dark') {      // a round pool of light on the wall behind the piece
        const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d'), g = x.createRadialGradient(256, 256, 0, 256, 256, 256);
        for (let k = 0; k <= 10; k++) g.addColorStop(k / 10, `rgb(${Array(3).fill(Math.round(255 * Math.cos(k / 10 * Math.PI / 2) ** 1.6)).join()})`); x.fillStyle = g; x.fillRect(0, 0, 512, 512);
        const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const pool = plane(760, 760, new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 1, emissive: 0xffffff, emissiveIntensity: 1, emissiveMap: t }));
        const e = o.camera.position, v = new THREE.Vector3(0, o.floorY + 145, o.backZ / 2).sub(e), k = v.z < -1 ? (wallZ + 2 - e.z) / v.z : 1;      // straight behind the piece, seen from the camera
        if (shelf) { const c = o.camera.position, z = (c.z - wallZ - 2) / (c.z - shelf.front); pool.scale.set(shelf.w * z / 760, shelf.h * z / 760, 1); pool.position.set(c.x * (1 - z), c.y + shelf.up * z, wallZ + 2); }      // fills this cell exactly, dark at its edges, so no seams show
        else pool.position.set(Math.max(-2000, Math.min(2000, e.x + v.x * k)), Math.max(o.floorY + 120, e.y + v.y * k), wallZ + 2);
    }
    // Mark's plexi floor, as measured in his C4D renders: mostly a mirror (black frames reflect nearly black), a gray that
    // runs from about 233 at the horizon to 183 near the camera, and a little body of its own to catch colored light
    if (shelf) {      // a thin clear plexi shelf, running on past both neighbors
        const m = new THREE.Mesh(new THREE.BoxGeometry(shelf.long, shelf.thick, shelf.deep), new THREE.MeshPhysicalMaterial({ color: q.back === 'dark' ? 0xf2f7f8 : 0xdfe8ea, roughness: 0, metalness: 0, transmission: 1, ior: 1.49 }));
        m.position.set(0, o.floorY - shelf.thick / 2 - 0.05, shelf.front - shelf.deep / 2); bin.push(m); sc.add(m);
        const edge = plane(shelf.long, shelf.thick, new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 1, emissive: q.back === 'dark' ? 0x9fc4c6 : 0x8fa9ab, emissiveIntensity: q.back === 'dark' ? 0.5 : 1 }));      // the cut front edge glows a little, like real plexi
        edge.position.set(0, m.position.y, shelf.front + 0.1);
    }
    const floor = shelf ? null : plane(far, 4000, new THREE.MeshPhysicalMaterial({ color: new THREE.Color().setRGB(...(q.back === 'dark' ? [0.1, 0.1, 0.11] : q.view === 'orbit' ? [0.47, 0.49, 0.54] : lampOn ? [0.3, 0.31, 0.34] : [0.13, 0.14, 0.17])), roughness: 0.03, metalness: lampOn ? 0.25 : 0.86, clearcoat: lampOn ? 1 : 0, clearcoatRoughness: 0.02 }));
    if (floor) { floor.rotation.x = -Math.PI / 2; floor.position.set(0, o.floorY, wallZ + 2000); }
    if (lampOn) {
        const s = 12 + (q.soft / 100) ** 2 * 420, lamp = new THREE.RectAreaLight(0xffffff, 1, s, s); lamp.intensity = 1900000 / (s * s);
        lamp.position.set(-140, o.floorY + 620, wallZ + 40); lamp.lookAt(0, o.floorY + 60, o.focusAt.z); sc.add(lamp);
    }
    sc.add(o.piece);
    const cam = new PhysicalCamera(o.camera.fov, o.camera.view ? o.camera.aspect : o.width / o.height, 1, 20000); cam.position.copy(o.camera.position); cam.quaternion.copy(o.camera.quaternion); cam.zoom = o.camera.zoom;
    if (o.camera.view) cam.view = { ...o.camera.view };      // one window of the whole sheet's view
    cam.focusDistance = Math.max(1, o.focusAt.clone().sub(cam.position).dot(new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion)));
    const mm = { off: 0, soft: 22, strong: 60 }[q.focus]; if (mm) cam.bokehSize = mm * 1000; else cam.fStop = 1e9;      // the library counts in meters, the piece in mm
    cam.updateProjectionMatrix(); cam.updateMatrixWorld(true); sc.updateMatrixWorld(true);
    return { sc, cam, bin };
}

// ------------------------------------------------------------------ the contact sheet: many small renders on one picture
/** 4 x 8 pieces, 270 x 240 px each, no gaps: 1080 x 1920 px (Mark, 2026-12-27). */
export const SHEET = { cols: 4, rows: 8, cellW: 270, cellH: 240, zoom: 1.3 };
/**
 * The sheet as one wall of plexi shelves seen by one camera (Mark, 2026-12-27): level with the middle of the sheet, so
 * the bottom rows show the tops of their shelves and the top rows show them from below. Cell i is one window of that
 * view. size = how much bigger or smaller the piece is than a 250 mm one (small sizes fill their cell the same way).
 */
export const SHELF = { cell: 345, away: 2000, thick: 5, deep: 130, front: 26, gap: 4 };
export function shelfView(i, floorY, size = 1) {
    const { cols, rows, cellW, cellH } = SHEET, S = SHELF, ch = S.cell * size, cw = ch * cellW / cellH, d = S.away * size, deep = S.deep * size, front = S.front * size;
    const col = i % cols, row = Math.floor(i / cols), low = (rows / 2 - 1 - row) * ch + S.gap * size;          // bottom edge of the cell, from eye level
    const under = low > 0 ? low * (d + deep) / d : low, top = under + S.thick;                                  // seen from below, the shelf's far edge hangs lower than its front
    const cam = new THREE.PerspectiveCamera(2 * Math.atan(rows * ch / 2 / d) * 180 / Math.PI, cols * cellW / (rows * cellH), 1, 20000);
    cam.position.set(-(col - (cols - 1) / 2) * cw, floorY - top, front + d);
    cam.setViewOffset(cols * cellW, rows * cellH, col * cellW, row * cellH, cellW, cellH); cam.updateMatrixWorld(true);
    return { camera: cam, shelf: { long: cw * cols * 3, deep, front, thick: S.thick, w: cw, h: ch, up: (rows / 2 - 0.5 - row) * ch } };
}
/** Light passes per piece, by Quality. */
export const SHEET_PASSES = { 15: 80, 60: 300, 240: 1200 };
/**
 * o: { next(i): Promise<{ piece, camera, focusAt, floorY, backZ, free() } | null>, set, host, onProgress({ cell, passes, of, stage }) }.
 * One piece is rendered at a time, by one tracer. Returns { canvas, stop(), dispose(), done }; done gives { cells, seconds }.
 */
export async function startSheet(o) {
    lib = lib || await import('three-gpu-pathtracer');
    const { cols, rows, cellW, cellH } = SHEET, q = { ...o.set, view: 'photo' }, of = SHEET_PASSES[q.time] || 300, r = rendererOf(cellW, cellH), pt = tracerOf(r, 1);
    const canvas = document.createElement('canvas'), x = canvas.getContext('2d'); canvas.width = cols * cellW; canvas.height = rows * cellH;
    x.fillStyle = q.back === 'dark' ? '#111' : '#fff'; x.fillRect(0, 0, canvas.width, canvas.height); o.host.replaceChildren(canvas);
    let halt = false, gone = false, cells = 0; const t0 = performance.now(), frame = () => new Promise(k => requestAnimationFrame(k));
    const run = async () => {
        for (let i = 0; i < cols * rows && !halt; i++) {
            o.onProgress({ cell: i, passes: 0, of, stage: 'make' });
            const p = await o.next(i);
            if (!p) continue;
            const { sc, cam, bin } = halt ? { bin: [] } : photoSet({ ...p, width: cellW, height: cellH }, q);
            try {
                if (halt) break;
                pt.setScene(sc, cam);
                while (!halt && pt.samples < of) {
                    await frame();
                    if (gone) break;
                    for (let k = 0; k < 4 && pt.samples < of; k++) pt.renderSample();
                    o.onProgress({ cell: i, passes: Math.floor(pt.samples), of, stage: pt.isCompiling ? 'prepare' : 'render' });
                }
                if (gone || pt.samples < of) break;                // stopped partway: a half-clean piece is left out
                if (q.smooth) smoothOut(r, pt);
                x.drawImage(r.domElement, (i % cols) * cellW, Math.floor(i / cols) * cellH); cells++;
            } finally { bin.forEach(m => { m.geometry.dispose(); m.material.dispose(); }); p.free(); }
        }
        return { cells, seconds: (performance.now() - t0) / 1000 };
    };
    const done = run().catch(error => ({ error, cells }));
    done.then(() => endTracer(r, pt));
    return { canvas, stop() { halt = true; }, done, dispose() { halt = gone = true; canvas.remove(); } };
}
