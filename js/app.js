/**
 * Linky Main Application Controller
 * - Hashnode-style Command-Palette Search Modal (⌘K / /)
 * - Mobile Draggable Bottom Sheets & Floating Transparent Pill Nav with Scroll Shadow
 * - Expanded Settings (3-way Theme, Accent Swatches, Density, Favicons, Motion)
 */

import { LinkyStore, normalizeUrl, isSafeHttpUrl } from './store.js';
import {
  renderSidebar,
  renderMainView,
  renderRevisionCard,
  renderLivePostPreview,
  attachTopbarScrollShadow,
  attachDraggableSheets,
  attachHorizontalScrollHelpers,
  dismissIntroSplash,
  pulsePageTransition,
  runWithProcess,
  getDomain,
  getFaviconUrl,
  highlightText,
  showToast,
  escapeHtml,
} from './ui.js';

const store = new LinkyStore();

const state = {
  view: 'home',
  categoryId: null,
  subcategory: null,
  categoryFilter: 'all',
  starredOnly: false,
  selectedTags: new Set(),
  sort: 'recommended',
  layout: localStorage.getItem('linky-layout') || 'cards',
  searchScope: 'all',
};

// =========================================================================
// Theme & Personalization Preferences
// =========================================================================
function applyThemeMode(mode) {
  const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const resolved = mode === 'system' ? (prefersDark ? 'dark' : 'light') : mode;
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) meta.content = resolved;
  try { localStorage.setItem('linky-theme-mode', mode); } catch (_) {}

  document.querySelectorAll('[data-theme-choice]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.themeChoice === mode);
  });
}

function toggleColorScheme() {
  const currentMeta = document.querySelector('meta[name="color-scheme"]')?.content || 'dark';
  const next = currentMeta === 'dark' ? 'light' : 'dark';
  applyThemeMode(next);
  showToast(`Switched to ${next} mode`);
}

function applyAccent(accent) {
  document.documentElement.dataset.accent = accent;
  try { localStorage.setItem('linky-accent', accent); } catch (_) {}
  document.querySelectorAll('[data-accent-choice]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.accentChoice === accent);
  });
}

function syncPreferencesUI() {
  const mode = localStorage.getItem('linky-theme-mode') || 'dark';
  applyThemeMode(mode);
  applyAccent(localStorage.getItem('linky-accent') || 'blue');

  const densityToggle = document.getElementById('pref-density');
  const favToggle = document.getElementById('pref-favicons');
  const motionToggle = document.getElementById('pref-motion');

  if (densityToggle) densityToggle.checked = (localStorage.getItem('linky-density') || 'comfort') === 'compact';
  if (favToggle) favToggle.checked = (localStorage.getItem('linky-favicons') || 'on') !== 'off';
  if (motionToggle) motionToggle.checked = (localStorage.getItem('linky-motion') || 'normal') === 'reduced';
}

window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener('change', () => {
  if ((localStorage.getItem('linky-theme-mode') || 'dark') === 'system') applyThemeMode('system');
});

// =========================================================================
// Dialog Light-Dismiss Fallback
// =========================================================================
function setupDialogFallbacks() {
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const outside = (e, dialog) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
      let pressedOutside = false;
      dialog.addEventListener('pointerdown', (e) => { pressedOutside = outside(e, dialog); });
      dialog.addEventListener('pointerup', (e) => { if (pressedOutside && outside(e, dialog)) dialog.close(); });
    }
  }

  document.addEventListener('click', (e) => {
    const closeBtn = e.target.closest('[data-close-dialog]');
    if (!closeBtn) return;
    document.getElementById(closeBtn.dataset.closeDialog)?.close();
  });
}

// =========================================================================
// Hashnode-Style Command Palette Search Modal (⌘K)
// =========================================================================
function openSearchModal() {
  closeMobileSidebar();
  const dlg = document.getElementById('search-dialog');
  const input = document.getElementById('cmd-search-input');
  if (!dlg) return;
  dlg.showModal();
  renderCommandSearchResults(input?.value || '');
  setTimeout(() => input?.focus(), 40);
}

function renderCommandSearchResults(query) {
  const container = document.getElementById('cmd-results-body');
  if (!container) return;

  const q = String(query || '').trim().toLowerCase();
  const scope = state.searchScope;
  let html = '';

  if (scope === 'all' || scope === 'posts') {
    const matchedPosts = store.resources
      .filter((r) => {
        if (!q) return r.starred;
        const hay = [r.title, r.url, getDomain(r.url), r.description, r.subcategory, ...(r.tags || [])].join(' ').toLowerCase();
        return hay.includes(q);
      })
      .slice(0, scope === 'posts' ? 24 : 8);

    for (const r of matchedPosts) {
      const domain = getDomain(r.url);
      html += `
        <a class="cmd-result-item" href="post.html?id=${encodeURIComponent(r.id)}">
          <div class="cmd-result-main">
            <img class="res-favicon" src="${escapeHtml(getFaviconUrl(r.url))}" alt="" width="22" height="22">
            <div style="min-width:0">
              <div class="cmd-result-title">${highlightText(r.title, query)}</div>
              <div class="cmd-result-sub">${escapeHtml(domain)} &bull; ${escapeHtml(r.description)}</div>
            </div>
          </div>
          <span class="cmd-result-badge">Post</span>
        </a>
      `;
    }
  }

  if (scope === 'all' || scope === 'pages') {
    const matchedPages = store.categories
      .filter((c) => !q || c.name.toLowerCase().includes(q) || (c.description || '').toLowerCase().includes(q))
      .slice(0, scope === 'pages' ? 20 : 5);

    for (const c of matchedPages) {
      html += `
        <button type="button" class="cmd-result-item" data-cmd-nav-cat="${escapeHtml(c.id)}">
          <div class="cmd-result-main">
            <span style="font-size:18px">${escapeHtml(c.icon || '📚')}</span>
            <div style="min-width:0">
              <div class="cmd-result-title">${highlightText(c.name, query)}</div>
              <div class="cmd-result-sub">${escapeHtml(c.description || '')}</div>
            </div>
          </div>
          <span class="cmd-result-badge">Wiki Page</span>
        </button>
      `;
    }
  }

  if (scope === 'all' || scope === 'tags') {
    const tagCounts = new Map();
    for (const r of store.resources) {
      for (const t of r.tags || []) tagCounts.set(t, (tagCounts.get(t) || 0) + 1);
    }
    const matchedTags = [...tagCounts.entries()]
      .filter(([t]) => !q || t.toLowerCase().includes(q))
      .sort((a, b) => b[1] - a[1])
      .slice(0, scope === 'tags' ? 24 : 6);

    for (const [tag, count] of matchedTags) {
      html += `
        <button type="button" class="cmd-result-item" data-cmd-tag="${escapeHtml(tag)}">
          <div class="cmd-result-main">
            <i class="ri-hashtag" style="color:var(--accent);font-size:17px"></i>
            <div style="min-width:0">
              <div class="cmd-result-title">#${highlightText(tag, query)}</div>
              <div class="cmd-result-sub">${count} ${count === 1 ? 'post' : 'posts'}</div>
            </div>
          </div>
          <span class="cmd-result-badge">Tag</span>
        </button>
      `;
    }
  }

  container.innerHTML =
    html ||
    `<div style="padding:28px;text-align:center;color:var(--text-muted)">No matches for "<strong>${escapeHtml(query)}</strong>"</div>`;
}

// =========================================================================
// Mobile Sidebar Drawer
// =========================================================================
const sidebarEl = document.getElementById('sidebar');
const backdropEl = document.getElementById('sidebar-backdrop');
const mobileMenuBtn = document.getElementById('mobile-menu-btn');

function openMobileSidebar() {
  sidebarEl.classList.add('is-open');
  backdropEl.hidden = false;
  mobileMenuBtn?.setAttribute('aria-expanded', 'true');
}

function closeMobileSidebar() {
  sidebarEl.classList.remove('is-open');
  backdropEl.hidden = true;
  mobileMenuBtn?.setAttribute('aria-expanded', 'false');
}

// =========================================================================
// Hash Routing
// =========================================================================
function syncRouteFromHash() {
  const hash = (location.hash || '#home').replace(/^#/, '');
  const [route, param, sub] = hash.split('/').map((p) => decodeURIComponent(p || ''));

  if (route === 'page' && param) {
    state.view = 'category';
    state.categoryId = param;
    state.subcategory = sub || null;
  } else if (['favorites', 'bookmarks', 'recent', 'moderation'].includes(route)) {
    state.view = route;
    state.categoryId = null;
    state.subcategory = null;
  } else {
    state.view = 'home';
    state.categoryId = null;
    state.subcategory = null;
  }
}

function navigateTo(hash) {
  pulsePageTransition('#main-content');
  if (location.hash === hash) {
    syncRouteFromHash();
    renderAll();
  } else {
    location.hash = hash;
  }
  closeMobileSidebar();
}

// =========================================================================
// Rendering
// =========================================================================
function updateHeaderStatus() {
  const badge = document.getElementById('sync-badge');
  const label = badge?.querySelector('.sync-label');
  if (badge && label) {
    badge.classList.toggle('is-live', store.fb.enabled);
    label.textContent = store.fb.enabled ? 'Live Firestore' : 'Local Mode';
    badge.title = store.fb.enabled
      ? 'Connected live to Firebase Firestore (link-ly-320d7)'
      : store.fb.reason || 'Running in Local Mode';
  }

  const handleLabel = document.getElementById('handle-label');
  const handleAvatar = document.getElementById('handle-avatar');
  if (handleLabel) handleLabel.textContent = store.handle;
  if (handleAvatar) handleAvatar.textContent = (store.handle[0] || 'G').toUpperCase();

  document.getElementById('view-compact-btn')?.classList.toggle('active', state.layout === 'compact');
  document.getElementById('view-compact-btn')?.setAttribute('aria-pressed', String(state.layout === 'compact'));
  document.getElementById('view-cards-btn')?.classList.toggle('active', state.layout === 'cards');
  document.getElementById('view-cards-btn')?.setAttribute('aria-pressed', String(state.layout === 'cards'));

  document.getElementById('seg-all-btn')?.classList.toggle('active', !state.starredOnly);
  document.getElementById('seg-all-btn')?.setAttribute('aria-pressed', String(!state.starredOnly));
  document.getElementById('filter-starred-btn')?.classList.toggle('active', state.starredOnly);
  document.getElementById('filter-starred-btn')?.setAttribute('aria-pressed', String(state.starredOnly));
}

function renderAll() {
  updateHeaderStatus();
  renderSidebar(store, state);
  renderMainView(store, state);
}

// =========================================================================
// Modals
// =========================================================================
function populateCategorySelect(selectEl, selectedId) {
  const sorted = [...store.categories].sort((a, b) => (a.order || 999) - (b.order || 999));
  selectEl.innerHTML = sorted
    .map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.icon || '📚')} ${escapeHtml(c.name)}</option>`)
    .join('');
  if (selectedId && sorted.some((c) => c.id === selectedId)) selectEl.value = selectedId;
  populateSubcategorySuggestions(selectEl.value);
}

function populateSubcategorySuggestions(catId) {
  const datalist = document.getElementById('subcategory-suggestions');
  if (!datalist) return;
  const cat = store.categories.find((c) => c.id === catId);
  const subs = new Set(cat?.subcategories || ['General']);
  store.resources.filter((r) => r.categoryId === catId && r.subcategory).forEach((r) => subs.add(r.subcategory));
  datalist.innerHTML = [...subs].map((s) => `<option value="${escapeHtml(s)}"></option>`).join('');
}

function syncLivePreview() {
  const catSel = document.getElementById('res-category');
  const catLabel = catSel?.options[catSel.selectedIndex]?.textContent || 'Wiki Page';
  const tags = (document.getElementById('res-tags')?.value || '').split(',').map((t) => t.trim()).filter(Boolean);
  renderLivePostPreview({
    url: document.getElementById('res-url')?.value,
    title: document.getElementById('res-title')?.value,
    description: document.getElementById('res-description')?.value,
    notes: document.getElementById('res-notes')?.value,
    pricing: document.getElementById('res-pricing')?.value,
    starred: document.getElementById('res-starred')?.checked,
    tags,
    categoryLabel: catLabel,
  });
}

function openResourceModal(resource = null, defaultCatId = null) {
  const dlg = document.getElementById('resource-dialog');
  const titleEl = document.getElementById('resource-dialog-title');
  const submitBtn = document.getElementById('res-submit-btn');
  const catSelect = document.getElementById('res-category');
  const dupWarn = document.getElementById('duplicate-warning');

  dupWarn.hidden = true;
  document.getElementById('res-editor-preview').textContent = store.handle;

  if (resource) {
    titleEl.innerHTML = `<i class="ri-edit-line"></i> Edit "${escapeHtml(resource.title)}"`;
    submitBtn.textContent = 'Save Changes';
    document.getElementById('res-id').value = resource.id;
    document.getElementById('res-url').value = resource.url;
    document.getElementById('res-title').value = resource.title;
    populateCategorySelect(catSelect, resource.categoryId);
    document.getElementById('res-subcategory').value = resource.subcategory || 'General';
    document.getElementById('res-pricing').value = resource.pricing || 'Free';
    document.getElementById('res-tags').value = (resource.tags || []).join(', ');
    document.getElementById('res-platforms').value = (resource.platforms || []).join(', ');
    document.getElementById('res-description').value = resource.description || '';
    document.getElementById('res-notes').value = resource.notes || '';
    document.getElementById('res-starred').checked = Boolean(resource.starred);
    document.getElementById('res-summary').value = '';
  } else {
    titleEl.innerHTML = `<i class="ri-add-circle-line"></i> Create Post`;
    submitBtn.textContent = 'Publish Post';
    document.getElementById('resource-form').reset();
    document.getElementById('res-id').value = '';
    const targetCat = defaultCatId || (state.view === 'category' ? state.categoryId : store.categories[0]?.id);
    populateCategorySelect(catSelect, targetCat);
    if (state.view === 'category' && state.subcategory) {
      document.getElementById('res-subcategory').value = state.subcategory;
    }
  }

  syncLivePreview();
  dlg.showModal();
}

function openCategoryModal(category = null) {
  const dlg = document.getElementById('category-dialog');
  const titleEl = document.getElementById('category-dialog-title');
  const submitBtn = document.getElementById('cat-submit-btn');

  if (category) {
    titleEl.innerHTML = `<i class="ri-edit-line"></i> Edit Page: ${escapeHtml(category.name)}`;
    submitBtn.textContent = 'Save Page';
    document.getElementById('cat-mode').value = 'edit';
    document.getElementById('cat-original-id').value = category.id;
    document.getElementById('cat-icon').value = category.icon || '📚';
    document.getElementById('cat-name').value = category.name;
    document.getElementById('cat-description').value = category.description || '';
    document.getElementById('cat-subcategories').value = (category.subcategories || []).join(', ');
    document.getElementById('cat-notes').value = category.pageNotes || '';
    document.getElementById('cat-summary').value = '';
  } else {
    titleEl.innerHTML = `<i class="ri-folder-add-line"></i> Create Wiki Page`;
    submitBtn.textContent = 'Create Page';
    document.getElementById('category-form').reset();
    document.getElementById('cat-mode').value = 'create';
    document.getElementById('cat-original-id').value = '';
    document.getElementById('cat-icon').value = '📚';
  }

  dlg.showModal();
}

function openHistoryModal(targetType, targetId, targetTitle) {
  const dlg = document.getElementById('history-dialog');
  document.getElementById('history-dialog-subtitle').textContent = `${targetTitle} (${targetType})`;
  const revs = store.revisions.filter((r) => r.targetId === targetId);
  document.getElementById('history-body').innerHTML = revs.length
    ? `<div class="timeline-list">${revs.map((r) => renderRevisionCard(r)).join('')}</div>`
    : `<p class="muted">No individual edits recorded yet for this item.</p>`;
  dlg.showModal();
}

function openReportModal(resource) {
  const dlg = document.getElementById('report-dialog');
  document.getElementById('report-form').reset();
  document.getElementById('report-res-id').value = resource.id;
  document.getElementById('report-res-title').textContent = resource.title;
  dlg.showModal();
}

function openSettingsModal() {
  syncPreferencesUI();
  document.getElementById('settings-handle-input').value = store.handle;
  document.getElementById('settings-sync-info').textContent = store.fb.enabled
    ? `Connected live to Firebase Firestore (project: link-ly-320d7, Anonymous UID: ${store.fb.uid.slice(0, 8)}…).`
    : `Local Mode (${store.fb.reason || 'Offline'}). Enable Anonymous Sign-in in Firebase Console for live cloud sync.`;

  const seedBtn = document.getElementById('seed-firestore-btn');
  if (seedBtn) seedBtn.hidden = !store.fb.enabled;

  document.getElementById('settings-dialog')?.showModal();
}

function triggerSurpriseMe() {
  const pool = store.resources.filter((r) => r.starred);
  const list = pool.length ? pool : store.resources;
  if (!list.length) return;
  const pick = list[Math.floor(Math.random() * list.length)];
  location.href = `post.html?id=${encodeURIComponent(pick.id)}`;
}

// =========================================================================
// Event Wiring
// =========================================================================
function wireEvents() {
  window.addEventListener('hashchange', () => {
    syncRouteFromHash();
    renderAll();
  });

  mobileMenuBtn?.addEventListener('click', openMobileSidebar);
  document.getElementById('close-sidebar-btn')?.addEventListener('click', closeMobileSidebar);
  backdropEl?.addEventListener('click', closeMobileSidebar);

  // Search Modal triggers
  document.getElementById('open-search-btn')?.addEventListener('click', openSearchModal);
  document.getElementById('mobile-search-btn')?.addEventListener('click', openSearchModal);

  const cmdInput = document.getElementById('cmd-search-input');
  cmdInput?.addEventListener('input', () => renderCommandSearchResults(cmdInput.value));

  document.querySelectorAll('.cmd-scope-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      state.searchScope = chip.dataset.searchScope;
      document.querySelectorAll('.cmd-scope-chip').forEach((c) => c.classList.remove('active'));
      chip.classList.add('active');
      renderCommandSearchResults(cmdInput?.value || '');
    });
  });

  document.getElementById('cmd-results-body')?.addEventListener('click', (e) => {
    const catBtn = e.target.closest('[data-cmd-nav-cat]');
    if (catBtn) {
      document.getElementById('search-dialog')?.close();
      navigateTo(`#page/${encodeURIComponent(catBtn.dataset.cmdNavCat)}`);
      return;
    }
    const tagBtn = e.target.closest('[data-cmd-tag]');
    if (tagBtn) {
      document.getElementById('search-dialog')?.close();
      state.selectedTags.clear();
      state.selectedTags.add(tagBtn.dataset.cmdTag);
      navigateTo('#home');
    }
  });

  // Mobile Quick App Sheet
  document.getElementById('mobile-more-btn')?.addEventListener('click', () => {
    document.getElementById('mobile-more-dialog')?.showModal();
  });

  document.querySelectorAll('[data-mobile-act]').forEach((tile) => {
    tile.addEventListener('click', () => {
      document.getElementById('mobile-more-dialog')?.close();
      const act = tile.dataset.mobileAct;
      if (act === 'surprise') triggerSurpriseMe();
      else if (act === 'theme') toggleColorScheme();
      else if (act === 'new-page') openCategoryModal();
      else if (act === 'recent') navigateTo('#recent');
      else if (act === 'moderation') navigateTo('#moderation');
      else if (act === 'settings') openSettingsModal();
    });
  });

  // Topbar & Sidebar actions
  document.getElementById('theme-toggle-btn')?.addEventListener('click', toggleColorScheme);
  document.getElementById('add-resource-btn')?.addEventListener('click', () => openResourceModal());
  document.getElementById('add-category-btn')?.addEventListener('click', () => openCategoryModal());
  document.getElementById('random-btn')?.addEventListener('click', triggerSurpriseMe);
  document.getElementById('handle-btn')?.addEventListener('click', openSettingsModal);
  document.getElementById('settings-btn')?.addEventListener('click', openSettingsModal);
  document.getElementById('shortcuts-btn')?.addEventListener('click', () => {
    document.getElementById('shortcuts-dialog')?.showModal();
  });

  // Mobile Dock Buttons
  document.querySelectorAll('.dock-btn[data-dock-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const v = btn.dataset.dockView;
      navigateTo(v === 'home' ? '#home' : `#${v}`);
    });
  });
  document.querySelector('[data-dock-action="open-search"]')?.addEventListener('click', openSearchModal);
  document.querySelector('[data-dock-action="open-settings"]')?.addEventListener('click', openSettingsModal);

  // Sidebar Quick Views
  document.querySelectorAll('.nav-item[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const v = btn.dataset.view;
      navigateTo(v === 'home' ? '#home' : `#${v}`);
    });
  });

  // Segmented controls & filters
  document.getElementById('seg-all-btn')?.addEventListener('click', () => {
    state.starredOnly = false;
    updateHeaderStatus();
    renderMainView(store, state);
  });
  document.getElementById('filter-starred-btn')?.addEventListener('click', () => {
    state.starredOnly = true;
    updateHeaderStatus();
    renderMainView(store, state);
  });
  document.getElementById('filter-category-select')?.addEventListener('change', (e) => {
    state.categoryFilter = e.target.value;
    renderMainView(store, state);
  });
  document.getElementById('sort-select')?.addEventListener('change', (e) => {
    state.sort = e.target.value;
    renderMainView(store, state);
  });
  document.getElementById('view-compact-btn')?.addEventListener('click', () => {
    state.layout = 'compact';
    localStorage.setItem('linky-layout', 'compact');
    updateHeaderStatus();
    renderMainView(store, state);
  });
  document.getElementById('view-cards-btn')?.addEventListener('click', () => {
    state.layout = 'cards';
    localStorage.setItem('linky-layout', 'cards');
    updateHeaderStatus();
    renderMainView(store, state);
  });

  // Settings: Theme, Accent, Preferences
  document.querySelectorAll('[data-theme-choice]').forEach((btn) => {
    btn.addEventListener('click', () => {
      applyThemeMode(btn.dataset.themeChoice);
      showToast(`Theme set to ${btn.dataset.themeChoice}`);
    });
  });
  document.querySelectorAll('[data-accent-choice]').forEach((btn) => {
    btn.addEventListener('click', () => {
      applyAccent(btn.dataset.accentChoice);
      showToast('Accent color updated');
    });
  });
  document.getElementById('pref-density')?.addEventListener('change', (e) => {
    const val = e.target.checked ? 'compact' : 'comfort';
    document.documentElement.dataset.density = val;
    localStorage.setItem('linky-density', val);
  });
  document.getElementById('pref-favicons')?.addEventListener('change', (e) => {
    const val = e.target.checked ? 'on' : 'off';
    document.documentElement.dataset.favicons = val;
    localStorage.setItem('linky-favicons', val);
  });
  document.getElementById('pref-motion')?.addEventListener('change', (e) => {
    const val = e.target.checked ? 'reduced' : 'normal';
    document.documentElement.dataset.motion = val;
    localStorage.setItem('linky-motion', val);
  });

  // Resource Form + Live Preview
  const resForm = document.getElementById('resource-form');
  resForm?.addEventListener('input', syncLivePreview);
  resForm?.addEventListener('change', syncLivePreview);

  const resUrlInput = document.getElementById('res-url');
  const resTitleInput = document.getElementById('res-title');
  const dupWarn = document.getElementById('duplicate-warning');

  resUrlInput?.addEventListener('input', () => {
    const raw = resUrlInput.value.trim();
    const excludeId = document.getElementById('res-id').value || null;
    const dup = store.findDuplicateByUrl(raw, excludeId);
    if (dup) {
      dupWarn.hidden = false;
      dupWarn.textContent = `Heads up: "${dup.title}" already exists with this URL.`;
    } else {
      dupWarn.hidden = true;
    }

    if (!resTitleInput.value.trim() && isSafeHttpUrl(normalizeUrl(raw))) {
      try {
        const host = new URL(normalizeUrl(raw)).hostname.replace(/^www\./, '');
        const base = host.split('.')[0];
        if (base && base.length >= 2) resTitleInput.placeholder = `Suggested: ${base[0].toUpperCase() + base.slice(1)}`;
      } catch (_) {}
    }
  });

  document.getElementById('res-category')?.addEventListener('change', (e) => {
    populateSubcategorySuggestions(e.target.value);
    syncLivePreview();
  });

  resForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const submitBtn = document.getElementById('res-submit-btn');
    const id = document.getElementById('res-id').value || null;
    try {
      await runWithProcess(
        { label: id ? 'Saving changes…' : 'Publishing post…', button: submitBtn },
        () =>
          store.saveResource(
            {
              id,
              url: document.getElementById('res-url').value,
              title: document.getElementById('res-title').value,
              categoryId: document.getElementById('res-category').value,
              subcategory: document.getElementById('res-subcategory').value || 'General',
              pricing: document.getElementById('res-pricing').value || 'Free',
              tags: document.getElementById('res-tags').value.split(',').map((t) => t.trim()).filter(Boolean),
              platforms: document.getElementById('res-platforms').value.split(',').map((p) => p.trim()).filter(Boolean),
              description: document.getElementById('res-description').value,
              notes: document.getElementById('res-notes').value,
              starred: document.getElementById('res-starred').checked,
            },
            document.getElementById('res-summary').value
          )
      );
      document.getElementById('resource-dialog').close();
      showToast(id ? 'Post updated!' : 'Post published to Linky!', 'success');
    } catch (err) {
      showToast(err.message || 'Could not save post.', 'error');
    }
  });

  // Category Form
  document.getElementById('category-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const isEdit = document.getElementById('cat-mode').value === 'edit';
    const submitBtn = document.getElementById('cat-submit-btn');
    try {
      const catId = await runWithProcess(
        { label: isEdit ? 'Saving page…' : 'Creating page…', button: submitBtn },
        () =>
          store.saveCategory(
            {
              id: isEdit ? document.getElementById('cat-original-id').value : null,
              icon: document.getElementById('cat-icon').value,
              name: document.getElementById('cat-name').value,
              description: document.getElementById('cat-description').value,
              subcategories: document.getElementById('cat-subcategories').value.split(',').map((s) => s.trim()).filter(Boolean),
              pageNotes: document.getElementById('cat-notes').value,
            },
            document.getElementById('cat-summary').value
          )
      );
      document.getElementById('category-dialog').close();
      showToast(isEdit ? 'Wiki page updated!' : 'New wiki page created!', 'success');
      navigateTo(`#page/${encodeURIComponent(catId)}`);
    } catch (err) {
      showToast(err.message || 'Could not save page.', 'error');
    }
  });

  // Report Form
  document.getElementById('report-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const submitBtn = e.target.querySelector('button[type="submit"]');
    try {
      await runWithProcess({ label: 'Submitting flag…', button: submitBtn }, () =>
        store.reportResource({
          resourceId: document.getElementById('report-res-id').value,
          reason: document.getElementById('report-reason').value,
          details: document.getElementById('report-details').value,
        })
      );
      document.getElementById('report-dialog').close();
      showToast('Post flagged for review.', 'success');
    } catch (err) {
      showToast(err.message || 'Could not submit flag.', 'error');
    }
  });

  // Handle, Export, Import, Seed, Reset
  document.getElementById('handle-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const saved = store.setHandle(document.getElementById('settings-handle-input').value);
    showToast(`Handle updated to "${saved}"`, 'success');
  });

  document.getElementById('export-json-btn')?.addEventListener('click', () => {
    downloadFile(`linky-backup-${new Date().toISOString().slice(0, 10)}.json`, store.exportJson(), 'application/json');
    showToast('Exported JSON backup', 'success');
  });
  document.getElementById('export-md-btn')?.addEventListener('click', () => {
    downloadFile(`linky-wiki-${new Date().toISOString().slice(0, 10)}.md`, store.exportMarkdown(), 'text/markdown');
    showToast('Exported Markdown wiki', 'success');
  });
  document.getElementById('import-json-input')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      store.importJson(await file.text());
      showToast('Imported backup!', 'success');
      document.getElementById('settings-dialog').close();
    } catch (err) {
      showToast(err.message || 'Invalid JSON file.', 'error');
    }
    e.target.value = '';
  });
  document.getElementById('seed-firestore-btn')?.addEventListener('click', async (e) => {
    try {
      await runWithProcess({ label: 'Seeding Firestore…', button: e.currentTarget }, () =>
        store.seedFirestore()
      );
      showToast('Starter data seeded to Firestore!', 'success');
    } catch (err) {
      showToast(err.message || 'Failed to seed Firestore.', 'error');
    }
  });
  document.getElementById('reset-local-btn')?.addEventListener('click', () => {
    store.resetLocalDemo();
    showToast('Local demo restored.', 'success');
  });

  // Delegated Dynamic Actions
  document.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;

    if (action === 'nav-cat') {
      e.preventDefault();
      navigateTo(`#page/${encodeURIComponent(btn.dataset.catId)}`);
    } else if (action === 'nav-subcat') {
      navigateTo(`#page/${encodeURIComponent(btn.dataset.catId)}/${encodeURIComponent(btn.dataset.subcat)}`);
    } else if (action === 'toggle-tag') {
      const tag = btn.dataset.tag;
      if (state.selectedTags.has(tag)) state.selectedTags.delete(tag);
      else state.selectedTags.add(tag);
      renderMainView(store, state);
    } else if (action === 'reset-filters') {
      state.starredOnly = false;
      state.selectedTags.clear();
      state.categoryFilter = 'all';
      state.subcategory = null;
      renderAll();
    } else if (action === 'open-add-modal') {
      openResourceModal();
    } else if (action === 'add-to-category') {
      openResourceModal(null, btn.dataset.catId);
    } else if (action === 'new-category') {
      openCategoryModal();
    } else if (action === 'edit-category') {
      const cat = store.categories.find((c) => c.id === btn.dataset.catId);
      if (cat) openCategoryModal(cat);
    } else if (action === 'history-category') {
      const cat = store.categories.find((c) => c.id === btn.dataset.catId);
      if (cat) openHistoryModal('category', cat.id, cat.name);
    } else if (action === 'copy-page-md') {
      try {
        await navigator.clipboard.writeText(store.exportMarkdown(btn.dataset.catId));
        showToast('Copied page as Markdown!', 'success');
      } catch {}
    } else if (action === 'upvote') {
      await store.toggleUpvote(btn.dataset.id);
    } else if (action === 'bookmark') {
      const saved = store.toggleBookmark(btn.dataset.id);
      showToast(saved ? 'Saved to Bookmarks' : 'Removed from Bookmarks');
    } else if (action === 'edit-resource') {
      const res = store.resources.find((r) => r.id === btn.dataset.id);
      if (res) openResourceModal(res);
    } else if (action === 'report-resource') {
      const res = store.resources.find((r) => r.id === btn.dataset.id);
      if (res) openReportModal(res);
    } else if (action === 'clear-flag') {
      await store.clearResourceFlag(btn.dataset.id);
      showToast('Post verified!', 'success');
    } else if (action === 'restore-revision') {
      try {
        await store.restoreRevision(btn.dataset.revId);
        document.getElementById('history-dialog')?.close();
        showToast('Version restored!', 'success');
      } catch (err) {
        showToast(err.message || 'Could not restore.', 'error');
      }
    }
  });

  // Global Keyboard Shortcuts
  document.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    const anyDialogOpen = Boolean(document.querySelector('dialog[open]'));

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      const dlg = document.getElementById('search-dialog');
      if (dlg?.open) dlg.close();
      else openSearchModal();
      return;
    }
    if (e.key === 'Escape') {
      if (sidebarEl.classList.contains('is-open')) closeMobileSidebar();
      return;
    }
    if (isTyping || anyDialogOpen || e.ctrlKey || e.metaKey || e.altKey) return;

    if (e.key === '/') {
      e.preventDefault();
      openSearchModal();
    } else if (e.key.toLowerCase() === 'n') {
      e.preventDefault();
      openResourceModal();
    } else if (e.key.toLowerCase() === 'r') {
      e.preventDefault();
      triggerSurpriseMe();
    } else if (e.key.toLowerCase() === 't') {
      e.preventDefault();
      toggleColorScheme();
    } else if (e.key.toLowerCase() === 'v') {
      e.preventDefault();
      state.layout = state.layout === 'compact' ? 'cards' : 'compact';
      localStorage.setItem('linky-layout', state.layout);
      renderAll();
    } else if (e.key === '?') {
      e.preventDefault();
      document.getElementById('shortcuts-dialog')?.showModal();
    }
  });
}

function downloadFile(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// Boot
setupDialogFallbacks();
attachTopbarScrollShadow();
attachDraggableSheets();
attachHorizontalScrollHelpers();
syncPreferencesUI();
syncRouteFromHash();
wireEvents();
store.subscribe(renderAll);
store.init().finally(() => dismissIntroSplash(560));
