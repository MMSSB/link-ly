/**
 * Linky Data Store
 * Unified reactive state layer supporting:
 *   1. Real-time Firebase Firestore sync (project: link-ly-320d7)
 *   2. Instant, reliable Local Mode (localStorage + starter seed)
 *
 * Supports categories, resources (with rich notes, pricing, platforms),
 * revisions, reports, and post comments.
 */

import { initFirebase } from './firebase-config.js';
import { SEED_CATEGORIES, SEED_RESOURCES, SEED_REVISIONS } from './seed-data.js';

const KEYS = {
  CATEGORIES: 'linky_categories_v1',
  RESOURCES: 'linky_resources_v1',
  REVISIONS: 'linky_revisions_v1',
  REPORTS: 'linky_reports_v1',
  COMMENTS: 'linky_comments_v1',
  BOOKMARKS: 'linky_bookmarks_v1',
  UPVOTED: 'linky_upvoted_v1',
  HANDLE: 'linky_handle_v1',
};

function safeJsonParse(raw, fallback) {
  try {
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function readStorage(key, fallback) {
  try {
    return safeJsonParse(localStorage.getItem(key), fallback);
  } catch {
    return fallback;
  }
}

function writeStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.warn('[Linky] Failed to persist to localStorage:', err);
  }
}

export function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64) || `page-${Date.now()}`;
}

export function normalizeUrl(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function isSafeHttpUrl(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function toMillis(ts) {
  if (!ts) return Date.now();
  if (typeof ts === 'number') return ts;
  if (typeof ts?.toMillis === 'function') return ts.toMillis();
  if (typeof ts?.seconds === 'number') return ts.seconds * 1000;
  return Date.now();
}

export class LinkyStore {
  constructor() {
    this.listeners = new Set();
    this.unsubscribers = [];
    this.fb = { enabled: false, mode: 'local', reason: '' };

    this.categories = [];
    this.resources = [];
    this.revisions = [];
    this.reports = [];
    this.comments = [];

    this.bookmarks = new Set(readStorage(KEYS.BOOKMARKS, []));
    this.upvoted = new Set(readStorage(KEYS.UPVOTED, []));
    this.handle = readStorage(KEYS.HANDLE, 'Guest') || 'Guest';
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit() {
    for (const fn of this.listeners) fn(this);
  }

  async init() {
    this.loadLocalData();
    this.emit();

    this.fb = await initFirebase();
    if (this.fb.enabled) {
      this.attachFirestoreListeners();
    }
    this.emit();
  }

  loadLocalData() {
    const cats = readStorage(KEYS.CATEGORIES, null);
    const res = readStorage(KEYS.RESOURCES, null);
    const revs = readStorage(KEYS.REVISIONS, null);
    const reps = readStorage(KEYS.REPORTS, null);
    const comms = readStorage(KEYS.COMMENTS, null);

    if (!cats || !Array.isArray(cats) || cats.length === 0) {
      this.categories = structuredClone(SEED_CATEGORIES);
      writeStorage(KEYS.CATEGORIES, this.categories);
    } else {
      this.categories = cats;
    }

    if (!res || !Array.isArray(res)) {
      this.resources = structuredClone(SEED_RESOURCES);
      writeStorage(KEYS.RESOURCES, this.resources);
    } else {
      this.resources = res;
    }

    if (!revs || !Array.isArray(revs)) {
      this.revisions = structuredClone(SEED_REVISIONS);
      writeStorage(KEYS.REVISIONS, this.revisions);
    } else {
      this.revisions = revs;
    }

    this.reports = Array.isArray(reps) ? reps : [];
    this.comments = Array.isArray(comms) ? comms : [];
  }

  persistLocal() {
    writeStorage(KEYS.CATEGORIES, this.categories);
    writeStorage(KEYS.RESOURCES, this.resources);
    writeStorage(KEYS.REVISIONS, this.revisions);
    writeStorage(KEYS.REPORTS, this.reports);
    writeStorage(KEYS.COMMENTS, this.comments);
  }

  attachFirestoreListeners() {
    const { db, fs } = this.fb;

    const unsubCats = fs.onSnapshot(
      fs.query(fs.collection(db, 'categories'), fs.orderBy('order', 'asc')),
      (snap) => {
        if (!snap.empty) {
          this.categories = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              ...data,
              updatedAt: toMillis(data.updatedAt),
              createdAt: toMillis(data.createdAt),
              updatedBy: data.updatedByName || data.updatedBy || 'Community',
            };
          });
          this.emit();
        }
      },
      (err) => console.warn('[Linky] categories snapshot error:', err)
    );

    const unsubRes = fs.onSnapshot(
      fs.collection(db, 'resources'),
      (snap) => {
        if (!snap.empty) {
          this.resources = snap.docs
            .map((d) => {
              const data = d.data();
              return {
                id: d.id,
                ...data,
                createdAt: toMillis(data.createdAt),
                updatedAt: toMillis(data.updatedAt || data.createdAt),
                createdBy: data.createdByName || 'Community',
                updatedBy: data.updatedByName || data.createdByName || 'Community',
              };
            })
            .filter((r) => r.status !== 'archived');
          this.emit();
        }
      },
      (err) => console.warn('[Linky] resources snapshot error:', err)
    );

    const unsubRevs = fs.onSnapshot(
      fs.query(fs.collection(db, 'revisions'), fs.orderBy('timestamp', 'desc'), fs.limit(100)),
      (snap) => {
        this.revisions = snap.docs.map((d) => {
          const data = d.data();
          return { id: d.id, ...data, timestamp: toMillis(data.timestamp) };
        });
        this.emit();
      },
      (err) => console.warn('[Linky] revisions snapshot error:', err)
    );

    const unsubComments = fs.onSnapshot(
      fs.query(fs.collection(db, 'comments'), fs.orderBy('createdAt', 'desc'), fs.limit(200)),
      (snap) => {
        this.comments = snap.docs.map((d) => {
          const data = d.data();
          return { id: d.id, ...data, createdAt: toMillis(data.createdAt) };
        });
        this.emit();
      },
      (err) => console.warn('[Linky] comments snapshot error:', err)
    );

    this.unsubscribers.push(unsubCats, unsubRes, unsubRevs, unsubComments);
  }

  setHandle(name) {
    const clean = String(name || '').trim().slice(0, 40) || 'Guest';
    this.handle = clean;
    writeStorage(KEYS.HANDLE, clean);
    this.emit();
    return clean;
  }

  toggleBookmark(resourceId) {
    if (this.bookmarks.has(resourceId)) this.bookmarks.delete(resourceId);
    else this.bookmarks.add(resourceId);
    writeStorage(KEYS.BOOKMARKS, [...this.bookmarks]);
    this.emit();
    return this.bookmarks.has(resourceId);
  }

  findDuplicateByUrl(url, excludeId = null) {
    const normalized = normalizeUrl(url).replace(/\/+$/, '').toLowerCase();
    if (!normalized) return null;
    return (
      this.resources.find(
        (r) =>
          r.id !== excludeId &&
          String(r.url || '').replace(/\/+$/, '').toLowerCase() === normalized
      ) || null
    );
  }

  async toggleUpvote(resourceId) {
    const res = this.resources.find((r) => r.id === resourceId);
    if (!res) return;

    const already = this.upvoted.has(resourceId);
    const delta = already ? -1 : 1;
    const nextUpvotes = Math.max(0, (res.upvotes || 0) + delta);

    if (already) this.upvoted.delete(resourceId);
    else this.upvoted.add(resourceId);
    writeStorage(KEYS.UPVOTED, [...this.upvoted]);

    res.upvotes = nextUpvotes;
    this.emit();

    if (this.fb.enabled) {
      const { db, fs, uid } = this.fb;
      const docRef = fs.doc(db, 'resources', resourceId);
      try {
        const snap = await fs.getDoc(docRef);
        if (snap.exists()) {
          await fs.updateDoc(docRef, {
            upvotes: nextUpvotes,
            updatedAt: fs.serverTimestamp(),
            updatedByUid: uid,
          });
        } else {
          await fs.setDoc(docRef, {
            title: res.title,
            url: res.url,
            description: res.description,
            notes: res.notes || '',
            pricing: res.pricing || 'Free',
            platforms: res.platforms || [],
            categoryId: res.categoryId,
            subcategory: res.subcategory || 'General',
            tags: res.tags || [],
            starred: Boolean(res.starred),
            upvotes: nextUpvotes,
            status: res.status || 'published',
            editCount: res.editCount || 0,
            createdAt: fs.serverTimestamp(),
            updatedAt: fs.serverTimestamp(),
            createdByUid: uid,
            updatedByUid: uid,
            createdByName: res.createdBy || this.handle,
            updatedByName: this.handle,
          });
        }
      } catch (err) {
        console.warn('[Linky] Firestore upvote update failed:', err);
      }
    } else {
      this.persistLocal();
    }
  }

  async saveResource(payload, summary = '') {
    const url = normalizeUrl(payload.url);
    if (!isSafeHttpUrl(url)) {
      throw new Error('Please enter a valid http:// or https:// URL.');
    }

    const title = String(payload.title || '').trim().slice(0, 120);
    const description = String(payload.description || '').trim().slice(0, 400);
    const notes = String(payload.notes || '').trim().slice(0, 3000);
    const pricing = String(payload.pricing || 'Free').trim().slice(0, 30) || 'Free';
    const categoryId = String(payload.categoryId || '').trim().slice(0, 80);
    const subcategory = String(payload.subcategory || 'General').trim().slice(0, 80) || 'General';
    const tags = Array.isArray(payload.tags)
      ? payload.tags
          .map((t) => String(t).trim().toLowerCase().replace(/^#/, '').slice(0, 32))
          .filter(Boolean)
          .slice(0, 8)
      : [];
    const platforms = Array.isArray(payload.platforms)
      ? payload.platforms.map((p) => String(p).trim().slice(0, 24)).filter(Boolean).slice(0, 8)
      : [];
    const starred = Boolean(payload.starred);

    if (!title || !description || !categoryId) {
      throw new Error('Title, description, and wiki page are required.');
    }

    const cat = this.categories.find((c) => c.id === categoryId);
    if (cat && subcategory && !cat.subcategories?.includes(subcategory)) {
      cat.subcategories = [...(cat.subcategories || []), subcategory].slice(0, 15);
    }

    const now = Date.now();
    const isEdit = Boolean(payload.id);
    const existing = isEdit ? this.resources.find((r) => r.id === payload.id) : null;

    const beforeSnapshot = existing
      ? {
          title: existing.title,
          url: existing.url,
          description: existing.description,
          notes: existing.notes || '',
          pricing: existing.pricing || 'Free',
          platforms: existing.platforms || [],
          categoryId: existing.categoryId,
          subcategory: existing.subcategory,
          tags: existing.tags,
          starred: existing.starred,
        }
      : null;

    const afterSnapshot = {
      title,
      url,
      description,
      notes,
      pricing,
      platforms,
      categoryId,
      subcategory,
      tags,
      starred,
    };

    const revSummary =
      String(summary || '').trim().slice(0, 240) ||
      (isEdit ? `Updated "${title}"` : `Added "${title}" to ${cat?.name || categoryId}`);

    if (this.fb.enabled) {
      const { db, fs, uid } = this.fb;
      let targetId = payload.id;

      if (isEdit && existing) {
        const docRef = fs.doc(db, 'resources', targetId);
        const snap = await fs.getDoc(docRef);
        if (snap.exists()) {
          await fs.updateDoc(docRef, {
            ...afterSnapshot,
            editCount: (existing.editCount || 0) + 1,
            updatedAt: fs.serverTimestamp(),
            updatedByUid: uid,
            updatedByName: this.handle,
          });
        } else {
          await fs.setDoc(docRef, {
            ...afterSnapshot,
            upvotes: existing.upvotes || 1,
            status: 'published',
            editCount: (existing.editCount || 0) + 1,
            createdAt: fs.serverTimestamp(),
            updatedAt: fs.serverTimestamp(),
            createdByUid: uid,
            updatedByUid: uid,
            createdByName: existing.createdBy || this.handle,
            updatedByName: this.handle,
          });
        }
      } else {
        const docRef = await fs.addDoc(fs.collection(db, 'resources'), {
          ...afterSnapshot,
          upvotes: 1,
          status: 'published',
          editCount: 0,
          createdAt: fs.serverTimestamp(),
          updatedAt: fs.serverTimestamp(),
          createdByUid: uid,
          updatedByUid: uid,
          createdByName: this.handle,
          updatedByName: this.handle,
        });
        targetId = docRef.id;
      }

      await fs.addDoc(fs.collection(db, 'revisions'), {
        targetType: 'resource',
        targetId,
        targetTitle: title,
        action: isEdit ? 'edit' : 'create',
        summary: revSummary,
        editorName: this.handle,
        editorUid: uid,
        timestamp: fs.serverTimestamp(),
        before: beforeSnapshot,
        after: afterSnapshot,
      });

      return targetId;
    }

    // Local Mode
    let targetId = payload.id;
    if (isEdit && existing) {
      Object.assign(existing, afterSnapshot, {
        updatedAt: now,
        updatedBy: this.handle,
        editCount: (existing.editCount || 0) + 1,
      });
    } else {
      targetId = `res-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      this.resources.unshift({
        id: targetId,
        ...afterSnapshot,
        upvotes: 1,
        status: 'published',
        createdBy: this.handle,
        updatedBy: this.handle,
        createdAt: now,
        updatedAt: now,
        editCount: 0,
      });
    }

    this.revisions.unshift({
      id: `rev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      targetType: 'resource',
      targetId,
      targetTitle: title,
      action: isEdit ? 'edit' : 'create',
      summary: revSummary,
      editorName: this.handle,
      timestamp: now,
      before: beforeSnapshot,
      after: afterSnapshot,
    });

    this.persistLocal();
    this.emit();
    return targetId;
  }

  async addComment(resourceId, body) {
    const clean = String(body || '').trim().slice(0, 1000);
    if (!clean) throw new Error('Comment cannot be empty.');

    if (this.fb.enabled) {
      const { db, fs, uid } = this.fb;
      await fs.addDoc(fs.collection(db, 'comments'), {
        resourceId,
        authorName: this.handle,
        authorUid: uid,
        body: clean,
        createdAt: fs.serverTimestamp(),
      });
    } else {
      this.comments.unshift({
        id: `com-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        resourceId,
        authorName: this.handle,
        body: clean,
        createdAt: Date.now(),
      });
      this.persistLocal();
      this.emit();
    }
  }

  getCommentsForResource(resourceId) {
    return this.comments
      .filter((c) => c.resourceId === resourceId)
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }

  async saveCategory(payload, summary = '') {
    const name = String(payload.name || '').trim().slice(0, 60);
    const description = String(payload.description || '').trim().slice(0, 300);
    const icon = String(payload.icon || '📚').trim().slice(0, 8) || '📚';
    const pageNotes = String(payload.pageNotes || '').trim().slice(0, 1500);
    const subcategories = Array.isArray(payload.subcategories)
      ? payload.subcategories.map((s) => String(s).trim().slice(0, 80)).filter(Boolean).slice(0, 15)
      : ['General'];

    if (!name || !description) {
      throw new Error('Page title and description are required.');
    }

    const isEdit = Boolean(payload.id);
    const id = isEdit ? payload.id : slugify(name);
    const existing = this.categories.find((c) => c.id === id);

    if (!isEdit && existing) {
      throw new Error(`A wiki page with slug "${id}" already exists.`);
    }

    const beforeSnapshot = existing
      ? {
          name: existing.name,
          icon: existing.icon,
          description: existing.description,
          subcategories: existing.subcategories || [],
          pageNotes: existing.pageNotes || '',
        }
      : null;

    const afterSnapshot = {
      name,
      icon,
      description,
      subcategories: subcategories.length ? subcategories : ['General'],
      pageNotes,
    };

    const revSummary =
      String(summary || '').trim().slice(0, 240) ||
      (isEdit ? `Updated wiki page "${name}"` : `Created wiki page "${name}"`);

    const now = Date.now();

    if (this.fb.enabled) {
      const { db, fs, uid } = this.fb;
      const catRef = fs.doc(db, 'categories', id);
      const snap = await fs.getDoc(catRef);
      if (snap.exists()) {
        await fs.updateDoc(catRef, {
          ...afterSnapshot,
          slug: id,
          updatedAt: fs.serverTimestamp(),
          updatedByUid: uid,
          updatedByName: this.handle,
        });
      } else {
        await fs.setDoc(catRef, {
          ...afterSnapshot,
          slug: id,
          order: existing?.order || this.categories.length + 1,
          createdAt: fs.serverTimestamp(),
          updatedAt: fs.serverTimestamp(),
          createdByUid: uid,
          updatedByUid: uid,
          updatedByName: this.handle,
        });
      }

      await fs.addDoc(fs.collection(db, 'revisions'), {
        targetType: 'category',
        targetId: id,
        targetTitle: name,
        action: isEdit ? 'edit' : 'create',
        summary: revSummary,
        editorName: this.handle,
        editorUid: uid,
        timestamp: fs.serverTimestamp(),
        before: beforeSnapshot,
        after: afterSnapshot,
      });

      return id;
    }

    if (isEdit && existing) {
      Object.assign(existing, afterSnapshot, { updatedAt: now, updatedBy: this.handle });
    } else {
      this.categories.push({
        id,
        ...afterSnapshot,
        order: this.categories.length + 1,
        status: 'published',
        updatedAt: now,
        updatedBy: this.handle,
      });
    }

    this.revisions.unshift({
      id: `rev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      targetType: 'category',
      targetId: id,
      targetTitle: name,
      action: isEdit ? 'edit' : 'create',
      summary: revSummary,
      editorName: this.handle,
      timestamp: now,
      before: beforeSnapshot,
      after: afterSnapshot,
    });

    this.persistLocal();
    this.emit();
    return id;
  }

  async restoreRevision(revisionId) {
    const rev = this.revisions.find((r) => r.id === revisionId);
    if (!rev || !rev.after) throw new Error('Revision data not available.');

    if (rev.targetType === 'resource') {
      const existing = this.resources.find((r) => r.id === rev.targetId);
      if (!existing) throw new Error('Resource no longer exists.');
      await this.saveResource(
        { id: existing.id, ...existing, ...rev.after },
        `Restored revision by ${rev.editorName}`
      );
    } else if (rev.targetType === 'category') {
      const existing = this.categories.find((c) => c.id === rev.targetId);
      if (!existing) throw new Error('Category page no longer exists.');
      await this.saveCategory(
        { id: existing.id, ...existing, ...rev.after },
        `Restored revision by ${rev.editorName}`
      );
    }
  }

  async reportResource({ resourceId, reason, details }) {
    const res = this.resources.find((r) => r.id === resourceId);
    if (!res) throw new Error('Resource not found.');

    const cleanDetails = String(details || '').trim().slice(0, 500);
    const now = Date.now();

    if (this.fb.enabled) {
      const { db, fs, uid } = this.fb;
      await fs.addDoc(fs.collection(db, 'reports'), {
        resourceId,
        resourceTitle: res.title,
        reason,
        details: cleanDetails,
        reporterName: this.handle,
        reporterUid: uid,
        status: 'open',
        createdAt: fs.serverTimestamp(),
      });
      await fs.updateDoc(fs.doc(db, 'resources', resourceId), {
        status: 'flagged',
        updatedAt: fs.serverTimestamp(),
        updatedByUid: uid,
      });
    } else {
      res.status = 'flagged';
      this.reports.unshift({
        id: `rep-${Date.now()}`,
        resourceId,
        resourceTitle: res.title,
        reason,
        details: cleanDetails,
        reporterName: this.handle,
        status: 'open',
        createdAt: now,
      });
      this.persistLocal();
      this.emit();
    }
  }

  async clearResourceFlag(resourceId) {
    const res = this.resources.find((r) => r.id === resourceId);
    if (!res) return;
    res.status = 'published';

    if (this.fb.enabled) {
      const { db, fs, uid } = this.fb;
      await fs.updateDoc(fs.doc(db, 'resources', resourceId), {
        status: 'published',
        updatedAt: fs.serverTimestamp(),
        updatedByUid: uid,
      });
    } else {
      this.reports.forEach((rep) => {
        if (rep.resourceId === resourceId) rep.status = 'resolved';
      });
      this.persistLocal();
      this.emit();
    }
  }

  async seedFirestore() {
    if (!this.fb.enabled) throw new Error('Firebase is not connected.');
    const { db, fs, uid } = this.fb;

    for (const cat of SEED_CATEGORIES) {
      await fs.setDoc(fs.doc(db, 'categories', cat.id), {
        name: cat.name,
        slug: cat.id,
        icon: cat.icon,
        description: cat.description,
        subcategories: cat.subcategories,
        pageNotes: cat.pageNotes || '',
        order: cat.order,
        createdAt: fs.serverTimestamp(),
        updatedAt: fs.serverTimestamp(),
        createdByUid: uid,
        updatedByUid: uid,
        updatedByName: this.handle,
      });
    }

    for (const res of SEED_RESOURCES) {
      await fs.setDoc(fs.doc(db, 'resources', res.id), {
        title: res.title,
        url: res.url,
        description: res.description,
        notes: res.notes || '',
        pricing: res.pricing || 'Free',
        platforms: res.platforms || ['Web'],
        categoryId: res.categoryId,
        subcategory: res.subcategory,
        tags: res.tags,
        starred: res.starred,
        upvotes: 1,
        status: 'published',
        editCount: 0,
        createdAt: fs.serverTimestamp(),
        updatedAt: fs.serverTimestamp(),
        createdByUid: uid,
        updatedByUid: uid,
        createdByName: this.handle,
        updatedByName: this.handle,
      });
    }
  }

  exportJson() {
    return JSON.stringify(
      {
        app: 'Linky',
        exportedAt: new Date().toISOString(),
        categories: this.categories,
        resources: this.resources,
        revisions: this.revisions,
        comments: this.comments,
      },
      null,
      2
    );
  }

  exportMarkdown(categoryId = null) {
    const cats = categoryId
      ? this.categories.filter((c) => c.id === categoryId)
      : [...this.categories].sort((a, b) => (a.order || 0) - (b.order || 0));

    const lines = ['# Linky Wiki Directory', ''];
    for (const cat of cats) {
      lines.push(`## ${cat.icon || '📚'} ${cat.name}`);
      if (cat.description) lines.push(`> ${cat.description}`, '');

      const catRes = this.resources.filter((r) => r.categoryId === cat.id);
      const groups = new Map();
      for (const r of catRes) {
        const sub = r.subcategory || 'General';
        if (!groups.has(sub)) groups.set(sub, []);
        groups.get(sub).push(r);
      }

      for (const [sub, items] of groups) {
        lines.push(`### ${sub}`);
        for (const item of items) {
          const star = item.starred ? '⭐ ' : '';
          const tags = item.tags?.length ? ` \`${item.tags.join('` `')}\`` : '';
          lines.push(`- ${star}[**${item.title}**](${item.url}) — ${item.description}${tags}`);
        }
        lines.push('');
      }
    }
    return lines.join('\n');
  }

  importJson(jsonText) {
    const parsed = JSON.parse(jsonText);
    if (!Array.isArray(parsed.categories) || !Array.isArray(parsed.resources)) {
      throw new Error('Invalid Linky backup file.');
    }
    this.categories = parsed.categories;
    this.resources = parsed.resources;
    if (Array.isArray(parsed.revisions)) this.revisions = parsed.revisions;
    if (Array.isArray(parsed.comments)) this.comments = parsed.comments;
    this.persistLocal();
    this.emit();
  }

  resetLocalDemo() {
    this.categories = structuredClone(SEED_CATEGORIES);
    this.resources = structuredClone(SEED_RESOURCES);
    this.revisions = structuredClone(SEED_REVISIONS);
    this.reports = [];
    this.comments = [];
    this.persistLocal();
    this.emit();
  }
}
