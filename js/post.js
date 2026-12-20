/**
 * Linky Dedicated Post Page Controller (post.html?id=<resourceId>)
 * Floating transparent pill nav with scroll shadow, draggable bottom sheets on mobile,
 * and crisp Font Awesome / Remix / Phosphor icons.
 */

import { LinkyStore, isSafeHttpUrl } from './store.js';
import {
  escapeHtml,
  getDomain,
  getFaviconUrl,
  formatRelativeTime,
  renderRevisionCard,
  renderLivePostPreview,
  attachTopbarScrollShadow,
  attachDraggableSheets,
  attachHorizontalScrollHelpers,
  dismissIntroSplash,
  runWithProcess,
  showToast,
} from './ui.js';

const store = new LinkyStore();
const params = new URLSearchParams(location.search);
const postId = params.get('id');

function getPost() {
  return store.resources.find((r) => r.id === postId) || null;
}

function toggleTheme() {
  const meta = document.querySelector('meta[name="color-scheme"]');
  const next = meta?.content === 'dark' ? 'light' : 'dark';
  if (meta) meta.content = next;
  try { localStorage.setItem('linky-theme-mode', next); } catch (_) {}
  showToast(`Switched to ${next} mode`);
}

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

function syncPreview() {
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

function openEditModal() {
  const post = getPost();
  if (!post) return;

  const catSel = document.getElementById('res-category');
  const sorted = [...store.categories].sort((a, b) => (a.order || 999) - (b.order || 999));
  catSel.innerHTML = sorted
    .map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.icon || '📚')} ${escapeHtml(c.name)}</option>`)
    .join('');

  document.getElementById('res-id').value = post.id;
  document.getElementById('res-url').value = post.url;
  document.getElementById('res-title').value = post.title;
  catSel.value = post.categoryId;
  document.getElementById('res-subcategory').value = post.subcategory || 'General';
  document.getElementById('res-pricing').value = post.pricing || 'Free';
  document.getElementById('res-description').value = post.description || '';
  document.getElementById('res-notes').value = post.notes || '';
  document.getElementById('res-tags').value = (post.tags || []).join(', ');
  document.getElementById('res-platforms').value = (post.platforms || []).join(', ');
  document.getElementById('res-starred').checked = Boolean(post.starred);
  document.getElementById('res-summary').value = '';

  syncPreview();
  document.getElementById('resource-dialog')?.showModal();
}

function renderPost() {
  const root = document.getElementById('post-root');
  const post = getPost();

  if (!post) {
    document.title = 'Post Not Found — Linky';
    root.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon"><i class="ph ph-magnifying-glass"></i></div>
        <h2>Post not found</h2>
        <p>This link may have been moved or does not exist yet.</p>
        <a href="index.html" class="btn btn-primary">Return to Linky</a>
      </div>
    `;
    return;
  }

  document.title = `${post.title} — Linky`;
  const cat = store.categories.find((c) => c.id === post.categoryId);
  const safeUrl = isSafeHttpUrl(post.url) ? post.url : '#';
  const domain = getDomain(safeUrl);
  const favicon = getFaviconUrl(safeUrl);
  const isUpvoted = store.upvoted.has(post.id);
  const isBookmarked = store.bookmarks.has(post.id);
  const comments = store.getCommentsForResource(post.id);
  const revisions = store.revisions.filter((r) => r.targetId === post.id);
  const related = store.resources.filter((r) => r.id !== post.id && r.categoryId === post.categoryId).slice(0, 4);

  const platformsHtml = (post.platforms || [])
    .map((p) => `<span class="res-tag"><i class="ri-device-line"></i> ${escapeHtml(p)}</span>`)
    .join('');

  const tagsHtml = (post.tags || []).map((t) => `<span class="res-tag">#${escapeHtml(t)}</span>`).join('');

  root.innerHTML = `
    <article class="post-hero-card">
      <div class="post-hero-head">
        <div class="post-identity">
          ${favicon ? `<img class="post-favicon-lg" src="${escapeHtml(favicon)}" alt="" width="52" height="52">` : ''}
          <div>
            <h1 class="post-title">${escapeHtml(post.title)}</h1>
            <div class="post-badges">
              ${post.starred ? '<span class="star-badge"><i class="fa-solid fa-star"></i> Community Starred</span>' : ''}
              <span class="pricing-badge">${escapeHtml(post.pricing || 'Free')}</span>
              ${post.status === 'flagged' ? '<span class="flagged-badge"><i class="ph ph-flag"></i> Flagged</span>' : ''}
              ${domain ? `<span class="res-domain">${escapeHtml(domain)}</span>` : ''}
            </div>
          </div>
        </div>

        <div class="post-cta-row">
          <a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary">
            Visit Website <i class="ri-external-link-line"></i>
          </a>
          <button type="button" class="act-btn ${isUpvoted ? 'is-active' : ''}" id="post-upvote-btn" aria-pressed="${isUpvoted}">
            <i class="ri-arrow-up-s-fill"></i> ${post.upvotes || 0}
          </button>
          <button type="button" class="act-btn ${isBookmarked ? 'is-bookmarked' : ''}" id="post-bookmark-btn" aria-pressed="${isBookmarked}">
            <i class="${isBookmarked ? 'fa-solid fa-bookmark' : 'fa-regular fa-bookmark'}"></i> ${isBookmarked ? 'Saved' : 'Save'}
          </button>
        </div>
      </div>

      <p class="page-desc" style="font-size:16px;color:var(--text)">${escapeHtml(post.description)}</p>

      <div class="res-meta-row">
        ${cat ? `<a class="res-cat-pill" href="index.html#page/${encodeURIComponent(cat.id)}">${escapeHtml(cat.icon || '📚')} ${escapeHtml(cat.name)} / ${escapeHtml(post.subcategory || 'General')}</a>` : ''}
        ${platformsHtml}
        ${tagsHtml}
      </div>

      <div class="post-cta-row" style="padding-top:10px;border-top:1px solid var(--border)">
        <button type="button" class="btn btn-secondary btn-sm" id="copy-url-btn"><i class="ri-file-copy-line"></i> Copy URL</button>
        <button type="button" class="btn btn-secondary btn-sm" id="copy-md-btn"><i class="ri-markdown-line"></i> Copy MD</button>
        <button type="button" class="btn btn-secondary btn-sm" id="edit-post-btn"><i class="ri-edit-line"></i> Edit</button>
        ${
          post.status === 'flagged'
            ? `<button type="button" class="btn btn-secondary btn-sm" id="verify-post-btn"><i class="ri-check-line"></i> Verify</button>`
            : `<button type="button" class="btn btn-ghost btn-sm" id="flag-post-btn"><i class="ph ph-flag"></i> Flag</button>`
        }
      </div>
    </article>

    <section class="post-bento-grid" aria-label="Post insights">
      <div class="insight-card"><span class="insight-label">Upvotes</span><span class="insight-value">${post.upvotes || 0}</span></div>
      <div class="insight-card"><span class="insight-label">Wiki Edits</span><span class="insight-value">${post.editCount || 0}</span></div>
      <div class="insight-card"><span class="insight-label">Comments</span><span class="insight-value">${comments.length}</span></div>
      <div class="insight-card"><span class="insight-label">Updated</span><span class="insight-value" style="font-size:16px">${formatRelativeTime(post.updatedAt)}</span></div>
    </section>

    <section class="post-section-card">
      <div class="timeline-top">
        <h2><i class="ri-book-open-line"></i> Community Wiki Guide</h2>
        <button type="button" class="btn btn-secondary btn-sm" id="edit-guide-btn"><i class="ri-edit-line"></i> Edit Guide</button>
      </div>
      ${
        post.notes?.trim()
          ? `<div class="post-notes-prose">${escapeHtml(post.notes)}</div>`
          : `<p class="muted">No detailed guide notes yet. Tap <strong>Edit Guide</strong> to add setup tips or alternatives.</p>`
      }
    </section>

    <section class="post-section-card">
      <h2><i class="ph ph-chat-circle-dots"></i> Discussion (${comments.length})</h2>
      <form id="comment-form" class="comment-form">
        <textarea id="comment-input" rows="2" maxlength="1000" required placeholder="Share a tip or review as ${escapeHtml(store.handle)}…"></textarea>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
          <span class="muted">Posting as <strong>${escapeHtml(store.handle)}</strong></span>
          <button type="submit" class="btn btn-primary btn-sm"><i class="ri-send-plane-2-line"></i> Post</button>
        </div>
      </form>
      <div class="timeline-list">
        ${
          comments.length
            ? comments
                .map(
                  (c) => `
                <div class="comment-item">
                  <div class="comment-head">
                    <strong>${escapeHtml(c.authorName || 'Guest')}</strong>
                    <span>${formatRelativeTime(c.createdAt)}</span>
                  </div>
                  <div>${escapeHtml(c.body)}</div>
                </div>
              `
                )
                .join('')
            : '<p class="muted">No comments yet. Be the first to share a tip!</p>'
        }
      </div>
    </section>

    <section class="post-section-card">
      <h2><i class="ph ph-clock-counter-clockwise"></i> Revision History (${revisions.length})</h2>
      ${
        revisions.length
          ? `<div class="timeline-list">${revisions.slice(0, 10).map((r) => renderRevisionCard(r)).join('')}</div>`
          : '<p class="muted">No edits recorded yet.</p>'
      }
    </section>

    ${
      related.length
        ? `
        <section class="post-section-card">
          <h2><i class="ri-sparkling-line"></i> More in ${escapeHtml(cat?.name || 'this category')}</h2>
          <div class="resource-list view-cards">
            ${related
              .map(
                (rel) => `
              <a href="post.html?id=${encodeURIComponent(rel.id)}" class="resource-item" style="color:inherit;text-decoration:none">
                <div class="res-main">
                  <div class="res-title-row">
                    <img class="res-favicon" src="${escapeHtml(getFaviconUrl(rel.url))}" alt="" width="20" height="20" loading="lazy">
                    <strong>${escapeHtml(rel.title)}</strong>
                    ${rel.starred ? '<span class="star-badge"><i class="fa-solid fa-star"></i></span>' : ''}
                  </div>
                  <p class="res-desc">${escapeHtml(rel.description)}</p>
                </div>
              </a>
            `
              )
              .join('')}
          </div>
        </section>
      `
        : ''
    }
  `;

  document.getElementById('post-upvote-btn')?.addEventListener('click', () => store.toggleUpvote(post.id));
  document.getElementById('post-bookmark-btn')?.addEventListener('click', () => {
    const saved = store.toggleBookmark(post.id);
    showToast(saved ? 'Saved to Bookmarks' : 'Removed from Bookmarks');
  });
  document.getElementById('copy-url-btn')?.addEventListener('click', async () => {
    await navigator.clipboard.writeText(safeUrl);
    showToast('Website URL copied!', 'success');
  });
  document.getElementById('copy-md-btn')?.addEventListener('click', async () => {
    const md = `- ${post.starred ? '⭐ ' : ''}[**${post.title}**](${safeUrl}) — ${post.description}`;
    await navigator.clipboard.writeText(md);
    showToast('Copied Markdown link!', 'success');
  });
  document.getElementById('edit-post-btn')?.addEventListener('click', openEditModal);
  document.getElementById('edit-guide-btn')?.addEventListener('click', openEditModal);
  document.getElementById('flag-post-btn')?.addEventListener('click', () => document.getElementById('report-dialog')?.showModal());
  document.getElementById('verify-post-btn')?.addEventListener('click', async () => {
    await store.clearResourceFlag(post.id);
    showToast('Post marked as verified!', 'success');
  });

  document.getElementById('comment-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = document.getElementById('comment-input');
    const btn = e.target.querySelector('button[type="submit"]');
    try {
      await runWithProcess({ label: 'Posting…', button: btn }, () => store.addComment(post.id, input.value));
      input.value = '';
      showToast('Comment posted!', 'success');
    } catch (err) {
      showToast(err.message || 'Could not post comment.', 'error');
    }
  });

  root.querySelectorAll('[data-action="restore-revision"]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await runWithProcess({ label: 'Restoring…', button: btn }, () => store.restoreRevision(btn.dataset.revId));
        showToast('Version restored!', 'success');
      } catch (err) {
        showToast(err.message || 'Could not restore.', 'error');
      }
    });
  });
}

document.getElementById('theme-toggle-btn')?.addEventListener('click', toggleTheme);
document.getElementById('post-edit-top-btn')?.addEventListener('click', openEditModal);
document.getElementById('dock-edit-btn')?.addEventListener('click', openEditModal);
document.getElementById('post-share-btn')?.addEventListener('click', async () => {
  try {
    if (navigator.share) await navigator.share({ title: document.title, url: location.href });
    else {
      await navigator.clipboard.writeText(location.href);
      showToast('Post link copied!', 'success');
    }
  } catch (_) {}
});

const resForm = document.getElementById('resource-form');
resForm?.addEventListener('input', syncPreview);
resForm?.addEventListener('change', syncPreview);
resForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = e.target.querySelector('button[type="submit"]');
  try {
    await runWithProcess({ label: 'Saving…', button: btn }, () =>
      store.saveResource(
        {
          id: document.getElementById('res-id').value,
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
    showToast('Post updated!', 'success');
  } catch (err) {
    showToast(err.message || 'Could not save changes.', 'error');
  }
});

document.getElementById('report-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const post = getPost();
  if (!post) return;
  const btn = e.target.querySelector('button[type="submit"]');
  try {
    await runWithProcess({ label: 'Flagging…', button: btn }, () =>
      store.reportResource({
        resourceId: post.id,
        reason: document.getElementById('report-reason').value,
        details: document.getElementById('report-details').value,
      })
    );
    document.getElementById('report-dialog').close();
    showToast('Post flagged for review.', 'success');
  } catch (err) {
    showToast(err.message || 'Could not flag post.', 'error');
  }
});

setupDialogFallbacks();
attachTopbarScrollShadow();
attachDraggableSheets();
attachHorizontalScrollHelpers();
store.subscribe(renderPost);
store.init().finally(() => dismissIntroSplash(380));
