/* 独立 Chromium 验证真实卡面，不读取宿主 profile。CARD_BROWSER 可选浏览器，CARD_PERF_COUNT 只用合成卡册。 */
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const assert = require('node:assert/strict');
const { decodePng, laplacianStd } = require('./card-sharpness.cjs');
const { spawn } = require('node:child_process');
const { buildCards } = require('../build/cards/build.cjs');
const { css, runtime, assets } = buildCards({ write: false });
const viewportContext = { window: {} };
require('node:vm').runInNewContext(fs.readFileSync(path.join(__dirname, '../build/cards/reference/card-viewport.js'), 'utf8'), viewportContext);
const claudeHem = Array.from(viewportContext.window.CardViewport.CLAUDE_UR_HEM, ({ x, y }) => ({ x, y }));
const containedBoundary = Array.from(viewportContext.window.CardViewport.roundedBox(10, 10, 330, 466, 9), ({ x, y }) => ({ x, y }));
const openBoundary = Array.from(viewportContext.window.CardViewport.OPEN_TOP, ({ x, y }) => ({ x, y }));
function readPortraitProjection(boundary, model = 'claude') {
  const root = document.querySelector('.card-size[data-model="' + model + '"]');
  const card = root.querySelector('.card-controller'), plane = root.querySelector('.character-plane');
  const rim = root.querySelector('.frame-plane'), art = plane.querySelector('.character-art>.character');
  const style = getComputedStyle(root), planeStyle = getComputedStyle(plane), planeMatrix = new DOMMatrix(planeStyle.transform);
  const rimStyle = getComputedStyle(rim), rimMatrix = new DOMMatrix(rimStyle.transform);
  const planeZoom = parseFloat(planeStyle.zoom) || 1, rimZoom = parseFloat(rimStyle.zoom) || 1;
  const local = new DOMMatrix(getComputedStyle(card).transform);
  const zoom = Number(root.dataset.baseScale || 1) * Number(root.dataset.presentScale || 1);
  const matrix = new DOMMatrix(getComputedStyle(root.querySelector('.card-popover-rotation')).transform)
    .scale(zoom, zoom, zoom).multiply(local);
  const points = (art.style.clipPath.match(/-?[\d.]+%\s+-?[\d.]+%/g) || [])
    .map(pair => pair.match(/-?[\d.]+/g).map(Number));
  const left = parseFloat(style.getPropertyValue('--art-left')), top = parseFloat(style.getPropertyValue('--art-top'));
  const width = parseFloat(style.getPropertyValue('--art-width')), height = parseFloat(style.getPropertyValue('--art-height'));
  const z = parseFloat(plane.style.getPropertyValue('--z')), rimZ = parseFloat(rim.style.getPropertyValue('--z'));
  let error = 0;
  for (let i = 0; i < Math.min(points.length, boundary.length); i++) {
    const x = left + points[i][0] * width / 100, y = top + points[i][1] * height / 100;
    const portrait = matrix.transformPoint(new DOMPoint((x - 170) * planeMatrix.m11 * planeZoom, (y - 238) * planeMatrix.m22 * planeZoom, planeMatrix.m43 * planeZoom));
    const frame = matrix.transformPoint(new DOMPoint((boundary[i].x - 170) * rimMatrix.m11 * rimZoom, (boundary[i].y - 238) * rimMatrix.m22 * rimZoom, rimMatrix.m43 * rimZoom));
    error = Math.max(error, Math.abs(portrait.x / portrait.w - frame.x / frame.w), Math.abs(portrait.y / portrait.w - frame.y / frame.w));
  }
  return { points: points.length, expected: boundary.length, error, z, actualZ: planeMatrix.m43 * planeZoom, scaleZ: planeMatrix.m33,
    scaleX: planeMatrix.m11 * planeZoom, scaleY: planeMatrix.m22 * planeZoom, restScale: parseFloat(plane.style.getPropertyValue('--rest-scale')) };
}

const root = path.join(__dirname, '..');
const clientFile = process.env.CARD_CLIENT_FILE || path.join(root, 'build/client.new.js');
const perfCardCount = Number(process.env.CARD_PERF_COUNT) || 0;
const perfInstrumentation = perfCardCount ? `
      window.__cardMountDurations = [];
      window.__cardRenderMetrics = [];
      window.__cardPipeline = { sort: [], rows: [], renders: { mapping: 0, visual: 0, growth: 0 } };
      window.__paneScrollListeners = new Set();
      window.__paneObservers = new Set();
      window.__albumRowObservers = new Set();
      window.__peakAlbumRowObservers = 0;
      window.__mountWidthReads = 0;
      window.__tiltStarts = 0;
      window.__portraitReads = 0;
      const widthGetter = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth').get;
      Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, get() {
        if (this.classList.contains('card-size') && !this.dataset.baseScale) window.__mountWidthReads++;
        if (this.matches('img.character')) window.__portraitReads++;
        return widthGetter.call(this);
      } });
      const addListener = EventTarget.prototype.addEventListener;
      const removeListener = EventTarget.prototype.removeEventListener;
      const NativeIntersectionObserver = window.IntersectionObserver;
      EventTarget.prototype.addEventListener = function(type, listener, options) {
        if (type === 'scroll' && this instanceof Element && this.classList.contains('ust-page')) window.__paneScrollListeners.add(listener);
        return addListener.call(this, type, listener, options);
      };
      EventTarget.prototype.removeEventListener = function(type, listener, options) {
        if (type === 'scroll' && this instanceof Element && this.classList.contains('ust-page')) window.__paneScrollListeners.delete(listener);
        return removeListener.call(this, type, listener, options);
      };
      window.IntersectionObserver = class extends NativeIntersectionObserver {
        constructor(callback, options) {
          super(callback, options);
          this.tracksPane = Boolean(options?.root?.classList?.contains('ust-page'));
          if (this.tracksPane) window.__paneObservers.add(this);
        }
        disconnect() {
          if (this.tracksPane) window.__paneObservers.delete(this);
          return super.disconnect();
        }
      };
      const NativeResizeObserver = window.ResizeObserver;
      window.ResizeObserver = class extends NativeResizeObserver {
        constructor(callback) { super(callback); this.albumRows = new Set(); }
        observe(target, options) {
          if (target?.classList?.contains('ust-album-row')) {
            this.albumRows.add(target);
            window.__albumRowObservers.add(this);
            window.__peakAlbumRowObservers = Math.max(window.__peakAlbumRowObservers, window.__albumRowObservers.size);
          }
          return super.observe(target, options);
        }
        unobserve(target) {
          this.albumRows.delete(target);
          if (!this.albumRows.size) window.__albumRowObservers.delete(this);
          return super.unobserve(target);
        }
        disconnect() {
          this.albumRows.clear();
          window.__albumRowObservers.delete(this);
          return super.disconnect();
        }
      };
    ` : '';
let html = `<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#eee;color:#111}.ust-page{height:100vh;overflow:auto;padding:20px;box-sizing:border-box}.face{width:280px;max-width:100%;margin:60px auto}.ust-card-runtime{width:100%}</style><style>${css}</style><button id="outside">Outside</button><div class="ust-page"><div class="face"></div><div style="height:900px"></div></div><script>const CSS = 'plugin stylesheet';\n${runtime}\nwindow.instance=mountCollectibleCard(document.querySelector('.face'),{family:'deepseek',tier:'UR',usage:'398.69亿'});</script>`;
const server = http.createServer((req, res) => {
  if (req.url === '/') { res.setHeader('Content-Type', 'text/html; charset=utf-8'); return res.end(html); }
  if (process.env.CARD_REACT_DIR && req.url === '/react.js') {
    res.setHeader('Content-Type', 'text/javascript');
    return res.end(fs.readFileSync(path.join(process.env.CARD_REACT_DIR, 'react.development.js')));
  }
  if (process.env.CARD_REACT_DIR && req.url === '/react-dom.js') {
    res.setHeader('Content-Type', 'text/javascript');
    return res.end(fs.readFileSync(path.join(process.env.CARD_REACT_DIR, 'react-dom.development.js')));
  }
  if (req.url === '/client.js') {
    res.setHeader('Content-Type', 'text/javascript');
    let source = fs.readFileSync(clientFile, 'utf8');
    const mountCall = 'instance.current = mountCollectibleCard(ref.current, { family: current.key, tier: current.tier, usage: fmtTokens(current.total) });';
    if (perfCardCount && source.includes(mountCall)) source = source.replace(mountCall, 'const scrolling=Boolean(ref.current.closest(".ust-album-grid")?.classList.contains("is-scrolling"));const mountStarted=performance.now();' + mountCall + '(window.__cardMountDurations ||= []).push({family:current.key,duration:performance.now()-mountStarted,scrolling});');
    if (perfCardCount) {
      source = source.replace('VanillaTilt.init(unit.card,', 'globalThis.__tiltStarts++; VanillaTilt.init(unit.card,');
      source = source.replace('const sortedCards = react.useMemo(() => sortCards(cards, sortBy), [cards, sortBy]);',
        'const sortStarted=performance.now(); const sortedCards = react.useMemo(() => sortCards(cards, sortBy), [cards, sortBy]); window.__cardPipeline.sort.push({duration:performance.now()-sortStarted,count:sortedCards.length});');
      source = source.replace('let renderedRows = [];',
        'const rowBuildStarted=performance.now(); let renderedRows = [];');
      source = source.replace('const renderCard = (card) => {',
        'window.__cardPipeline.rows.push({duration:performance.now()-rowBuildStarted,count:renderedRows.length}); const renderCard = (card) => {');
      source = source.replace('function ModelFamilyMapping({ value, onChange, disabled, lock, onBusy }) {',
        'function ModelFamilyMapping({ value, onChange, disabled, lock, onBusy }) { window.__cardPipeline.renders.mapping += 1;');
      source = source.replace('function CardVisual({ card, tier, serial, reserveSlot = false }) {',
        'function CardVisual({ card, tier, serial, reserveSlot = false }) { window.__cardPipeline.renders.visual += 1;');
      source = source.replace('function CardGrowth({ card, onView, expanded, onExpanded }) {',
        'function CardGrowth({ card, onView, expanded, onExpanded }) { window.__cardPipeline.renders.growth += 1;');
    }
    return res.end(source);
  }
  const prefix = '/api/usage-stats/card-assets/';
  const name = req.url.startsWith(prefix) ? req.url.slice(prefix.length) : '';
  const file = path.join(root, 'assets/cards', name);
  if (!Object.hasOwn(assets, name) || !fs.existsSync(file)) { res.statusCode = 404; return res.end(); }
  res.setHeader('Content-Type', assets[name]);
  res.end(fs.readFileSync(file));
});
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const percentile = (values, q) => {
  if (!values.length) return null;
  const sorted = values.slice().sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * q))];
};
const intervals = (times) => times.slice(1).map((time, index) => time - times[index]);
(async () => {
  if (process.env.CARD_FULL_PAGE) {
    const { createHarness } = require('./client-harness.cjs');
    const h = createHarness();
    const card = { key: 'deepseek', label: 'DeepSeek', tier: 'N', artwork: false, total: 39869000000, activeDays: 59, equivDays: 63.6,
      next: { tier: 'R', days: 6, equiv: 4, ready: true } };
    h.setResponder((req) => req.path === '/api/usage-stats' ? { status: 200, body: { ...h.summaryBody(), cards: { base: 627000000, cards: [card,
      { ...card, key: 'glm', label: 'GLM', total: 1200000, activeDays: 2, equivDays: .2, next: { ...card.next, ready: false } },
      { ...card, key: 'qwen', label: 'Qwen', total: 350000, activeDays: 1, equivDays: .1, next: { ...card.next, ready: false } }] } } } : undefined);
    await h.mount(); await h.click('卡册');
    const firstBack = h.htmlOf(h.nodesOfClass('ust-card-back')[0]);
    const markup = h.html().replace(firstBack, '<div class="face ust-card-face"></div>');
    h.unmount();
    html = `<!doctype html><meta charset="utf-8"><style>body{margin:0}#outside{position:fixed;left:-1000px}.ust-page{height:100vh}</style><style>${fs.readFileSync(path.join(root, 'build/panel.css'), 'utf8')}\n${css}</style><body><button id="outside">Outside</button>${markup}<script>const CSS = 'plugin stylesheet';\n${runtime}\nwindow.instance=mountCollectibleCard(document.querySelector('.face'),{family:'deepseek',tier:'N',usage:'398.69亿'});</script>`;
  }
  if (process.env.CARD_REACT_DIR) {
    assert.ok(fs.existsSync(clientFile), 'React gate requires an assembled client file');
    const fixture = require('./client-harness.cjs').buildFixtures().summary;
    fixture.cards = { revision: 0, base: 100, cards: [
      { key: 'claude', label: 'Claude', tier: 'N', artwork: true, total: 1234000000, activeDays: 150, equivDays: 150,
        next: { tier: 'R', days: 6, equiv: 4, ready: true } },
      { key: 'deepseek', label: 'DeepSeek', tier: 'SR', artwork: true, total: 39869000000, activeDays: 150, equivDays: 150,
        next: { tier: 'SSR', days: 35, equiv: 40, ready: false } },
      { key: 'glm', label: 'GLM', tier: 'N', artwork: false, total: 100, activeDays: 7, equivDays: 5,
        next: { tier: 'R', days: 6, equiv: 4, ready: true } },
      { key: 'gpt', label: 'GPT', tier: 'N', artwork: true, total: 2234100000, activeDays: 150, equivDays: 150,
        next: { tier: 'R', days: 6, equiv: 4, ready: true } },
      { key: 'gemini', label: 'Gemini', tier: 'UR', artwork: true, total: 1111000000, activeDays: 180, equivDays: 170, next: null },
      { key: 'kimi', label: 'Kimi', tier: 'SSR', artwork: true, total: 3210000000, activeDays: 150, equivDays: 150,
        next: { tier: 'UR', days: 80, equiv: 135, ready: true } },
    ] };
    if (perfCardCount > fixture.cards.cards.length) {
      fixture.cards.cards.push(...Array.from({ length: perfCardCount - fixture.cards.cards.length }, (_, index) => ({
        key: 'perf-' + String(index).padStart(3, '0'), label: 'Synthetic ' + String(index + 1).padStart(2, '0'),
        tier: 'N', artwork: true, total: 1000000 - index, activeDays: 6, equivDays: 4,
        next: { tier: 'R', days: 6, equiv: 4, ready: true },
      })));
    }
    html = `<!doctype html><meta charset="utf-8"><style>body{margin:0}#app{height:100vh}</style>
      <button id="outside" hidden>Outside</button><div id="app"></div>
      <script src="/react.js"></script><script src="/react-dom.js"></script><script>
      window.fixture=${JSON.stringify(fixture)};window.tiers=['N','R','SR','SSR','UR'];window.thresholds=[null,{days:6,equiv:4},{days:13,equiv:12},{days:35,equiv:40},{days:80,equiv:135}];
      ${perfInstrumentation}
      window.fetch=async (url,options={})=>{
        let body,status=200;
        if(url.startsWith('/api/usage-stats/version')) body={ok:true,current:'0.3.0',updateAvailable:false};
        else if(url==='/api/usage-stats/cards/upgrade'){
          const request=JSON.parse(options.body),card=fixture.cards.cards.find(card=>card.key===request.family);
          if(!card)throw Error('unknown family');
          if(!card.artwork){status=409;body={ok:false,error:'artwork-not-ready',cards:fixture.cards};}
          else{
            const index=tiers.indexOf(card.tier)+1;
            if(request.tier!==tiers[index])throw Error('invalid tier');
            card.tier=tiers[index];card.next=index<4?{tier:tiers[index+1],...thresholds[index+1],ready:true}:null;
            fixture.cards.revision++;body={ok:true,cards:fixture.cards};
          }
        }else body=fixture;
        return {ok:status===200,status,json:async()=>structuredClone(body)};
      };
      window.reactRoot=ReactDOM.createRoot(document.querySelector('#app'));
      window.__ModuleLoader__={load({factory}){
        const plugin=factory(name=>{if(name==='react')return React;throw Error(name)});
        plugin.apply({effect(fn){fn()},slots:{inject(name,fn){fn()},register(config,Component){
          if(config.name==='main'){let panel=React.createElement(Component);if(window.__cardRenderMetrics)panel=React.createElement(React.Profiler,{id:'card-album',onRender:(id,phase,actualDuration,baseDuration,startTime,commitTime)=>window.__cardRenderMetrics.push({phase,actualDuration,baseDuration,startTime,commitTime})},panel);reactRoot.render(React.createElement(React.StrictMode,null,panel));}
        }}});
      }};
      </script><script src="/client.js"></script>`;
  }
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'album-browser-'));
  const browser = spawn(process.env.CARD_BROWSER || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', [
    '--headless', '--no-first-run', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { stdio: 'ignore' });
  let socket;
  try {
    let port;
    for (let i = 0; i < 300 && !port; i++) { try { port = fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch {} await sleep(30); }
    assert.ok(port, 'browser started');
    const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
    socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve) => { socket.onopen = resolve; });
    let id = 0; const calls = new Map(), errors = [];
    socket.onmessage = ({ data }) => { const packet = JSON.parse(data); if (packet.method === 'Runtime.exceptionThrown') errors.push(packet.params.exceptionDetails.exception?.description || packet.params.exceptionDetails.text); const call = calls.get(packet.id); if (call) { calls.delete(packet.id); packet.error ? call.reject(Error(JSON.stringify(packet.error))) : call.resolve(packet.result); } };
    const send = (method, params = {}) => new Promise((resolve, reject) => { const key = ++id; calls.set(key, { resolve, reject }); socket.send(JSON.stringify({ id: key, method, params })); });
    const ev = async (expression) => { const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text); return result.result.value; };
    const waitFor = async (expression, label, attempts = 100) => {
      for (let index = 0; index < attempts; index++) {
        assert.deepEqual(errors, [], label);
        if (await ev(expression)) return;
        await sleep(35);
      }
      throw Error('Timeout: ' + label);
    };
    const verifyFocusedMotion = async () => {
      const move = (x, y) => send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      const press = async (key) => {
        await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code: key });
        await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key });
      };
      const setReduced = async (reduced) => {
        await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: reduced ? 'reduce' : 'no-preference' }] });
        await waitFor(`matchMedia('(prefers-reduced-motion: reduce)').matches === ${reduced}`, 'motion media preference');
        await waitFor(`document.querySelector('.ust-card-runtime').dataset.reducedMotion === '${reduced}'`, 'sync reduced motion: ' + reduced);
      };
      await move(8, 8);
      const target = await ev(`(()=>{
        const root=document.querySelector('.card-size'),card=root.querySelector('.card-controller'),surface=root.parentElement;
        const events=[],light=name=>parseFloat(root.style.getPropertyValue('--'+name));
        for(const type of ['pointerenter','pointerleave'])surface.addEventListener(type,event=>{if(event.isTrusted)events.push(type)});
        for(const type of ['focus','blur','keydown'])card.addEventListener(type,event=>{if(event.isTrusted)events.push(event.key||type)});
        window.readFocusedMotion=()=>{
          const matrix=new DOMMatrix(getComputedStyle(card).transform);
          return {events,focused:document.activeElement===card,hovered:surface.matches(':hover'),controller:Boolean(card.vanillaTilt),
            light:['px','py','distance','edge'].map(light),rotation:Math.max(Math.abs(matrix.m13),Math.abs(matrix.m23)),
            score:getComputedStyle(root.querySelector('.plain-world'),'::before').backgroundPosition};
        };
        card.focus({preventScroll:true});const rect=card.getBoundingClientRect();
        return {x:rect.left+rect.width*.74,y:rect.top+rect.height*.3,score:readFocusedMotion().score};
      })()`);
      await move(target.x, target.y);
      await waitFor('readFocusedMotion().focused && readFocusedMotion().hovered && readFocusedMotion().rotation > .01', 'Kimi SSR focused hover tilts');
      await move(8, 8);
      await waitFor(`readFocusedMotion().focused && !readFocusedMotion().hovered && readFocusedMotion().events.includes('pointerleave')`, 'pointer leaves surface without blurring card');
      await press('ArrowRight');
      await press('ArrowUp');
      await waitFor('readFocusedMotion().light[0] > .02 && readFocusedMotion().light[1] < -.02 && readFocusedMotion().rotation > .01', 'focused tilt moves both light axes');
      assert.notEqual(await ev('readFocusedMotion().score'), target.score, 'Kimi SSR lunar foil follows the light');
      await setReduced(true);
      const paused = await ev('readFocusedMotion()');
      assert.ok(paused.focused && !paused.hovered && !paused.controller && paused.rotation === 0, 'pause releases tilt while preserving focus');
      assert.deepEqual(paused.light, [0, 0, 0, 180], 'pause centers --px, --py, --distance and --edge');
      assert.equal(paused.score, target.score, 'pause recenters the SSR lunar foil');
      await setReduced(false);
      const resumed = await ev('readFocusedMotion()');
      assert.ok(resumed.focused && !resumed.hovered && !resumed.controller, 'pointerleave cleared the hover owner; resuming does not recreate tilt by itself');
      await press('ArrowRight');
      await waitFor('readFocusedMotion().controller && readFocusedMotion().rotation > .01 && readFocusedMotion().light[0] > .02 && readFocusedMotion().light[2] > .04', 'ArrowRight restores 3D tilt and light after reduced motion');
      const restored = await ev('readFocusedMotion()');
      assert.ok(restored.focused && !restored.hovered, 'resumed keyboard tilt needs neither refocus nor pointer reentry');
      assert.deepEqual(restored.events, ['focus', 'pointerenter', 'pointerleave', 'ArrowRight', 'ArrowUp', 'ArrowRight'], 'trusted pointer and keyboard sequence with uninterrupted focus');
      await ev('delete window.readFocusedMotion');
    };
    const capturePortrait = async (model, tier) => {
      const geo = await ev(`(()=>{const root=[...document.querySelectorAll('.card-size')].find(card=>card.dataset.model===${JSON.stringify(model)}&&card.dataset.displayTier===${JSON.stringify(tier)}&&card.getClientRects().length);
        const image=root?.querySelector('.character-plane>.character-art>img');if(!image)return null;const rect=image.getBoundingClientRect(),canvas=root.querySelector('canvas.character-render'),plane=image.closest('.character-plane');
        const layout=image.offsetWidth||image.parentElement.offsetWidth||340,base=Number(root.dataset.baseScale)||1,present=Number(root.dataset.presentScale)||1,rest=Number(plane.style.getPropertyValue('--rest-scale'))||1,headroom=present>1?1.15:1.45;
        const budget=Math.min(image.naturalWidth,Math.max(64,Math.ceil(layout*base*present*rest*devicePixelRatio*headroom/64)*64));
        const face=(image.dataset.face||'').trim().split(/[ ]+/).map(Number),[cx,cy,rx,ry]=face.length===4?face:[.5,.2,.12,.12];
        return {roi:{x:scrollX+rect.x+(cx-rx*1.4)*rect.width,y:scrollY+rect.y+(cy-ry*1.4)*rect.height,w:rx*2.8*rect.width,h:ry*2.8*rect.height},
          rect:{x:rect.x,y:rect.y,w:rect.width,h:rect.height},dpr:devicePixelRatio,raster:{width:canvas?.width||0,height:canvas?.height||0,budget}};})()`);
      assert.ok(geo && geo.roi.w > 2 && geo.roi.h > 2, model + ' ' + tier + ' portrait ROI exists');
      const screenshot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false,
        clip: { x: geo.roi.x, y: geo.roi.y, width: geo.roi.w, height: geo.roi.h, scale: geo.dpr } });
      const portrait = decodePng(Buffer.from(screenshot.data, 'base64'));
      return { ...geo, pixels: [portrait.width, portrait.height], sharpness: laplacianStd(portrait) };
    };
    const measurePortraitSharpness = async (model, tier) => {
      const raster = await ev(`new Promise(resolve=>{const started=performance.now();const check=()=>{const root=[...document.querySelectorAll('.card-size')].find(card=>card.dataset.model===${JSON.stringify(model)}&&card.dataset.displayTier===${JSON.stringify(tier)}&&card.getClientRects().length),image=root?.querySelector('.character-plane>.character-art>img'),canvas=root?.querySelector('canvas.character-render'),plane=image?.closest('.character-plane');
        if(!image||!canvas){resolve({ready:false,width:canvas?.width||0,budget:0,dpr:devicePixelRatio});return;}
        const layout=image.offsetWidth||image.parentElement.offsetWidth||340,base=Number(root.dataset.baseScale)||1,present=Number(root.dataset.presentScale)||1,rest=Number(plane.style.getPropertyValue('--rest-scale'))||1,headroom=present>1?1.15:1.45;
        const budget=Math.min(image.naturalWidth,Math.max(64,Math.ceil(layout*base*present*rest*devicePixelRatio*headroom/64)*64));
        if(canvas.width>=budget&&canvas.width<budget*1.25){resolve({ready:true,width:canvas.width,budget,dpr:devicePixelRatio});return;}
        if(performance.now()-started>5000){resolve({ready:false,width:canvas.width,budget,dpr:devicePixelRatio});return;}setTimeout(check,20);};check();})`);
      assert.equal(raster.ready,true,model+' '+tier+' canvas settles to current DPR budget: '+JSON.stringify(raster));
      const rest = await capturePortrait(model, tier);
      await ev(`(()=>{
        window.__sharpnessSaved=[...document.querySelectorAll('.scene>.plane')].map(plane=>[plane,plane.getAttribute('style')]);
        const style=document.createElement('style');style.id='sharpness-flat';
        style.textContent=':root .original-scale-study .card-controller{transform:none!important}.scene>.plane,.depth-probe,.card-scale{transform:none!important}';
        document.querySelectorAll('.scene>.plane').forEach(plane=>{const scale=Number(plane.style.getPropertyValue('--rest-scale'))||1;
          Object.assign(plane.style,{inset:'auto',width:'340px',height:'476px',left:(170/scale-170)+'px',top:(238/scale-238)+'px',zoom:String(scale)});});
        document.head.appendChild(style);
      })()`);
      await ev('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
      let flat;
      try { flat = await capturePortrait(model, tier); }
      finally {
        await ev(`(()=>{document.getElementById('sharpness-flat')?.remove();for(const [plane,style] of window.__sharpnessSaved||[]){
          if(style===null)plane.removeAttribute('style');else plane.setAttribute('style',style);}delete window.__sharpnessSaved;})()`);
        await ev('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
      }
      const geometryError = Math.max(...['x','y','w','h'].map((key)=>Math.abs(rest.rect[key]-flat.rect[key])),
        ...['x','y','w','h'].map((key)=>Math.abs(rest.roi[key]-flat.roi[key])));
      const ratio = rest.sharpness / flat.sharpness;
      assert.ok(geometryError < .25, model + ' ' + tier + ' sharpness baseline uses the identical artwork ROI: ' + geometryError.toFixed(3) + 'px');
      assert.deepEqual(rest.pixels, flat.pixels, model + ' ' + tier + ' face capture matches the 2D pixel dimensions');
      assert.ok(flat.sharpness > 0, model + ' ' + tier + ' forced 2D face contains visible detail');
      assert.ok(ratio >= .9, model + ' ' + tier + ' rest sharpness ' + rest.sharpness.toFixed(2) + ' / 2D baseline ' + flat.sharpness.toFixed(2) + ' = ' + ratio.toFixed(3) + '; raster=' + JSON.stringify(rest.raster) + ', dpr=' + rest.dpr);
      console.log('cards-browser sharpness:', JSON.stringify({ model, tier, dpr: rest.dpr, rest: Number(rest.sharpness.toFixed(2)), flat: Number(flat.sharpness.toFixed(2)), ratio: Number(ratio.toFixed(3)) }));
    };
    const setSharpnessDpr = async (dpr) => {
      await send('Page.bringToFront');
      await send('Emulation.setDeviceMetricsOverride', { width: 900, height: 900, deviceScaleFactor: dpr, mobile: false });
      // CDP can change devicePixelRatio without firing resize; cross a real CSS width boundary too.
      await send('Emulation.setDeviceMetricsOverride', { width: 899, height: 900, deviceScaleFactor: dpr, mobile: false });
      await send('Emulation.setDeviceMetricsOverride', { width: 900, height: 900, deviceScaleFactor: dpr, mobile: false });
      await ev('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
    };
    const verifyTierSharpness = async (model, tier) => {
      await waitFor(`document.querySelector('.card-size[data-model="${model}"][data-display-tier="${tier}"][data-reflect="ready"] .character-art[data-raster-ready="true"]') !== null && document.querySelector('.card-size[data-model="${model}"][data-display-tier="${tier}"]')?.dataset.rasterMode === 'worker'`, model + ' ' + tier + ' background raster ready', 300);
      for (const dpr of [1, 2]) {
        await setSharpnessDpr(dpr);
        assert.equal(await ev('devicePixelRatio'), dpr, model + ' ' + tier + ' sharpness test uses DPR ' + dpr);
        await measurePortraitSharpness(model, tier);
      }
    };
    const waitForNoOverflow = async (width) => {
      let stable = 0;
      for (let attempt = 0; attempt < 40; attempt++) {
        const noOverflow = await ev(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(
          document.documentElement.scrollWidth<=innerWidth&&document.querySelector('.ust-page').scrollWidth<=document.querySelector('.ust-page').clientWidth))))`);
        stable = noOverflow ? stable + 1 : 0;
        if (stable >= 3) return;
        await sleep(12);
      }
      const detail = await ev(`(()=>{const page=document.querySelector('.ust-page');return {viewport:innerWidth,document:document.documentElement.scrollWidth,page:[page.clientWidth,page.scrollWidth]}})()`);
      throw Error('horizontal overflow did not settle at ' + width + 'px: ' + JSON.stringify(detail));
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 900, height: perfCardCount ? 480 : 900, deviceScaleFactor: 2, mobile: false });
    await send('Page.bringToFront');
    const navigation = await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` });
    assert.ok(!navigation.errorText, 'isolated fixture navigation failed: ' + JSON.stringify(navigation));
    if (process.env.CARD_REACT_DIR) {
      const until = async (expression, label) => {
        for (let i = 0; i < 200; i++) {
          assert.deepEqual(errors, [], label);
          if (await ev(expression)) return;
          await sleep(40);
        }
        throw Error('Timeout: ' + label);
      };
      await until('Boolean(document.querySelector("#ust-tab-album"))', 'real React stats mount');
      if (perfCardCount) {
        const open = await ev(`new Promise(resolve=>{
          const page=document.querySelector('.ust-page'),start=performance.now();
          let observer;
          const timer=setTimeout(()=>{observer?.disconnect();resolve({timedOut:true,firstRuntimeMs:performance.now()-start,cardCount:Number(document.querySelector('.ust-album-grid')?.dataset.totalItems)||0,renderedCards:document.querySelectorAll('.ust-album-item').length,pageHeight:page.scrollHeight})},5000);
          observer=new MutationObserver(()=>{
            const initialResidents=document.querySelectorAll('.ust-card-runtime').length;
            if(!initialResidents)return;clearTimeout(timer);observer.disconnect();
            const grid=document.querySelector('.ust-album-grid');
            resolve({firstRuntimeMs:performance.now()-start,initialResidents,cardCount:Number(grid?.dataset.totalItems)||0,
              renderedCards:grid?.querySelectorAll('.ust-album-item').length||0,pageHeight:page.scrollHeight});
          });
          observer.observe(page,{childList:true,subtree:true});document.querySelector('#ust-tab-album').click();
        })`);
        await sleep(700);
        // Six cards exercise the actual artwork with a stationary cursor. Scroll-induced
        // pointer boundary events should not start a 3D tilt on each passing card.
        if (perfCardCount === 6) {
          await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 220, y: 250 });
          await sleep(350);
          await ev('window.__tiltStarts=0;window.__portraitReads=0');
        }
        const profiling = Boolean(process.env.CARD_CPU_PROFILE);
        if (profiling) {
          await send('Profiler.enable');
          await send('Profiler.start');
        }
        const measureScroll = () => ev(`new Promise(resolve=>{
          const page = document.querySelector('.ust-page');
          const frames = [], residentCounts = [], listenerCounts = [], observerCounts = [], longTasks = [];
          const animationFrames = [];
          const animationFrameObserver = typeof PerformanceObserver === 'function'
            && PerformanceObserver.supportedEntryTypes?.includes('long-animation-frame')
            ? new PerformanceObserver((list) => list.getEntries().forEach((entry) => animationFrames.push({
              duration: entry.duration, startTime: entry.startTime, blockingDuration: entry.blockingDuration,
              styleDuration: entry.styleDuration, layoutDuration: entry.layoutDuration,
              scripts: entry.scripts?.map((script) => ({ invoker: script.invoker, sourceFunctionName: script.sourceFunctionName,
                duration: script.duration, forcedStyleAndLayoutDuration: script.forcedStyleAndLayoutDuration })) || [],
            }))) : null;
          try { animationFrameObserver?.observe({ type: 'long-animation-frame' }); } catch {}
          const renderStart = { ...window.__cardPipeline.renders };
          const maxScroll = Math.max(1, page.scrollHeight - page.clientHeight);
          let previous = 0, start = 0, lastSample = -Infinity;
          const longTaskObserver = typeof PerformanceObserver === 'function' && PerformanceObserver.supportedEntryTypes?.includes('longtask')
            ? new PerformanceObserver((list) => list.getEntries().forEach((entry) => longTasks.push({
              duration: entry.duration, startTime: entry.startTime,
              attribution: entry.attribution?.map((item) => ({ name: item.name, containerType: item.containerType, containerName: item.containerName })) || [],
            }))) : null;
          try { longTaskObserver?.observe({ type: 'longtask' }); } catch {}
          const sampleFrame = (now) => {
            if (previous) frames.push(now - previous);
            previous = now;
            const elapsed = now - start;
            const period = maxScroll * 2;
            const offset = (elapsed * 1.1) % period;
            page.scrollTop = offset <= maxScroll ? offset : period - offset;
            if (now - lastSample >= 100) {
              residentCounts.push(document.querySelectorAll('.ust-card-runtime').length);
              listenerCounts.push(window.__paneScrollListeners?.size || 0);
              observerCounts.push(window.__paneObservers?.size || 0);
              lastSample = now;
            }
            if (elapsed < 6000) {
              requestAnimationFrame(sampleFrame);
              return;
            }
            longTaskObserver?.disconnect();
            animationFrameObserver?.disconnect();
            const sorted = frames.slice().sort((a, b) => a - b);
            const percentile = (q) => sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * q))] || 0;
            const mounts = window.__cardMountDurations || [];
            const renders = window.__cardRenderMetrics || [];
            const pipeline = window.__cardPipeline || {};
            const mountPercentile = (values, q) => {
              const ordered = values.slice().sort((a, b) => a - b);
              return ordered[Math.min(ordered.length - 1, Math.floor((ordered.length - 1) * q))] || 0;
            };
            const summarizePipeline = (samples = []) => {
              const durations = samples.map((sample) => sample.duration);
              const counts = samples.map((sample) => sample.count || 0);
              return { calls: samples.length, p50: mountPercentile(durations, .5), p95: mountPercentile(durations, .95),
                max: durations.length ? Math.max(...durations) : 0, lastCount: samples.at(-1)?.count || 0,
                maxCount: counts.length ? Math.max(...counts) : 0 };
            };
            const syntheticMounts = mounts.filter((mount) => mount.family.startsWith('perf-')).map((mount) => mount.duration);
            const slowestMounts = mounts.slice().sort((a, b) => b.duration - a.duration).slice(0, 5);
            resolve({
              frames: frames.length, frameP50: percentile(.5), frameP95: percentile(.95), frameMax: Math.max(0, ...frames),
              over16ms: frames.filter((value) => value > 16).length,
              over33ms: frames.filter((value) => value > 33).length, over50ms: frames.filter((value) => value > 50).length,
              longTasks: longTasks.length, longTaskMax: Math.max(0, ...longTasks.map((task) => task.duration)), longTaskSamples: longTasks,
              longAnimationFrames: animationFrames,
              mountCount: mounts.length, mountsDuringScroll: mounts.filter((mount) => mount.scrolling).length,
              mountWidthReads: window.__mountWidthReads, syntheticMountP50: mountPercentile(syntheticMounts, .5),
              tiltStarts: window.__tiltStarts, portraitReads: window.__portraitReads,
              syntheticMountP95: mountPercentile(syntheticMounts, .95), slowestMounts,
              reactCommits: renders.length, reactDurationP50: mountPercentile(renders.map((render) => render.actualDuration), .5),
              reactDurationP95: mountPercentile(renders.map((render) => render.actualDuration), .95),
              reactSlowest: renders.slice().sort((a, b) => b.actualDuration - a.actualDuration).slice(0, 5),
              sort: summarizePipeline(pipeline.sort), visibleRows: summarizePipeline(pipeline.rows),
              componentRenders: Object.fromEntries(Object.keys(renderStart).map((key) => [key, pipeline.renders[key] - renderStart[key]])),
              peakRuntimes: Math.max(0, ...residentCounts), peakPageScrollListeners: Math.max(0, ...listenerCounts),
              peakPageObservers: Math.max(0, ...observerCounts), peakAlbumRowObservers: window.__peakAlbumRowObservers,
              scrollHeight: page.scrollHeight, viewport: page.clientHeight,
            });
          };
          requestAnimationFrame((now) => {
            start = now;
            previous = now;
            lastSample = now;
            requestAnimationFrame(sampleFrame);
          });
        })`);
        const scroll = await measureScroll();
        const profile = profiling ? await send('Profiler.stop') : { profile: {} };
        const profileTimeByNode = new Map();
        for (let index = 0; index < (profile.profile.samples || []).length; index++) {
          const nodeId = profile.profile.samples[index];
          profileTimeByNode.set(nodeId, (profileTimeByNode.get(nodeId) || 0) + (profile.profile.timeDeltas?.[index] || 0));
        }
        scroll.profileTop = (profile.profile.nodes || []).map((node) => ({
          nodeId: node.id, functionName: node.callFrame.functionName || '(anonymous)', url: node.callFrame.url,
          selfTimeMs: (profileTimeByNode.get(node.id) || 0) / 1000,
        })).sort((a, b) => b.selfTimeMs - a.selfTimeMs).slice(0, 12);
        console.log('cards-browser performance:', JSON.stringify({ open, scroll }));
        if (perfCardCount > 6) {
          const repeat = await measureScroll();
          console.log('cards-browser repeat virtual scroll:', JSON.stringify({ frames: repeat.frames, frameP95: repeat.frameP95,
            frameMax: repeat.frameMax, over16ms: repeat.over16ms, over33ms: repeat.over33ms,
            longTasks: repeat.longTaskSamples, longAnimationFrames: repeat.longAnimationFrames,
            peakRuntimes: repeat.peakRuntimes, mountCount: repeat.mountCount }));
          assert.ok(repeat.frameP95 < 16, 'warmed repeat virtual scroll stays within a 60 Hz frame budget');
        }
        if (perfCardCount === 6) {
          const repeat = await measureScroll();
          console.log('cards-browser repeat scroll:', JSON.stringify({ frames: repeat.frames, frameP95: repeat.frameP95,
            frameMax: repeat.frameMax, over16ms: repeat.over16ms, over33ms: repeat.over33ms,
            longTasks: repeat.longTasks, longAnimationFrames: repeat.longAnimationFrames, mountCount: repeat.mountCount }));
          assert.ok(repeat.frameP95 < 16, 'warmed repeat scroll stays within a 60 Hz frame budget: ' + JSON.stringify(repeat));
          assert.equal(repeat.over33ms, 0, 'warmed repeat scroll has no visibly long frames');
          assert.equal(repeat.longTasks, 0, 'warmed repeat scroll starts no main-thread long task');
          assert.equal(repeat.mountCount, scroll.mountCount, 'repeated scrolling mounts no extra card faces');
          assert.equal(scroll.mountsDuringScroll, 0, 'real card faces defer new mounts until scrolling settles');
          assert.equal(scroll.tiltStarts, 0, 'scrolling under a stationary mouse starts no tilt controllers');
          assert.equal(scroll.portraitReads, 0, 'image raster sizing avoids synchronous layout');
          await ev('document.querySelector(".ust-page").scrollTop=0');
          await until('!document.querySelector(".ust-album-grid.is-scrolling")', 'scroll effects resume');
          await until('document.querySelectorAll(".ust-card-runtime").length===5', 'all five artwork layers mount after scrolling settles');
          assert.equal(await ev('window.__cardMountDurations.length'), 5, 'reverse scrolling retains each of the five artwork layers');
          const point = await ev('(()=>{const rect=document.querySelector(".card-controller").getBoundingClientRect();return {x:rect.left+rect.width*.75,y:rect.top+rect.height*.3}})()');
          await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point });
          await until('Boolean(document.querySelector(".card-controller").vanillaTilt)', 'real pointer movement resumes tilt');
          const reads = await ev(`new Promise(resolve => {
            const card = document.querySelector('.card-controller');
            const bounds = card.getBoundingClientRect.bind(card);
            let count = 0;
            card.getBoundingClientRect = () => { count++; return bounds(); };
            for (let i = 0; i < 100; i++) {
              card.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse', clientX: 120 + i, clientY: 220 }));
            }
            requestAnimationFrame(() => { delete card.getBoundingClientRect; resolve(count); });
          })`);
          assert.equal(reads, 1, 'a burst of 100 pointer events reads card geometry once per frame');
          assert.deepEqual(errors, [], 'real artwork scroll has no runtime errors');
          return;
        }
        assert.equal(open.cardCount, perfCardCount, 'virtual album retains the full collection count');
        assert.ok(scroll.mountCount > 0 && scroll.componentRenders.visual > 0, 'card performance instrumentation ran');
        assert.equal(scroll.mountWidthReads, 0, 'grid mounts get their width from ResizeObserver without synchronous layout');
        assert.ok(open.renderedCards < perfCardCount / 2, 'large albums only create nearby article nodes: ' + JSON.stringify(open));
        assert.ok(scroll.peakRuntimes < perfCardCount / 2, 'viewport window keeps fewer than half of a large synthetic album resident: ' + JSON.stringify(scroll));
        assert.ok(scroll.peakPageScrollListeners <= 1, 'idle card faces add no per-card page scroll listeners: ' + JSON.stringify(scroll));
        assert.ok(scroll.peakPageObservers <= 2, 'all card slots share two page-scoped visibility observers: ' + JSON.stringify(scroll));
        assert.ok(scroll.peakAlbumRowObservers <= 1, 'virtualized rows share one resize observer: ' + JSON.stringify(scroll));
        assert.equal(scroll.mountsDuringScroll, 0, 'card faces defer mounting until virtual album scrolling settles: ' + JSON.stringify(scroll));
        assert.ok(scroll.visibleRows.maxCount > 0 && scroll.visibleRows.maxCount <= 12, 'virtual rendering stays near the visible row window: ' + JSON.stringify(scroll.visibleRows));
        assert.deepEqual(errors, [], 'synthetic album scroll has no browser runtime errors');
        const rowsAligned = `(() => {
          const rows = [...document.querySelectorAll('.ust-album-row')];
          if (rows.length < 2) return false;
          const gap = rows[1].getBoundingClientRect().top - rows[0].getBoundingClientRect().bottom;
          return Math.abs(gap - 32) < 1;
        })()`;
        await until(rowsAligned, 'virtual row offsets include measured heights');
        await until('!document.querySelector(".ust-album-grid")?.classList.contains("is-scrolling")', 'synthetic album scroll settles before card interaction');
        await until('Boolean([...document.querySelectorAll(".ust-card-runtime .card-controller")].find(node => { const rect=node.getBoundingClientRect(); return rect.bottom>0 && rect.top<innerHeight; }))', 'nearby virtual card mounts after scrolling settles');
        await ev(`(() => {
          const card = [...document.querySelectorAll('.ust-card-runtime .card-controller')].find(node => {
            const rect = node.getBoundingClientRect();
            return rect.bottom > 0 && rect.top < innerHeight;
          });
          card?.click();
        })()`);
        await until('Boolean(document.querySelector(".card-size.is-popover"))', 'active synthetic card opens');
        assert.equal(await ev('window.__paneScrollListeners.size'), 2, 'an open card adds one page listener while it tracks its position');
        assert.equal(await ev('document.activeElement.matches(".is-popover .card-controller")'), true, 'open card receives focus');
        await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' });
        await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape' });
        try {
          await until('!document.querySelector(".card-size.is-popover")', 'active synthetic card closes');
        } catch (error) {
          const state = await ev(`(() => {
            const card = document.querySelector('.card-size.is-popover');
            const animations = card?.getAnimations({ subtree: true }).filter(a => !a.animationName).map(a => ({
              target: a.effect.target.className, state: a.playState, time: a.currentTime, rate: a.playbackRate, pending: a.pending,
            }));
            return { classes: card?.className, focused: document.activeElement.className, animations };
          })()`);
          throw Error(error.message + ': ' + JSON.stringify(state));
        }
        assert.equal(await ev('window.__paneScrollListeners.size'), 1, 'closing the card releases its page scroll listener');
        const keyboard = await ev(`(()=>{
          const grid=document.querySelector('.ust-album-grid'),items=[...grid.querySelectorAll('.ust-album-item')],lastItem=items.at(-1);
          const selector='a[href],button:not([disabled]),summary,input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
          const focusables=[...lastItem.querySelectorAll(selector)].filter(item=>item.getClientRects().length),last=focusables.at(-1);
          last.focus();const event=new KeyboardEvent('keydown',{key:'Tab',bubbles:true,cancelable:true});last.dispatchEvent(event);
          return {prevented:event.defaultPrevented,from:Number(lastItem.getAttribute('aria-posinset'))};
        })()`);
        assert.ok(keyboard.prevented, 'Tab into an unmounted card is intercepted by the virtual album');
        await until('Number(document.activeElement.closest(".ust-album-item")?.getAttribute("aria-posinset"))===' + (keyboard.from + 1), 'virtual album moves Tab focus to the next card');
        await ev('document.activeElement.blur();document.querySelector(".ust-page").scrollTop=Math.floor(document.querySelector(".ust-page").scrollHeight/2)');
        await until('Number(document.querySelector(".ust-album-item")?.getAttribute("aria-posinset"))>' + Math.floor(perfCardCount / 4), 'virtual album scrolls to its middle keyboard window');
        const reverseKeyboard = await ev(`(()=>{
          const grid=document.querySelector('.ust-album-grid'),items=[...grid.querySelectorAll('.ust-album-item')],article=items[0];
          const selector='a[href],button:not([disabled]),summary,input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
          const first=[...article.querySelectorAll(selector)].filter(item=>item.getClientRects().length)[0];
          const from=Number(article.getAttribute('aria-posinset')),previousMounted=items.some(item=>Number(item.getAttribute('aria-posinset'))===from-1);
          first.focus();const event=new KeyboardEvent('keydown',{key:'Tab',shiftKey:true,bubbles:true,cancelable:true});first.dispatchEvent(event);
          return {prevented:event.defaultPrevented,from,previousMounted};
        })()`);
        assert.equal(reverseKeyboard.previousMounted, false, 'previous card is outside the mounted window');
        assert.ok(reverseKeyboard.prevented, 'Shift+Tab into an unmounted card is intercepted by the virtual album');
        await until('Number(document.activeElement.closest(".ust-album-item")?.getAttribute("aria-posinset"))===' + (reverseKeyboard.from - 1), 'virtual album moves Shift+Tab focus to the previous card');
        await send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 480, deviceScaleFactor: 1, mobile: false });
        await until('window.innerWidth===1200 && getComputedStyle(document.querySelector(".ust-album-row")).gridTemplateColumns.split(" ").length===3', 'virtual album expands to three columns');
        await until(rowsAligned, 'resized virtual rows keep their gap');
        await send('Emulation.setDeviceMetricsOverride', { width: 900, height: 480, deviceScaleFactor: 1, mobile: false });
        await until('window.innerWidth===900 && getComputedStyle(document.querySelector(".ust-album-row")).gridTemplateColumns.split(" ").length===2', 'virtual album returns to two columns');
        const lastKey = 'perf-' + String(perfCardCount - 7).padStart(3, '0');
        await ev('document.querySelector(".ust-page").scrollTop=document.querySelector(".ust-page").scrollHeight');
        const lastSelector = '.ust-album-item[data-card-key="' + lastKey + '"]';
        await until('Boolean(document.querySelector(' + JSON.stringify(lastSelector) + '))', 'virtual album reaches its final card');
        const growthSelector = lastSelector + ' .ust-card-growth';
        await ev('document.querySelector(' + JSON.stringify(growthSelector + ' summary') + ').click()');
        await until('Boolean(document.querySelector(' + JSON.stringify(growthSelector + '[open] progress') + '))', 'virtual album opens growth details');
        await ev('document.querySelector(".ust-page").scrollTop=0');
        await until('Boolean(document.querySelector(\'.ust-album-item[data-card-key="deepseek"]\'))', 'virtual album returns to its first card');
        assert.equal(await ev('Boolean(document.querySelector(' + JSON.stringify(growthSelector) + '))'), false, 'expanded rows outside the window can be released');
        await ev('document.querySelector(".ust-page").scrollTop=document.querySelector(".ust-page").scrollHeight');
        await until('document.querySelector(' + JSON.stringify(growthSelector) + ')?.open', 'returning to an expanded row restores its state');
        await ev('document.querySelector(".ust-page").scrollTop=0');
        await until('document.querySelector(".ust-album-item")?.dataset.cardKey === "deepseek"', 'album returns to original sort');
        await until(rowsAligned, 'top rows settle before sorting');
        await ev('document.querySelector(".ust-album-sort button:nth-child(2)").click()');
        await until('document.querySelector(".ust-album-item").dataset.cardKey === "gemini" && ' + rowsAligned, 'sorting keeps the measured gap even when row heights do not change');
        await ev('document.querySelector(".ust-album-sort button:first-child").click()');
        await until('document.querySelector(".ust-album-item").dataset.cardKey === "deepseek" && ' + rowsAligned, 'restoring usage order keeps the row gap');
        await ev('document.querySelector(".ust-card-growth summary").click()');
        await until('Boolean(document.querySelector(".ust-card-growth[open] progress")) && ' + rowsAligned, 'expanded progress moves the next row');
        await ev('document.querySelector(".ust-album-sort button:nth-child(2)").click()');
        await until('document.querySelector(".ust-album-item").dataset.cardKey === "gemini" && ' + rowsAligned, 'sorting remeasures retained rows');
        await ev('document.querySelector(".ust-page").scrollTop=document.querySelector(".ust-page").scrollHeight/2');
        await until('Number(document.querySelector(".ust-album-item")?.getAttribute("aria-posinset"))>' + Math.floor(perfCardCount / 4), 'virtual album restores its middle window');
        await ev('document.querySelector(".ust-album-sort button:nth-child(3)").click()');
        await until('Number(document.querySelector(".ust-album-item")?.getAttribute("aria-posinset")) === 1', 'virtual album sorts its first card');
        assert.equal(await ev('document.querySelector(".ust-page").scrollTop'), 0, 'changing sort returns the virtual list to its first card');
        return;
      }
      assert.equal(await ev('Boolean(document.querySelector(".ust-card-runtime"))'), false);
      const loadAlbumCards = async () => {
        await until('document.querySelectorAll(".ust-card-runtime").length > 0', 'visible card faces mount');
        const initialCount = await ev('document.querySelectorAll(".ust-card-runtime").length');
        assert.ok(initialCount < 5, 'offscreen card faces wait for viewport proximity: ' + initialCount);
        assert.ok(await ev('Array.from(document.querySelectorAll(".ust-card-face[data-preview]:empty")).every(face => face.getBoundingClientRect().height > 300 && face.getAttribute("aria-hidden") === "true")'), 'deferred face slots preserve card geometry and stay out of the accessibility tree');
        const faceCount = await ev('document.querySelectorAll(".ust-card-face").length');
        let maxResident = initialCount;
        for (let index = 0; index < faceCount; index++) {
          const geometry = await ev('(()=>{const face=document.querySelectorAll(".ust-card-face")[' + index + '];window.__lazyTarget=face;const item=face.closest(".ust-album-item"),rect=item.getBoundingClientRect(),faceRect=face.getBoundingClientRect(),display=face.closest(".ust-card-display"),displayRect=display.getBoundingClientRect(),style=getComputedStyle(item);return {width:rect.width,height:rect.height,contentVisibility:style.contentVisibility,intrinsic:style.containIntrinsicSize,faceClass:face.className,faceHeight:faceRect.height,displayHeight:displayRect.height,faceCSS:getComputedStyle(face).cssText}})()');
          await ev('window.__lazyTarget.scrollIntoView({block:"center",behavior:"instant"})');
          try {
            await until('window.__lazyTarget.querySelector(".ust-card-runtime")?.dataset.reflect === "ready" && window.__lazyTarget.querySelector(".card-size")?.dataset.viewportRule === "card-boundary" && window.__lazyTarget.querySelector(".card-size")?.dataset.rasterMode === "worker" && !window.__lazyTarget.querySelector(".character-art")?.hasAttribute("data-raster-pending")', 'visible card completes crop and background raster');
          } catch (error) {
            const diagnostics = await ev(`(()=>{const face=window.__lazyTarget,root=face?.querySelector('.card-size'),image=root?.querySelector('.character-art>img'),canvas=root?.querySelector('canvas.character-render'),art=image?.parentElement;return {index:${index},model:root?.dataset.model,tier:root?.dataset.displayTier,live:root?.dataset.live,reflect:root?.closest('.ust-card-runtime')?.dataset.reflect,viewportRule:root?.dataset.viewportRule,rasterMode:root?.dataset.rasterMode,rasterPending:art?.dataset.rasterPending??null,rasterReady:art?.dataset.rasterReady??null,canvas:[canvas?.width,canvas?.height],image:{complete:image?.complete,naturalWidth:image?.naturalWidth,src:image?.currentSrc},connected:root?.isConnected,workers:typeof Worker==='function',offscreen:typeof OffscreenCanvas==='function',bitmaps:typeof createImageBitmap==='function'}})()`);
            throw Error(error.message + ': ' + JSON.stringify(diagnostics));
          }
          const mounted = await ev('(()=>{const item=window.__lazyTarget.closest(".ust-album-item"),rect=item.getBoundingClientRect(),face=window.__lazyTarget.getBoundingClientRect();delete window.__lazyTarget;return {width:rect.width,height:rect.height,faceWidth:face.width,faceHeight:face.height}})()');
          const layoutShift = Math.max(Math.abs(geometry.width - mounted.width), Math.abs(geometry.height - mounted.height));
          assert.ok(layoutShift <= 24, 'card item keeps its reserved layout while mounting: ' + JSON.stringify({ index, initialCount, before: geometry, mounted, shift: layoutShift }));
          maxResident = Math.max(maxResident, await ev('document.querySelectorAll(".ust-card-runtime").length'));
        }
        assert.ok(maxResident <= faceCount, 'deferred card mounts do not duplicate runtimes: ' + maxResident);
        await ev('document.querySelector(".ust-page").scrollTop=0');
        await send('Emulation.setDeviceMetricsOverride', { width: 900, height: 900, deviceScaleFactor: 2, mobile: false });
        await until('document.querySelectorAll(".ust-card-runtime").length === 5 && [...document.querySelectorAll(".ust-card-runtime")].every(scope=>scope.dataset.reflect === "ready" && [...scope.querySelectorAll(".card-size")].every(card=>card.dataset.viewportRule === "card-boundary" && card.dataset.rasterMode === "worker"))', 'visible album resumes all five polished faces');
      };
      for (let i = 0; i < 3; i++) {
        await send('Emulation.setDeviceMetricsOverride', { width: 900, height: 320, deviceScaleFactor: 2, mobile: false });
        await ev('document.querySelector("#ust-tab-album").click()');
        await loadAlbumCards();
        assert.equal(await ev('document.querySelectorAll(".ust-card-runtime").length'), 5, 'StrictMode did not leave duplicate cards');
        assert.deepEqual(await ev(`[...document.querySelectorAll('.card-size')].map(el=>[el.dataset.model,el.querySelector('.archive-number').textContent])`),
          [['deepseek','398.69'],['kimi','32.1'],['gpt','22.34'],['claude','12.34'],['gemini','11.11']], 'default usage sort keeps each amount on its own print');
        assert.equal(await ev('document.querySelectorAll(".ust-card-back").length'), 1, '其他模型保留待制作卡背');
        assert.deepEqual(await ev(`[...document.querySelectorAll('.character-plane>.character-art>img')].map(image=>({src:image.getAttribute('src').split('/').pop(),alt:image.alt.includes({claude:'Claude',gpt:'GPT',deepseek:'鲸鱼娘',kimi:'Kimi娘',gemini:'Gemini'}[image.closest('.card-size').dataset.model])}))`), [
          { src: 'deepseek-classic-cutout.png', alt: true }, { src: 'kimi-cutout.png', alt: true }, { src: 'gpt-dragon-cutout.png', alt: true }, { src: 'claude-apprentice-cutout.png', alt: true },
          { src: 'gemini-v2-upstream.png', alt: true },
        ], '真实入口同时挂载五种完整人物');
        const gemini = await ev(`(() => {
          const root = document.querySelector('.card-size[data-model="gemini"]');
          const image = root.querySelector('.character-art img');
          return [image.naturalWidth, image.naturalHeight, root.querySelector('.gemini-title-imprint').textContent,
            root.querySelector('.archive-number').textContent, getComputedStyle(root.querySelector('.etched-foil')).display,
            getComputedStyle(root.querySelector('.foil-band')).display, root.querySelectorAll('.gemini-ribbon').length];
        })()`);
        assert.deepEqual(gemini, [1024, 1536, 'GEMINI', '11.11', 'block', 'block', 1], 'Gemini material survives the plain-mark fallback');
        await until(`[...document.querySelectorAll('.card-size[data-model="claude"] .character-plane>.character-art>img,.card-size[data-model="claude"] .folio-clawd')].length===2&&[...document.querySelectorAll('.card-size[data-model="claude"] .character-plane>.character-art>img,.card-size[data-model="claude"] .folio-clawd')].every(image=>image.complete&&image.naturalWidth>0)`, 'Claude portrait and mascot assets load');
        const claudeImages = await ev(`[...document.querySelectorAll('.card-size[data-model="claude"] .character-plane>.character-art>img,.card-size[data-model="claude"] .folio-clawd')].map(image=>({name:image.className,src:image.getAttribute('src'),width:image.naturalWidth}))`);
        assert.ok(claudeImages.some(image=>image.name.split(' ').includes('folio-clawd')&&image.src==='/api/usage-stats/card-assets/claude-code-mascot.svg'&&image.width>0), 'Claude mascot uses its allowlisted same-origin asset');
        assert.ok(claudeImages.some(image=>image.name.split(' ').includes('character')&&image.src==='/api/usage-stats/card-assets/claude-apprentice-cutout.png'&&image.width>0), 'Claude portrait uses its allowlisted same-origin asset: ' + JSON.stringify(claudeImages));
        const pending = await ev(`(()=>{const card=document.querySelector('[aria-label="GLM 收藏卡"]'),button=card.querySelector('.ust-card-action-row button');return {ready:card.classList.contains('is-ready'),disabled:button.disabled,label:button.textContent.trim(),status:card.querySelector('.ust-card-readiness').textContent}})()`);
        assert.deepEqual(pending, { ready: false, disabled: true, label: '暂不可升级', status: '卡面待制作' }, 'threshold eligibility does not unlock an unmade card');
        await ev(`document.querySelector('[aria-label="GLM 收藏卡"] .ust-card-action-row button').click()`);
        assert.equal(await ev('fixture.cards.revision'), 0, 'unmade card click does not save a tier');
        assert.equal(await ev('Boolean(document.querySelector(".ust-flight"))'), false, 'unmade card click does not start an upgrade flight');
        await ev('document.querySelector("#ust-tab-stats").click()');
        await until('!document.querySelector(".ust-card-runtime")', 'real React album unmount');
      }
      await ev('document.querySelector("#ust-tab-album").click()');
      await until('Boolean(document.querySelector(".card-controller"))', 'album reopen');
      await ev(`document.querySelector('[aria-label="GPT 收藏卡"] .ust-card-action-row button').click()`);
      await until(`!document.querySelector('.ust-flight') && document.querySelector('.card-size[data-model="gpt"]')?.dataset.displayTier === 'R' && document.querySelector('[aria-label="GPT 收藏卡"] .ust-card-runtime')?.dataset.reflect === 'ready'`, 'React GPT N to R upgrade');
      assert.equal(await ev(`document.querySelector('[aria-label="GPT 收藏卡"] .archive-number').textContent`), '22.34', 'GPT upgrade preserves its own cumulative amount');
      assert.equal(await ev(`fixture.cards.cards.find(card=>card.key==='claude').tier`), 'N', 'GPT upgrade does not alter Claude');
      await ev(`document.querySelector('[aria-label="Kimi 收藏卡"] .ust-card-action-row button').click()`);
      await until(`!document.querySelector('.ust-flight') && document.querySelector('.card-size[data-model="kimi"]')?.dataset.displayTier === 'UR' && document.querySelector('[aria-label="Kimi 收藏卡"] .ust-card-runtime')?.dataset.reflect === 'ready'`, 'React Kimi SSR to UR upgrade');
      assert.equal(await ev(`fixture.cards.cards.find(card=>card.key==='gpt').tier`), 'R', 'Kimi upgrade does not alter GPT');
      await ev(`document.querySelector('[aria-label="查看 Kimi 历史卡面，当前 UR"]').click()`);
      await until(`document.querySelector('.ust-tierview .card-size[data-model="kimi"]')?.dataset.displayTier === 'UR'`, 'Kimi history view');
      await ev(`document.querySelector('[aria-label="查看 SSR 卡面"]').click()`);
      await until(`document.querySelector('.ust-tierview .card-size[data-model="kimi"]')?.dataset.displayTier === 'SSR' && document.querySelector('.ust-tierview .ust-card-runtime')?.dataset.reflect === 'ready'`, 'Kimi history SSR');
      assert.deepEqual(await ev(`['.archive-brand','.archive-name','.archive-number'].map(selector=>document.querySelector('.ust-tierview '+selector).textContent)`), ['Kimi', 'Kimi娘', '32.1']);
      assert.equal(await ev(`fixture.cards.cards.find(card=>card.key==='kimi').tier`), 'UR', 'viewing Kimi history leaves the earned tier intact');
      await ev('document.querySelector(".ust-tierview-close").click()');
      await until('!document.querySelector(".ust-tierview")', 'close Kimi history');
      for (const tier of ['R', 'SR', 'SSR', 'UR']) {
        await ev(`document.querySelector('[aria-label="Claude 收藏卡"] .ust-card-action-row button').click()`);
        await until(`!document.querySelector('.ust-flight') && document.querySelector('.card-size[data-model="claude"]')?.dataset.displayTier === '${tier}' && document.querySelector('[aria-label="Claude 收藏卡"] .ust-card-runtime')?.dataset.reflect === 'ready'`, 'React upgrade ' + tier);
        assert.equal(await ev('fixture.cards.cards[1].tier'), 'SR', 'Claude 升级不改变 DeepSeek 等级');
        assert.equal(await ev(`document.querySelector('[aria-label="DeepSeek 收藏卡"] .archive-number').textContent`), '398.69', 'Claude 升级不改变 DeepSeek 用量');
      }
      await ev(`document.querySelector('[aria-label="查看 Claude 历史卡面，当前 UR"]').click()`);
      await until('document.querySelector(".ust-tierview .card-size")?.dataset.displayTier === "UR" && document.querySelector(".ust-tierview .ust-card-runtime")?.dataset.reflect === "ready"', 'Claude history view');
      await ev(`document.querySelector('[aria-label="查看 R 卡面"]').click()`);
      await until('document.querySelector(".ust-tierview .card-size")?.dataset.displayTier === "R" && document.querySelector(".ust-tierview .ust-card-runtime")?.dataset.reflect === "ready"', 'Claude history R');
      assert.equal(await ev('document.querySelector(".ust-tierview .archive-brand").textContent'), 'Claude');
      assert.equal(await ev('document.querySelector(".ust-tierview .archive-name").textContent'), '大小姐');
      assert.equal(await ev('document.querySelector(".ust-tierview .character-plane>.character-art>img").getAttribute("src").split("/").pop()'), 'claude-apprentice-cutout.png');
      assert.equal(await ev('document.querySelector(".ust-tierview .archive-number").textContent'), '12.34');
      assert.equal(await ev('fixture.cards.cards[0].tier'), 'UR', '回看历史不改变当前等级');
      await ev('document.querySelector(".ust-tierview-replay").click()');
      await until('Boolean(document.querySelector(".ust-flight"))', 'Claude history replay');
      await until('document.querySelectorAll(".ust-flight .card-size").length === 2', 'Claude replay card faces mount');
      assert.deepEqual(await ev(`[...document.querySelectorAll('.ust-flight .card-size')].map(card=>[card.dataset.model,card.querySelector('.archive-brand').textContent,card.querySelector('.character-plane>.character-art>img').getAttribute('src').split('/').pop()])`), [
        ['claude', 'Claude', 'claude-apprentice-cutout.png'], ['claude', 'Claude', 'claude-apprentice-cutout.png'],
      ], '重播两面都使用 Claude 素材');
      await ev('document.querySelector(".ust-flight").click()');
      await until('!document.querySelector(".ust-flight")', 'skip Claude history replay');
      await ev('document.querySelector(".ust-tierview-close").click()');
      await until('!document.querySelector(".ust-tierview")', 'close Claude history');
      await ev('document.querySelector(".card-controller").click()');
      await until('document.querySelector(".card-size")?.dataset.presentZoom === "true"', 'React popover');
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' });
      await until('!document.querySelector(".is-popover")', 'React Escape');
      await ev('reactRoot.unmount()');
      await sleep(150);
      assert.equal(await ev('document.querySelectorAll(".ust-card-runtime").length'), 0);
      assert.deepEqual(errors, []);
      console.log('cards-browser: PASS (assembled plugin + React 18 StrictMode / viewport-lazy card faces / DeepSeek + GPT + Claude + Kimi + Gemini / repeated mount / upgrades / history + replay / popover / cleanup)');
      return;
    }
    const ready = `document.querySelector('.ust-card-runtime[data-reflect="ready"] .card-size[data-viewport-rule] .character-art[data-raster-ready="true"]')`;
    for (let i = 0; i < 200 && !errors.length && !(await ev(`Boolean(${ready})`)); i++) await sleep(40);
    assert.deepEqual(errors, [], 'mount must not throw in the plugin CSS scope');
    if (!(await ev(`Boolean(${ready})`))) {
      const page = await ev(`({url:location.href,ready:document.readyState,visibility:document.visibilityState,
        runtime:typeof mountCollectibleCard,reflect:document.querySelector('.ust-card-runtime')?.dataset.reflect,
        portrait:document.querySelector('.character-source')?.naturalWidth})`);
      throw Error('Card fixture did not load artwork and geometry: ' + JSON.stringify(page));
    }
    assert.equal(await ev('document.querySelector(".archive-number").textContent'), '398.69');
    if (!process.env.CARD_FULL_PAGE) {
      const idleRender=await ev(`(()=>{const root=document.querySelector('.card-size'),scene=root.querySelector('.scene'),img=root.querySelector('.character-source'),canvas=root.querySelector('.character-render');
        return {source:img&&getComputedStyle(img).opacity,canvas:canvas&&getComputedStyle(canvas).display,flat:scene.classList.contains('is-flat'),
          naturalWidth:img?.naturalWidth,planeZ:parseFloat(root.querySelector('.character-plane').style.getPropertyValue('--z')),
          resting:root.classList.contains('is-resting-projection'),cardTransform:getComputedStyle(root.querySelector('.card-controller')).transform,
          planes:[...scene.querySelectorAll(':scope>.plane')].map(plane=>({transform:getComputedStyle(plane).transform,zoom:getComputedStyle(plane).zoom,left:parseFloat(getComputedStyle(plane).left),top:parseFloat(getComputedStyle(plane).top),scale:Number(plane.style.getPropertyValue('--rest-scale'))}))};})()`);
      assert.equal(idleRender.source,'0','static artwork is presented from the same canvas that tilts');
      assert.equal(idleRender.canvas,'block','static and tilted card keep the same artwork canvas visible');
      assert.equal(idleRender.flat,false,'the authored tier remains a 3D composition when tilted');
      assert.ok(idleRender.naturalWidth>=900&&idleRender.planeZ>0,'source art retains native pixels and authored depth');
      assert.equal(idleRender.resting,true,'a face-on card uses its sharp 2D projection at rest');
      assert.equal(idleRender.cardTransform,'none','resting card does not keep a perspective transform');
      assert.ok(idleRender.planes.every(plane=>plane.transform==='none'&&Math.abs(Number(plane.zoom)-plane.scale)<.001),
        'resting planes use the center-anchored 2D perspective zoom');
      const reflectGroup=await ev(`(()=>{const art=document.querySelector('.character-art'),group=art?.querySelector(':scope > .character-reflect'),effects=[...art.querySelectorAll('.character-pearl,.character-gloss')],a=art?.getBoundingClientRect(),g=group?.getBoundingClientRect();return {count:group?.childElementCount||0,effects:effects.map(node=>node.parentElement===group),rectDelta:a&&g?Math.max(Math.abs(a.left-g.left),Math.abs(a.top-g.top),Math.abs(a.width-g.width),Math.abs(a.height-g.height)):Infinity}})()`);
      assert.equal(reflectGroup.count,2,'gloss and pearl stay in one positioned paint group');
      assert.deepEqual(reflectGroup.effects,[true,true],'both reflective layers share the group without leaving the artwork subtree');
      assert.ok(reflectGroup.rectDelta<.1,'reflectance group overlays the portrait at the same geometry');
      if(process.env.CARD_COMPARE_SCREENSHOTS){
        const shot=await send('Page.captureScreenshot',{format:'png'});
        fs.writeFileSync(process.env.CARD_COMPARE_SCREENSHOTS+'-rest.png',Buffer.from(shot.data,'base64'));
      }
      const rasterBacking=await ev(`(()=>{const root=document.querySelector('.card-size'),scene=root.querySelector('.scene'),canvas=root.querySelector('.character-render'),img=root.querySelector('.character-source');
        const shown=canvas.getBoundingClientRect().width*devicePixelRatio;
        const need=Math.min(img.naturalWidth,Math.floor(shown));
        const aspect=Math.abs(canvas.width/canvas.height-img.naturalWidth/img.naturalHeight);
        return {width:canvas.width,natural:img.naturalWidth,need,aspect,rasterActive:scene.classList.contains('is-raster-active'),pixels:Number(root.dataset.rasterPixels)};})()`);
      assert.equal(rasterBacking.rasterActive,true,'rest keeps the raster canvas active so no element swap happens at hover');
      assert.ok(rasterBacking.width>=rasterBacking.need,'rest canvas covers the displayed device pixels; got '+rasterBacking.width+' of '+rasterBacking.need);
      assert.ok(rasterBacking.aspect<.01,'rest canvas keeps the source artwork aspect ratio; delta '+rasterBacking.aspect);
      assert.ok(rasterBacking.width<=rasterBacking.natural,'canvas never claims more pixels than the source art');
      assert.equal(rasterBacking.pixels,rasterBacking.width,'rasterPixels records the live backing width');
      const clipProjection=await ev(`(async()=>{const root=document.querySelector('.card-size'),controller=root.querySelector('.card-controller'),portrait=root.querySelector('.character-plane>.character-art>.character');
        const frame=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        const points=text=>(text.match(/-?[\\d.]+%\\s+-?[\\d.]+%/g)||[]).map(pair=>pair.match(/-?[\\d.]+/g).map(Number));
        const settled=points(portrait.style.clipPath);controller.dispatchEvent(new Event('cardGeometryChange'));await frame();
        const again=points(portrait.style.clipPath);
        const errors=settled.flatMap((point,i)=>point.map((value,j)=>Math.abs(value-(again[i]?.[j]??NaN))));
        return {settled,error:settled.length&&settled.length===again.length&&errors.every(Number.isFinite)?Math.max(...errors):Infinity};})()`);
      assert.ok(clipProjection.settled.length>0&&clipProjection.error<.1,'artwork aperture stays put across geometry notifications; got '+clipProjection.error+'pp error');
    }
    assert.equal(await ev('getComputedStyle(document.querySelector("#outside")).position'), process.env.CARD_FULL_PAGE ? 'fixed' : 'static');
    for (const width of [320, 390, 768, 1280]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 2, mobile: false });
      await waitForNoOverflow(width);
      assert.equal(await ev('document.documentElement.scrollWidth <= innerWidth'), true, 'no horizontal overflow ' + width);
      if (process.env.CARD_FULL_PAGE) {
        assert.equal(await ev('document.querySelector(".ust-page").scrollWidth <= document.querySelector(".ust-page").clientWidth'), true, 'pane no overflow ' + width);
        if (process.env.CARD_SCREENSHOT && [390, 1280].includes(width)) {
          for (const theme of ['light', 'dark']) {
            await ev(`document.body.toggleAttribute('data-ds-dark-theme', ${theme === 'dark'})`); await sleep(100);
            const shot = await send('Page.captureScreenshot', { format: 'png' });
            fs.writeFileSync(process.env.CARD_SCREENSHOT.replace(/\.png$/, `-${theme}-${width}.png`), Buffer.from(shot.data, 'base64'));
          }
        }
      }
    }
    for (const tier of ['N', 'R', 'SR', 'SSR', 'UR']) {
      await ev(`instance.destroy();instance=mountCollectibleCard(document.querySelector('.face'),{family:'deepseek',tier:'${tier}',usage:'12.34亿'})`); await sleep(150);
      assert.equal(await ev('document.querySelector(".card-size").dataset.displayTier'), tier);
      for (let i = 0; i < 100 && !(await ev('document.querySelector(".card-size").dataset.viewportRule')); i++) await sleep(40);
      assert.deepEqual(errors, []);
      assert.equal(await ev('document.querySelector(".card-size").dataset.viewportRule'), 'card-boundary', tier);
       const clips=await ev(`(async()=>{const root=document.querySelector('.card-size'),controller=root.querySelector('.card-controller'),art=controller.querySelector('.character-plane>.character-art>.character'),scene=controller.querySelector('.scene');
         const frame=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
         const points=text=>(text.match(/-?[\\d.]+%\\s+-?[\\d.]+%/g)||[]).map(pair=>pair.match(/-?[\\d.]+/g).map(Number));
         const projection=art.style.clipPath;controller.dispatchEvent(new Event('cardGeometryChange'));await frame();const again=art.style.clipPath;
         const a=points(projection),b=points(again),delta=a.flatMap((point,i)=>point.map((value,j)=>Math.abs(value-(b[i]?.[j]??NaN))));
         return {projection:a.length,depth:b.length,flat:scene.classList.contains('is-flat'),rasterActive:scene.classList.contains('is-raster-active'),error:a.length&&a.length===b.length&&delta.every(Number.isFinite)?Math.max(...delta):Infinity};})()`);
       assert.ok(clips.projection>0&&clips.error<.1,`${tier} aperture stays fixed while the raster canvas is always active: ${JSON.stringify(clips)}`);
       assert.equal(clips.rasterActive,!clips.flat,`${tier} keeps the raster canvas active at rest when it uses 3D`);
       if (!process.env.CARD_FULL_PAGE) await verifyTierSharpness('deepseek', tier);
    }
    if (!process.env.CARD_FULL_PAGE) {
      await send('Emulation.setDeviceMetricsOverride', { width: 900, height: 900, deviceScaleFactor: 2, mobile: false });
      await ev('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
      for (const tier of ['N', 'R', 'SR', 'SSR', 'UR']) {
        await ev(`instance.destroy();instance=mountCollectibleCard(document.querySelector('.face'),{family:'claude',tier:'${tier}',usage:'12.34亿'})`);
        for (let index = 0; index < 100 && !(await ev('document.querySelector(".ust-card-runtime")?.dataset.reflect === "ready"')); index++) await sleep(40);
        assert.deepEqual(errors, [], 'Claude ' + tier);
        assert.deepEqual(await ev(`(()=>{const scope=document.querySelector('.ust-card-runtime'),card=scope.querySelector('.card-size'),image=card.querySelector('.character-plane>.character-art>img');return {
          model:card.dataset.model,tier:card.dataset.displayTier,brand:card.querySelector('.archive-brand').textContent,
          name:card.querySelector('.archive-name').textContent,serial:card.querySelector('[data-critical="serial"]').textContent,
          art:image.getAttribute('src').split('/').pop(),alt:image.alt.includes('Claude'),loaded:image.naturalWidth>0,
          mark:getComputedStyle(card).getPropertyValue('--model-mark').includes('claude-mark-pattern.svg'),
          relief:getComputedStyle(card).getPropertyValue('--model-relief').includes('claude-mark.svg'),
          label:card.querySelector('.card-controller').getAttribute('aria-label').includes('Claude 大小姐 ${tier} 收藏卡'),
          leaked:/DeepSeek|鲸鱼娘|DS · 001/.test(card.textContent)
        }})()`), { model: 'claude', tier, brand: 'Claude', name: '大小姐', serial: 'CL · 002', art: 'claude-apprentice-cutout.png',
          alt: true, loaded: true, mark: true, relief: true, label: true, leaked: false }, 'Claude 家族完整卡面 ' + tier);
        const parity = await ev(`(()=>{const card=document.querySelector('.card-size'),room=card.querySelector('.folio-room-press'),world=card.querySelector('.manuscript-world');return {
          ready:card.dataset.claudeParityReady,room:card.querySelectorAll('.folio-room-press').length,
          mask:room?getComputedStyle(room).maskImage:'',gold:getComputedStyle(world,'::before').backgroundImage,
          energy:['.energy-field','.folio-rays','.energy-motes','.energy-trail','.energy-crest'].map(selector=>card.querySelectorAll(selector).length)
        }})()`);
        assert.equal(parity.ready, 'true', 'Claude ' + tier + ' mounts its same-tier parity adapter');
        assert.equal(parity.room, ['R', 'SR', 'UR'].includes(tier) ? 1 : 0, 'Claude ' + tier + ' room press is tier-specific and never duplicated');
        if (parity.room) assert.ok(parity.mask.includes('/api/usage-stats/card-assets/claude-reading-room-mask.svg'), 'Claude ' + tier + ' room press uses its own allowlisted scene mask');
        if (tier === 'SSR') assert.ok(parity.gold.includes('repeating-conic-gradient'), 'Claude SSR connects the warm gold sunburst to its manuscript world');
        assert.deepEqual(parity.energy, tier === 'UR' ? [1, 1, 1, 1, 1] : [0, 0, 0, 0, 0], 'Claude ' + tier + ' retains its rays and adds exactly one shared UR energy group');
        if (tier === 'UR') {
          const projection = await ev('(' + readPortraitProjection.toString() + ')(' + JSON.stringify(claudeHem) + ')');
          assert.ok(projection.z > 0 && Math.abs(projection.actualZ) < .001 && Math.abs(projection.scaleZ - 1) < .001, 'Claude UR keeps authored Z metadata but rests without a 3D transform');
          assert.ok(Math.abs(projection.scaleX - projection.restScale) < .001 && Math.abs(projection.scaleY - projection.restScale) < .001,
            'Claude UR rests with the center-anchored 2D perspective scale');
          assert.equal(projection.points, projection.expected, 'Claude UR hem keeps every frame boundary point');
          assert.ok(projection.error < .25, 'Claude UR clip follows the frame hem after compensation: ' + projection.error.toFixed(3) + 'px');
        }
        for (const width of [320, 390, 768, 1280]) {
          await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 2, mobile: false });
          await waitForNoOverflow(width);
          assert.equal(await ev('document.documentElement.scrollWidth <= innerWidth'), true, 'Claude ' + tier + ' no document overflow ' + width);
          assert.equal(await ev('document.querySelector(".ust-page").scrollWidth <= document.querySelector(".ust-page").clientWidth'), true, 'Claude ' + tier + ' no pane overflow ' + width);
        }
        await verifyTierSharpness('claude', tier);
      }
      for (const tier of ['N', 'R', 'SR', 'SSR', 'UR']) {
        await send('Emulation.setDeviceMetricsOverride', { width: 900, height: 900, deviceScaleFactor: 2, mobile: false });
        await ev(`instance.destroy();instance=mountCollectibleCard(document.querySelector('.face'),{family:'gpt',tier:'${tier}',usage:'22.34亿'})`);
        for (let index = 0; index < 200 && !(await ev(`document.querySelector('.ust-card-runtime')?.dataset.reflect==='ready'&&document.querySelector('.character-art')?.dataset.rasterReady==='true'&&document.querySelector('.card-size')?.dataset.viewportRule==='card-boundary'`)); index++) {
          assert.deepEqual(errors, [], 'GPT ' + tier + ' loading');
          await sleep(40);
        }
        assert.deepEqual(errors, [], 'GPT ' + tier);
        const gpt = await ev(`(()=>{const card=document.querySelector('.card-size'),scene=card.querySelector('.scene'),image=card.querySelector('.character-source'),canvas=card.querySelector('.character-render'),plane=card.querySelector('.character-plane'),style=getComputedStyle(plane),matrix=new DOMMatrix(style.transform),present=Number(card.dataset.presentScale)||1,headroom=present>1?1.15:1.45;return {
          model:card.dataset.model,tier:card.dataset.displayTier,brand:card.querySelector('.archive-brand').textContent,name:card.querySelector('.archive-name').textContent,
          serial:card.querySelector('[data-critical="serial"]').textContent,value:card.querySelector('.archive-number').textContent,
          art:image?.getAttribute('src'),dimensions:[image?.naturalWidth,image?.naturalHeight,canvas?.width,canvas?.height],
          rasterBudget:Math.min(image?.naturalWidth||0,Math.max(64,Math.ceil((image?.offsetWidth||image?.parentElement?.offsetWidth||340)*(Number(card.dataset.baseScale)||1)*present*(Number(plane.style.getPropertyValue('--rest-scale'))||1)*devicePixelRatio*headroom/64)*64)),source:image&&getComputedStyle(image).opacity,canvas:canvas&&getComputedStyle(canvas).display,
          flat:scene.classList.contains('is-flat'),resting:card.classList.contains('is-resting-projection'),depths:[...scene.querySelectorAll(':scope>.plane')].map(node=>Number.parseFloat(node.style.getPropertyValue('--z'))),
          zoom:Number.parseFloat(style.zoom),restScale:Number(plane.style.getPropertyValue('--rest-scale')),physicalScale:matrix.m11*(Number.parseFloat(style.zoom)||1),
          reflection:getComputedStyle(card.querySelector('.character-reflect')).display,grating:getComputedStyle(card.querySelector('.laser-grating')).display,
          finish:card.dataset.gptFinish||'',hierarchy:card.dataset.gptHierarchy||'',aligned:card.dataset.alignedReady||'',wordmark:getComputedStyle(card.querySelector('.background-wordmark')).display,
          labelColor:getComputedStyle(card.querySelector('.archive-reading-label')).color,labelShadow:getComputedStyle(card.querySelector('.archive-reading-label')).textShadow,
          backdrop:getComputedStyle(card.querySelector('.archive-archiveReadout-plane>.raster-face'),'::before').content,
          forbidden:card.querySelectorAll('.gpt-obsidian-hall,.gpt-hall,.obsidian-hall,[data-gpt-decor]').length,
          energy:['.energy-field','.energy-motes','.energy-trail','.energy-crest','.gpt-scale-press'].map(selector=>card.querySelectorAll(selector).length)
        }})()`);
        assert.deepEqual({ model: gpt.model, tier: gpt.tier, brand: gpt.brand, name: gpt.name, serial: gpt.serial, value: gpt.value },
          { model: 'gpt', tier, brand: 'GPT', name: '龙娘', serial: 'GPT · 003', value: '22.34' }, 'GPT ' + tier + ' preserves its own identity and usage');
        assert.equal(gpt.art, '/api/usage-stats/card-assets/gpt-dragon-cutout.png', 'GPT ' + tier + ' loads the approved same-origin portrait');
        assert.deepEqual(gpt.dimensions.slice(0, 2), [3072, 5504], 'GPT ' + tier + ' retains source-resolution artwork');
        assert.ok(gpt.dimensions[2] > 0 && gpt.dimensions[2] <= 3072, 'GPT ' + tier + ' canvas never exceeds source width; got ' + gpt.dimensions[2]);
        assert.ok(Math.abs(gpt.dimensions[2] / gpt.dimensions[3] - 3072 / 5504) < .01, 'GPT ' + tier + ' canvas keeps source aspect ratio; got ' + gpt.dimensions.slice(2).join('x'));
        assert.equal(gpt.source, '0', 'GPT ' + tier + ' uses the ready native canvas even at rest');
        assert.equal(gpt.canvas, 'block', 'GPT ' + tier + ' canvas remains visible');
        assert.equal(gpt.resting, false, 'GPT ' + tier + ' never borrows another family resting projection');
        assert.equal(gpt.flat, tier === 'N', 'GPT only N has a flat layer stack');
        if (tier === 'N') {
          assert.ok(gpt.depths.every(depth => depth === 0), 'GPT N keeps every plane at Z0');
          assert.equal(gpt.reflection, 'none', 'GPT N removes character reflections');
          assert.equal(gpt.grating, 'none', 'GPT N removes dynamic grating');
        } else {
          assert.ok(gpt.depths.some(depth => depth > 0), 'GPT ' + tier + ' retains physical depth');
          if (tier !== 'UR') {
            assert.ok(Math.abs(gpt.zoom - gpt.restScale) < .001, 'GPT ' + tier + ' retains local raster-budget layout zoom');
            assert.ok(Math.abs(gpt.physicalScale - 1) < .001, 'GPT ' + tier + ' raster compensation does not enlarge physical geometry');
          }
        }
        assert.equal(gpt.labelColor, 'rgb(33, 27, 45)', 'GPT ' + tier + ' retains approved dark small print');
        assert.equal(gpt.labelShadow, 'none', 'GPT ' + tier + ' small print does not regain a dark shadow');
        assert.ok(['none', 'normal'].includes(gpt.backdrop), 'GPT ' + tier + ' does not regain a readout backdrop');
        assert.equal(gpt.forbidden, 0, 'GPT ' + tier + ' does not load the rejected hall or prismatic scene');
        assert.deepEqual([gpt.finish, gpt.hierarchy, gpt.aligned], tier === 'UR' ? ['aligned', 'quiet', 'true'] : ['', '', ''], 'GPT ' + tier + ' applies only its approved finish');
        assert.equal(gpt.wordmark, 'none', 'GPT ' + tier + ' keeps background Chat/GPT lettering removed');
        assert.deepEqual(gpt.energy, tier === 'UR' ? [1, 1, 1, 1, 1] : [0, 0, 0, 0, 0], 'GPT ' + tier + ' mounts exactly one UR energy group');
        const boundary = tier === 'UR' ? openBoundary : containedBoundary;
        const projection = await ev('(' + readPortraitProjection.toString() + ')(' + JSON.stringify(boundary) + ',"gpt")');
        assert.equal(projection.points, boundary.length, 'GPT ' + tier + ' retains its complete frame boundary');
        assert.ok(projection.error < .25, 'GPT ' + tier + ' aperture follows its frame without overflow: ' + projection.error.toFixed(4) + 'px');
        await verifyTierSharpness('gpt', tier);
        for (const width of [320, 390, 768, 1280]) {
          await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 2, mobile: false });
          await waitForNoOverflow(width);
        }
        if (tier !== 'N') {
          await send('Emulation.setDeviceMetricsOverride', { width: 900, height: 900, deviceScaleFactor: 2, mobile: false });
          await ev('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
          const motionProjection = await ev(`new Promise(resolve=>{
            const root=document.querySelector('.card-size'),card=root.querySelector('.card-controller'),surface=root.parentElement,rect=card.getBoundingClientRect();
            const samples=[],read=${readPortraitProjection.toString()};
            surface.dispatchEvent(new PointerEvent('pointerenter',{pointerType:'mouse'}));
            card.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,pointerType:'mouse',clientX:rect.left+rect.width*.82,clientY:rect.top+rect.height*.2}));
            function sample(){
              const geometry=read(${JSON.stringify(boundary)},'gpt');samples.push({error:geometry.error,points:geometry.points,transform:card.style.transform});
              if(samples.length<24)requestAnimationFrame(sample);
              else{surface.dispatchEvent(new PointerEvent('pointerleave',{pointerType:'mouse'}));resolve(samples);}
            }
            requestAnimationFrame(sample);
          })`);
          assert.ok(new Set(motionProjection.map(sample => sample.transform)).size > 4, 'GPT ' + tier + ' clip check observes real spring movement');
          assert.ok(motionProjection.every(sample => sample.points === boundary.length && sample.error < .25), 'GPT ' + tier + ' clip is current in the same spring frame: ' + Math.max(...motionProjection.map(sample => sample.error)).toFixed(4) + 'px');
        }
      }
      await send('Emulation.setDeviceMetricsOverride', { width: 900, height: 900, deviceScaleFactor: 2, mobile: false });
      for (const tier of ['N', 'R', 'SR', 'SSR', 'UR']) {
        await ev(`instance.destroy();instance=mountCollectibleCard(document.querySelector('.face'),{family:'kimi',tier:'${tier}',usage:'32.1亿'})`);
        await waitFor(`document.querySelector('.card-size[data-model="kimi"][data-reflect="ready"][data-viewport-rule="card-boundary"] .character-art[data-raster-ready="true"]') !== null`, 'Kimi ' + tier + ' portrait, reflectance and aperture', 200);
        const kimi = await ev(`(async()=>{
          const card=document.querySelector('.card-size'),portrait=card.querySelector('.character-plane'),image=portrait.querySelector('.character-art>img');
          const world=card.querySelector('.background-plane>.world-clip>.plain-world'),back=world.closest('.plane'),frame=card.querySelector('.frame-plane'),scene=card.querySelector('.scene'),wordmark=world.querySelector(':scope>.background-wordmark');
          const nickname=card.querySelector('.archive-name'),fonts=await document.fonts.load('600 20px KimiArchiveSong',nickname.textContent);
          const score=getComputedStyle(world,'::before'),moon=getComputedStyle(world,'::after'),stamp=getComputedStyle(card.querySelector('.distant-plane'),'::before');
          const depth=plane=>parseFloat(plane.style.getPropertyValue('--z'));
          return {
            identity:[card.dataset.displayTier,card.querySelector('.archive-brand').textContent,nickname.textContent,card.querySelector('[data-critical="serial"]').textContent,card.querySelector('.archive-number').textContent],
            art:[image.getAttribute('src'),image.naturalWidth,image.naturalHeight,image.alt.includes('Kimi娘')],
            font:fonts.some(font=>font.status==='loaded')&&getComputedStyle(nickname).fontFamily.startsWith('KimiArchiveSong'),
            wordmark:[card.querySelectorAll('.background-wordmark').length,wordmark.textContent,getComputedStyle(wordmark).zIndex,getComputedStyle(wordmark).mixBlendMode],
            behind:Boolean(back.compareDocumentPosition(portrait)&Node.DOCUMENT_POSITION_FOLLOWING)&&!portrait.contains(wordmark),
            depths:[depth(back),depth(portrait),depth(frame)],flat:scene.classList.contains('is-flat'),restProjection:card.classList.contains('is-resting-projection'),
            planeProjection:[portrait,frame].map(plane=>({transform:getComputedStyle(plane).transform,zoom:parseFloat(getComputedStyle(plane).zoom)||1,scale:Number(plane.style.getPropertyValue('--rest-scale'))||1})),
            paintOrder:[...scene.children].indexOf(portrait)-[...scene.children].indexOf(frame),
            raster:getComputedStyle(portrait.querySelector('.character-render')).display,
            mark:getComputedStyle(card).getPropertyValue('--model-mark'),stamp:stamp.maskImage,moon:moon.maskImage,
            score:[score.maskImage,score.maskSize,score.maskRepeat],
            energy:['.energy-field','.energy-motes','.energy-trail','.energy-crest'].map(selector=>card.querySelectorAll(selector).length)
          };
        })()`);
        assert.deepEqual(kimi.identity, [tier, 'Kimi', 'Kimi娘', 'KM · 004', '32.1'], 'Kimi tier and cumulative usage');
        assert.deepEqual(kimi.art, ['/api/usage-stats/card-assets/kimi-cutout.png', 1152, 2048, true], 'Kimi ' + tier + ' uses the full-resolution cutout');
        assert.equal(kimi.font, true, 'Kimi ' + tier + ' loads its nickname font');
        assert.deepEqual(kimi.wordmark, [1, 'KIMI', 'auto', 'normal'], 'Kimi ' + tier + ' keeps a single background wordmark without foreground blending');
        assert.equal(kimi.behind, true, 'Kimi ' + tier + ' prints the wordmark before the portrait');
        assert.equal(kimi.flat, tier === 'N');
        assert.equal(kimi.restProjection, true, 'Kimi ' + tier + ' uses the production face-on projection');
        assert.ok(kimi.planeProjection.every(plane=>plane.transform==='none'&&Math.abs(plane.zoom-plane.scale)<.001), 'Kimi ' + tier + ' preserves per-plane size compensation at rest');
        const [backgroundZ, portraitZ, frameZ] = kimi.depths;
        if (tier === 'N') assert.deepEqual(kimi.depths, [0, 0, 0], 'Kimi N keeps flat paint order');
        else {
          assert.ok(backgroundZ < portraitZ, 'Kimi ' + tier + ' keeps the wordmark behind the portrait in 3D');
          assert.ok(tier === 'UR' ? portraitZ > frameZ : portraitZ < frameZ, 'Kimi ' + tier + ' only raises the UR portrait above the frame in 3D');
        }
        assert.ok(tier === 'UR' ? kimi.paintOrder > 0 : kimi.paintOrder < 0, 'Kimi ' + tier + ' only paints the UR portrait over the frame at rest');
        assert.equal(kimi.raster, tier === 'N' ? 'none' : 'block', 'Kimi ' + tier + ' uses the production raster policy');
        assert.ok(kimi.mark.includes('/api/usage-stats/card-assets/kimi-mark-pattern.svg'));
        assert.ok(kimi.stamp.includes('/api/usage-stats/card-assets/kimi-mark.svg'));
        assert.ok(kimi.moon.includes('/api/usage-stats/card-assets/kimi-lunar-engraving.svg'));
        assert.deepEqual(kimi.energy, tier === 'UR' ? [1, 1, 1, 1] : [0, 0, 0, 0], 'Kimi ' + tier + ' energy group is UR only');
        await verifyTierSharpness('kimi', tier);
        if (tier === 'SSR') {
          assert.deepEqual(kimi.score, [`url("http://127.0.0.1:${server.address().port}/api/usage-stats/card-assets/kimi-ssr-lunar-scorefield.svg")`, '100% 100%', 'no-repeat'], 'Kimi SSR shows one untiled lunar score');
          await ev(`Promise.all(['kimi-mark.svg','kimi-mark-pattern.svg','kimi-lunar-engraving.svg','kimi-ssr-lunar-scorefield.svg'].map(async name=>{
            const image=new Image();image.src='/api/usage-stats/card-assets/'+name;await image.decode();
          }))`);
          await verifyFocusedMotion();
        } else assert.ok(!kimi.score[0].includes('kimi-ssr-lunar-scorefield.svg'), 'Kimi SSR score is absent from ' + tier);
      }
      for (const tier of ['N', 'R', 'SR', 'SSR', 'UR']) {
        await ev(`instance.destroy();
          instance = mountCollectibleCard(document.querySelector('.face'), {
            family: 'gemini', tier: '${tier}', usage: '11.11亿'
          })`);
        await verifyTierSharpness('gemini', tier);
        const gemini = await ev(`(() => {
          const card = document.querySelector('.card-size[data-model="gemini"]');
          const portrait = card.querySelector('.character-plane');
          const frame = card.querySelector('.frame-plane');
          const image = portrait.querySelector('.character-art > img');
          const depth = plane => parseFloat(plane.style.getPropertyValue('--z'));
          const isVisible = selector => getComputedStyle(card.querySelector(selector)).display !== 'none';
          return {
            art: [image.getAttribute('src'), image.naturalWidth, image.naturalHeight],
            ink: card.querySelector('.gemini-title-imprint').textContent,
            foil: isVisible('.etched-foil'),
            gloss: isVisible('.character-gloss'),
            ribbon: !!card.querySelector('.gemini-ribbon'),
            flat: card.querySelector('.scene').classList.contains('is-flat'),
            z: [depth(portrait), depth(frame)],
            overFrame: Boolean(frame.compareDocumentPosition(portrait) & Node.DOCUMENT_POSITION_FOLLOWING)
          };
        })()`);
        assert.deepEqual(gemini.art, ['/api/usage-stats/card-assets/gemini-v2-upstream.png', 1024, 1536]);
        assert.equal(gemini.ink, 'GEMINI');
        assert.equal(gemini.foil, true, 'plain branding must not hide the coin engraving');
        assert.equal(gemini.gloss, tier !== 'N', 'only the matte tier suppresses portrait light');
        assert.equal(gemini.ribbon, tier === 'UR');
        assert.equal(gemini.flat, tier === 'N');
        assert.equal(gemini.overFrame, tier === 'UR', 'only UR paints over the frame at rest');
        const [portraitZ, frameZ] = gemini.z;
        if (tier === 'N') assert.deepEqual(gemini.z, [0, 0]);
        else assert.ok(portraitZ > 0 && (tier === 'UR' ? portraitZ > frameZ : portraitZ < frameZ));
        if (process.env.CARD_SCREENSHOT) {
          const shot = await send('Page.captureScreenshot', { format: 'png' });
          const filename = process.env.CARD_SCREENSHOT.replace(/\.png$/, '-gemini-' + tier + '.png');
          fs.writeFileSync(filename, Buffer.from(shot.data, 'base64'));
        }
      }
      if(process.env.CARD_TEST_TRACE) await ev(`window.__cardErrors=[];addEventListener('error',e=>__cardErrors.push('error: '+(e.message||e.target?.src||e.type)),true);addEventListener('unhandledrejection',e=>__cardErrors.push('rejection: '+(e.reason?.stack||e.reason)))`);
      await ev(`instance.destroy();window.multiHosts=Array.from({length:3},()=>{const host=document.createElement('div');host.className='face';document.querySelector('.ust-page').appendChild(host);return host});
        window.claudeFirst=mountCollectibleCard(document.querySelector('.face'),{family:'claude',tier:'UR',usage:'11万'});
        window.deepseekSecond=mountCollectibleCard(multiHosts[0],{family:'deepseek',tier:'SR',usage:'22万'});
        window.claudeThird=mountCollectibleCard(multiHosts[1],{family:'claude',tier:'R',usage:'33万'});
        window.gptFourth=mountCollectibleCard(multiHosts[2],{family:'gpt',tier:'UR',usage:'55万'});`);
      for (let index = 0; index < 100 && !(await ev('[...document.querySelectorAll(".ust-card-runtime")].every(scope=>scope.dataset.reflect==="ready")')); index++) await sleep(40);
      if(process.env.CARD_TEST_TRACE){
        console.log('pre-assert probe:', JSON.stringify(await ev(`({errors:window.__cardErrors,cards:[...document.querySelectorAll('.card-size')].map(card=>{const img=card.querySelector('.character-plane>.character-art>img');const scope=card.closest('.ust-card-runtime');return {model:card.dataset.model,tier:card.dataset.displayTier,complete:img?.complete,natural:img?.naturalWidth,loading:img?.loading,src:img?.currentSrc?.split('/').pop(),reflect:scope?.dataset.reflect??null,rasterPixels:scope?.querySelector('[data-raster-pixels]')?.dataset.rasterPixels??card.dataset.rasterPixels??null}})})`)));
      }
      assert.equal(await ev('new Promise(resolve=>{const start=performance.now();const check=()=>{const ok=[...document.querySelectorAll(".ust-card-runtime")].every(scope=>scope.dataset.reflect==="ready");if(ok||performance.now()-start>5000)resolve(ok);else setTimeout(check,50);};check();})'), true, 'every mounted instance finishes its reflectance masks: ' + JSON.stringify(await ev('[...document.querySelectorAll(".ust-card-runtime")].map(scope=>scope.dataset.reflect||null)')));
      assert.deepEqual(await ev(`(()=>{const cards=[...document.querySelectorAll('.card-size')];return cards.map(card=>({model:card.dataset.model,
        art:card.querySelector('.character-plane>.character-art>img').getAttribute('src').split('/').pop(),
        brand:card.querySelector('.archive-brand').textContent,value:card.querySelector('.archive-number').textContent,
        mark:getComputedStyle(card).getPropertyValue('--model-mark').includes({claude:'claude-mark-pattern.svg',deepseek:'deepseek-fish-logo-pattern.svg',gpt:'gpt-openai-mark-pattern.svg'}[card.dataset.model])
      }))})()`), [
        { model: 'claude', art: 'claude-apprentice-cutout.png', brand: 'Claude', value: '11', mark: true },
        { model: 'deepseek', art: 'deepseek-classic-cutout.png', brand: 'DeepSeek', value: '22', mark: true },
        { model: 'claude', art: 'claude-apprentice-cutout.png', brand: 'Claude', value: '33', mark: true },
        { model: 'gpt', art: 'gpt-dragon-cutout.png', brand: 'GPT', value: '55', mark: true },
      ], '首张 Claude 不会把人物、品牌、材质或用量泄露到其他实例');
      if(process.env.CARD_TEST_TRACE){
        console.log('error probe:', JSON.stringify(await ev(`({errors:window.__cardErrors,images:[...document.querySelectorAll('.card-size')].map(card=>{const img=card.querySelector('.character-plane>.character-art>img');return {model:card.dataset.model,tier:card.dataset.displayTier,complete:img?.complete,natural:img?.naturalWidth,loading:img?.loading,src:img?.currentSrc?.split('/').pop()}})})`)));
        console.log('mask probe:', JSON.stringify(await ev(`[...document.querySelectorAll('.card-size')].map(card=>({model:card.dataset.model,tier:card.closest('.ust-card-runtime')?.dataset.tier||card.dataset.tier,reflect:card.closest('.ust-card-runtime')?.dataset.reflect,mask:getComputedStyle(card).getPropertyValue('--map-gloss').slice(0,120)}))`)));
      }
      assert.equal(await ev(`(()=>{const masks=[...document.querySelectorAll('.card-size')].map(card=>getComputedStyle(card).getPropertyValue('--map-gloss'));return masks.every(mask=>mask.includes('blob:'))&&new Set(masks).size===4})()`), true, '不同挂载实例绑定独立反光遮罩');
      await ev(`claudeFirst.destroy();deepseekSecond.update({family:'deepseek',tier:'SR',usage:'44万'});gptFourth.update({family:'gpt',tier:'UR',usage:'66万'})`);
      assert.equal(await ev(`document.querySelector('.archive-number').textContent`), '44', '卸载其他模型不影响存活实例更新');
      assert.equal(await ev(`document.querySelector('.card-size[data-model="gpt"] .archive-number').textContent`), '66', '卸载 Claude 后 GPT 仍可独立更新');
      assert.deepEqual(await ev(`Promise.all([...document.querySelectorAll('.card-size')].map(async card=>{const mask=getComputedStyle(card).getPropertyValue('--map-gloss'),url=mask.match(/blob:[^"')]+/)[0];return (await fetch(url)).ok}))`), [true, true, true], '卸载首张不释放同家族或其他家族存活实例的遮罩');
      await ev(`gptFourth.destroy();deepseekSecond.update({family:'deepseek',tier:'SR',usage:'77万'})`);
      assert.equal(await ev(`document.querySelector('.archive-number').textContent`), '77', '卸载 GPT 后 DeepSeek 保留自己的运行态');
      await ev(`deepseekSecond.destroy();claudeThird.destroy();multiHosts.forEach(host=>host.remove());window.instance=mountCollectibleCard(document.querySelector('.face'),{family:'claude',tier:'UR',usage:'12.34亿'})`);
      await sleep(150);
    }
    if (!process.env.CARD_FULL_PAGE) {
      await send('Emulation.setDeviceMetricsOverride', { width: 900, height: 900, deviceScaleFactor: 2, mobile: false });
      await sleep(180);
      await ev(`window.__cardDiagnostics=(()=>{
        const root=document.querySelector('.card-size'),card=root.querySelector('.card-controller'),canvas=root.querySelector('canvas.character-render');
        const image=root.querySelector('.character-plane>.character-art>img'),scene=root.querySelector('.scene');
        const state={active:false,raf:[],clips:[],lights:[],modes:[],sizeWrites:0,scrolls:0};
        const observer=new MutationObserver(records=>{
          if(!state.active)return;
          if(records.some(record=>record.attributeName==='style'))state.clips.push(performance.now());
          state.sizeWrites+=records.filter(record=>record.attributeName!=='style').length;
        });
        observer.observe(canvas,{attributes:true,attributeFilter:['style','width','height']});
        const read=()=>{const r=card.getBoundingClientRect(),pane=document.querySelector('.ust-page'),p=pane.getBoundingClientRect();return {left:r.left,top:r.top,width:r.width,height:r.height,
          paneCenterX:p.left+p.width/2,paneCenterY:p.top+p.height/2,
          canvasWidth:canvas.width,canvasHeight:canvas.height,naturalWidth:image.naturalWidth,canvasShown:canvas.getBoundingClientRect().width*devicePixelRatio,
          artWidth:parseFloat(getComputedStyle(root).getPropertyValue('--art-width')),dpr:devicePixelRatio,
          baseScale:Number(root.dataset.baseScale||1),presentScale:Number(root.dataset.presentScale||1),
          presentZoom:root.dataset.presentZoom==='true',sourceOpacity:getComputedStyle(image).opacity,
          canvasDisplay:getComputedStyle(canvas).display,rasterActive:scene.classList.contains('is-raster-active'),flat:scene.classList.contains('is-flat'),
          portraitZ:parseFloat(root.querySelector('.character-plane').style.getPropertyValue('--z')),
          resting:root.classList.contains('is-resting-projection'),cardTransform:getComputedStyle(card).transform,
          presenterScale:Math.hypot(...(()=>{const m=new DOMMatrix(getComputedStyle(root.querySelector('.card-presenter')).transform);return [m.m11,m.m12];})()),
          pageScrollTop:pane.scrollTop,pageScrollHeight:pane.scrollHeight,pageClientHeight:pane.clientHeight,scrolls:state.scrolls,
          clip:card.querySelector('.character-plane .character').style.clipPath};};
        let frameId;
        const frame=now=>{if(!state.active)return;state.raf.push(now);
          state.lights.push([Number(root.style.getPropertyValue('--distance')),parseFloat(root.style.getPropertyValue('--edge'))]);
          state.modes.push(read());
          frameId=requestAnimationFrame(frame);};
        document.querySelector('.ust-page').addEventListener('scroll',()=>state.scrolls++);
        return {read,start(){state.active=true;state.raf=[];state.clips=[];state.lights=[];state.modes=[];state.sizeWrites=0;state.scrolls=0;frameId=requestAnimationFrame(frame);},
          stop(){state.active=false;cancelAnimationFrame(frameId);return {raf:state.raf,clips:state.clips,lights:state.lights,modes:state.modes,sizeWrites:state.sizeWrites};},
          sample(ms,until){return new Promise(resolve=>{const frames=[],start=performance.now();let extra=-1;const tick=now=>{
            const s=read();frames.push({at:now,left:s.left,top:s.top,width:s.width,height:s.height,settled:s.presentZoom,presenterScale:s.presenterScale,canvasWidth:s.canvasWidth,canvasHeight:s.canvasHeight,baseScale:s.baseScale,presentScale:s.presentScale,
              sourceOpacity:s.sourceOpacity,canvasDisplay:s.canvasDisplay,rasterActive:s.rasterActive,flat:s.flat,portraitZ:s.portraitZ,
              zoom:Number(getComputedStyle(root.querySelector('.card-scale')).zoom),clip:s.clip,turnPlay:root.querySelector('.card-rotation')?.getAnimations?.()[0]?.playState||null});
            if(extra<0&&until&&until(frames))extra=2;
            if(extra===0||now-start>=ms)resolve(frames);else{if(extra>0)extra--;requestAnimationFrame(tick);}};requestAnimationFrame(tick);})}};
      })()`);
      const beforeHover = await ev('window.__cardDiagnostics.read()');
      if(!process.env.CARD_FULL_PAGE){
        assert.equal(beforeHover.sourceOpacity,'0','idle artwork is the same canvas the pointer will tilt');
        assert.equal(beforeHover.canvasDisplay,'block','idle card presents the motion canvas, not the raw image');
        assert.equal(beforeHover.flat,false,'idle artwork keeps the same 3D plane stack');
        assert.ok(beforeHover.portraitZ>0,'idle character remains at its designed 3D depth');
        assert.equal(beforeHover.resting,true,'idle card uses the crisp face-on projection before hover');
      }
      await ev('window.__cardDiagnostics.start()');
      const hoverTarget = await ev(`(()=>{const r=document.querySelector('.card-controller').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`);
      for (let index = 0; index < 14; index++) {
        const t = index / 13;
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: hoverTarget.x + (t - .5) * beforeHover.width * .64,
          y: hoverTarget.y + Math.sin(t * Math.PI * 2) * beforeHover.height * .12 });
        await sleep(20);
      }
      if(process.env.CARD_COMPARE_SCREENSHOTS){
        await sleep(180);
        const shot=await send('Page.captureScreenshot',{format:'png'});
        fs.writeFileSync(process.env.CARD_COMPARE_SCREENSHOTS+'-motion.png',Buffer.from(shot.data,'base64'));
      }
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 10, y: 10 });
      await sleep(1450);
      // 回正由弹簧驱动，机器负载高时 1450ms 可能不够；等真正落定（超时即报错）再收集数据。
      try {
        await waitFor('window.__cardDiagnostics.read().resting', 'hover return settles to the 2D projection', 300);
      } catch (error) {
        const state = await ev(`new Promise(resolve=>{const card=document.querySelector('.card-controller'),root=card.closest('.card-size'),frames=[];const tick=()=>{const r=window.__cardDiagnostics.read();frames.push(r.cardTransform);if(frames.length<6)requestAnimationFrame(tick);else resolve({resting:r.resting,flat:r.flat,rasterActive:r.rasterActive,presentZoom:r.presentZoom,hover:card.matches(':hover'),tilt:!!card.vanillaTilt,classes:root.className,distinctTransforms:new Set(frames).size,lastTransform:frames[frames.length-1]});};requestAnimationFrame(tick);})`);
        throw new Error(error.message + ' ' + JSON.stringify(state));
      }
      const hoverTrace = await ev('window.__cardDiagnostics.stop()');
      const motionStats = trace => ({rafP50:percentile(intervals(trace.raf),.5),rafP95:percentile(intervals(trace.raf),.95),
        clipP50:percentile(intervals(trace.clips),.5),clipP95:percentile(intervals(trace.clips),.95),clipCount:trace.clips.length,sizeWrites:trace.sizeWrites});
      const hoverMotion = motionStats(hoverTrace);
      const tiltRasterShown=hoverTrace.modes.some(mode=>mode.rasterActive&&mode.sourceOpacity==='0'&&mode.canvasDisplay==='block'&&!mode.flat);
      const tilt3DShown=hoverTrace.modes.some(mode=>!mode.resting&&mode.cardTransform!=='none');
      const nearRestJumps = hoverTrace.lights.slice(1).map(([distance,angle],i)=>{
        const [lastDistance,lastAngle]=hoverTrace.lights[i];
        return Math.max(distance,lastDistance)<.015 ? Math.abs((angle-lastAngle+540)%360-180) : 0;
      });
      const rimJump = Math.max(0,...nearRestJumps);
      const afterHover = await ev('window.__cardDiagnostics.read()');
      const returnedProjection = await ev('(' + readPortraitProjection.toString() + ')(' + JSON.stringify(claudeHem) + ')');
      if(process.env.CARD_TEST_TRACE){
        await ev(`document.querySelector('.card-size[data-model="claude"] .card-controller').dispatchEvent(new Event('cardGeometryChange'));new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))`);
        const reread = await ev('(' + readPortraitProjection.toString() + ')(' + JSON.stringify(claudeHem) + ')');
        console.log('return probe:', JSON.stringify({ before: returnedProjection, afterInvalidate: reread, resting: afterHover.resting }));
      }
      assert.equal(returnedProjection.points, returnedProjection.expected, 'return retains the full Claude UR hem boundary');
      assert.ok(returnedProjection.error < .25, 'return keeps the compensated portrait on the frame aperture: ' + returnedProjection.error.toFixed(3) + 'px');
      assert.equal(tiltRasterShown,true,'tilted card keeps the artwork canvas that was already shown at rest');
      assert.equal(tilt3DShown,true,'hover restores the authored 3D projection');
      assert.equal(afterHover.sourceOpacity,'0','settled grid card keeps the same canvas after the pointer leaves');
      assert.equal(afterHover.canvasDisplay,'block','settled grid card never swaps back to the source image');
      assert.equal(afterHover.flat,false,'the authored 3D scene remains intact for the next hover');
      assert.equal(afterHover.resting,true,'after tilt settles, the card returns to the crisp 2D projection');
      assert.equal(afterHover.cardTransform,'none','settled grid card removes the 3D compositor transform');
      assert.equal(afterHover.canvasWidth,beforeHover.canvasWidth,'pointer motion never re-allocates the canvas backing');
      const hoverGeometryError = Math.max(Math.abs(afterHover.left - beforeHover.left), Math.abs(afterHover.top - beforeHover.top),
        Math.abs(afterHover.width - beforeHover.width), Math.abs(afterHover.height - beforeHover.height));
      console.log('cards-browser hover:', JSON.stringify({ hoverMotion, hoverGeometryError, rimJump,
        beforeHover: { baseScale: beforeHover.baseScale, canvasWidth: beforeHover.canvasWidth }, afterHover: { canvasWidth: afterHover.canvasWidth } }));

      const beforeOpen = await ev('window.__cardDiagnostics.read()');
      // Opening while focus is elsewhere must not cancel the scheduled return
      // from a pointer pose. Real clicks can focus the card during takeout.
      await ev(`document.querySelector('#outside').focus()`);
      const point={x:beforeOpen.left+beforeOpen.width*.65,y:beforeOpen.top+beforeOpen.height*.4};
      await send('Input.dispatchMouseEvent',{type:'mouseMoved',...point});
      await sleep(200);
      await ev('window.__cardDiagnostics.start()');
      // Long enough to include the presentZoom landing frame even if rAF is throttled.
      const openingFrames = ev('window.__cardDiagnostics.sample(5000)');
      await ev('document.querySelector(".card-controller").click()');
      await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:10,y:10});
      await waitFor('document.querySelector(".card-size")?.dataset.presentZoom === "true"', 'popover zoom settlement', 100);
      await sleep(400);
      // 低帧率下 400ms 不足以让首次回正完成：先等正面朝前且连续两帧 transform 不变，再取开卡几何。
      await waitFor(`new Promise(resolve=>{const t=()=>getComputedStyle(document.querySelector('.card-controller')).transform;const a=t();requestAnimationFrame(()=>requestAnimationFrame(()=>{const b=t();const m=new DOMMatrix(b);resolve(a===b&&Math.abs(m.m13)<1e-3&&Math.abs(m.m23)<1e-3);}));})`, 'popover tilt settles face-on before geometry read', 300);
      const afterOpen = await ev('window.__cardDiagnostics.read()');
      const canvasFrames = await openingFrames;
      // 首次翻开会先保持倾斜再回正（rest(...,1000)）。等采样窗口结束、弹簧停稳后再测投影，
      // 也避免在采样期间执行重计算而挤占帧。
      // 采样窗口结束不代表弹簧已停稳（高负载下首次回正可能超过 2s）：等正面朝前且连续两帧 transform 不变。
      await waitFor(`new Promise(resolve=>{const t=()=>getComputedStyle(document.querySelector('.card-controller')).transform;const a=t();requestAnimationFrame(()=>requestAnimationFrame(()=>{const b=t();const m=new DOMMatrix(b);resolve(a===b&&Math.abs(m.m13)<1e-3&&Math.abs(m.m23)<1e-3);}));})`, 'popover tilt settles face-on before projection check', 300);
      const openProjection = await ev('(' + readPortraitProjection.toString() + ')(' + JSON.stringify(claudeHem) + ')');
      assert.equal(openProjection.points, openProjection.expected, 'popover retains the full Claude UR hem boundary');
      assert.ok(openProjection.error < .25, 'popover keeps the compensated portrait on the frame aperture: ' + openProjection.error.toFixed(3) + 'px ' + JSON.stringify(await ev(`getComputedStyle(document.querySelector('.card-controller')).transform`)));
      const flipTrace=await ev('window.__cardDiagnostics.stop()');
      const flipMotion = motionStats(flipTrace);
      const flipRasterShown=flipTrace.modes.some(mode=>mode.rasterActive&&mode.sourceOpacity==='0'&&mode.canvasDisplay==='block'&&!mode.flat);
      assert.equal(flipRasterShown,true,'animated flip uses the motion canvas without flattening scene depth');
      assert.equal(afterOpen.sourceOpacity,'0','settled enlarged card keeps the same artwork canvas');
      assert.equal(afterOpen.canvasDisplay,'block','settled enlarged card presents the canvas, not the source image');
      assert.equal(afterOpen.flat,false,'expanded idle artwork retains 3D plane stacking');
      assert.equal(afterOpen.resting,false,'expanded settled card keeps the same 3D projection');
      const expectedPixels = Math.min(afterOpen.naturalWidth, Math.floor(afterOpen.canvasShown));
      const stableScaleFrames = canvasFrames.filter(frame => Math.abs(frame.baseScale - afterOpen.baseScale) < .001 && Math.abs(frame.presentScale - afterOpen.presentScale) < .001);
      const layoutZooms = [...new Set(stableScaleFrames.map(frame=>frame.zoom))];
      const rectDelta=(a,b)=>Math.max(...['left','top','width','height'].map(key=>Math.abs(a[key]-b[key])));
      const landing=canvasFrames.findIndex((frame,i)=>i>0 && frame.settled && !canvasFrames[i-1].settled);
      if(process.env.CARD_TEST_TRACE) console.log('landing trace:', landing, JSON.stringify(canvasFrames.slice(Math.max(0,landing-3),landing+3)));
      if(process.env.CARD_TEST_TRACE && landing>0) console.log('landing rect delta:', JSON.stringify(['left','top','width','height'].map(k=>[k,Math.round((canvasFrames[landing][k]-canvasFrames[landing-1][k])*100)/100])), 'gap ms:', Math.round(canvasFrames[landing].at-canvasFrames[landing-1].at));
      assert.ok(landing>0,'first flip reaches the settled popover');
      {
        const a=canvasFrames[landing-1],b=canvasFrames[landing],gap=b.at-a.at;
        const centerDelta=Math.max(Math.abs((a.left+a.width/2)-(b.left+b.width/2)),Math.abs((a.top+a.height/2)-(b.top+b.height/2)));
        const scaleDelta=Math.abs(a.presenterScale-b.presenterScale)*beforeOpen.width;
        if(gap>50)console.log('landing check skipped: frames not adjacent, gap ms:',Math.round(gap));
        else assert.ok(centerDelta<=1&&scaleDelta<=1,'first flip lands without an end-of-animation geometry swap: center '+centerDelta.toFixed(2)+'px, scale '+scaleDelta.toFixed(2)+'px');
      }
      if(process.env.CARD_TEST_TRACE)console.log('flight clips:',JSON.stringify(canvasFrames.filter(f=>!f.settled).map(f=>({at:Math.round(f.at),zoom:f.zoom,ps:Math.round(f.presenterScale*1000)/1000,turn:f.turnPlay,clip:(f.clip||'').slice(0,90)}))));
      const repeatedPaints = stableScaleFrames.slice(1).filter((frame, index) => frame.canvasWidth !== stableScaleFrames[index].canvasWidth || frame.canvasHeight !== stableScaleFrames[index].canvasHeight);
      const expectedGeometry = {
        width: beforeOpen.width * afterOpen.presentScale, height: beforeOpen.height * afterOpen.presentScale,
        left: afterOpen.paneCenterX - beforeOpen.width * afterOpen.presentScale / 2,
        top: afterOpen.paneCenterY - beforeOpen.height * afterOpen.presentScale / 2,
      };
      const openGeometryError = Math.max(Math.abs(afterOpen.left - expectedGeometry.left), Math.abs(afterOpen.top - expectedGeometry.top),
        Math.abs(afterOpen.width - expectedGeometry.width), Math.abs(afterOpen.height - expectedGeometry.height));
      console.log('cards-browser open raster/geometry:', JSON.stringify({ expectedPixels, actualPixels: afterOpen.canvasWidth,
        before: { left: beforeOpen.left, top: beforeOpen.top, width: beforeOpen.width, height: beforeOpen.height },
        after: { left: afterOpen.left, top: afterOpen.top, width: afterOpen.width, height: afterOpen.height },
        paneCenter: { x: afterOpen.paneCenterX, y: afterOpen.paneCenterY }, expectedGeometry,
        openGeometryError, layoutZooms, flipMotion, repeatedPaints: repeatedPaints.length, stableScaleFrames: stableScaleFrames.length }));
      const focus = process.env.CARD_TEST_FOCUS || 'all';
      if (focus === 'all' || focus === 'raster') {
        assert.ok(afterOpen.canvasWidth >= expectedPixels && afterOpen.canvasWidth < expectedPixels * 2,
          `popover artwork backing width ${afterOpen.canvasWidth} is outside its display budget ${expectedPixels} (base=${afterOpen.baseScale}, present=${afterOpen.presentScale}, dpr=${afterOpen.dpr})`);
        assert.ok(afterOpen.canvasWidth <= afterOpen.naturalWidth,'do not allocate more pixels than the source art');
        assert.equal(hoverMotion.sizeWrites,0,'tilt and return never clear the backing store');
        assert.ok(flipMotion.sizeWrites<=2,'at most one new backing store (width + height) during takeoff, flip and settlement');
        assert.equal(repeatedPaints.length, 0, 'canvas backing dimensions stay stable while baseScale and presentScale are stable');
      }
      if (focus === 'all' || focus === 'geometry') {
        assert.ok(stableScaleFrames.length>1 && layoutZooms.every(z=>Math.abs(z-afterOpen.baseScale*afterOpen.presentScale)<.001),
          'the moving print and the settled print must have the same layout resolution: '+layoutZooms.join(' -> '));
        assert.ok(hoverGeometryError <= 1, `hover reset returned with a ${hoverGeometryError.toFixed(2)} CSS px geometry drift`);
        assert.ok(openGeometryError <= 1, `popover transform→zoom geometry jumped ${openGeometryError.toFixed(2)} CSS px`);
      }

      await send('Emulation.setDeviceMetricsOverride', { width: 850, height: 900, deviceScaleFactor: 2, mobile: false });
      const centered=`(()=>{const r=window.__cardDiagnostics.read();return r.presentZoom&&Math.abs(r.left+r.width/2-r.paneCenterX)<=1&&Math.abs(r.top+r.height/2-r.paneCenterY)<=1;})()`;
      await waitFor(centered, 'popover recenter at 850px');
      await send('Emulation.setDeviceMetricsOverride', { width: 900, height: 900, deviceScaleFactor: 2, mobile: false });
      await waitFor(centered, 'popover recenter at 900px');
      // Observe the visible print, not its grid placeholder. A small scroll
      // while open may translate the card, but must never replay its takeoff.
      await ev(`window.__scrollFrames=window.__cardDiagnostics.sample(1650);document.querySelector('.ust-page').scrollTop=32`);
      await sleep(40);
      console.log('cards-browser scroll diagnostic:',await ev('window.__cardDiagnostics.read()'));
      await waitFor('document.querySelector(".ust-page").scrollTop>0 && window.__cardDiagnostics.read().scrolls>0','synthetic pane scroll delivered');
      await ev('window.dispatchEvent(new Event("scroll"))');
      await waitFor(centered, 'scroll re-centers the open card');
      const scrollStats=await ev('window.__scrollFrames.then(frames=>({minWidth:Math.min(...frames.map(frame=>frame.width)),minScale:Math.min(...frames.map(frame=>frame.presenterScale)),scaleFrames:frames.filter(frame=>frame.presenterScale<.995).length}))');
      const minScrollWidth=scrollStats.minWidth,minPresenterScale=scrollStats.minScale;
      await ev(`document.querySelector('.ust-page').scrollTop=0`);
      await waitFor(centered, 'restore original scroll position');
      // Change the slot itself while the return is underway. Measure the two
      // adjacent displayed rectangles across removal of the popover layout.
      if(process.env.CARD_TEST_TRACE) await ev(`window.__retargetTrace=true;window.__retargets=[];void 0`);
      // 低帧率下固定 2700ms 采不到回落那一帧：一直采到 presentScale 从 >1 回到 1，再多采 2 帧，上限 8s。
      await ev(`window.__returnFrames=window.__cardDiagnostics.sample(8000,f=>{const n=f.length;return n>1&&f[n-1].presentScale===1&&f[n-2].presentScale>1;});void 0`);
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' });
      await waitFor(`Boolean(document.querySelector('.is-closing'))`, 'return is running');
      await ev(`document.querySelector('.face').style.width='236px'`);
      await waitFor('!document.querySelector(".is-popover")', 'close popover with Escape');
      const returning=await ev('window.__returnFrames');
      const returned=returning.findIndex((s,i)=>i>0 && s.presentScale===1 && returning[i-1].presentScale>1);
      assert.ok(returned>0,'sampled both sides of responsive return');
      const returnJump=rectDelta(returning[returned-1],returning[returned]);
      if(process.env.CARD_TEST_TRACE){
        const pick=f=>({left:f.left,top:f.top,width:f.width,height:f.height,presentScale:f.presentScale,presenterScale:f.presenterScale,zoom:f.zoom,baseScale:f.baseScale});
        console.log('return jump probe:', JSON.stringify({frames:returning.slice(Math.max(0,returned-3),returned+2).map(pick),retargets:await ev('window.__retargets||[]')}));
      }
      console.log('cards-browser retarget:',JSON.stringify({openWidth:afterOpen.width,minScrollWidth,minPresenterScale,scrollStats,returnJump}));
      assert.ok(Math.abs(returning[returned].width-beforeOpen.width)>30,'test changed the actual card slot width');
      assert.ok(minPresenterScale>=.995,'scroll-to-center replayed takeoff from the grid scale ('+minPresenterScale.toFixed(3)+')');
      assert.ok(returnJump<=1,`responsive return jumped ${returnJump.toFixed(1)}px on the final frame`);
      await ev(`document.querySelector('.face').style.removeProperty('width')`);
      await waitFor(`Math.abs(window.__cardDiagnostics.read().width-${beforeOpen.width})<=1`, 'restore slot before checking the return position');
      const afterClose = await ev('window.__cardDiagnostics.read()');
      const closeGeometryError = Math.max(Math.abs(afterClose.left - beforeOpen.left), Math.abs(afterClose.top - beforeOpen.top),
        Math.abs(afterClose.width - beforeOpen.width), Math.abs(afterClose.height - beforeOpen.height));
      if (focus === 'all' || focus === 'geometry') assert.ok(closeGeometryError <= 1, `popover zoom→transform return jumped ${closeGeometryError.toFixed(2)} CSS px`);
      await waitFor('window.__cardDiagnostics.read().resting', 'returned card settles in 2D');
      const reopen = await ev(`(()=>{
        const card=document.querySelector('.card-controller'),root=card.closest('.card-size');
        const focusedTilt=card===document.activeElement&&Boolean(card.vanillaTilt);
        card.click();
        return {focusedTilt,opened:root.classList.contains('is-popover'),resting:root.classList.contains('is-resting-projection')};
      })()`);
      assert.deepEqual(reopen,{focusedTilt:true,opened:true,resting:false},'a focused card with an existing tilt controller reopens directly in 3D');
      await waitFor('window.__cardDiagnostics.read().presentZoom','second popover settles');
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' });
      await waitFor('!document.querySelector(".is-popover")', 'close second popover');

      await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
      await ev('document.querySelector(".card-controller").click()');
      await waitFor('document.querySelector(".card-size")?.dataset.presentZoom === "true"', 'reduced-motion popover');
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' });
      await waitFor('!document.querySelector(".is-popover")', 'reduced-motion close');
      assert.equal(await ev('document.querySelectorAll(".card-size").length'), 1, 'no extra card nodes after reduced-motion open/close');
      await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
      // Switching the OS preference while already moving must stop both outer
      // animations, not just the local tilt. Use a fresh card for its first turn.
      await ev(`instance.destroy();instance=mountCollectibleCard(document.querySelector('.face'),{family:'deepseek',tier:'UR',usage:'12.34亿'})`);
      await waitFor('document.querySelector(".card-size")?.dataset.viewportRule === "card-boundary" && document.querySelector(".card-size")?.dataset.rasterMode === "worker"', 'fresh card geometry and background raster');
      await ev('document.querySelector(".card-controller").click()');
      const moving =`document.querySelector('.card-presenter').getAnimations({subtree:true}).filter(a=>[document.querySelector('.card-presenter'),document.querySelector('.card-popover-rotation')].includes(a.effect.target)&&a.playState==='running').length`;
      await waitFor(moving+' > 0','first turn starts');
      await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
      await waitFor('matchMedia("(prefers-reduced-motion: reduce)").matches', 'reduced-motion preference applies');
      // Some headless Chromium builds update the emulated query without delivering its change event.
      // Visibility changes use the same production sync path and make the interruption deterministic.
      await ev('document.dispatchEvent(new Event("visibilitychange"))');
      await waitFor('document.querySelector(".ust-card-runtime").dataset.reducedMotion === "true"', 'reduced-motion sync handler runs');
      const remainingMotion=await ev(moving);
      if(remainingMotion)console.log('cards-browser remaining motion:',await ev(`JSON.stringify(document.querySelector('.card-presenter').getAnimations({subtree:true}).filter(a=>[document.querySelector('.card-presenter'),document.querySelector('.card-popover-rotation')].includes(a.effect.target)&&a.playState==='running').map(a=>({type:a.constructor.name,prop:a.transitionProperty||a.animationName||null,target:a.effect.target.className,time:a.currentTime})))`));
      if(focus==='all'||focus==='geometry')assert.equal(remainingMotion,0,'reduced motion enabled mid-turn stops both travel and rotation');
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' });
      await waitFor('!document.querySelector(".is-popover")', 'reduced-motion interrupted popover closes');
      // CDP changes DPR silently when CSS dimensions are identical. Exercise a
      // real resize as well, as on a window moved between unlike displays.
      await send('Emulation.setDeviceMetricsOverride', { width: 899, height: 900, deviceScaleFactor: 1, mobile: false });
      await waitFor(`(()=>{const c=document.querySelector('canvas.character-render'),n=document.querySelector('.character-source')?.naturalWidth||0;return n>0&&devicePixelRatio===1&&c.width<=n&&c.width>=Math.min(n,Math.floor(c.getBoundingClientRect().width*devicePixelRatio));})()`, 'display-sized canvas covers its device pixels at 1x DPR');
      const canvasPng=await ev("document.querySelector('canvas.character-render').toDataURL()");
      const canvasPixels=decodePng(Buffer.from(canvasPng.slice(canvasPng.indexOf(',')+1),'base64'));
      const painted=canvasPixels.channels===4&&canvasPixels.data.some((value,index)=>index%4===3&&value===255);
      assert.equal(painted,true,'background-rasterized artwork contributes opaque pixels to the visible canvas');
      await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
      await ev(`instance.destroy();instance=mountCollectibleCard(document.querySelector('.face'),{family:'claude',tier:'UR',usage:'12.34亿'})`);
      await waitFor('document.querySelector(".card-size")?.dataset.viewportRule === "card-boundary" && document.querySelector(".card-size")?.dataset.rasterMode === "worker"', 'interruption card and raster ready');
      const interruptedHome=await ev(`document.querySelector('.card-controller').getBoundingClientRect().toJSON()`);
      // Wall time since click doesn't guarantee Chromium has painted a rotated
      // frame. Dispatch Escape in the same frame in which we sample its pose.
      const interrupted=await ev(`new Promise((resolve,reject)=>{
        const card=document.querySelector('.card-controller'),rotation=document.querySelector('.card-popover-rotation');
        let frame,ticks=0;const t0=document.timeline.currentTime,p0=performance.now();
        const timeout=setTimeout(()=>{cancelAnimationFrame(frame);const root=document.querySelector('.card-size');reject(Error('No visible mid-turn pose to interrupt: '+JSON.stringify({popover:root.classList.contains('is-popover'),offscreen:root.classList.contains('is-offscreen'),flipCount:root.dataset.flipCount||null,rotationAnimations:rotation.getAnimations().map(a=>a.playState),reduced:matchMedia('(prefers-reduced-motion: reduce)').matches,m13:new DOMMatrix(getComputedStyle(rotation).transform).m13,rotations:document.querySelectorAll('.card-popover-rotation').length,sizes:document.querySelectorAll('.card-size').length,sameRotation:rotation===root.querySelector('.card-popover-rotation'),inline:rotation.style.cssText,computed:getComputedStyle(rotation).transform,anims:rotation.getAnimations().map(a=>({type:a.constructor.name,prop:a.transitionProperty||a.animationName||null,state:a.playState,pending:a.pending,time:a.currentTime,rate:a.playbackRate,dur:a.effect&&a.effect.getComputedTiming().duration,progress:a.effect&&a.effect.getComputedTiming().progress,frames:a.effect&&a.effect.getKeyframes&&a.effect.getKeyframes().length,timeline:a.timeline&&a.timeline.currentTime})),diag:{ticks,timelineStart:t0,timelineNow:document.timeline.currentTime,perfElapsed:performance.now()-p0,hidden:document.hidden,visibility:document.visibilityState,hasFocus:document.hasFocus()}})));},8000);
        function sample(){
          ticks++;
          const turn=rotation.getAnimations().find(animation=>animation.playState==='running');
          if(!turn){frame=requestAnimationFrame(sample);return;}
          // 低帧率下等不到自然的中途帧；翻面带缓动/多段关键帧，时间中点未必是侧面。
          // 在时长内扫描，seek 到 |m13| 最大的时刻，再在同一帧内读姿态并中断。
          const dur=turn.effect.getComputedTiming().duration||1100;
          let bestT=dur/2,bestM=-1;
          for(let i=1;i<20;i++){const t=dur*i/20;turn.currentTime=t;const m=Math.abs(new DOMMatrix(getComputedStyle(rotation).transform).m13);if(m>bestM){bestM=m;bestT=t;}}
          turn.currentTime=bestT;
          const before=new DOMMatrix(getComputedStyle(rotation).transform);
          if(Math.abs(before.m13)<.25){frame=requestAnimationFrame(sample);return;}
          card.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
          const after=new DOMMatrix(getComputedStyle(rotation).transform);
          // 姿态必须同帧采样；但 reverse() 在 pending 时只设置待生效速率，playbackRate 要等 ready 后才变负。
          // 超时已放宽到 8s，低帧率下 ready 约 1s 后 resolve，不再和超时赛跑。
          cancelAnimationFrame(frame);
          const snap={before:before.toFloat64Array().toString(),after:after.toFloat64Array().toString()};
          turn.ready.then(()=>{clearTimeout(timeout);resolve({...snap,reversing:turn.playbackRate<0||rotation.getAnimations().some(a=>a.playbackRate<0)});},reject);
        }
        card.click();frame=requestAnimationFrame(sample);
      })`);
      assert.equal(interrupted.after,interrupted.before,'Escape reverses the current flip without first snapping its rotation to the front');
      assert.equal(interrupted.reversing,true,'Escape reverses the active turn animation');
      await waitFor('!document.querySelector(".is-popover")','Escape during first flip returns to album');
      const interruptedReturn=await ev(`document.querySelector('.card-controller').getBoundingClientRect().toJSON()`);
      for(const key of ['left','top','width','height'])assert.ok(Math.abs(interruptedReturn[key]-interruptedHome[key])<=1,'interrupted return '+key);
      // Unmount a moving card; the sandbox must cancel its animations/frames.
      await ev('document.querySelector(".card-controller").click()');
      await sleep(80);
      await ev(`instance.destroy()`);
      await sleep(60);
      assert.equal(await ev(`document.querySelectorAll('.ust-card-runtime').length`),0,'unmount while moving removes the persistent 3D surface');
      await ev(`instance=mountCollectibleCard(document.querySelector('.face'),{family:'deepseek',tier:'UR',usage:'12.34亿'})`);
      await waitFor('document.querySelector(".card-size")?.dataset.viewportRule === "card-boundary" && document.querySelector(".card-size")?.dataset.rasterMode === "worker"','final card and raster remount');
      const timingRatio = hoverMotion.clipP50 && hoverMotion.rafP50 ? hoverMotion.clipP50 / hoverMotion.rafP50 : Infinity;
      console.log('cards-browser clip sync ratio:', timingRatio.toFixed(2), '(clip/rAF p50)');
      if (focus === 'all' || focus === 'viewport') {
        assert.ok(rimJump<45,'visible rim direction snapped '+rimJump.toFixed(1)+' degrees despite near-zero tilt');
        assert.ok(hoverMotion.clipCount >= 4, `hover tilt/reset should update artwork clipping; got ${hoverMotion.clipCount} mutations`);
        assert.ok(timingRatio <= 1.5, `artwork clipping is throttled beyond frame cadence: clip p50 ${hoverMotion.clipP50}ms vs rAF p50 ${hoverMotion.rafP50}ms (ratio ${timingRatio.toFixed(2)})`);
        assert.ok(flipMotion.clipCount>=4 && flipMotion.clipP50<=1.5*flipMotion.rafP50,'first turn updates the projected aperture at frame cadence');
      }
    } else {
      await ev('document.querySelector(".card-controller").click()'); await sleep(1800);
      assert.equal(await ev('document.querySelector(".card-size").dataset.presentZoom'), 'true');
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' }); await sleep(1600);
      assert.equal(await ev('Boolean(document.querySelector(".is-popover"))'), false);
    }
    if (process.env.CARD_SCREENSHOT) {
      const shot = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(process.env.CARD_SCREENSHOT, Buffer.from(shot.data, 'base64'));
    }
    await ev('instance.destroy()'); await sleep(100);
    assert.equal(await ev('document.querySelectorAll(".ust-card-runtime").length'), 0);
    assert.deepEqual(errors, []);
    console.log(process.env.CARD_FULL_PAGE ? 'cards-browser: PASS (full pane / DeepSeek five tiers / 320–1280 / popover / cleanup)' :
      'cards-browser: PASS (DeepSeek + Claude + GPT + Kimi + Gemini five tiers / 50 same-projection sharpness states / Kimi background + SSR lunar foil / tier parity / same-frame clipping / 320–1280 / raster budget / frame cadence / stable light + zoom / interrupt + reduced motion + focused keyboard restore / scoped cleanup)');
  } finally { socket?.close(); browser.kill(); server.close(); }
})().catch((error) => { console.error(error); server.close(); process.exitCode = 1; });
