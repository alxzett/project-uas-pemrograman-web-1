/* ==========================================================================
   E-Tutorial Pemrograman Web 1 — application layer
   Router, sidebar, article renderer, search, code tools, previews
   ========================================================================== */

(function () {
  'use strict';

  const C = window.COURSE;
  if (!C) return;

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const esc = (s) => String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  const attr = (s) => esc(s).replace(/"/g, '&quot;');

  const pageById = new Map(C.pages.map((p) => [p.id, p]));
  const chapterById = new Map(C.chapters.map((c) => [c.id, c]));
  const pageIndex = new Map(C.pages.map((p, i) => [p.id, i]));
  const total = C.pages.length;

  const view = $('#view');
  const main = $('#konten');
  const sidebar = $('#sidebar');
  const layoutEl = $('#layout');
  const scrim = $('#scrim');
  const menuBtn = $('#menu-btn');
  const toTop = $('#to-top');

  const state = {
    activeId: null,
    route: null,
    phonePreview: new WeakSet(),
    lastFocus: null
  };

  const LABELS = { html: 'HTML', css: 'CSS', js: 'JavaScript', bash: 'Terminal', text: 'Teks', json: 'JSON' };

  /* ------------------------------------------------------------------------
     Syntax highlighting
     ------------------------------------------------------------------------ */

  function runScan(src, rules) {
    let out = '';
    let i = 0;
    const n = src.length;
    outer: while (i < n) {
      for (let k = 0; k < rules.length; k++) {
        const re = rules[k][0];
        re.lastIndex = i;
        const m = re.exec(src);
        if (m && m[0].length) {
          const cls = rules[k][1];
          out += cls ? `<span class="${cls}">${esc(m[0])}</span>` : esc(m[0]);
          i += m[0].length;
          continue outer;
        }
      }
      out += esc(src[i]);
      i += 1;
    }
    return out;
  }

  const R = (source, flags = '') => new RegExp(source, flags + 'y');

  const HTML_RULES = [
    [R('<!--[\\s\\S]*?-->'), 't-com'],
    [R('<!DOCTYPE[^>]*>', 'i'), 't-punc'],
    [R('<\\/?[a-zA-Z][\\w:-]*'), 't-tag'],
    [R('"[^"]*"|\'[^\']*\''), 't-str'],
    [R('[a-zA-Z_:][\\w:.-]*(?=\\s*=)'), 't-attr'],
    [R('\\/?>'), 't-punc'],
    [R('&[a-zA-Z#0-9]+;'), 't-num']
  ];

  const JS_RULES = [
    [R('\\/\\/[^\\n]*'), 't-com'],
    [R('\\/\\*[\\s\\S]*?\\*\\/'), 't-com'],
    [R('`(?:\\\\.|[^`\\\\])*`|"(?:\\\\.|[^"\\\\])*"|\'(?:\\\\.|[^\'\\\\])*\''), 't-str'],
    [R('\\b(?:const|let|var|function|return|if|else|for|while|do|switch|case|break|continue|new|class|extends|import|export|from|default|async|await|try|catch|finally|throw|typeof|instanceof|of|in|this|null|undefined|true|false|void|delete|static|get|set|yield)\\b'), 't-kw'],
    [R('\\b\\d+(?:\\.\\d+)?\\b'), 't-num'],
    [R('[a-zA-Z_$][\\w$]*(?=\\s*\\()'), 't-fn'],
    [R('[{}()\\[\\];,.]'), 't-punc'],
    [R('=>|===|!==|==|!=|<=|>=|&&|\\|\\||\\?\\?|[+\\-*/%<>=!?:]'), 't-punc']
  ];

  function highlightCss(src) {
    let out = '';
    let i = 0;
    let depth = 0;
    const n = src.length;

    while (i < n) {
      if (src.startsWith('/*', i)) {
        const end = src.indexOf('*/', i + 2);
        const stop = end < 0 ? n : end + 2;
        out += `<span class="t-com">${esc(src.slice(i, stop))}</span>`;
        i = stop;
        continue;
      }

      const ch = src[i];

      if (ch === '"' || ch === "'") {
        let j = i + 1;
        while (j < n && src[j] !== ch) {
          if (src[j] === '\\') j += 1;
          j += 1;
        }
        out += `<span class="t-str">${esc(src.slice(i, j + 1))}</span>`;
        i = j + 1;
        continue;
      }

      if (ch === '{') {
        depth += 1;
        out += '<span class="t-punc">{</span>';
        i += 1;
        continue;
      }

      if (ch === '}') {
        depth = Math.max(0, depth - 1);
        out += '<span class="t-punc">}</span>';
        i += 1;
        continue;
      }

      if (depth === 0) {
        const brace = src.indexOf('{', i);
        if (brace < 0) {
          out += `<span class="t-sel">${esc(src.slice(i))}</span>`;
          break;
        }
        out += `<span class="t-sel">${esc(src.slice(i, brace))}</span>`;
        i = brace;
        continue;
      }

      if (ch === ';') {
        out += '<span class="t-punc">;</span>';
        i += 1;
        continue;
      }

      const prop = /^(\s*)(--?[a-zA-Z][\w-]*|[a-zA-Z][\w-]*)(\s*):/.exec(src.slice(i));
      if (prop) {
        out += prop[1] + `<span class="t-prop">${esc(prop[2])}</span>` + prop[3] + '<span class="t-punc">:</span>';
        i += prop[0].length;
        continue;
      }

      let j = i;
      while (j < n && src[j] !== ';' && src[j] !== '}') {
        if (src[j] === '"' || src[j] === "'") {
          const q = src[j];
          j += 1;
          while (j < n && src[j] !== q) j += 1;
        }
        j += 1;
      }
      const value = src.slice(i, j);
      const painted = esc(value)
        .replace(/(#[0-9a-fA-F]{3,8}\b)/g, '<span class="t-num">$1</span>')
        .replace(/\b(\d+(?:\.\d+)?)(px|rem|em|%|vh|vw|s|ms|fr|deg|ch)?\b/g, '<span class="t-num">$1$2</span>')
        .replace(/@[a-zA-Z-]+/g, '<span class="t-kw">$&</span>');
      out += `<span class="t-val">${painted}</span>`;
      i = j;
    }
    return out;
  }

  function highlightBash(src) {
    return src.split('\n').map((line) => {
      const trimmed = line.trimStart();
      if (trimmed.startsWith('#')) return `<span class="t-com">${esc(line)}</span>`;
      const indent = line.slice(0, line.length - trimmed.length);
      const m = /^([\w./-]+)([\s\S]*)$/.exec(trimmed);
      if (!m) return esc(line);
      const tail = esc(m[2]).replace(
        /(\s)(-{1,2}[\w-]+)/g,
        '$1<span class="t-flag">$2</span>'
      );
      return indent + `<span class="t-cmd">${esc(m[1])}</span>` + tail;
    }).join('\n');
  }

  function codeHtml(code, lang) {
    const map = { html: HTML_RULES, js: JS_RULES, bash: null };
    if (lang === 'css') return highlightCss(code);
    if (lang === 'bash') return highlightBash(code);
    if (map[lang]) return runScan(code, map[lang]);
    return esc(code);
  }

  function icon(name, cls = 'ic') {
    return `<svg class="${cls}" aria-hidden="true" focusable="false"><use href="#i-${name}"></use></svg>`;
  }

  /* Escape text, then mark inline tag references (e.g. <p>, </section>) as code. */
  function richText(text) {
    return esc(text).replace(
      /&lt;(\/?[a-zA-Z][\w:-]*)((?:\s[^&]*?)?)&gt;/g,
      (m, tag, attrs) => `<code>&lt;${tag}${attrs}&gt;</code>`
    );
  }

  function chips(blocks) {
    let words = 0;
    let codes = 0;
    blocks.forEach((b) => {
      codes += b.t === 'code' ? 1 : 0;
      if (b.t === 'p' || b.t === 'note') words += b.text.split(/\s+/).length;
      if (b.t === 'list') words += b.items.join(' ').split(/\s+/).length;
      if (b.t === 'table') words += 20 * (b.rows.length + 1);
    });
    return { words, codes };
  }

  /* ------------------------------------------------------------------------
     Sidebar tree
     ------------------------------------------------------------------------ */

  const STORAGE = 'pw1.tree.open';

  function readOpen() {
    try {
      const raw = localStorage.getItem(STORAGE);
      return raw ? new Set(JSON.parse(raw)) : new Set();
    } catch (e) {
      return new Set();
    }
  }

  function writeOpen(set) {
    try {
      localStorage.setItem(STORAGE, JSON.stringify(Array.from(set)));
    } catch (e) { /* storage unavailable */ }
  }

  const openChapters = readOpen();

  function buildTree() {
    const tree = $('#tree');
    if (!tree) return;
    tree.innerHTML = C.chapters.map((ch) => {
      const panelId = `tree-panel-${ch.num}`;
      const open = openChapters.has(ch.id);
      const sections = ch.sections.map((s) => {
        const subs = s.subs.map((ss) => `
          <a class="tree-link" href="#/materi/${ss.id}" data-page="${ss.id}"><span class="tnum">${esc(ss.num)}</span>${esc(ss.title)}</a>`).join('');
        return `
          <a class="tree-link" href="#/materi/${s.id}" data-page="${s.id}"><span class="tnum">${esc(s.num)}</span>${esc(s.title)}</a>
          ${subs ? `<div class="tree-sub">${subs}</div>` : ''}`;
      }).join('');

      return `
      <div class="tree-chapter">
        <button class="tree-toggle" type="button" data-chapter-toggle="${ch.id}"
                aria-expanded="${open}" aria-controls="${panelId}">
          <span class="tree-num">${String(ch.num).padStart(2, '0')}</span>
          <span class="tree-title">${esc(ch.title)}</span>
          ${icon('chevron', 'ic tree-chevron')}
        </button>
        <div class="tree-panel" id="${panelId}" ${open ? '' : 'hidden'}>
          <a class="tree-overview" href="#/materi/${ch.id}" data-page="${ch.id}">
            ${icon('book')} <span>Ikhtisar bab</span>
          </a>
          ${sections}
        </div>
      </div>`;
    }).join('');
  }

  function toggleChapter(id, force) {
    const btn = $(`[data-chapter-toggle="${id}"]`);
    if (!btn) return;
    const panel = document.getElementById(btn.getAttribute('aria-controls'));
    const open = typeof force === 'boolean' ? force : btn.getAttribute('aria-expanded') !== 'true';
    btn.setAttribute('aria-expanded', String(open));
    if (panel) panel.hidden = !open;
    if (open) openChapters.add(id);
    else openChapters.delete(id);
    writeOpen(openChapters);
  }

  function syncTree() {
    $$('#tree [data-page]').forEach((a) => {
      if (a.dataset.page === state.activeId) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });

    const page = state.activeId ? pageById.get(state.activeId) : null;
    if (page) {
      const btn = $(`[data-chapter-toggle="${page.chapterId}"]`);
      if (btn && btn.getAttribute('aria-expanded') !== 'true') toggleChapter(page.chapterId, true);
    }

    const current = $('#tree [aria-current="page"]');
    if (current && window.innerWidth > 900) {
      const scroller = $('#sidebar-scroll');
      const cRect = current.getBoundingClientRect();
      const sRect = scroller.getBoundingClientRect();
      if (cRect.top < sRect.top + 8 || cRect.bottom > sRect.bottom - 8) {
        scroller.scrollTop += cRect.top - sRect.top - sRect.height / 2;
      }
    }
  }

  function markSidebarExtras(routeName) {
    $$('.sidebar-extra-link').forEach((a) => {
      const target = a.getAttribute('href').replace('#/', '');
      if (target === routeName) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
  }

  function setNav(name) {
    $$('.header-nav a').forEach((a) => {
      if (a.dataset.nav === name) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
  }

  /* ------------------------------------------------------------------------
     Drawer
     ------------------------------------------------------------------------ */

  function openDrawer() {
    sidebar.classList.add('is-open');
    scrim.hidden = false;
    requestAnimationFrame(() => scrim.classList.add('is-open'));
    menuBtn.setAttribute('aria-expanded', 'true');
    menuBtn.setAttribute('aria-label', 'Tutup daftar materi');
    document.body.style.overflow = 'hidden';
  }

  function closeDrawer() {
    sidebar.classList.remove('is-open');
    scrim.classList.remove('is-open');
    menuBtn.setAttribute('aria-expanded', 'false');
    menuBtn.setAttribute('aria-label', 'Buka daftar materi');
    document.body.style.overflow = '';
    window.setTimeout(() => {
      if (!sidebar.classList.contains('is-open')) scrim.hidden = true;
    }, 240);
  }

  /* Desktop: the same button collapses the sidebar instead of opening a drawer. */
  const isDesktop = () => window.matchMedia('(min-width: 901px)').matches;
  const SIDEBAR_STORAGE = 'pw1.sidebar.hidden';

  function syncMenuButton() {
    const collapsed = layoutEl.classList.contains('is-collapsed');
    if (isDesktop()) {
      menuBtn.setAttribute('aria-expanded', String(!collapsed));
      menuBtn.setAttribute('aria-label', collapsed ? 'Tampilkan daftar materi' : 'Sembunyikan daftar materi');
      document.body.classList.toggle('sidebar-hidden', collapsed);
    } else {
      const open = sidebar.classList.contains('is-open');
      menuBtn.setAttribute('aria-expanded', String(open));
      menuBtn.setAttribute('aria-label', open ? 'Tutup daftar materi' : 'Buka daftar materi');
      document.body.classList.remove('sidebar-hidden');
    }
  }

  function setSidebarCollapsed(collapsed) {
    layoutEl.classList.toggle('is-collapsed', collapsed);
    document.body.classList.toggle('sidebar-hidden', collapsed && isDesktop());
    try {
      localStorage.setItem(SIDEBAR_STORAGE, collapsed ? '1' : '0');
    } catch (e) { /* storage unavailable */ }
    syncMenuButton();
  }

  menuBtn?.addEventListener('click', () => {
    if (isDesktop()) {
      setSidebarCollapsed(!layoutEl.classList.contains('is-collapsed'));
      return;
    }
    if (sidebar.classList.contains('is-open')) closeDrawer();
    else openDrawer();
  });
  $('#sidebar-close')?.addEventListener('click', () => {
    if (isDesktop()) setSidebarCollapsed(true);
    else closeDrawer();
  });
  scrim?.addEventListener('click', closeDrawer);

  $('#tree')?.addEventListener('click', (e) => {
    const toggle = e.target.closest('[data-chapter-toggle]');
    if (toggle) {
      toggleChapter(toggle.dataset.chapterToggle);
      return;
    }
    if (e.target.closest('a') && window.innerWidth <= 900) closeDrawer();
  });

  /* ------------------------------------------------------------------------
     Router
     ------------------------------------------------------------------------ */

  function parseRoute() {
    const raw = (location.hash || '').replace(/^#\/?/, '');
    if (!raw) return { name: 'home' };
    const parts = raw.split('/').filter(Boolean).map(decodeURIComponent);
    const head = parts[0];
    if (head === 'materi' && parts[1]) return { name: 'materi', id: parts[1], anchor: parts[2] || null };
    if (['pengantar', 'pustaka', 'biografi', 'tentang', 'video', 'profil'].includes(head)) return { name: head };
    return { name: 'notfound' };
  }

  function pageHref(id) {
    return `#/materi/${id}`;
  }

  function render() {
    const route = parseRoute();
    state.route = route;
    state.activeId = route.name === 'materi' ? route.id : null;

    let html = '';
    let title = C.meta.title;

    if (route.name === 'home') {
      html = homeHTML();
    } else if (route.name === 'materi') {
      const page = pageById.get(route.id);
      if (page) {
        html = articleHTML(page);
        title = `${page.kind === 'chapter' ? page.chapterLabel : page.num} ${page.title} — ${C.meta.title}`;
      } else {
        html = notFoundHTML();
      }
    } else if (route.name === 'pengantar') {
      html = pengantarHTML();
      title = `Kata Pengantar — ${C.meta.title}`;
    } else if (route.name === 'pustaka') {
      html = pustakaHTML();
      title = `Daftar Pustaka — ${C.meta.title}`;
    } else if (route.name === 'video') {
      html = videoHTML();
      title = `Video Belajar — ${C.meta.title}`;
    } else if (route.name === 'biografi') {
      html = biografiHTML();
      title = `Biografi Penulis — ${C.meta.title}`;
    } else if (route.name === 'tentang') {
      html = tentangHTML();
      title = `Tentang E-Tutorial — ${C.meta.title}`;
    } else if (route.name === 'profil') {
      html = profilHTML();
      title = `Profil Mahasiswa — ${C.meta.title}`;
    } else {
      html = notFoundHTML();
    }

    view.innerHTML = html;
    document.title = title;

    const nav = route.name === 'home' ? 'home'
      : route.name === 'tentang' ? 'tentang'
      : route.name === 'materi' ? 'materi'
      : route.name === 'video' ? 'video'
      : route.name === 'pustaka' ? 'pustaka'
      : route.name === 'profil' ? 'profil'
      : null;
    setNav(nav);
    markSidebarExtras(route.name);
    syncTree();

    if (route.name === 'profil') mountProfil();
    mountPreviewFrames();

    if (route.anchor) {
      const target = document.getElementById(route.anchor);
      if (target) target.scrollIntoView({ block: 'start' });
    } else {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }

  function notFoundHTML() {
    return `<div class="state">
      <h1>Materi tidak ditemukan</h1>
      <p>Halaman yang Anda tuju belum tersedia. Silakan pilih materi dari daftar di samping.</p>
      <a class="btn btn-primary" href="#/">${icon('home')}Kembali ke beranda</a>
    </div>`;
  }

  /* ------------------------------------------------------------------------
     Home
     ------------------------------------------------------------------------ */

  const HERO_SNIPPET = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <title>Profil Mahasiswa</title>
</head>
<body>
  <header>
    <h1>Profil Mahasiswa</h1>
  </header>
  <main>
    <p>Halo, saya belajar web.</p>
  </main>
</body>
</html>`;

  function chapterCard(ch) {
    return `<a class="chapter-card" href="${pageHref(ch.id)}">
      <span class="chapter-num">${ch.num}</span>
      <div class="chapter-body">
        <div class="chapter-kicker">${esc(ch.phase)} · ${ch.counts.materials} materi</div>
        <h3>${esc(ch.title)}</h3>
        <p>${esc(ch.desc || '')}</p>
        <div class="chapter-foot">
          <span>${ch.counts.sections} subbab</span><span class="dot"></span>
          <span>${ch.counts.codes} contoh kode</span>
        </div>
      </div>
      <span class="chapter-go">${icon('arrow-right')}</span>
    </a>`;
  }

  function homeHTML() {
    const s = C.meta.stats;

    const steps = [
      ['Fondasi', 'Memahami cara kerja web, peran frontend dan backend, serta menyiapkan editor, browser, dan Git.', '1-1'],
      ['HTML5+', 'Menyusun struktur dokumen, teks, tautan, gambar, tabel, formulir, dan elemen semantik.', '2-1'],
      ['CSS modern', 'Mengatur selector, box model, Flexbox, Grid, dan tampilan responsif.', '3-1'],
      ['CSS framework', 'Menggunakan Bootstrap 5 dan mengenal pendekatan utility-first seperti Tailwind.', '4-1'],
      ['JavaScript', 'Menulis variabel, fungsi, struktur kontrol, array, objek, dan modul ES6+.', '5-1'],
      ['DOM & event', 'Memanipulasi elemen halaman dan merespons interaksi pengguna.', '6-1'],
      ['Integrasi', 'Menggabungkan HTML, CSS framework, dan JavaScript menjadi halaman utuh.', '7-1'],
      ['Proyek akhir', 'Membangun website toko interaktif yang responsif dan siap dipublikasikan.', '8-1']
    ].map(([title, text, id], i) => `
      <div class="step">
        <span class="step-num">${String(i + 1).padStart(2, '0')}</span>
        <div class="step-body">
          <h3><a href="${pageHref(id)}">${title}</a></h3>
          <p>${text}</p>
        </div>
      </div>`).join('');

    return `<div class="home fade-in">
      <section class="home-hero">
        <div class="hero-inner">
          <div class="hero-copy hero-enter">
            <span class="eyebrow">Pemrograman Web 1 · Kelas 05TPLP020</span>
            <h1>Belajar web dari <em>struktur</em> sampai <span class="underline">interaksi</span>.</h1>
            <p class="hero-lead">E-tutorial sepuluh bab yang menuntun dari dasar HTML, CSS, dan JavaScript sampai proyek akhir website toko yang interaktif dan responsif.</p>
            <div class="hero-actions">
              <a class="btn btn-primary" href="${pageHref('1-1')}">Mulai dari BAB 1 ${icon('arrow-right')}</a>
              <a class="btn btn-ghost" href="#/pengantar">${icon('book')}Baca pengantar</a>
            </div>
            <div class="hero-facts">
              <span><strong>${s.chapters}</strong> bab</span>
              <span><strong>${s.subsections}</strong> sub-subbab</span>
              <span><strong>${s.codeLines.toLocaleString('id-ID')}</strong> baris kode</span>
            </div>
          </div>

          <div class="hero-art">
            <div class="artifact">
              <div class="artifact-top">
                <span class="artifact-dots"><i></i><i></i><i></i></span>
                <span class="artifact-file">index.html</span>
                <span class="artifact-status">Live</span>
              </div>
              <div class="artifact-code"><pre><code>${codeHtml(HERO_SNIPPET, 'html')}</code></pre></div>
              <div class="artifact-result">
                <div class="artifact-result-top">${icon('play')}Hasil di browser</div>
                <img src="assets/img/hasil/landing-bootstrap.webp" alt="Contoh landing page hasil praktikum dengan navbar biru dan tiga kartu materi" width="1200" height="575">
              </div>
            </div>
          </div>
        </div>
      </section>

      <section class="stats" aria-label="Ringkasan materi">
        <div class="stats-inner">
          <div class="stat"><strong>${s.chapters}</strong><span>Bab materi</span></div>
          <div class="stat"><strong>${s.sections}</strong><span>Subbab</span></div>
          <div class="stat"><strong>${s.materials}</strong><span>Halaman materi</span></div>
          <div class="stat"><strong>108</strong><span>Contoh kode</span></div>
        </div>
      </section>

      <section class="home-section" id="daftar-bab">
        <div class="section-head">
          <div class="section-head-text">
            <span class="section-eyebrow">Daftar materi</span>
            <h2>Sepuluh bab, satu alur belajar.</h2>
            <p>Urutan bab mengikuti struktur makalah: dari konsep dasar, HTML, CSS, framework, JavaScript, DOM, integrasi, proyek akhir, tren terbaru, sampai penutup.</p>
          </div>
          <a class="section-link" href="${pageHref('bab-1')}">Lihat ikhtisar BAB 1 ${icon('arrow-right')}</a>
        </div>
        <div class="chapter-grid">
          ${C.chapters.map(chapterCard).join('')}
        </div>
      </section>

      <section class="home-section">
        <div class="flow">
          <aside class="flow-aside">
            <span class="section-eyebrow">Alur belajar</span>
            <h2>Delapan tahap yang saling menyambung.</h2>
            <p>Setiap tahap dibangun di atas tahap sebelumnya. Ikuti berurutan, atau lompat langsung ke bagian yang Anda butuhkan.</p>
            <a class="section-link" href="${pageHref('1-5')}">Baca alur lengkap ${icon('arrow-right')}</a>
          </aside>
          <div class="steps">${steps}</div>
        </div>
      </section>

      <section class="home-section">
        <div class="section-head">
          <div class="section-head-text">
            <span class="section-eyebrow">Hasil praktikum</span>
            <h2>Yang akan Anda bangun.</h2>
            <p>Sembilan proyek contoh pada dokumen sumber dijalankan ulang dan dapat dicoba langsung dari halaman materi.</p>
          </div>
          <a class="section-link" href="${pageHref('8-6-3')}">Lihat proyek akhir ${icon('arrow-right')}</a>
        </div>
        <div class="showcase">
          <a class="showcase-card" href="${pageHref('2-5-6')}">
            <div class="showcase-visual"><img src="assets/img/hasil/hasil-profil.webp" alt="Halaman profil mahasiswa" width="1200" height="569" loading="lazy"></div>
            <div class="showcase-body">
              <span>BAB 2</span>
              <h3>Halaman profil mahasiswa</h3>
              <p>HTML semantik dengan foto, daftar pendidikan, keahlian, dan kontak.</p>
            </div>
          </a>
          <a class="showcase-card" href="${pageHref('7-2-5')}">
            <div class="showcase-visual"><img src="assets/img/hasil/portofolio.webp" alt="Website portofolio dengan hero biru" width="1200" height="693" loading="lazy"></div>
            <div class="showcase-body">
              <span>BAB 7</span>
              <h3>Website portofolio</h3>
              <p>Integrasi Bootstrap, CSS buatan sendiri, dan JavaScript untuk navigasi.</p>
            </div>
          </a>
          <a class="showcase-card" href="${pageHref('8-6-3')}">
            <div class="showcase-visual"><img src="assets/img/hasil/toko-desktop.webp" alt="Toko Mini dengan tiga kartu produk dan keranjang" width="1200" height="795" loading="lazy"></div>
            <div class="showcase-body">
              <span>BAB 8</span>
              <h3>Toko Mini</h3>
              <p>Proyek akhir: katalog produk, keranjang belanja, dan total otomatis.</p>
            </div>
          </a>
        </div>
      </section>

      <section class="cta-band">
        <div>
          <h2>Mulai dari halaman pertama, lanjutkan sampai proyek akhir.</h2>
          <p>Seluruh materi berasal dari makalah UTS Kelompok 8 dan disusun ulang sebagai e-tutorial interaktif.</p>
        </div>
        <a class="btn btn-primary" href="${pageHref('1-1')}">Masuk ke materi ${icon('arrow-right')}</a>
      </section>
    </div>`;
  }

  /* ------------------------------------------------------------------------
     Article
     ------------------------------------------------------------------------ */

  function crumbsHTML(page) {
    const parts = ['<a href="#/">Beranda</a>'];

    if (page.kind === 'chapter') {
      parts.push(`<span aria-current="page">${esc(page.chapterLabel)}</span>`);
      return `<nav class="crumbs" aria-label="Breadcrumb">${parts.join('')}</nav>`;
    }

    parts.push(`<a href="${pageHref(page.chapterId)}">${esc(page.chapterLabel)}</a>`);

    if (page.kind === 'section') {
      parts.push(`<span aria-current="page">${esc(page.num)} ${esc(page.title)}</span>`);
      return `<nav class="crumbs" aria-label="Breadcrumb">${parts.join('')}</nav>`;
    }

    const ch = chapterById.get(page.chapterId);
    const sec = ch && ch.sections.find((s) => s.id === page.sectionId);
    if (sec) parts.push(`<a class="crumb-mid" href="${pageHref(sec.id)}">${esc(sec.num)} ${esc(sec.title)}</a>`);
    parts.push(`<span aria-current="page">${esc(page.num)} ${esc(page.title)}</span>`);
    return `<nav class="crumbs" aria-label="Breadcrumb">${parts.join('')}</nav>`;
  }

  function pagerHTML(page) {
    const prev = page.prev ? pageById.get(page.prev) : null;
    const next = page.next ? pageById.get(page.next) : null;

    const link = (p, dir) => {
      if (!p) return `<div class="pager-link pager-link--empty pager-link--${dir}"><small>${dir === 'prev' ? 'Awal materi' : 'Akhir materi'}</small><strong>${dir === 'prev' ? 'Ini halaman pertama' : 'Tidak ada materi berikutnya'}</strong></div>`;
      const label = p.kind === 'chapter' ? p.chapterLabel : p.num;
      return `<a class="pager-link pager-link--${dir}" href="${pageHref(p.id)}">
        <small>${dir === 'prev' ? icon('arrow-left') + 'Sebelumnya' : 'Berikutnya' + icon('arrow-right')}</small>
        <strong>${esc(label)} — ${esc(p.title)}</strong>
      </a>`;
    };

    return `<nav class="pager" aria-label="Navigasi materi">${link(prev, 'prev')}${link(next, 'next')}</nav>`;
  }

  function outlineHTML(ch) {
    return `<section class="outline" aria-label="Daftar subbab">
      <h2 class="outline-label">Subbab dalam bab ini</h2>
      <div class="outline-list">
        ${ch.sections.map((s) => `<a class="outline-item" href="${pageHref(s.id)}">
          <span class="outline-num">${esc(s.num)}</span>
          <span class="outline-body">
            <strong>${esc(s.title)}</strong>
            <span>${s.subs.length ? `${s.subs.length} sub-subbab` : 'Materi tunggal'}</span>
          </span>
          ${icon('arrow-right')}
        </a>`).join('')}
      </div>
    </section>`;
  }

  function articleHTML(page) {
    const ch = chapterById.get(page.chapterId);
    const info = chips(page.blocks);
    const isChapter = page.kind === 'chapter';
    const codeCount = isChapter ? ch.counts.codes : info.codes;
    const readMins = Math.max(2, Math.round(info.words / 180));
    const eyebrow = isChapter
      ? `<span>Ikhtisar bab</span>`
      : `<span class="chip-bab">${esc(page.chapterLabel)}</span>${ch.tags.map((t) => `<span>${esc(t)}</span>`).join('<span>·</span>')}`;

    const lead = isChapter && ch.desc ? `<p class="page-lead">${esc(ch.desc)}</p>` : '';

    return `<div class="article-shell fade-in">
      <article class="article">
        ${crumbsHTML(page)}
        <header class="article-head">
          <p class="page-eyebrow">${eyebrow}</p>
          <h1 class="page-title">
            <span class="title-num">${isChapter ? esc(page.chapterLabel) : esc(page.num)}</span>
            ${esc(page.title)}
          </h1>
          ${lead}
          <div class="page-meta">
            <span class="meta-chip">${icon('book')}${isChapter ? `${ch.counts.sections} subbab · ${ch.counts.subsections} sub-subbab` : `Materi ${pageIndex.get(page.id) + 1} dari ${total}`}</span>
            <span class="meta-chip">${icon('clock')}${isChapter ? `${ch.counts.materials} materi` : `${readMins} menit baca`}</span>
            ${codeCount ? `<span class="meta-chip">${icon('code')}${codeCount} blok kode</span>` : ''}
            ${ch.phase ? `<span class="meta-chip">${icon('layers')}${esc(ch.phase)}</span>` : ''}
          </div>
        </header>

        <div class="prose">
          ${blocksHTML(page.blocks)}
        </div>

        ${isChapter ? outlineHTML(ch) : ''}
        ${pagerHTML(page)}
      </article>
    </div>`;
  }

  /* ------------------------------------------------------------------------
     Blocks
     ------------------------------------------------------------------------ */

  function codeCardHTML(block) {
    const lang = block.lang || 'text';
    const preview = block.preview;
    return `<div class="code-card" data-lang="${attr(lang)}">
      <div class="code-head">
        <span class="code-lang">${esc(LABELS[lang] || lang)}</span>
        <button class="code-copy" type="button" data-copy aria-label="Salin kode">
          ${icon('copy')}<span>Salin</span>
        </button>
      </div>
      <pre><code>${codeHtml(block.code, lang)}</code></pre>
    </div>
    ${preview ? previewHTML(preview) : ''}`;
  }

  function previewHTML(preview) {
    const kind = preview.kind || 'live';
    const titles = {
      live: 'Hasil kode di atas',
      console: 'Hasil di console',
      tree: 'Struktur folder',
      shell: 'Perintah terminal',
      title: 'Hasil di tab browser',
    };
    return `<div class="preview" data-preview data-kind="${attr(kind)}" data-src="${attr(preview.src)}">
      <div class="preview-head">
        <p class="preview-title">${icon('play')}${esc(titles[kind] || titles.live)} <span>${esc(preview.label)}</span></p>
        <div class="preview-actions">
          ${kind === 'live' ? `<button class="preview-btn" type="button" data-phone aria-pressed="false" aria-label="Tampilkan pratinjau dalam lebar ponsel">${icon('phone')}<span>Ponsel</span></button>` : ''}
          <button class="preview-btn" type="button" data-reload aria-label="Muat ulang pratinjau">${icon('refresh')}<span>Muat ulang</span></button>
          <a class="preview-btn" href="${attr(preview.src)}" target="_blank" rel="noopener" aria-label="Buka pratinjau di tab baru">${icon('external')}<span>Tab baru</span></a>
        </div>
      </div>
      ${preview.note ? `<p class="preview-note">${icon('info')}${esc(preview.note)}</p>` : ''}
      <div class="preview-stage">
        <iframe title="Pratinjau ${attr(preview.label)}" loading="lazy" data-frame></iframe>
        <div class="preview-fallback">
          ${preview.poster ? `<img src="${attr(preview.poster)}" alt="${attr(preview.label)}" loading="lazy" width="700" height="400">` : ''}
          <span>Menyiapkan pratinjau…</span>
        </div>
      </div>
    </div>`;
  }

  function imgGroupHTML(imgs) {
    const pair = imgs.length === 2 && /ponsel|mobile/i.test(imgs[1].label);
    const cls = pair ? 'shots shots--pair' : imgs.length > 1 ? 'shots shots--2' : 'shots';

    const figure = (b) => {
      const phone = /ponsel|mobile/i.test(b.label);
      return `<figure class="shot${phone ? ' shot--phone' : ''}">
        <figcaption class="shot-label">${esc(b.label)}</figcaption>
        <div class="shot-frame">
          <div class="shot-chrome">
            <span class="shot-dots"><i></i><i></i><i></i></span>
            <span class="shot-url">${phone ? 'localhost — 390px' : 'localhost/index.html'}</span>
          </div>
          <img src="${attr(b.src)}" alt="${attr(b.alt || b.label)}" loading="lazy" decoding="async">
        </div>
      </figure>`;
    };

    return `<div class="${cls}">${imgs.map(figure).join('')}</div>`;
  }

  function tableHTML(b) {
    return `<div class="table-wrap"><table>
      <thead><tr>${b.head.map((c) => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead>
      <tbody>${b.rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody>
    </table></div>`;
  }

  function blocksHTML(blocks) {
    const out = [];
    let i = 0;
    while (i < blocks.length) {
      const b = blocks[i];

      if (b.t === 'img') {
        const imgs = [];
        while (i < blocks.length && blocks[i].t === 'img') {
          imgs.push(blocks[i]);
          i += 1;
        }
        out.push(imgGroupHTML(imgs));
        continue;
      }

      if (b.t === 'p') {
        const next = blocks[i + 1];
        const label = /^[a-z]\.\s+\S/.test(b.text) && b.text.length < 90 && next && next.t === 'code';
        out.push(label ? `<h3 class="prose-h">${esc(b.text)}</h3>` : `<p>${richText(b.text)}</p>`);
      }
      else if (b.t === 'code') out.push(codeCardHTML(b));
      else if (b.t === 'list') {
        const tag = b.ordered ? 'ol' : 'ul';
        out.push(`<${tag}>${b.items.map((it) => `<li>${richText(it)}</li>`).join('')}</${tag}>`);
      } else if (b.t === 'table') out.push(tableHTML(b));
      else if (b.t === 'note') {
        out.push(`<p class="note-source">${b.kind === 'source' ? '' : '<strong>Catatan penyusun: </strong>'}${richText(b.text)}</p>`);
      }

      i += 1;
    }
    return out.join('\n');
  }

  /* ------------------------------------------------------------------------
     Preview frames + copy
     ------------------------------------------------------------------------ */

  function mountPreviewFrames() {
    $$('.preview[data-preview]').forEach((box) => {
      if (box.dataset.mounted === '1') return;
      const frame = $('[data-frame]', box);
      if (!frame) return;
      box.dataset.mounted = '1';
      const fallback = $('.preview-fallback span', box);
      frame.addEventListener('load', () => {
        box.classList.add('is-loaded');
      });
      frame.addEventListener('error', () => {
        if (fallback) fallback.textContent = 'Pratinjau tidak dapat dimuat. Buka di tab baru untuk melihat hasilnya.';
      });
      frame.src = box.dataset.src;
    });
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (e) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (err) { ok = false; }
      ta.remove();
      return ok;
    }
  }

  document.addEventListener('click', async (e) => {
    const copyBtn = e.target.closest('[data-copy]');
    if (copyBtn) {
      const card = copyBtn.closest('.code-card');
      const code = card ? $('code', card) : null;
      if (!code) return;
      const ok = await copyText(code.textContent);
      const label = $('span', copyBtn);
      copyBtn.classList.toggle('is-copied', ok);
      copyBtn.setAttribute('aria-label', ok ? 'Kode berhasil disalin' : 'Gagal menyalin kode');
      copyBtn.innerHTML = `${icon(ok ? 'check' : 'copy')}<span>${ok ? 'Tersalin' : 'Gagal'}</span>`;
      if (label) label.textContent = ok ? 'Tersalin' : 'Gagal';
      window.setTimeout(() => {
        copyBtn.classList.remove('is-copied');
        copyBtn.setAttribute('aria-label', 'Salin kode');
        copyBtn.innerHTML = `${icon('copy')}<span>Salin</span>`;
      }, 1800);
      return;
    }

    const phoneBtn = e.target.closest('[data-phone]');
    if (phoneBtn) {
      const box = phoneBtn.closest('.preview');
      if (box) {
        const on = box.classList.toggle('is-phone');
        phoneBtn.setAttribute('aria-pressed', String(on));
        state.phonePreview[box] = on;
      }
      return;
    }

    const reloadBtn = e.target.closest('[data-reload]');
    if (reloadBtn) {
      const box = reloadBtn.closest('.preview');
      const frame = box && $('[data-frame]', box);
      if (frame) {
        box.classList.remove('is-loaded');
        frame.src = frame.src;
      }
      return;
    }

    const filterBtn = e.target.closest('[data-vfilter]');
    if (filterBtn) {
      const topic = filterBtn.dataset.vfilter;
      $$('[data-vfilter]').forEach((b) => b.setAttribute('aria-pressed', String(b === filterBtn)));
      let shown = 0;
      $$('.video-card').forEach((card) => {
        const show = topic === 'all' || card.dataset.topic === topic;
        card.hidden = !show;
        if (show) shown += 1;
      });
      const count = $('[data-vcount]');
      if (count) count.textContent = `Menampilkan ${shown} video`;
    }
  });

  /* ------------------------------------------------------------------------
     Video references
     ------------------------------------------------------------------------ */

  const VIDEOS = [
    { id: 'NBZ9Ro6UKV8', topic: 'html', topicLabel: 'HTML', channel: 'WPU',
      title: 'HTML Dasar : Pendahuluan HTML (1/13)',
      desc: 'Pengenalan HTML dan cara kerja halaman web.' },
    { id: '1NicaVOCXHA', topic: 'html', topicLabel: 'HTML', channel: 'WPU',
      title: 'HTML Dasar : Hello World! (2/13)',
      desc: 'Praktik menulis dokumen HTML pertama.' },
    { id: 'TM12RA6cmOQ', topic: 'html', topicLabel: 'HTML', channel: 'Kelas Terbuka',
      title: 'Belajar Web Dasar [HTML] - Episode 03 - Struktur HTML',
      desc: 'Struktur dasar dokumen HTML5.' },
    { id: 'CBuFc2nGEDo', topic: 'html', topicLabel: 'HTML', channel: 'Kelas Terbuka',
      title: 'Belajar Web Dasar [HTML] - Episode 14 - Form',
      desc: 'Membuat formulir dengan elemen HTML.' },
    { id: 'hMDJyb7VkYw', topic: 'html', topicLabel: 'HTML', channel: 'Programmer Zaman Now',
      title: 'Tutorial HTML Dasar (Bahasa Indonesia)',
      desc: 'Dasar HTML dalam satu kursus.' },
    { id: 'CleFk3BZB3g', topic: 'css', topicLabel: 'CSS', channel: 'WPU',
      title: 'CSS Dasar - 1 - Pendahuluan',
      desc: 'Pengenalan CSS dan penulisan aturan pertama.' },
    { id: 'VPaIdiPvWQM', topic: 'css', topicLabel: 'CSS', channel: 'WPU',
      title: 'CSS Layouting - #1 Display',
      desc: 'Mengatur tampilan dengan properti display.' },
    { id: '8FhmFuGLhaQ', topic: 'css', topicLabel: 'CSS', channel: 'Programmer Zaman Now',
      title: 'Tutorial CSS Dasar (Bahasa Indonesia)',
      desc: 'Dasar CSS dalam satu kursus.' },
    { id: 'RUTV_5m4VeI', topic: 'js', topicLabel: 'JavaScript', channel: 'WPU',
      title: '1. Dasar Pemrograman dengan Javascript : INTRO',
      desc: 'Pengenalan JavaScript dan cara menjalankannya.' },
    { id: 'SDROba_M42g', topic: 'js', topicLabel: 'JavaScript', channel: 'Programmer Zaman Now',
      title: 'TUTORIAL JAVASCRIPT DASAR BAHASA INDONESIA',
      desc: 'Kursus JavaScript dasar yang lengkap.' },
    { id: 'vaPutSH0sYg', topic: 'js', topicLabel: 'JavaScript', channel: 'Programmer Zaman Now',
      title: 'TUTORIAL JAVASCRIPT DOM (BAHASA INDONESIA)',
      desc: 'Mengubah halaman dengan DOM.' },
    { id: 'LkR-9Z1sle8', topic: 'framework', topicLabel: 'Framework', channel: 'WPU',
      title: 'NGOBAR#27 - Membuat Website Portfolio dengan BOOTSTRAP 5',
      desc: 'Proyek portofolio dengan Bootstrap 5.' },
    { id: 'z3slaXqmkT0', topic: 'framework', topicLabel: 'Framework', channel: 'WPU',
      title: '1. Apa itu Tailwind CSS? | Belajar Tailwind CSS',
      desc: 'Konsep utility-first di Tailwind CSS.' },
    { id: '8Ea4oq8qFtM', topic: 'framework', topicLabel: 'Framework', channel: 'WPU',
      title: 'Membuat Website Portfolio Menggunakan TAILWIND CSS 3 | NGOBAR #32',
      desc: 'Proyek portofolio dengan Tailwind CSS.' },
    { id: 'MCVkMmYL-aY', topic: 'proyek', topicLabel: 'Proyek', channel: 'WPU',
      title: 'Membuat WEBSITE Kedai Kopi RESPONSIVE dengan HTML & CSS dari 0 + Autodeploy ke WEB HOSTING',
      desc: 'Proyek website responsif dari nol.' }
  ];

  const VIDEO_TOPICS = [
    ['all', 'Semua'],
    ['html', 'HTML'],
    ['css', 'CSS'],
    ['js', 'JavaScript'],
    ['framework', 'Framework'],
    ['proyek', 'Proyek']
  ];

  function videoHTML() {
    const filters = VIDEO_TOPICS.map(([key, label], i) => `<button class="vfilter" type="button" data-vfilter="${key}" aria-pressed="${i === 0}">${label}</button>`).join('');

    const cards = VIDEOS.map((v) => `<a class="video-card" href="https://www.youtube.com/watch?v=${attr(v.id)}"
        target="_blank" rel="noopener" data-topic="${attr(v.topic)}">
      <span class="video-thumb">
        <img src="assets/img/video/${attr(v.id)}.webp" alt="Thumbnail video: ${attr(v.title)}" width="640" height="360" loading="lazy">
        <span class="video-play" aria-hidden="true">${icon('play')}</span>
      </span>
      <span class="video-body">
        <strong>${esc(v.title)}</strong>
        <span class="video-desc">${esc(v.desc)}</span>
        <span class="video-meta">${esc(v.channel)}<span aria-hidden="true">·</span>YouTube</span>
      </span>
    </a>`).join('');

    return infoShell(
      'Referensi Video',
      'Video Belajar',
      `${VIDEOS.length} video pilihan berbahasa Indonesia untuk mendalami HTML, CSS, JavaScript, dan framework CSS. Setiap video dibuka di YouTube.`,
      `<div class="video-filters">
        <div class="video-chips" role="group" aria-label="Saring video berdasarkan topik">${filters}</div>
        <p class="video-count" data-vcount>Menampilkan ${VIDEOS.length} video</p>
      </div>
      <div class="video-grid">${cards}</div>
      <p class="video-foot">Setiap kartu membuka video aslinya di YouTube pada tab baru. Thumbnail dan judul milik pemilik kanal masing-masing, dan diperlukan koneksi internet untuk menonton.</p>`,
      'info-page--wide'
    );
  }

  /* ------------------------------------------------------------------------
     Profil mahasiswa: form identitas + daftar anggota di browser
     ------------------------------------------------------------------------ */

  const PROFIL_KEY = 'pw1.profil.v1';
  const PROFIL_MAX = 30;

  let profilStore = null;
  let profilEditing = null;
  let profilUndoTimer = 0;

  const PROFIL_FIELDS = [
    { name: 'nama', label: 'Nama Mahasiswa', placeholder: 'Masukkan nama mahasiswa', autocomplete: 'name', maxlength: 60, full: true },
    { name: 'nim', label: 'NIM', placeholder: 'Masukkan NIM', inputmode: 'numeric', maxlength: 20 },
    { name: 'kelas', label: 'Kelas', placeholder: 'Masukkan kelas', maxlength: 30 },
    { name: 'prodi', label: 'Program Studi', placeholder: 'Masukkan program studi', maxlength: 60, full: true }
  ];

  function readProfil() {
    if (profilStore) return profilStore;
    profilStore = [];
    try {
      const raw = window.localStorage.getItem(PROFIL_KEY);
      if (!raw) return profilStore;
      const data = JSON.parse(raw);
      if (!Array.isArray(data)) return profilStore;
      profilStore = data.slice(0, PROFIL_MAX).map((item) => ({
        nama: String((item && item.nama) || '').trim().slice(0, 60),
        nim: String((item && item.nim) || '').trim().slice(0, 20),
        kelas: String((item && item.kelas) || '').trim().slice(0, 30),
        prodi: String((item && item.prodi) || '').trim().slice(0, 60)
      })).filter((item) => item.nama && item.nim);
    } catch (e) {
      profilStore = [];
    }
    return profilStore;
  }

  function saveProfil() {
    try {
      window.localStorage.setItem(PROFIL_KEY, JSON.stringify(profilStore || []));
      return true;
    } catch (e) {
      return false;
    }
  }

  function initialsOf(name) {
    return String(name).trim().split(/\s+/).slice(0, 2).map((w) => w[0] || '').join('').toUpperCase();
  }

  function profilHTML() {
    const fields = PROFIL_FIELDS.map((f) => `<div class="field${f.full ? ' field--full' : ''}">
            <label for="pf-${f.name}">${esc(f.label)}</label>
            <input id="pf-${f.name}" name="${f.name}" type="text" placeholder="${attr(f.placeholder)}"
              maxlength="${f.maxlength}" autocomplete="${f.autocomplete || 'off'}"${f.inputmode ? ` inputmode="${f.inputmode}"` : ''}
              aria-describedby="pf-${f.name}-err">
            <p class="field-error" id="pf-${f.name}-err" data-err="${f.name}" hidden></p>
          </div>`).join('');

    return infoShell(
      'Profile',
      'Identitas Mahasiswa',
      'Isi data anggota kelompok 8. Setelah disimpan, nama anggota langsung muncul pada daftar di bawah dan tetap tersimpan di browser ini.',
      `<section class="profil-card" aria-labelledby="profil-form-title">
        <div class="profil-card-head">
          <h2 id="profil-form-title">Data Profile</h2>
          <p>Empat isian berikut dipakai untuk identitas anggota.</p>
        </div>
        <form class="profil-form" id="profil-form" novalidate>
          ${fields}
          <p class="profil-status" data-profil-status role="status" aria-live="polite" hidden></p>
          <div class="profil-actions">
            <button class="btn btn-primary" type="submit" data-profil-submit>Simpan Profile</button>
            <button class="btn btn-ghost" type="button" data-profil-cancel hidden>Batal</button>
            <span class="profil-hint">Data disimpan hanya di perangkat ini.</span>
          </div>
        </form>
      </section>

      <section class="profil-roster" data-profil-roster hidden aria-labelledby="profil-roster-title">
        <div class="profil-roster-head">
          <h2 id="profil-roster-title">Anggota Kelompok</h2>
          <p class="profil-count" data-profil-count></p>
        </div>
        <div class="profil-grid" data-profil-grid></div>
      </section>`,
      'profil-page'
    );
  }

  function renderRoster() {
    const grid = $('[data-profil-grid]', view);
    const roster = $('[data-profil-roster]', view);
    const count = $('[data-profil-count]', view);
    if (!grid || !roster) return;

    const list = readProfil();
    roster.hidden = list.length === 0;
    if (!list.length) {
      grid.innerHTML = '';
      return;
    }

    count.textContent = `${list.length} anggota tersimpan`;
    grid.innerHTML = list.map((item) => `<article class="member-card">
        <span class="member-avatar" aria-hidden="true">${esc(initialsOf(item.nama))}</span>
        <div class="member-body">
          <strong>${esc(item.nama)}</strong>
          <span class="member-nim">NIM ${esc(item.nim)}</span>
          <span class="member-meta">${esc(item.kelas)}<span aria-hidden="true"> · </span>${esc(item.prodi)}</span>
        </div>
        <div class="member-actions">
          <button class="member-btn" type="button" data-profil-edit="${attr(item.nim)}" aria-label="Ubah data ${attr(item.nama)}">Ubah</button>
          <button class="member-btn member-btn--danger" type="button" data-profil-delete="${attr(item.nim)}" aria-label="Hapus ${attr(item.nama)} dari daftar">Hapus</button>
        </div>
      </article>`).join('');
  }

  function mountProfil() {
    const form = $('#profil-form', view);
    if (!form) return;

    profilEditing = null;
    const statusEl = $('[data-profil-status]', view);
    const submitBtn = $('[data-profil-submit]', form);
    const cancelBtn = $('[data-profil-cancel]', form);

    const setStatus = (text, kind = '', undo = null) => {
      window.clearTimeout(profilUndoTimer);
      statusEl.hidden = false;
      statusEl.className = `profil-status${kind ? ` is-${kind}` : ''}`;
      statusEl.textContent = text;
      if (!undo) return;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'profil-undo';
      btn.textContent = undo.label;
      btn.addEventListener('click', undo.run, { once: true });
      statusEl.append(' ', btn);
      profilUndoTimer = window.setTimeout(() => {
        statusEl.hidden = true;
        statusEl.textContent = '';
        statusEl.className = 'profil-status';
      }, 9000);
    };

    const clearStatus = () => {
      window.clearTimeout(profilUndoTimer);
      statusEl.hidden = true;
      statusEl.textContent = '';
      statusEl.className = 'profil-status';
    };

    const showErrors = (errors) => {
      PROFIL_FIELDS.forEach((f) => {
        const input = form.elements[f.name];
        const box = $(`[data-err="${f.name}"]`, form);
        const message = errors[f.name] || '';
        input.setAttribute('aria-invalid', message ? 'true' : 'false');
        box.textContent = message;
        box.hidden = !message;
      });
    };

    const resetForm = () => {
      profilEditing = null;
      form.reset();
      showErrors({});
      submitBtn.textContent = 'Simpan Profile';
      cancelBtn.hidden = true;
    };

    form.addEventListener('input', (event) => {
      const input = event.target;
      const box = input.name ? $(`[data-err="${input.name}"]`, form) : null;
      if (!box || input.getAttribute('aria-invalid') !== 'true') return;
      input.setAttribute('aria-invalid', 'false');
      box.hidden = true;
      box.textContent = '';
    });

    form.addEventListener('submit', (event) => {
      event.preventDefault();

      const values = {};
      PROFIL_FIELDS.forEach((f) => { values[f.name] = form.elements[f.name].value.trim(); });

      const errors = {};
      if (values.nama.length < 3) errors.nama = 'Nama minimal 3 karakter.';
      if (!values.nim) errors.nim = 'NIM wajib diisi.';
      else if (!/^\d{6,20}$/.test(values.nim)) errors.nim = 'NIM hanya berisi angka, 6–20 digit.';
      if (values.kelas.length < 2) errors.kelas = 'Kelas minimal 2 karakter.';
      if (values.prodi.length < 3) errors.prodi = 'Program studi minimal 3 karakter.';

      showErrors(errors);
      const first = PROFIL_FIELDS.find((f) => errors[f.name]);
      if (first) {
        form.elements[first.name].focus();
        return;
      }

      const list = readProfil();
      const editing = profilEditing;
      let message = '';

      if (editing) {
        const at = list.findIndex((item) => item.nim === editing);
        const clash = list.findIndex((item, i) => item.nim === values.nim && i !== at);
        if (clash >= 0) {
          showErrors({ nim: 'NIM ini sudah dipakai anggota lain.' });
          form.elements.nim.focus();
          return;
        }
        if (at >= 0) list[at] = { ...values };
        else list.unshift({ ...values });
        message = `Data ${values.nama} diperbarui.`;
      } else {
        const dup = list.findIndex((item) => item.nim === values.nim);
        if (dup >= 0) {
          list[dup] = { ...values };
          message = `NIM ${values.nim} sudah terdaftar, datanya diperbarui.`;
        } else if (list.length >= PROFIL_MAX) {
          setStatus(`Daftar sudah berisi ${PROFIL_MAX} anggota. Hapus salah satu untuk menambah yang baru.`, 'error');
          return;
        } else {
          list.push({ ...values });
          message = `${values.nama} ditambahkan ke daftar anggota.`;
        }
      }

      const saved = saveProfil();
      resetForm();
      renderRoster();
      if (saved) {
        setStatus(message, 'ok');
      } else {
        setStatus(`${message} Browser memblokir penyimpanan, jadi data hanya bertahan selama tab ini terbuka.`, 'warn');
      }

      // Bring the new member into view when the list sits below the fold.
      const roster = $('[data-profil-roster]', view);
      if (roster && !roster.hidden && roster.getBoundingClientRect().top > window.innerHeight - 80) {
        const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        roster.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
      }
    });

    cancelBtn.addEventListener('click', () => {
      resetForm();
      clearStatus();
      form.elements.nama.focus();
    });

    $('[data-profil-grid]', view)?.addEventListener('click', (event) => {
      const editBtn = event.target.closest('[data-profil-edit]');
      if (editBtn) {
        const item = readProfil().find((p) => p.nim === editBtn.dataset.profilEdit);
        if (!item) return;
        PROFIL_FIELDS.forEach((f) => { form.elements[f.name].value = item[f.name]; });
        profilEditing = item.nim;
        submitBtn.textContent = 'Perbarui Profile';
        cancelBtn.hidden = false;
        showErrors({});
        setStatus(`Mengubah data ${item.nama}. Perbarui isian lalu simpan.`);
        const card = $('.profil-card', view);
        const top = card.getBoundingClientRect().top + window.scrollY - 90;
        if (window.scrollY > top) window.scrollTo({ top, behavior: 'smooth' });
        form.elements.nama.focus({ preventScroll: true });
        return;
      }

      const delBtn = event.target.closest('[data-profil-delete]');
      if (!delBtn) return;

      const list = readProfil();
      const at = list.findIndex((p) => p.nim === delBtn.dataset.profilDelete);
      if (at < 0) return;

      const [removed] = list.splice(at, 1);
      saveProfil();
      if (profilEditing === removed.nim) resetForm();
      renderRoster();
      setStatus(`${removed.nama} dihapus dari daftar.`, '', {
        label: 'Urungkan',
        run: () => {
          list.splice(Math.min(at, list.length), 0, removed);
          saveProfil();
          renderRoster();
          setStatus(`${removed.nama} dikembalikan ke daftar.`, 'ok');
        }
      });
    });

    renderRoster();
  }

  /* ------------------------------------------------------------------------
     Back matter
     ------------------------------------------------------------------------ */

  function infoShell(eyebrow, title, lead, body, cls = '') {
    return `<div class="info-page ${cls} fade-in">
      <p class="page-eyebrow"><span class="chip-bab">${esc(eyebrow)}</span></p>
      <h1>${esc(title)}</h1>
      <p class="page-lead">${esc(lead)}</p>
      ${body}
    </div>`;
  }

  function pengantarHTML() {
    const paras = C.backmatter.kata || [];
    return infoShell(
      'Prakata',
      'Kata Pengantar',
      'Pengantar penyusunan makalah UTS mata kuliah Pemrograman Web 1, Kelompok 8.',
      `<div class="kata prose">${paras.map((p) => `<p>${esc(p)}</p>`).join('')}</div>
      <div class="lecturer">
        <span>Disusun oleh</span>
        <strong>${C.meta.authors.map((a) => a.name).join(' · ')}</strong>
        <small>${C.meta.program} · ${C.meta.class} · ${C.meta.year}</small>
      </div>`
    );
  }

  function pustakaHTML() {
    const refs = C.backmatter.pustaka || [];
    const body = refs.map((r) => {
      const safe = esc(r).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>');
      return `<li>${safe}</li>`;
    }).join('');

    return infoShell(
      'Referensi',
      'Daftar Pustaka',
      `${refs.length} sumber yang dirujuk dalam penyusunan materi, disalin sesuai dokumen asli.`,
      `<ul class="refs">${body}</ul>`
    );
  }

  function biografiHTML() {
    const entries = C.backmatter.biografi || [];
    const people = [];
    for (let i = 0; i < entries.length; i += 2) {
      people.push({ name: entries[i], bio: entries[i + 1] || '' });
    }

    const cards = people.map((p) => {
      const initials = p.name.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
      const author = C.meta.authors.find((a) => a.name === p.name);
      return `<div class="person">
        <span class="avatar" aria-hidden="true">${initials}</span>
        <div>
          <strong>${esc(p.name)}</strong>
          <span>${author ? `NIM ${author.nim}` : ''}</span>
          <p>${esc(p.bio)}</p>
        </div>
      </div>`;
    }).join('');

    return infoShell(
      'Penulis',
      'Biografi Penulis',
      'Dua mahasiswa Program Studi Teknik Informatika yang menyusun makalah dan e-tutorial ini.',
      `<div class="people">${cards}</div>
      <div class="lecturer">
        <span>Dosen pengampu</span>
        <strong>${C.meta.lecturer}</strong>
        <small>NIDN ${C.meta.nidn} · ${C.meta.university}</small>
      </div>`
    );
  }

  function tentangHTML() {
    const s = C.meta.stats;
    const rows = [
      ['Mata kuliah', C.meta.course],
      ['Kelas', C.meta.class],
      ['Kelompok', C.meta.group],
      ['Penulis', C.meta.authors.map((a) => `${a.name} (${a.nim})`).join('; ')],
      ['Dosen pengampu', `${C.meta.lecturer} — NIDN ${C.meta.nidn}`],
      ['Institusi', `${C.meta.program}, ${C.meta.faculty}, ${C.meta.university}`],
      ['Tahun', C.meta.year],
      ['Judul makalah', C.meta.bookTitle]
    ].map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('');

    return infoShell(
      'Tentang',
      'Tentang E-Tutorial Ini',
      'Media pembelajaran mandiri yang disusun dari makalah UTS Pemrograman Web 1.',
      `<div class="prose">
        <p>E-tutorial ini memuat ${s.chapters} bab, ${s.sections} subbab, dan ${s.subsections} sub-subbab yang disusun ulang dari dokumen makalah. Judul bab, subbab, dan sub-subbab dipertahankan sesuai urutan aslinya.</p>
        <p>Materi teori ditampilkan sebagai penjelasan. Materi praktik disusun dengan urutan penjelasan, blok kode yang dapat disalin, lalu hasil yang benar-benar dijalankan dari kode tersebut.</p>
      </div>
      <dl class="meta-list">${rows}</dl>
      <div class="lecturer">
        <span>Ringkasan materi</span>
        <strong>${s.materials} halaman · 108 contoh kode · ${s.codeLines.toLocaleString('id-ID')} baris kode</strong>
        <small>Seluruh pratinjau proyek menggunakan kode dari dokumen sumber.</small>
      </div>`
    );
  }

  /* ------------------------------------------------------------------------
     Search
     ------------------------------------------------------------------------ */

  const searchModal = $('#search-modal');
  const searchInput = $('#search-input');
  const searchResults = $('#search-results');
  const searchMeta = $('#search-meta');
  const searchEmpty = $('#search-empty');

  const searchIndex = C.pages.map((p) => {
    const ch = chapterById.get(p.chapterId);
    const texts = [];
    p.blocks.forEach((b) => {
      if (b.t === 'p' || b.t === 'note') texts.push(b.text);
      else if (b.t === 'list') texts.push(b.items.join(' '));
      else if (b.t === 'table') texts.push(b.head.join(' ') + ' ' + b.rows.map((r) => r.join(' ')).join(' '));
    });
    const text = texts.join(' ').replace(/\s+/g, ' ').trim();
    return {
      id: p.id,
      page: p,
      title: p.title,
      num: p.kind === 'chapter' ? p.chapterLabel : p.num,
      chain: [p.chapterLabel, p.sectionNum && p.kind !== 'section' ? p.sectionNum : '', p.kind === 'subsection' ? p.title : '']
        .filter(Boolean).join(' · '),
      chapterTitle: ch ? ch.title : '',
      text,
      hay: `${p.title} ${p.num || ''} ${p.chapterLabel || ''} ${ch ? ch.title : ''} ${p.sectionTitle || ''} ${text}`.toLowerCase()
    };
  });

  let searchHits = [];
  let searchActive = -1;
  let searchTimer = 0;

  function markText(raw, tokens) {
    let out = esc(raw);
    tokens.forEach((t) => {
      if (!t) return;
      const safe = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      out = out.replace(new RegExp(`(${safe})`, 'gi'), '<mark>$1</mark>');
    });
    return out;
  }

  function snippet(text, tokens) {
    if (!text) return '';
    const lower = text.toLowerCase();
    let at = -1;
    tokens.forEach((t) => {
      const i = lower.indexOf(t);
      if (i >= 0 && (at < 0 || i < at)) at = i;
    });
    if (at < 0) at = 0;
    const start = Math.max(0, at - 46);
    const slice = text.slice(start, start + 160).trim();
    return (start > 0 ? '…' : '') + slice + (start + 160 < text.length ? '…' : '');
  }

  function runSearch(q) {
    const query = q.trim().toLowerCase();
    searchActive = -1;

    if (query.length < 2) {
      searchHits = [];
      searchResults.innerHTML = '';
      searchEmpty.hidden = true;
      searchMeta.textContent = 'Ketik minimal dua huruf untuk mencari.';
      searchInput.setAttribute('aria-expanded', 'false');
      return;
    }

    const tokens = query.split(/\s+/).filter((t) => t.length > 1);
    const scored = [];

    searchIndex.forEach((item) => {
      if (!tokens.every((t) => item.hay.includes(t))) return;
      let score = 0;
      if (item.title.toLowerCase().includes(query)) score += 60;
      tokens.forEach((t) => {
        if (item.title.toLowerCase().includes(t)) score += 18;
        if (item.chapterTitle.toLowerCase().includes(t)) score += 5;
        if (item.text.toLowerCase().includes(t)) score += 4;
      });
      if (item.page.kind === 'section') score += 3;
      scored.push({ item, score });
    });

    scored.sort((a, b) => b.score - a.score || (pageIndex.get(a.item.id) - pageIndex.get(b.item.id)));
    searchHits = scored.slice(0, 24).map((s) => s.item);

    searchMeta.textContent = searchHits.length
      ? `${searchHits.length} materi cocok dengan “${q.trim()}”`
      : 'Tidak ada hasil';

    searchResults.innerHTML = searchHits.map((item, i) => `
      <li role="option" id="search-opt-${i}" aria-selected="false">
        <a class="search-result" href="${pageHref(item.id)}" data-result="${item.id}">
          <span class="search-chain">${esc(item.chain)}</span>
          <strong><span class="num">${esc(item.num)}</span>${markText(item.title, tokens)}</strong>
          <p>${markText(snippet(item.text, tokens), tokens)}</p>
        </a>
      </li>`).join('');

    searchEmpty.hidden = searchHits.length > 0;
    if (!searchHits.length) {
      searchEmpty.innerHTML = `<strong>Tidak ditemukan</strong>Coba kata kunci lain, misalnya “flexbox”, “formulir”, “event”, atau “bootstrap”.`;
    }
    searchInput.setAttribute('aria-expanded', String(searchHits.length > 0));
  }

  function setActiveResult(next) {
    if (!searchHits.length) return;
    searchActive = (next + searchHits.length) % searchHits.length;
    $$('#search-results [role="option"]').forEach((li, i) => {
      const on = i === searchActive;
      li.setAttribute('aria-selected', String(on));
      const link = $('.search-result', li);
      if (link) link.classList.toggle('is-active', on);
      if (on) {
        li.scrollIntoView({ block: 'nearest' });
        searchInput.setAttribute('aria-activedescendant', `search-opt-${i}`);
      }
    });
  }

  function openSearch() {
    if (!searchModal) return;
    state.lastFocus = document.activeElement;
    searchModal.hidden = false;
    requestAnimationFrame(() => searchModal.classList.add('is-open'));
    document.body.style.overflow = 'hidden';
    searchInput.value = '';
    runSearch('');
    searchInput.focus();
  }

  function closeSearch() {
    if (!searchModal || searchModal.hidden) return;
    searchModal.classList.remove('is-open');
    document.body.style.overflow = '';
    const finish = () => { searchModal.hidden = true; };
    window.setTimeout(finish, 180);
    if (state.lastFocus && typeof state.lastFocus.focus === 'function') state.lastFocus.focus();
  }

  function goToResult(id) {
    closeSearch();
    if (location.hash === pageHref(id)) render();
    else location.hash = pageHref(id);
  }

  $('#search-open')?.addEventListener('click', openSearch);
  $('#search-open-sidebar')?.addEventListener('click', openSearch);
  $('#search-close')?.addEventListener('click', closeSearch);

  searchModal?.addEventListener('click', (e) => {
    if (e.target === searchModal) closeSearch();
  });

  searchInput?.addEventListener('input', () => {
    window.clearTimeout(searchTimer);
    const value = searchInput.value;
    searchTimer = window.setTimeout(() => runSearch(value), 90);
  });

  searchInput?.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveResult(searchActive + 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveResult(searchActive - 1);
    } else if (e.key === 'Enter') {
      if (searchHits.length) {
        e.preventDefault();
        goToResult(searchHits[searchActive >= 0 ? searchActive : 0].id);
      }
    }
  });

  searchResults?.addEventListener('click', (e) => {
    const link = e.target.closest('[data-result]');
    if (link) {
      e.preventDefault();
      goToResult(link.dataset.result);
    }
  });

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      openSearch();
      return;
    }
    if (e.key === 'Escape') {
      if (searchModal && !searchModal.hidden) closeSearch();
      else if (sidebar.classList.contains('is-open')) closeDrawer();
    }
  });

  /* ------------------------------------------------------------------------
     Init
     ------------------------------------------------------------------------ */

  buildTree();

  window.addEventListener('hashchange', render);

  const onScroll = () => {
    if (!toTop) return;
    const show = window.scrollY > 560;
    if (show === toTop.hidden) return;
    toTop.hidden = !show;
  };
  window.addEventListener('scroll', onScroll, { passive: true });

  toTop?.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    main?.focus({ preventScroll: true });
  });

  $$('.sidebar-extra-link').forEach((a) => {
    a.addEventListener('click', () => {
      if (window.innerWidth <= 900) closeDrawer();
    });
  });

  /* Restore the desktop sidebar preference. */
  try {
    if (isDesktop() && localStorage.getItem(SIDEBAR_STORAGE) === '1') {
      layoutEl.classList.add('is-collapsed');
    }
  } catch (e) { /* storage unavailable */ }
  syncMenuButton();

  window.addEventListener('resize', () => {
    if (window.innerWidth > 900 && sidebar.classList.contains('is-open')) closeDrawer();
    syncMenuButton();
  });

  render();

})();
