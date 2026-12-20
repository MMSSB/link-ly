/**
 * Linky UI Renderer + Mobile Draggable Bottom Sheets + Scroll Shadow
 * Crisp Remix, Phosphor, and Font Awesome icons throughout.
 */

import { isSafeHttpUrl } from './store.js';

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function highlightText(text, query) {
  const safe = escapeHtml(text);
  const q = String(query || '').trim();
  if (!q || q.length < 2) return safe;
  const escapedQuery = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return safe.replace(new RegExp(`(${escapedQuery})`, 'gi'), '<mark class="search-hit">$1</mark>');
}

export function getDomain(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

export function getFaviconUrl(url) {
  const domain = getDomain(url);
  if (!domain) return '';
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`;
}

export function formatRelativeTime(ts) {
  const diff = Math.max(0, Date.now() - (ts || Date.now()));
  const sec = Math.floor(diff / 1000);
  if (sec < 60) return 'just now';
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const days = Math.floor(hr / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(ts).toLocaleDateString();
}

export function getTimeGreeting() {
  const hr = new Date().getHours();
  if (hr < 12) return 'Good Morning';
  if (hr < 18) return 'Good Afternoon';
  return 'Good Evening';
}

export function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.2s';
    setTimeout(() => el.remove(), 220);
  }, 2900);
}

/* ==========================================================================
   Opening Intro Splash, Top Progress Bar & Process Loading Animations
   ========================================================================== */
const introStartTime = performance.now();
let progressTimer = null;

export function dismissIntroSplash(minDurationMs = 520) {
  const intro = document.getElementById('app-intro');
  if (!intro || intro.classList.contains('is-done')) return;
  const elapsed = performance.now() - introStartTime;
  const delay = Math.max(0, minDurationMs - elapsed);
  setTimeout(() => {
    intro.classList.add('is-done');
    setTimeout(() => intro.remove(), 500);
  }, delay);
}

export function startPageProgress() {
  const bar = document.getElementById('page-progress-bar');
  const fill = bar?.querySelector('.page-progress-fill');
  if (!bar || !fill) return;
  clearTimeout(progressTimer);
  bar.classList.add('is-active');
  fill.style.width = '18%';
  requestAnimationFrame(() => {
    fill.style.width = '68%';
  });
}

export function finishPageProgress() {
  const bar = document.getElementById('page-progress-bar');
  const fill = bar?.querySelector('.page-progress-fill');
  if (!bar || !fill) return;
  fill.style.width = '100%';
  clearTimeout(progressTimer);
  progressTimer = setTimeout(() => {
    bar.classList.remove('is-active');
    setTimeout(() => {
      fill.style.width = '0%';
    }, 220);
  }, 220);
}

export function pulsePageTransition(containerSelector = '#main-content') {
  const el = document.querySelector(containerSelector);
  startPageProgress();
  if (el) {
    el.classList.add('is-transitioning');
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        el.classList.remove('is-transitioning');
        finishPageProgress();
      });
    });
  } else {
    finishPageProgress();
  }
}

/**
 * Wraps any async action (Firestore save, seed, comment, flag, restore)
 * with a top progress bar, Dynamic-Island process pill, and button spinner.
 */
export async function runWithProcess({ label = 'Saving…', button = null }, taskFn) {
  const pill = document.getElementById('process-pill');
  const pillText = document.getElementById('process-pill-text');
  const prevHtml = button ? button.innerHTML : null;
  const prevDisabled = button ? button.disabled : false;

  startPageProgress();
  if (pill && pillText) {
    pillText.textContent = label;
    pill.classList.add('is-visible');
  }
  if (button) {
    button.disabled = true;
    button.classList.add('is-loading');
    button.innerHTML = `<span class="spin-icon" aria-hidden="true"></span><span>${escapeHtml(label)}</span>`;
  }

  try {
    return await taskFn();
  } finally {
    finishPageProgress();
    if (pill) pill.classList.remove('is-visible');
    if (button) {
      button.disabled = prevDisabled;
      button.classList.remove('is-loading');
      if (prevHtml !== null) button.innerHTML = prevHtml;
    }
  }
}

/**
 * Floating Topbar Scroll Shadow Observer
 */
export function attachTopbarScrollShadow() {
  const topbar = document.getElementById('topbar');
  if (!topbar) return;
  const onScroll = () => {
    topbar.classList.toggle('is-scrolled', window.scrollY > 10);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
}

/**
 * Desktop Horizontal Scroll Support (Smooth Wheel + Click-and-Drag + Auto Show/Hide Arrows)
 * Also mounts an automatic smooth "Back to Top" floating button for vertical scroll.
 */
export function attachHorizontalScrollHelpers() {
  const SELECTOR = '.toc-bar, .quick-pages-strip, .tag-filter-row, .cmd-search-tabs';

  // 1. Convert vertical mouse wheel into smooth horizontal scroll when hovering an overflowing strip
  document.addEventListener(
    'wheel',
    (e) => {
      const strip = e.target.closest(SELECTOR);
      if (!strip) return;
      if (strip.scrollWidth <= strip.clientWidth + 1) return;
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        const atStart = strip.scrollLeft <= 0 && e.deltaY < 0;
        const atEnd = strip.scrollLeft + strip.clientWidth >= strip.scrollWidth - 1 && e.deltaY > 0;
        if (!atStart && !atEnd) {
          e.preventDefault();
          strip.scrollBy({ left: e.deltaY * 1.4, behavior: 'smooth' });
        }
      }
    },
    { passive: false }
  );

  // 2. Click-and-drag horizontal scrolling on desktop mouse
  let activeStrip = null;
  let startX = 0;
  let startScrollLeft = 0;
  let moved = false;

  document.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || e.target.closest('.hscroll-btn')) return;
    const strip = e.target.closest(SELECTOR);
    if (!strip || strip.scrollWidth <= strip.clientWidth + 1) return;
    activeStrip = strip;
    startX = e.pageX;
    startScrollLeft = strip.scrollLeft;
    moved = false;
  });

  window.addEventListener('mousemove', (e) => {
    if (!activeStrip) return;
    const dx = e.pageX - startX;
    if (Math.abs(dx) > 5) {
      moved = true;
      activeStrip.classList.add('is-grabbing');
      activeStrip.scrollLeft = startScrollLeft - dx;
    }
  });

  window.addEventListener('mouseup', () => {
    if (!activeStrip) return;
    activeStrip.classList.remove('is-grabbing');
    activeStrip = null;
  });

  document.addEventListener(
    'click',
    (e) => {
      if (moved && e.target.closest(SELECTOR)) {
        e.preventDefault();
        e.stopPropagation();
        moved = false;
      }
    },
    true
  );

  // 3. Auto Show/Hide Floating Back-to-Top Button
  if (!document.getElementById('scroll-top-btn')) {
    const topBtn = document.createElement('button');
    topBtn.type = 'button';
    topBtn.id = 'scroll-top-btn';
    topBtn.className = 'scroll-top-btn';
    topBtn.setAttribute('aria-label', 'Scroll to top');
    topBtn.title = 'Back to top';
    topBtn.innerHTML = '<i class="ri-arrow-up-line" aria-hidden="true"></i>';
    topBtn.addEventListener('click', () => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
    document.body.appendChild(topBtn);

    const syncTopBtn = () => {
      topBtn.classList.toggle('is-visible', window.scrollY > 340);
    };
    window.addEventListener('scroll', syncTopBtn, { passive: true });
    syncTopBtn();
  }

  // 4. Sync auto show/hide horizontal scroll buttons on resize
  window.addEventListener('resize', () => refreshHorizontalScrollButtons(), { passive: true });
}

/**
 * Enhances overflowing horizontal strips with auto show/hide smooth ‹ › buttons.
 * Safe to call repeatedly after DOM re-renders.
 */
export function refreshHorizontalScrollButtons() {
  const strips = document.querySelectorAll('.toc-bar, .quick-pages-strip, .tag-filter-row');

  for (const strip of strips) {
    if (strip.hidden || strip.offsetParent === null) continue;

    let wrap = strip.parentElement;
    if (!wrap || !wrap.classList.contains('hscroll-wrap')) {
      wrap = document.createElement('div');
      wrap.className = 'hscroll-wrap';
      // Preserve sticky positioning on the wrapper if wrapping #toc-bar
      if (strip.classList.contains('toc-bar')) {
        wrap.style.position = 'sticky';
        wrap.style.top = 'calc(var(--topbar-h) + 4px)';
        wrap.style.zIndex = '20';
        strip.style.position = 'static';
      }
      strip.parentNode.insertBefore(wrap, strip);
      wrap.appendChild(strip);

      const prevBtn = document.createElement('button');
      prevBtn.type = 'button';
      prevBtn.className = 'hscroll-btn prev is-hidden';
      prevBtn.setAttribute('aria-label', 'Scroll left');
      prevBtn.innerHTML = '<i class="ri-arrow-left-s-line" aria-hidden="true"></i>';

      const nextBtn = document.createElement('button');
      nextBtn.type = 'button';
      nextBtn.className = 'hscroll-btn next is-hidden';
      nextBtn.setAttribute('aria-label', 'Scroll right');
      nextBtn.innerHTML = '<i class="ri-arrow-right-s-line" aria-hidden="true"></i>';

      prevBtn.addEventListener('click', () => {
        strip.scrollBy({ left: -Math.max(180, strip.clientWidth * 0.65), behavior: 'smooth' });
      });
      nextBtn.addEventListener('click', () => {
        strip.scrollBy({ left: Math.max(180, strip.clientWidth * 0.65), behavior: 'smooth' });
      });

      wrap.appendChild(prevBtn);
      wrap.appendChild(nextBtn);

      const updateArrows = () => {
        const maxScroll = strip.scrollWidth - strip.clientWidth;
        prevBtn.classList.toggle('is-hidden', strip.scrollLeft <= 4);
        nextBtn.classList.toggle('is-hidden', maxScroll <= 4 || strip.scrollLeft >= maxScroll - 4);
      };

      strip.addEventListener('scroll', updateArrows, { passive: true });
      strip._updateArrows = updateArrows;
    }

    // Recompute arrow visibility after layout settles
    requestAnimationFrame(() => strip._updateArrows?.());
  }
}

/**
 * Mobile Draggable Bottom Sheet Physics for ALL <dialog class="modal">
 * Drag down on the drag pill or header on mobile (<= 900px) to dismiss smoothly.
 */
export function attachDraggableSheets() {
  const isMobile = () => window.matchMedia('(max-width: 900px)').matches;

  for (const dialog of document.querySelectorAll('dialog.modal')) {
    let startY = 0;
    let currentY = 0;
    let dragging = false;
    let startTime = 0;

    const handle = dialog.querySelector('.sheet-drag-zone');
    const header = dialog.querySelector('.modal-header, .cmd-search-header');
    const dragTargets = [handle, header].filter(Boolean);

    const onPointerDown = (e) => {
      if (!isMobile()) return;
      if (e.target.closest('button, input, a, select')) return;
      dragging = true;
      startY = e.clientY;
      currentY = 0;
      startTime = Date.now();
      dialog.classList.add('is-dragging');
      e.currentTarget.setPointerCapture?.(e.pointerId);
    };

    const onPointerMove = (e) => {
      if (!dragging) return;
      const dy = Math.max(0, e.clientY - startY);
      currentY = dy;
      dialog.style.transform = `translateY(${dy}px)`;
    };

    const onPointerUp = () => {
      if (!dragging) return;
      dragging = false;
      dialog.classList.remove('is-dragging');
      const elapsed = Math.max(1, Date.now() - startTime);
      const velocity = currentY / elapsed;

      if (currentY > 110 || velocity > 0.55) {
        dialog.style.transform = 'translateY(105%)';
        setTimeout(() => {
          dialog.close();
          dialog.style.transform = '';
        }, 180);
      } else {
        dialog.style.transform = '';
      }
    };

    for (const target of dragTargets) {
      target.addEventListener('pointerdown', onPointerDown);
      target.addEventListener('pointermove', onPointerMove);
      target.addEventListener('pointerup', onPointerUp);
      target.addEventListener('pointercancel', onPointerUp);
    }

    dialog.addEventListener('close', () => {
      dialog.style.transform = '';
      dialog.classList.remove('is-dragging');
      dialog.returnValue = '';
    });
  }
}

/**
 * Render Sidebar & Mobile Dock
 */
export function renderSidebar(store, state) {
  const setCount = (id, n) => {
    const el = document.getElementById(id);
    if (el) el.textContent = String(n);
  };

  const starredCount = store.resources.filter((r) => r.starred).length;
  const flaggedCount = store.resources.filter((r) => r.status === 'flagged').length;

  setCount('count-all', store.resources.length);
  setCount('count-favorites', starredCount);
  setCount('count-bookmarks', store.bookmarks.size);
  setCount('count-recent', store.revisions.length);
  setCount('count-flagged', flaggedCount);

  document.querySelectorAll('.nav-item[data-view]').forEach((btn) => {
    const isActive = state.view === btn.dataset.view;
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-current', isActive ? 'page' : 'false');
  });

  document.querySelectorAll('.dock-btn[data-dock-view]').forEach((btn) => {
    btn.classList.toggle('active', state.view === btn.dataset.dockView);
  });

  const tree = document.getElementById('category-nav');
  if (!tree) return;

  const sortedCats = [...store.categories].sort((a, b) => (a.order || 999) - (b.order || 999));

  const openIds = new Set(
    [...tree.querySelectorAll('details.cat-accordion[open]')].map((d) => d.dataset.catId)
  );
  if (state.view === 'category' && state.categoryId) openIds.add(state.categoryId);

  tree.innerHTML = sortedCats
    .map((cat) => {
      const catResources = store.resources.filter((r) => r.categoryId === cat.id);
      const isCatActive = state.view === 'category' && state.categoryId === cat.id && !state.subcategory;
      const isOpen = openIds.has(cat.id) || (state.view === 'category' && state.categoryId === cat.id);

      const subMap = new Map();
      (cat.subcategories || []).forEach((s) => subMap.set(s, 0));
      catResources.forEach((r) => {
        const sub = r.subcategory || 'General';
        subMap.set(sub, (subMap.get(sub) || 0) + 1);
      });

      const subItemsHtml = [...subMap.entries()]
        .map(([subName, count]) => {
          const isSubActive =
            state.view === 'category' && state.categoryId === cat.id && state.subcategory === subName;
          return `
            <button type="button" class="subcat-btn ${isSubActive ? 'active' : ''}" data-action="nav-subcat" data-cat-id="${escapeHtml(cat.id)}" data-subcat="${escapeHtml(subName)}">
              <span>${escapeHtml(subName)}</span>
              <span class="nav-count">${count}</span>
            </button>
          `;
        })
        .join('');

      return `
        <details class="cat-accordion" data-cat-id="${escapeHtml(cat.id)}" ${isOpen ? 'open' : ''}>
          <summary class="cat-summary ${isCatActive ? 'active' : ''}">
            <button type="button" class="cat-summary-link" data-action="nav-cat" data-cat-id="${escapeHtml(cat.id)}">
              <span aria-hidden="true">${escapeHtml(cat.icon || '📚')}</span>
              <span class="cat-summary-name">${escapeHtml(cat.name)}</span>
            </button>
            <span class="nav-count">${catResources.length}</span>
          </summary>
          <div class="subcat-list">${subItemsHtml}</div>
        </details>
      `;
    })
    .join('');

  const catSelect = document.getElementById('filter-category-select');
  if (catSelect) {
    const prev = state.categoryFilter;
    catSelect.innerHTML =
      '<option value="all">All Pages</option>' +
      sortedCats
        .map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.icon || '📚')} ${escapeHtml(c.name)}</option>`)
        .join('');
    catSelect.value = prev;
  }
}

export function getFilteredResources(store, state) {
  let list = [...store.resources];

  if (state.view === 'category' && state.categoryId) {
    list = list.filter((r) => r.categoryId === state.categoryId);
    if (state.subcategory) list = list.filter((r) => (r.subcategory || 'General') === state.subcategory);
  } else if (state.view === 'favorites') {
    list = list.filter((r) => r.starred || (r.upvotes || 0) >= 80);
  } else if (state.view === 'bookmarks') {
    list = list.filter((r) => store.bookmarks.has(r.id));
  } else if (state.view === 'moderation') {
    list = list.filter((r) => r.status === 'flagged');
  }

  if (state.view !== 'category' && state.categoryFilter && state.categoryFilter !== 'all') {
    list = list.filter((r) => r.categoryId === state.categoryFilter);
  }

  if (state.starredOnly) list = list.filter((r) => r.starred);

  if (state.selectedTags.size > 0) {
    list = list.filter((r) => {
      const rTags = new Set(r.tags || []);
      for (const t of state.selectedTags) if (!rTags.has(t)) return false;
      return true;
    });
  }

  switch (state.sort) {
    case 'upvotes':
      list.sort((a, b) => (b.upvotes || 0) - (a.upvotes || 0));
      break;
    case 'recent':
      list.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      break;
    case 'az':
      list.sort((a, b) => a.title.localeCompare(b.title));
      break;
    default:
      list.sort((a, b) => {
        if (Boolean(b.starred) !== Boolean(a.starred)) return b.starred ? 1 : -1;
        return (b.upvotes || 0) - (a.upvotes || 0);
      });
  }

  return list;
}

export function renderMainView(store, state) {
  const headerEl = document.getElementById('page-header');
  const notesWrap = document.getElementById('page-notes-wrap');
  const tocBar = document.getElementById('toc-bar');
  const filterBar = document.getElementById('filter-bar');
  const activeBar = document.getElementById('active-filters-bar');
  const contentArea = document.getElementById('content-area');

  const isTimelineView = state.view === 'recent';
  filterBar.hidden = isTimelineView;
  notesWrap.hidden = true;
  tocBar.hidden = true;

  if (state.view === 'category') {
    const cat = store.categories.find((c) => c.id === state.categoryId);
    if (!cat) {
      headerEl.innerHTML = `<div class="page-title-block"><h1>Page Not Found</h1></div>`;
      contentArea.innerHTML = '';
      return;
    }

    const catRes = store.resources.filter((r) => r.categoryId === cat.id);
    const catStarred = catRes.filter((r) => r.starred).length;

    headerEl.innerHTML = `
      <div class="page-header-top">
        <div class="page-title-block">
          <span class="page-kicker">Wiki Page &bull; Updated ${formatRelativeTime(cat.updatedAt)} by ${escapeHtml(cat.updatedBy || 'Community')}</span>
          <h1>${escapeHtml(cat.icon || '📚')} ${escapeHtml(cat.name)}${state.subcategory ? ` / ${escapeHtml(state.subcategory)}` : ''}</h1>
          <p class="page-desc">${escapeHtml(cat.description || '')}</p>
        </div>
        <div class="page-actions">
          <button type="button" class="btn btn-secondary btn-sm" data-action="edit-category" data-cat-id="${escapeHtml(cat.id)}"><i class="ri-edit-line"></i> Edit</button>
          <button type="button" class="btn btn-secondary btn-sm" data-action="history-category" data-cat-id="${escapeHtml(cat.id)}"><i class="ph ph-clock-counter-clockwise"></i> History</button>
          <button type="button" class="btn btn-secondary btn-sm" data-action="copy-page-md" data-cat-id="${escapeHtml(cat.id)}"><i class="ri-markdown-line"></i> MD</button>
          <button type="button" class="btn btn-primary btn-sm" data-action="add-to-category" data-cat-id="${escapeHtml(cat.id)}"><i class="ri-add-line"></i> Add</button>
        </div>
      </div>
      <div class="ios-bento-strip">
        <div class="bento-metric"><span class="bento-value">${catRes.length}</span><span class="bento-label">posts</span></div>
        <div class="bento-metric"><span class="bento-value">${catStarred}</span><span class="bento-label">starred gems</span></div>
        <div class="bento-metric"><span class="bento-value">${(cat.subcategories || []).length}</span><span class="bento-label">sections</span></div>
      </div>
    `;

    if (cat.pageNotes) {
      notesWrap.hidden = false;
      notesWrap.innerHTML = `
        <details class="page-notes-details" open>
          <summary>
            <span><i class="ri-book-open-line"></i> Wiki Guide &amp; Safety Notes</span>
            <span class="muted">Toggle</span>
          </summary>
          <div class="page-notes-content">${escapeHtml(cat.pageNotes)}</div>
        </details>
      `;
    }
  } else if (state.view === 'favorites') {
    headerEl.innerHTML = `
      <div class="page-header-top">
        <div class="page-title-block">
          <span class="page-kicker">Curated Highlights</span>
          <h1><i class="fa-solid fa-star" style="color:var(--star)"></i> Community Favorites</h1>
          <p class="page-desc">Highest-rated and starred free tools, guides, and resources across Linky.</p>
        </div>
      </div>
    `;
  } else if (state.view === 'bookmarks') {
    headerEl.innerHTML = `
      <div class="page-header-top">
        <div class="page-title-block">
          <span class="page-kicker">Saved Locally</span>
          <h1><i class="ph ph-bookmark-simple"></i> My Bookmarks</h1>
          <p class="page-desc">Your personal saved posts — stored privately in this browser with zero login required.</p>
        </div>
      </div>
    `;
  } else if (state.view === 'recent') {
    headerEl.innerHTML = `
      <div class="page-header-top">
        <div class="page-title-block">
          <span class="page-kicker">Wikipedia-Style Audit Log</span>
          <h1><i class="ph ph-clock-counter-clockwise"></i> Recent Wiki Edits</h1>
          <p class="page-desc">Every community addition, edit, and version restore recorded transparently.</p>
        </div>
      </div>
    `;
    activeBar.hidden = true;
    renderRecentRevisions(store, contentArea);
    return;
  } else if (state.view === 'moderation') {
    headerEl.innerHTML = `
      <div class="page-header-top">
        <div class="page-title-block">
          <span class="page-kicker">Community Health</span>
          <h1><i class="ph ph-flag"></i> Flagged Queue</h1>
          <p class="page-desc">Posts flagged as broken, outdated, or unsafe. Edit to fix or mark verified.</p>
        </div>
      </div>
    `;
  } else {
    const starredCount = store.resources.filter((r) => r.starred).length;
    const todayStr = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
    const sortedCats = [...store.categories].sort((a, b) => (a.order || 999) - (b.order || 999));

    const quickPagesHtml = sortedCats
      .map((cat) => {
        const count = store.resources.filter((r) => r.categoryId === cat.id).length;
        return `
          <button type="button" class="quick-page-card" data-action="nav-cat" data-cat-id="${escapeHtml(cat.id)}">
            <span class="quick-page-icon" aria-hidden="true">${escapeHtml(cat.icon || '📚')}</span>
            <span class="quick-page-title">${escapeHtml(cat.name)}</span>
            <span class="quick-page-meta">${count} posts</span>
          </button>
        `;
      })
      .join('');

    headerEl.innerHTML = `
      <div class="page-header-top">
        <div class="page-title-block">
          <span class="page-kicker">${escapeHtml(todayStr)} &bull; Open Community Wiki</span>
          <h1>${getTimeGreeting()}, ${escapeHtml(store.handle)}!</h1>
          <p class="page-desc">Browse, search, and edit free resources together — tap any post to open its full wiki page.</p>
        </div>
        <div class="page-actions desktop-only">
          <button type="button" class="btn btn-secondary btn-sm" data-action="new-category"><i class="ri-folder-add-line"></i> New Page</button>
          <button type="button" class="btn btn-primary btn-sm" data-action="open-add-modal"><i class="ri-add-line"></i> Create Post</button>
        </div>
      </div>

      <div class="ios-bento-strip">
        <div class="bento-metric"><span class="bento-value">${store.resources.length}</span><span class="bento-label">resources</span></div>
        <div class="bento-metric"><span class="bento-value">${starredCount}</span><span class="bento-label">starred gems</span></div>
        <div class="bento-metric"><span class="bento-value">${store.categories.length}</span><span class="bento-label">wiki pages</span></div>
      </div>

      <div class="quick-pages-strip" aria-label="Quick wiki pages">
        ${quickPagesHtml}
      </div>
    `;
  }

  const catFilterSelect = document.getElementById('filter-category-select');
  if (catFilterSelect) catFilterSelect.hidden = state.view === 'category';

  const filtered = getFilteredResources(store, state);

  const metaEl = document.getElementById('results-meta');
  if (metaEl) metaEl.textContent = `${filtered.length} ${filtered.length === 1 ? 'post' : 'posts'}`;

  renderSmartTagRow(filtered, state);
  renderActiveFilters(state, activeBar);

  if (filtered.length === 0) {
    contentArea.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon"><i class="${state.view === 'bookmarks' ? 'ph ph-bookmark-simple' : 'ph ph-magnifying-glass'}"></i></div>
        <h2>No matching posts found</h2>
        <p>${
          state.view === 'bookmarks'
            ? 'Tap the bookmark icon on any post to save it to your reading list.'
            : 'Try adjusting your filters — or publish this resource to the Linky wiki!'
        }</p>
        <div class="page-actions">
          ${state.selectedTags.size || state.starredOnly ? '<button type="button" class="btn btn-secondary" data-action="reset-filters">Clear Filters</button>' : ''}
          <button type="button" class="btn btn-primary" data-action="open-add-modal"><i class="ri-add-line"></i> Create Post</button>
        </div>
      </div>
    `;
    return;
  }

  const catMap = new Map(store.categories.map((c) => [c.id, c]));
  const groups = new Map();

  for (const r of filtered) {
    const key =
      state.view === 'category'
        ? r.subcategory || 'General'
        : catMap.get(r.categoryId)?.name || r.categoryId;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }

  if (groups.size >= 2) {
    tocBar.hidden = false;
    tocBar.innerHTML =
      `<span class="toc-label">Jump:</span>` +
      [...groups.entries()]
        .map(([groupName, items]) => {
          const anchor = `sec-${groupName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
          return `<a class="toc-pill" href="#${anchor}">${escapeHtml(groupName)} (${items.length})</a>`;
        })
        .join('');
  }

  const viewClass = state.layout === 'cards' ? 'view-cards' : 'view-compact';

  contentArea.innerHTML = [...groups.entries()]
    .map(([groupName, items], idx) => {
      const anchor = `sec-${groupName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
      const deferClass = idx >= 2 ? 'is-deferred' : '';

      return `
        <section id="${anchor}" class="resource-group ${deferClass}">
          <div class="group-heading-row">
            <h2 class="group-heading">
              <span>${escapeHtml(groupName)}</span>
              <span class="group-count">${items.length}</span>
            </h2>
          </div>
          <div class="resource-list ${viewClass}">
            ${items.map((r) => renderResourceItem(r, store, state, catMap)).join('')}
          </div>
        </section>
      `;
    })
    .join('');

  refreshHorizontalScrollButtons();
}

function renderResourceItem(r, store, state, catMap) {
  const safeUrl = isSafeHttpUrl(r.url) ? r.url : '#';
  const postHref = `post.html?id=${encodeURIComponent(r.id)}`;
  const domain = getDomain(safeUrl);
  const favicon = getFaviconUrl(safeUrl);
  const isUpvoted = store.upvoted.has(r.id);
  const isBookmarked = store.bookmarks.has(r.id);
  const cat = catMap.get(r.categoryId);

  const tagsHtml = (r.tags || [])
    .map(
      (tag) =>
        `<button type="button" class="res-tag" data-action="toggle-tag" data-tag="${escapeHtml(tag)}">#${escapeHtml(tag)}</button>`
    )
    .join('');

  return `
    <article class="resource-item ${r.starred ? 'is-starred' : ''}" data-resource-id="${escapeHtml(r.id)}">
      <div class="res-main">
        <div class="res-title-row">
          ${favicon ? `<img class="res-favicon" src="${escapeHtml(favicon)}" alt="" width="22" height="22" loading="lazy" decoding="async">` : ''}
          <a class="res-link" href="${postHref}">${escapeHtml(r.title)}</a>
          ${r.starred ? '<span class="star-badge"><i class="fa-solid fa-star"></i> Starred</span>' : ''}
          ${r.pricing ? `<span class="pricing-badge">${escapeHtml(r.pricing)}</span>` : ''}
          ${r.status === 'flagged' ? '<span class="flagged-badge"><i class="ph ph-flag"></i> Flagged</span>' : ''}
          ${domain ? `<span class="res-domain">${escapeHtml(domain)}</span>` : ''}
        </div>
        <p class="res-desc">${escapeHtml(r.description)}</p>
        <div class="res-meta-row">
          ${
            state.view !== 'category' && cat
              ? `<button type="button" class="res-cat-pill" data-action="nav-cat" data-cat-id="${escapeHtml(cat.id)}">${escapeHtml(cat.icon || '📚')} ${escapeHtml(cat.name)}</button>`
              : ''
          }
          ${tagsHtml}
        </div>
      </div>
      <div class="res-actions">
        <a class="act-btn" href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer" title="Visit website">
          <i class="ri-external-link-line"></i> Visit
        </a>
        <button type="button" class="act-btn ${isUpvoted ? 'is-active' : ''}" data-action="upvote" data-id="${escapeHtml(r.id)}" title="Upvote" aria-pressed="${isUpvoted}">
          <i class="ri-arrow-up-s-fill"></i> ${r.upvotes || 0}
        </button>
        <button type="button" class="act-btn icon-only ${isBookmarked ? 'is-bookmarked' : ''}" data-action="bookmark" data-id="${escapeHtml(r.id)}" title="${isBookmarked ? 'Remove bookmark' : 'Bookmark'}" aria-pressed="${isBookmarked}">
          <i class="${isBookmarked ? 'fa-solid fa-bookmark' : 'fa-regular fa-bookmark'}"></i>
        </button>
        <button type="button" class="act-btn icon-only" data-action="edit-resource" data-id="${escapeHtml(r.id)}" title="Edit post">
          <i class="ri-edit-line"></i>
        </button>
        ${
          r.status === 'flagged'
            ? `<button type="button" class="act-btn" data-action="clear-flag" data-id="${escapeHtml(r.id)}" title="Mark verified"><i class="ri-check-line"></i></button>`
            : `<button type="button" class="act-btn icon-only" data-action="report-resource" data-id="${escapeHtml(r.id)}" title="Flag issue"><i class="ph ph-flag"></i></button>`
        }
      </div>
    </article>
  `;
}

export function renderLivePostPreview(data) {
  const container = document.getElementById('live-preview-card');
  if (!container) return;

  const title = data.title?.trim() || 'Untitled Resource';
  const url = data.url?.trim() || 'https://example.com';
  const domain = getDomain(url) || 'example.com';
  const favicon = getFaviconUrl(url);
  const desc = data.description?.trim() || 'Your concise summary will appear here as you type…';
  const tags = (data.tags || []).slice(0, 6);
  const pricing = data.pricing || 'Free';

  container.innerHTML = `
    <div class="res-title-row">
      ${favicon ? `<img class="res-favicon" src="${escapeHtml(favicon)}" alt="" width="24" height="24">` : ''}
      <strong style="font-size:16px">${escapeHtml(title)}</strong>
      ${data.starred ? '<span class="star-badge"><i class="fa-solid fa-star"></i> Starred</span>' : ''}
      <span class="pricing-badge">${escapeHtml(pricing)}</span>
    </div>
    <span class="res-domain">${escapeHtml(domain)}</span>
    <p class="res-desc">${escapeHtml(desc)}</p>
    ${data.notes?.trim() ? `<div class="diff-box" style="font-family:var(--font-sans);color:var(--text-muted)">${escapeHtml(data.notes.trim().slice(0, 220))}${data.notes.trim().length > 220 ? '…' : ''}</div>` : ''}
    <div class="res-meta-row">
      <span class="res-cat-pill">${escapeHtml(data.categoryLabel || 'Wiki Page')}</span>
      ${tags.map((t) => `<span class="res-tag">#${escapeHtml(t)}</span>`).join('')}
    </div>
  `;
}

function renderSmartTagRow(resources, state) {
  const row = document.getElementById('tag-filter-row');
  if (!row) return;

  const counts = new Map();
  for (const r of resources) {
    for (const tag of r.tags || []) counts.set(tag, (counts.get(tag) || 0) + 1);
  }
  for (const t of state.selectedTags) if (!counts.has(t)) counts.set(t, 0);

  const topTags = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 14);
  if (topTags.length === 0) {
    row.hidden = true;
    return;
  }

  row.hidden = false;
  row.innerHTML =
    `<span class="toc-label">Tags:</span>` +
    topTags
      .map(([tag, count]) => {
        const active = state.selectedTags.has(tag);
        return `<button type="button" class="tag-chip ${active ? 'active' : ''}" data-action="toggle-tag" data-tag="${escapeHtml(tag)}">#${escapeHtml(tag)} (${count})</button>`;
      })
      .join('');
}

function renderActiveFilters(state, bar) {
  const pills = [];
  if (state.subcategory) pills.push(`Section: <strong>${escapeHtml(state.subcategory)}</strong>`);
  if (state.starredOnly) pills.push(`<strong>Starred Only</strong>`);
  if (state.selectedTags.size > 0) {
    pills.push(`Tags: <strong>${[...state.selectedTags].map((t) => `#${escapeHtml(t)}`).join(', ')}</strong>`);
  }

  if (pills.length === 0) {
    bar.hidden = true;
    bar.innerHTML = '';
    return;
  }

  bar.hidden = false;
  bar.innerHTML = `
    <span>Filters: ${pills.join(' &bull; ')}</span>
    <button type="button" class="btn btn-secondary btn-sm" data-action="reset-filters">Clear all</button>
  `;
}

function renderRecentRevisions(store, container) {
  if (store.revisions.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon"><i class="ph ph-clock-counter-clockwise"></i></div>
        <h2>No edits recorded yet</h2>
        <p>Every addition or edit to Linky is automatically logged here.</p>
      </div>
    `;
    return;
  }
  container.innerHTML = `<div class="timeline-list">${store.revisions.slice(0, 50).map((rev) => renderRevisionCard(rev)).join('')}</div>`;
}

export function renderRevisionCard(rev) {
  const diffHtml = buildDiffHtml(rev.before, rev.after);
  return `
    <article class="timeline-card">
      <div class="timeline-top">
        <div>
          <span class="action-badge ${escapeHtml(rev.action)}">${escapeHtml(rev.action)}</span>
          <strong>${escapeHtml(rev.targetTitle)}</strong>
          <span class="muted">(${escapeHtml(rev.targetType)})</span>
        </div>
        <div class="muted">
          by <strong>${escapeHtml(rev.editorName || 'Guest')}</strong> &bull; ${formatRelativeTime(rev.timestamp)}
        </div>
      </div>
      <div>${escapeHtml(rev.summary || '')}</div>
      ${diffHtml}
      <div>
        <button type="button" class="btn btn-secondary btn-sm" data-action="restore-revision" data-rev-id="${escapeHtml(rev.id)}"><i class="ri-history-line"></i> Restore version</button>
      </div>
    </article>
  `;
}

function buildDiffHtml(before, after) {
  if (!after || typeof after !== 'object') return '';
  const keys = new Set([...Object.keys(before || {}), ...Object.keys(after)]);
  const lines = [];
  for (const key of keys) {
    const oldVal = before ? JSON.stringify(before[key]) : undefined;
    const newVal = JSON.stringify(after[key]);
    if (oldVal === newVal) continue;
    if (oldVal !== undefined) lines.push(`<div class="diff-old">- ${escapeHtml(key)}: ${escapeHtml(oldVal)}</div>`);
    if (newVal !== undefined) lines.push(`<div class="diff-new">+ ${escapeHtml(key)}: ${escapeHtml(newVal)}</div>`);
  }
  return lines.length ? `<div class="diff-box">${lines.join('')}</div>` : '';
}
