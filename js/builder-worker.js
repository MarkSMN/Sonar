// Cycles 3D - generation worker for cycles-3d.html (module worker, no DOM).
//
// Generating can take seconds when a style combination is hard (it keeps trying
// until every rule holds, or falls back to a plainer style). Done on the page,
// that freezes the browser. Here it runs in the background: the page stays
// responsive, shows a timer, and a newer request simply replaces this worker.
// Nothing is capped - every try the page used to make is still made.
//
// Messages in:  { id, kind: 'generate', opts, style }
//               { id, kind: 'breed', A, B, seed, opts }
//               { id, kind: 'neighbor', A, seed, opts }
// Message out:  { id, s } or { id, error }
import { createCyclesEngine } from './cycles-engine.js';
import * as P from './cycles-parts.js';
import * as S from './cycles-styles.js';
import * as Br from './cycles-breed.js';

const engine = createCyclesEngine();
const accept = (layer, anchors, groundY) => P.checkLayer(layer, anchors, groundY);

self.onmessage = (e) => {
    const m = e.data;
    try {
        const opts = { ...m.opts, accept };
        let s = null;
        if (m.kind === 'generate') s = S.generateStyled(engine, opts, m.style);
        else if (m.kind === 'breed') s = Br.breed(engine, m.A, m.B, m.seed, opts);
        else if (m.kind === 'neighbor') s = Br.neighbor(engine, m.A, m.seed, opts);
        else throw new Error('unknown request ' + m.kind);
        if (s && !s.front) s.front = S.frontStats(s);
        self.postMessage({ id: m.id, s });
    } catch (err) {
        self.postMessage({ id: m.id, error: String(err && err.stack || err) });
    }
};
