/* ==========================================================================
   Photo answers — a question can be answered with a photo of handwritten work.
   Photos stay in this browser (IndexedDB). No network requests, no libraries.
   ========================================================================== */
(function () {
  'use strict';

  var DB = 'riyad_photos_v1', STORE = 'photos', VERSION = 1;
  var MAX_EDGE = 1600, QUALITY = 0.8;
  var AR = '٠١٢٣٤٥٦٧٨٩';

  var memory = [];            /* used when IndexedDB cannot open (file://, private mode) */
  var memoryMode = false;
  var urlCache = {};          /* photo id -> object URL, reused across re-renders */
  var pending = null;         /* {qid, replaceId} while a file picker is open */

  function arNum(n) {
    return String(n).replace(/[0-9]/g, function (d) { return AR.charAt(+d); });
  }
  function sizeText(bytes) {
    if (bytes < 1024) return arNum(bytes) + ' بايت';
    if (bytes < 1048576) return arNum(Math.round(bytes / 1024)) + ' ك.ب';
    return arNum((bytes / 1048576).toFixed(1)) + ' م.ب';
  }
  function uid() {
    return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }
  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }

  /* ------------------------------------------------------------------ store */
  var dbp = null;
  function openDB() {
    if (dbp) return dbp;
    dbp = new Promise(function (resolve, reject) {
      var idb = window.indexedDB;
      if (!idb) return reject(new Error('no-indexeddb'));
      var req;
      try { req = idb.open(DB, VERSION); } catch (e) { return reject(e); }
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(STORE)) {
          var os = db.createObjectStore(STORE, { keyPath: 'id' });
          os.createIndex('qid', 'qid', { unique: false });
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error('idb-open')); };
      req.onblocked = function () { reject(new Error('idb-blocked')); };
    });
    return dbp;
  }
  function idbPut(rec) {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var t = db.transaction(STORE, 'readwrite');
        t.objectStore(STORE).put(rec);
        t.oncomplete = function () { resolve(rec); };
        t.onerror = function () { reject(t.error || new Error('idb-put')); };
        t.onabort = function () { reject(t.error || new Error('idb-abort')); };
      });
    });
  }
  function idbDelete(id) {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var t = db.transaction(STORE, 'readwrite');
        t.objectStore(STORE).delete(id);
        t.oncomplete = function () { resolve(true); };
        t.onerror = function () { reject(t.error || new Error('idb-delete')); };
      });
    });
  }
  function idbList(qid) {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var out = [], t = db.transaction(STORE, 'readonly');
        var req = t.objectStore(STORE).index('qid').openCursor(IDBKeyRange.only(qid));
        req.onsuccess = function () {
          var c = req.result;
          if (c) { out.push(c.value); c.continue(); } else resolve(out);
        };
        req.onerror = function () { reject(req.error || new Error('idb-list')); };
      });
    });
  }
  function storePut(rec) {
    if (memoryMode) {
      memory = memory.filter(function (r) { return r.id !== rec.id; });
      memory.push(rec);
      return Promise.resolve(rec);
    }
    return idbPut(rec).catch(function (err) {
      memoryMode = true;
      return storePut(rec);
    });
  }
  function storeDelete(id) {
    if (memoryMode) {
      memory = memory.filter(function (r) { return r.id !== id; });
      return Promise.resolve(true);
    }
    return idbDelete(id).catch(function () {
      memoryMode = true;
      return storeDelete(id);
    });
  }
  function storeList(qid) {
    if (memoryMode) {
      return Promise.resolve(memory.filter(function (r) { return r.qid === qid; }));
    }
    return idbList(qid).catch(function () {
      memoryMode = true;
      return storeList(qid);
    });
  }

  /* -------------------------------------------------------------- shrinking */
  function decode(file) {
    if (window.createImageBitmap) {
      return createImageBitmap(file, { imageOrientation: 'from-image' })
        .catch(function () { return createImageBitmap(file); })
        .catch(function () { return viaImage(file); });
    }
    return viaImage(file);
  }
  function viaImage(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('decode')); };
      img.src = url;
    });
  }
  function shrink(file) {
    return decode(file).then(function (src) {
      var w = src.width || src.naturalWidth, h = src.height || src.naturalHeight;
      if (!w || !h) throw new Error('no-size');
      var scale = Math.min(1, MAX_EDGE / Math.max(w, h));
      var cw = Math.max(1, Math.round(w * scale)), ch = Math.max(1, Math.round(h * scale));
      var canvas = document.createElement('canvas');
      canvas.width = cw; canvas.height = ch;
      var ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';                    /* paper behind transparent PNGs */
      ctx.fillRect(0, 0, cw, ch);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(src, 0, 0, cw, ch);          /* re-encoding drops EXIF */
      if (src.close) src.close();
      return new Promise(function (resolve, reject) {
        canvas.toBlob(function (blob) {
          if (!blob) return reject(new Error('encode'));
          resolve({ blob: blob, w: cw, h: ch });
        }, 'image/jpeg', QUALITY);
      });
    });
  }

  /* -------------------------------------------------------------------- DOM */
  var CAM_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">' +
    '<path d="M4 8.5h2.7l1.3-2.1h8l1.3 2.1H20a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9.5a1 1 0 0 1 1-1Z"/>' +
    '<circle cx="12" cy="13.3" r="3.1"/></svg>';
  var GAL_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">' +
    '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.4" cy="10" r="1.5"/>' +
    '<path d="m4 17.5 4.8-4.8 3.4 3.4L15.8 12l4.2 4.2"/></svg>';

  function build(qid) {
    var wrap = el('div', 'pa');
    wrap.setAttribute('data-pa-qid', qid);
    wrap.innerHTML =
      '<div class="pa-bar">' +
        '<button type="button" class="btn btn-sm btn-ghost pa-btn" data-pa="camera">' + CAM_ICON +
          '<span>صوّر إجابتك</span></button>' +
        '<button type="button" class="btn btn-sm btn-ghost pa-btn" data-pa="gallery">' + GAL_ICON +
          '<span>من المعرض</span></button>' +
        '<span class="pa-total mono" hidden></span>' +
      '</div>' +
      '<div class="pa-list" hidden></div>' +
      '<p class="pa-note" hidden></p>' +
      '<input class="pa-file" type="file" accept="image/*" capture="environment" hidden>' +
      '<input class="pa-file" type="file" accept="image/*" hidden>';
    return wrap;
  }

  function note(wrap, text) {
    var p = wrap.querySelector('.pa-note');
    if (!p) return;
    if (!text) { p.hidden = true; p.textContent = ''; return; }
    p.hidden = false;
    p.textContent = text;
  }

  function total(wrap, rows) {
    var chip = wrap.querySelector('.pa-total');
    if (!chip) return;
    if (!rows.length) { chip.hidden = true; chip.textContent = ''; return; }
    var bytes = rows.reduce(function (a, r) { return a + (r.bytes || 0); }, 0);
    chip.hidden = false;
    chip.textContent = (rows.length === 1 ? 'صورة واحدة' : arNum(rows.length) + ' صور') +
      ' · ' + sizeText(bytes);
  }

  function tile(wrap, rec) {
    var url = urlCache[rec.id];
    if (!url) { url = URL.createObjectURL(rec.blob); urlCache[rec.id] = url; }
    var fig = el('figure', 'pa-ph');
    fig.setAttribute('data-pa-id', rec.id);
    fig.innerHTML =
      '<img src="' + url + '" alt="صورة الإجابة" data-pa="view">' +
      '<figcaption class="pa-cap">' +
        '<bdi class="pa-size">' + sizeText(rec.bytes) + '</bdi>' +
        '<span class="pa-acts">' +
          '<button type="button" data-pa="share">مشاركة</button>' +
          '<button type="button" data-pa="retake">إعادة</button>' +
          '<button type="button" data-pa="delete">حذف</button>' +
        '</span>' +
      '</figcaption>';
    return fig;
  }

  function paint(wrap, rows) {
    var list = wrap.querySelector('.pa-list');
    if (!list) return;
    list.innerHTML = '';
    rows.slice().sort(function (a, b) { return a.ts - b.ts; }).forEach(function (rec) {
      list.appendChild(tile(wrap, rec));
    });
    list.hidden = !rows.length;
    total(wrap, rows);
    model(wrap, rows.length > 0);
  }

  /* The explanation that ships with the question: the data-why attribute on a
     lesson page, or the same text in the bank data on the bank page. */
  function whyFor(card) {
    var w = card.getAttribute('data-why');
    if (w) return w;
    var id = card.getAttribute('data-q'), bank = window.BANK || [];
    for (var i = 0; i < bank.length; i++) {
      if (bank[i] && bank[i].i === id) return bank[i].w || '';
    }
    return '';
  }

  /* The model answer that already exists on the page: the book's printed answer
     under a book exercise, or the answer key and its explanation under a
     bank question. Nothing is written here that the site did not already carry. */
  function model(wrap, show) {
    var host = wrap.parentNode;
    var li = host && host.closest ? host.closest('li') : null;
    var card = host && host.closest ? host.closest('.q[data-answer]') : null;
    var box = wrap.querySelector('.pa-model');
    if (!show) { if (box) box.hidden = true; return; }
    var printed = li ? li.querySelector('details.bx-a') : null;
    if (printed) {
      printed.open = true;
      if (!box) {
        box = el('p', 'pa-model-hint');
        box.textContent = 'قارن حلك بإجابة الكتاب تحت الصورة.';
        wrap.appendChild(box);
      }
      box.hidden = false;
      return;
    }
    if (card) {
      if (!box) {
        var key = (card.getAttribute('data-answer') || '').replace(/[<>&"]/g, '');
        var why = whyFor(card);
        box = el('div', 'pa-model');
        box.innerHTML = '<span class="pa-model-h">الإجابة</span>' +
          '<span class="eq m"><bdi dir="ltr">' + key + '</bdi></span>' +
          '<span class="pa-model-w">' + why + '</span>';
        wrap.appendChild(box);
      }
      box.hidden = false;
      return;
    }
    if (li) {
      if (!box) {
        box = el('p', 'pa-model-hint');
        box.textContent = 'لا توجد إجابة مطبوعة لهذا التمرين في الكتاب.';
        wrap.appendChild(box);
      }
      box.hidden = false;
    }
  }

  function refresh(wrap, qid) {
    return storeList(qid).then(function (rows) {
      paint(wrap, rows);
      if (memoryMode) {
        note(wrap, 'التخزين في المتصفح غير متاح هنا، فالصور تبقى في الصفحة حتى إعادة تحميلها. ' +
          'تقدر تشاركها أو تنزّلها قبل ما تقفل.');
      }
      return rows;
    }).catch(function () {
      note(wrap, 'لم نستطع الوصول إلى صور هذه المسألة.');
      return [];
    });
  }

  function viewer(url) {
    var back = el('div', 'pa-viewer');
    back.innerHTML = '<img src="' + url + '" alt="صورة الإجابة بالحجم الكامل">' +
      '<span class="pa-viewer-x">إغلاق</span>';
    back.addEventListener('click', function () { back.remove(); });
    document.body.appendChild(back);
  }

  function download(rec, qid) {
    var name = 'answer-' + qid + '-' + rec.id + '.jpg';
    var url = URL.createObjectURL(rec.blob);
    var a = document.createElement('a');
    a.href = url; a.download = name; a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
  }

  function share(wrap, rec, qid) {
    var file = null;
    try {
      file = new File([rec.blob], 'answer-' + qid + '-' + rec.id + '.jpg', { type: 'image/jpeg' });
    } catch (e) { file = null; }
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title: 'إجابة مصوّرة' }).then(function () {
        note(wrap, '');
      }).catch(function () { /* user cancelled */ });
      return;
    }
    download(rec, qid);
    note(wrap, 'المشاركة المباشرة غير متاحة في هذا المتصفح، فنزّلنا الصورة. ابعتاها من التنزيلات.');
  }

  function wire(wrap, qid) {
    var camInput = wrap.querySelectorAll('.pa-file')[0];
    var galInput = wrap.querySelectorAll('.pa-file')[1];
    function start(replaceId, which) {
      pending = { qid: qid, replaceId: replaceId, wrap: wrap };
      var input = which === 'gallery' ? galInput : camInput;
      input.value = '';
      input.click();
    }

    wrap.addEventListener('click', function (ev) {
      var btn = ev.target.closest ? ev.target.closest('[data-pa]') : null;
      if (!btn) return;
      var act = btn.getAttribute('data-pa');
      if (act === 'camera' || act === 'gallery') {
        ev.preventDefault();
        start(null, act);
        return;
      }
      var fig = btn.closest('.pa-ph');
      var id = fig ? fig.getAttribute('data-pa-id') : null;
      if (!id) return;
      if (act === 'view') {
        var url = urlCache[id];
        if (url) viewer(url);
        return;
      }
      storeList(qid).then(function (rows) {
        var rec = rows.filter(function (r) { return r.id === id; })[0];
        if (!rec) return;
        if (act === 'share') { share(wrap, rec, qid); return; }
        if (act === 'retake') { start(id, 'camera'); return; }
        if (act === 'delete') {
          storeDelete(id).then(function () {
            if (urlCache[id]) { URL.revokeObjectURL(urlCache[id]); delete urlCache[id]; }
            note(wrap, 'حُذفت الصورة.');
            return refresh(wrap, qid);
          });
        }
      });
    });

    function onPick(input) {
      return function () {
        var file = input.files && input.files[0];
        if (!file) return;
        var ctx = (pending && pending.qid === qid) ? pending : { qid: qid, replaceId: null };
        pending = null;
        note(wrap, 'جارٍ تجهيز الصورة…');
        var buttons = wrap.querySelector('.pa-bar');
        if (buttons) buttons.classList.add('pa-busy');
        shrink(file).then(function (out) {
          var rec = {
            id: ctx.replaceId || uid(),
            qid: qid,
            blob: out.blob,
            bytes: out.blob.size,
            w: out.w,
            h: out.h,
            ts: Date.now()
          };
          if (urlCache[rec.id]) { URL.revokeObjectURL(urlCache[rec.id]); delete urlCache[rec.id]; }
          return storePut(rec).then(function () {
            note(wrap, '');
            return refresh(wrap, qid);
          });
        }).catch(function () {
          note(wrap, 'لم نستطع قراءة هذه الصورة. جرّب صورة أخرى.');
        }).then(function () {
          if (buttons) buttons.classList.remove('pa-busy');
        });
      };
    }
    camInput.addEventListener('change', onPick(camInput));
    galInput.addEventListener('change', onPick(galInput));
  }

  function attach(host, qid) {
    if (!host || !qid) return null;
    if (host.getAttribute('data-pa-qid') === qid) return null;
    host.setAttribute('data-pa-qid', qid);
    var wrap = build(qid);
    host.appendChild(wrap);
    wire(wrap, qid);
    refresh(wrap, qid);
    return wrap;
  }

  function attachAll(root) {
    var scope = root || document;
    var cards = scope.querySelectorAll('.q[data-answer]');
    for (var i = 0; i < cards.length; i++) {
      attach(cards[i], cards[i].getAttribute('data-q'));
    }
    var mounts = scope.querySelectorAll('[data-photo]');
    for (var j = 0; j < mounts.length; j++) {
      if (mounts[j].getAttribute('data-pa-qid')) continue;
      attach(mounts[j], mounts[j].getAttribute('data-photo'));
    }
  }

  window.PhotoAnswers = { attach: attach, attachAll: attachAll, refresh: refresh };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { attachAll(document); });
  } else {
    attachAll(document);
  }
})();
