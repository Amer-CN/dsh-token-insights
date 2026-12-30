// A portrait and its reflectance masks share one decode in a short-lived
// worker. Keep its lifetime independent of whichever card first requested it.
function cardImageWorker() {
  let decoded;
  async function decode(src) {
    const response = await fetch(src, { credentials: "same-origin", cache: "force-cache" });
    if (!response.ok) throw new Error("Artwork unavailable");
    return createImageBitmap(await response.blob());
  }
  self.onmessage = async ({ data }) => {
    const { id, src, width, height, setting, face } = data;
    try {
      decoded ??= decode(src);
      const bitmap = await decoded;
      if (width) {
        const canvas = downsample(bitmap, width, height, (w, h) => new OffscreenCanvas(w, h));
        const result = canvas.transferToImageBitmap();
        self.postMessage({ id, result }, [result]);
      } else {
        const result = await reflectanceMasks(bitmap, { setting }, null, face);
        self.postMessage({ id, result });
      }
    } catch {
      self.postMessage({ id, result: null });
    }
  };
}
function runCardImageJob(src, script, parameters) {
  const workers = runCardImageJob.workers ??= new Map();
  let session = workers.get(src);
  if (!session) {
    let worker, url, timer, serial = 0;
    const requests = new Map();
    const stop = () => {
      clearTimeout(timer);
      worker?.terminate();
      workers.delete(src);
      for (const resolve of requests.values()) resolve(null);
      requests.clear();
    };
    try {
      url = URL.createObjectURL(new Blob([script], { type: "text/javascript" }));
      worker = new Worker(url);
    } catch {
      return Promise.resolve(null);
    } finally {
      if (url) URL.revokeObjectURL(url);
    }
    worker.onerror = (event) => { event.preventDefault(); stop(); };
    worker.onmessageerror = stop;
    worker.onmessage = ({ data }) => {
      requests.get(data.id)?.(data.result);
      requests.delete(data.id);
      if (!requests.size) {
        clearTimeout(timer);
        timer = setTimeout(stop, 250);
      }
    };
    session = (options) => new Promise((resolve) => {
      const id = ++serial;
      requests.set(id, resolve);
      clearTimeout(timer);
      timer = setTimeout(stop, 20000);
      try { worker.postMessage({ ...options, src, id }); }
      catch { stop(); }
    });
    workers.set(src, session);
  }
  return session(parameters);
}

// 定版卡面在独立容器运行；所有全局监听器、计时器和 Blob 随 React 卸载释放。
function mountCollectibleCard(host, options) {
  const maskCache = mountCollectibleCard.maskCache ??= new Map();
  function processImage(image, parameters) {
    const script = mountCollectibleCard.workerScript ??= [
      "'use strict';", window.ModelCard.maskSource(), window.CardRaster.downsample,
      "(" + cardImageWorker + ")();",
    ].join("\n");
    return runCardImageJob(image.currentSrc || image.src, script, parameters);
  }
  const scope = host.ownerDocument.createElement("div");
  scope.className = "ust-card-runtime";
  const stage = host.ownerDocument.createElement("div");
  stage.className = "archive-stage surface-study";
  const root = host.ownerDocument.createElement("div");
  root.className = "card-size";
  root.dataset.cardUnit = options.family;
  root.dataset.model = options.family;
  root.dataset.displayTier = options.tier;
  root.dataset.tier = options.tier === "UR" ? "PR" : options.tier;
  if (options.tier === "UR") root.dataset.finish = "energy";
  if (options.family === "gpt" && options.tier === "UR") {
    root.dataset.gptFinish = "aligned";
    root.dataset.gptHierarchy = "quiet";
  }
  stage.appendChild(root);
  scope.appendChild(stage);
  // Build the album face off-DOM. Flight copies need their live ancestors
  // during initialization to choose the correct 3D projection.
  const inGrid = !!host.closest(".ust-album-grid");
  if (!inGrid) host.appendChild(scope);
  const ownerDocument = host.ownerDocument, ownerWindow = ownerDocument.defaultView;
  // 宿主客户端的 CSS 是样式字符串；卡面必须使用浏览器原生 CSS API。
  const CSS = ownerWindow.CSS;
  const page = host.closest(".ust-page");
  const cleanups = new Set(), timers = new Set(), frames = new Set(), blobs = new Set();
  let disposed = false;
  let materialsDisposed = false;
  function listen(target) {
    return (type, callback, config) => {
      if (disposed) return () => {};
      target.addEventListener(type, callback, config);
      let listening = true;
      const remove = () => {
        if (!listening) return;
        listening = false;
        target.removeEventListener(type, callback, config);
        cleanups.delete(remove);
      };
      cleanups.add(remove);
      return remove;
    };
  }
  const setTimeout = (callback, delay) => {
    const id = ownerWindow.setTimeout(() => { timers.delete(id); if (!disposed) callback(); }, delay);
    timers.add(id); return id;
  };
  const clearTimeout = (id) => { timers.delete(id); ownerWindow.clearTimeout(id); };
  const requestAnimationFrame = (callback) => {
    if (disposed) return null;
    const id = ownerWindow.requestAnimationFrame((now) => { frames.delete(id); if (!disposed) callback(now); });
    frames.add(id); return id;
  };
  const cancelAnimationFrame = (id) => { frames.delete(id); ownerWindow.cancelAnimationFrame(id); };
  const matchMedia = (query) => {
    const media = ownerWindow.matchMedia(query);
    return new Proxy(media, { get(target, key) {
      if (key === "addEventListener") return listen(target);
      const value = Reflect.get(target, key, target);
      return typeof value === "function" ? value.bind(target) : value;
    } });
  };
  const observer = (Constructor) => class {
    constructor(callback, config) {
      const instance = new Constructor((...args) => { if (!disposed) callback(...args); }, config);
      cleanups.add(() => instance.disconnect());
      return instance;
    }
  };
  const ResizeObserver = observer(ownerWindow.ResizeObserver);
  const MutationObserver = observer(ownerWindow.MutationObserver);
  const IntersectionObserver = observer(ownerWindow.IntersectionObserver);
  const URL = { createObjectURL(blob) {
    const url = ownerWindow.URL.createObjectURL(blob);
    if (disposed) ownerWindow.URL.revokeObjectURL(url); else blobs.add(url);
    return url;
  }, revokeObjectURL(url) { blobs.delete(url); ownerWindow.URL.revokeObjectURL(url); } };
  const document = new Proxy(ownerDocument, { get(target, key) {
    if (key === "body" || key === "documentElement") return scope;
    if (key === "querySelector" || key === "querySelectorAll") return scope[key].bind(scope);
    if (key === "addEventListener") return listen(target);
    const value = Reflect.get(target, key, target);
    return typeof value === "function" ? value.bind(target) : value;
  } });
  const locals = {};
  const windowListeners = new Map();
  const window = new Proxy(ownerWindow, {
    get(target, key) {
      if (key in locals) return locals[key];
      if (key === "matchMedia") return matchMedia;
      if (key === "addEventListener") return (type, callback, config) => {
        const capture = typeof config === "boolean" ? config : !!config?.capture;
        let byType = windowListeners.get(callback);
        if (!byType) { byType = new Map(); windowListeners.set(callback, byType); }
        let records = byType.get(type);
        if (!records) { records = []; byType.set(type, records); }
        if (records.some((record) => record.capture === capture)) return;
        const removers = [listen(target)(type, callback, config)];
        if (type === "scroll" && page) removers.push(listen(page)(type, callback, config));
        records.push({ capture, removers });
      };
      if (key === "removeEventListener") return (type, callback, config) => {
        const capture = typeof config === "boolean" ? config : !!config?.capture;
        const byType = windowListeners.get(callback);
        const records = byType?.get(type);
        const index = records?.findIndex((record) => record.capture === capture) ?? -1;
        if (index < 0) {
          target.removeEventListener(type, callback, config);
          if (type === "scroll" && page) page.removeEventListener(type, callback, config);
          return;
        }
        records[index].removers.forEach((remove) => remove());
        records.splice(index, 1);
        if (!records.length) byType.delete(type);
        if (!byType.size) windowListeners.delete(callback);
      };
      const value = Reflect.get(target, key, target);
      return typeof value === "function" && !/^[A-Z]/.test(String(key)) ? value.bind(target) : value;
    },
    set(target, key, value) { locals[key] = value; return true; },
  });
  // __CARD_SOURCES__
  function update(next) {
    const text = next.usage;
    const material = window.ModelCard.materialOf(next.family || root.dataset.model);
    root.querySelectorAll(".archive-reading>strong").forEach((node) => {
      node.setAttribute("aria-label", text);
      const number = ownerDocument.createElement("span");
      number.className = "archive-number";
      const unit = ownerDocument.createElement("span");
      unit.className = "archive-unit";
      const parts = /^(.*?)(万亿|亿|万)$/.exec(text);
      number.textContent = parts ? parts[1] : text;
      unit.textContent = parts ? parts[2] : "";
      node.replaceChildren(number, unit);
    });
    root.querySelectorAll('.archive-foot [data-critical="sample"],.archive-foot span:last-child').forEach((node) => { node.textContent = "累计用量"; });
    root.querySelectorAll('.archive-foot [data-critical="serial"],.archive-foot span:first-child').forEach((node) => { node.textContent = material.serial; });
    const name = material.brand === material.nickname ? material.brand : material.brand + " " + material.nickname;
    root.querySelector(".card-controller").setAttribute("aria-label",
      name + " " + next.tier + " 收藏卡，累计 Token " + text + "。悬停或方向键倾斜，点击或 Enter 取出，Escape 收回。");
  }
  update(options);
  if (inGrid) host.appendChild(scope);
  return { update, destroy() {
    if (disposed) return;
    disposed = true;
    if (!materialsDisposed) {
      materialsDisposed = true;
      window.ModelCard.disposeMaterials?.();
    }
    root.dataset.live = "false";
    root.querySelectorAll(".card-controller").forEach((node) => node.vanillaTilt?.destroy());
    // Removing the subtree stops CSS animation. Only an opened card has
    // presenter animations that require explicit cancellation on teardown.
    if (!inGrid || root.classList.contains("is-popover")) {
      scope.getAnimations({ subtree: true }).forEach((animation) => animation.cancel());
    }
    timers.forEach((id) => ownerWindow.clearTimeout(id));
    frames.forEach((id) => ownerWindow.cancelAnimationFrame(id));
    [...cleanups].reverse().forEach((cleanup) => cleanup());
    cleanups.clear();
    blobs.forEach((url) => ownerWindow.URL.revokeObjectURL(url));
    scope.remove();
  } };
}
