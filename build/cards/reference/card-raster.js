/* Keep 3D paint surfaces sharp without changing the shared plane geometry.
 * Size the pre-filtered canvas for the current presentation, not a hypothetical
 * popover. Keep a little extra detail for the small card's fine portrait lines. */
(() => {
  'use strict';
  const SMALL_CARD_HEADROOM=1.45, TILT_HEADROOM=1.15, STEP=64;
  const cache=mountCollectibleCard.rasterCache??=new Map();
  // Keep decoded portraits within a 24 MiB pixel budget, including pending
  // work. A cache hit can draw directly without a PNG encode/decode round trip.
  const maxPixels = 6 * 1024 * 1024;
  function downsample(image, width, height, makeCanvas) {
    let source = image;
    let w = image.naturalWidth || image.width;
    let h = image.naturalHeight || image.height;
    function draw(targetWidth, targetHeight) {
      const canvas = makeCanvas(targetWidth, targetHeight);
      const context = canvas.getContext('2d');
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = 'high';
      context.drawImage(source, 0, 0, targetWidth, targetHeight);
      return canvas;
    }
    while (w / 2 >= width) {
      w = Math.max(1, Math.round(w / 2));
      h = Math.max(1, Math.round(h / 2));
      source = draw(w, h);
    }
    return draw(width, height);
  }

  function renderInWorker(image, width, height) {
    const key = (image.currentSrc || image.src) + '|' + width + 'x' + height;
    const cached = cache.get(key);
    if (cached) {
      cache.delete(key);
      cache.set(key, cached);
      return cached.pending;
    }
    const pending = processImage(image, { width, height });
    const pixels = width * height;
    if (pixels > maxPixels) return pending;
    let total = pixels;
    for (const entry of cache.values()) total += entry.pixels;
    while (cache.size && (cache.size >= 6 || total > maxPixels)) {
      const [oldKey, entry] = cache.entries().next().value;
      cache.delete(oldKey);
      total -= entry.pixels;
      // Earlier consumers draw synchronously in their promise callbacks.
      entry.pending.then(bitmap => bitmap?.close());
    }
    cache.set(key, { pixels, pending });
    pending.then(bitmap => {
      if (!bitmap && cache.get(key)?.pending === pending) cache.delete(key);
    });
    return pending;
  }
  function attach(root) {
    const scene=root.querySelector('.scene');
    if(root.dataset.rasterStructure!=='ready'){
      scene.querySelectorAll('.frame-plane,.archive-plane').forEach(plane=>{
        const face=document.createElement('span');
        face.className='raster-face';
        for(const child of [...plane.children])if(!child.classList.contains('layer-slice'))face.appendChild(child);
        plane.prepend(face);
      });
      root.dataset.rasterStructure='ready';
    }
    const image=scene.querySelector('.character-plane>.character-art>img');
    const art=image.parentElement;
    // Keep the full-resolution image out of the compositor while its card-size
    // bitmap is being prepared off-thread. The fallback reveals it if painting
    // cannot acquire a 2D context.
    art.dataset.rasterPending = 'true';
    const plane=image.closest('.character-plane');
    let canvas=art.querySelector('canvas.character-render');
    if(!canvas){
      canvas=document.createElement('canvas');
      canvas.className='character character-render';
      canvas.setAttribute('aria-hidden','true');
      image.after(canvas);
    }
    let layoutWidth = 0;
    let requestedWidth = 0;
    let generation = 0;
    const supportsWorker = typeof Worker === 'function' && typeof OffscreenCanvas === 'function'
      && typeof createImageBitmap === 'function';
    function paint() {
      if (!layoutWidth || !root.dataset.baseScale || !image.complete || !image.naturalWidth || root.dataset.live === 'false') return;
      const base = Number(root.dataset.baseScale) || 1;
      const present = Number(root.dataset.presentScale) || 1;
      const rest = Number(plane.style.getPropertyValue('--rest-scale')) || 1;
      const headroom = present > 1 ? TILT_HEADROOM : SMALL_CARD_HEADROOM;
      const target = layoutWidth * base * present * rest * (window.devicePixelRatio || 1) * headroom;
      const width = Math.min(image.naturalWidth, Math.max(STEP, Math.ceil(target / STEP) * STEP));
      if (requestedWidth === width) return;
      requestedWidth = width;
      const request = ++generation;
      // Returning to a cached size must also invalidate a pending popover paint.
      if (art.dataset.rasterReady === 'true' && width <= canvas.width && canvas.width < width * 1.25) return;
      const height = Math.round(width * image.naturalHeight / image.naturalWidth);
      function install(bitmap) {
        try {
          if (request !== generation || root.dataset.live === 'false') return;
          canvas.width = width;
          canvas.height = height;
          const source = bitmap || downsample(image, width, height, (w, h) => {
            const layer = document.createElement('canvas');
            layer.width = w;
            layer.height = h;
            return layer;
          });
          const context = canvas.getContext('2d');
          if (!context) {
            delete art.dataset.rasterPending;
            return;
          }
          context.drawImage(source, 0, 0);
          image.classList.add('character-source');
          art.dataset.rasterReady = 'true';
          delete art.dataset.rasterPending;
          root.dataset.rasterPixels = String(width);
          root.dataset.rasterMode = bitmap ? 'worker' : 'fallback';
        } finally {
          if (width * height > maxPixels) bitmap?.close();
        }
      }
      if (supportsWorker) renderInWorker(image, width, height).then(install);
      else install(null);
    }
    new ResizeObserver(entries => {
      const width = Math.round(entries[0]?.contentRect.width);
      if (width > 0 && width !== layoutWidth) {
        layoutWidth = width;
        paint();
      }
    }).observe(image);
    root.querySelector('.card-controller').addEventListener('cardGeometryChange', paint);
    image.decoding = 'async';
    if (!image.complete) image.addEventListener('load', paint, { once: true });
    // DPR changes (zoom, monitor switch, deviceScaleFactor) do not always fire resize.
    (function watchDpr(){
      if(!window.matchMedia)return;
      const query=window.matchMedia('(resolution: '+(window.devicePixelRatio||1)+'dppx)');
      query.addEventListener('change',()=>{if(root.isConnected){paint();watchDpr();}},{once:true});
    })();
  }
  window.CardRaster=Object.freeze({attach,downsample});
})();
