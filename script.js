'use strict';

/* =========================================================
   Configuração
   ========================================================= */
const STORAGE_KEY = 'bookshelf:v2';
const UI_KEY = 'bookshelf:ui';
const DEFAULT_CATEGORY = 'Sem categoria';
const DEFAULT_ICON = '📚';

const STATUS = {
    'read':              { label: 'Lido',      cls: 'read' },
    'currently-reading': { label: 'Lendo',     cls: 'reading' },
    'to-read':           { label: 'Quero ler', cls: 'toread' },
};

const SUGGESTED_ICONS = {
    'matemática': '📐', 'astronomia': '🔭', 'estratégia/história': '⚔️', 'história': '🏛️',
    'finanças': '💰', 'economia': '📈', 'não-ficção': '📖', 'ficção': '🐉', 'filosofia': '🦉',
    'física': '⚛️', 'ciência': '🔬', 'psicologia': '🧠', 'biografia': '👤', 'programação': '💻',
    'tecnologia': '💻', 'negócios': '💼', 'poesia': '🪶', 'romance': '💌', 'religião': '🕊️',
};

/* =========================================================
   Utilidades
   ========================================================= */
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

const uid = () => (window.crypto?.randomUUID
    ? crypto.randomUUID()
    : Date.now().toString(36) + Math.random().toString(36).slice(2));

const toInt = (v) => {
    const n = parseInt(v, 10);
    return Number.isFinite(n) && n > 0 ? n : null;
};

const cleanIsbn = (v) => String(v ?? '').toUpperCase().replace(/[^0-9X]/g, '');

const collator = new Intl.Collator('pt-BR', { sensitivity: 'base', numeric: true });

const hashHue = (s) => {
    let h = 0;
    for (const ch of String(s)) h = (h * 31 + ch.codePointAt(0)) >>> 0;
    return h % 360;
};

function readJSON(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}

function writeJSON(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
}

/* =========================================================
   Modelo de dados
   ========================================================= */
function normalizeBook(b = {}) {
    const status = STATUS[b.status] ? b.status : 'to-read';
    return {
        id: String(b.id || uid()),
        title: String(b.title || '').trim(),
        subtitle: String(b.subtitle || '').trim(),
        author: String(b.author || '').trim() || 'Autor desconhecido',
        isbn: cleanIsbn(b.isbn),
        pages: toInt(b.pages),
        year: toInt(b.year),
        status,
        rating: Math.max(0, Math.min(5, parseInt(b.rating, 10) || 0)),
        review: String(b.review || ''),
        category: String(b.category || '').trim() || DEFAULT_CATEGORY,
        cover: String(b.cover || '').trim(),
        addedAt: Number(b.addedAt) || Date.now(),
    };
}

function normalizeLibrary(raw) {
    const books = Array.isArray(raw?.books) ? raw.books.map(normalizeBook).filter((b) => b.title) : [];
    const categories = Array.isArray(raw?.categories)
        ? raw.categories.filter((c) => c && c.name).map((c) => ({ name: String(c.name), icon: c.icon || DEFAULT_ICON }))
        : [];
    const lib = { version: 2, updatedAt: Number(raw?.updatedAt) || 0, categories, books };
    books.forEach((b) => ensureCategory(b.category, lib));
    return lib;
}

function ensureCategory(name, lib = library) {
    if (!lib.categories.some((c) => c.name === name)) {
        lib.categories.push({ name, icon: SUGGESTED_ICONS[fold(name)] || DEFAULT_ICON });
    }
}

/** Usa a grafia de uma categoria existente se o nome digitado for "igual" (sem acento/maiúscula). */
function resolveCategoryName(input) {
    const name = input.trim() || DEFAULT_CATEGORY;
    const existing = library.categories.find((c) => fold(c.name) === fold(name));
    return existing ? existing.name : name.charAt(0).toUpperCase() + name.slice(1);
}

const categoryIcon = (name) => library.categories.find((c) => c.name === name)?.icon || DEFAULT_ICON;
const findBook = (id) => library.books.find((b) => b.id === id);
const bookKey = (b) => `${fold(b.title)}|${fold(String(b.author).split(',')[0])}`;

/** Converte uma linha no formato do Goodreads (export antigo do site ou CSV) para o novo modelo. */
function fromGoodreads(row, category) {
    let title = String(row.Title || '').trim();
    let subtitle = '';
    // Remove "(Série ...)" no final do título
    title = title.replace(/\s*\([^()]*\)\s*$/, '').trim();
    const colon = title.indexOf(': ');
    if (colon > 0 && title.slice(colon + 2).split(/\s+/).length >= 3) {
        subtitle = title.slice(colon + 2).trim();
        title = title.slice(0, colon).trim();
    }
    const shelf = row['Exclusive Shelf'];
    return normalizeBook({
        id: row['Book Id'] ? `gr-${row['Book Id']}` : undefined,
        title,
        subtitle,
        author: row.Author,
        isbn: cleanIsbn(row.ISBN13) || cleanIsbn(row.ISBN),
        pages: row['Number of Pages'],
        year: row['Original Publication Year'] || row['Year Published'],
        status: shelf,
        rating: row['My Rating'],
        review: row['My Review'],
        category,
        cover: row.Image || '',
        addedAt: Date.parse(row['Date Added']) || Date.now(),
    });
}

/** Migra os dados salvos pela versão antiga do site (chaves booksData / categories). */
function migrateLegacy() {
    const oldBooks = readJSON('booksData');
    if (!Array.isArray(oldBooks) || !oldBooks.length) return null;
    const oldCats = readJSON('categories') || {};
    const published = normalizeLibrary(window.LIBRARY_DATA);
    const lib = { version: 2, updatedAt: Date.now(), categories: published.categories, books: [] };

    for (const row of oldBooks) {
        const cat = Object.keys(oldCats).find((c) => (oldCats[c] || []).some((t) => String(row.Title).includes(t)));
        const book = fromGoodreads(row, cat);
        // Aproveita os dados já limpos do data.js quando o livro existir lá
        const clean = published.books.find((p) => p.id === book.id);
        lib.books.push(clean ? { ...clean, status: book.status, rating: book.rating, review: book.review } : book);
    }
    lib.books.forEach((b) => ensureCategory(b.category, lib));
    return lib;
}

/* =========================================================
   Estado + persistência
   ========================================================= */
let library = normalizeLibrary(window.LIBRARY_DATA);
let dirty = false; // há alterações locais ainda não exportadas?

const ui = Object.assign(
    { status: 'all', sort: 'title', collapsed: [] },
    readJSON(UI_KEY) || {},
    { search: '', category: 'all' },
);

function saveUI() {
    try { writeJSON(UI_KEY, { status: ui.status, sort: ui.sort, collapsed: ui.collapsed }); } catch { /* ignora */ }
}

function loadLibrary() {
    const published = normalizeLibrary(window.LIBRARY_DATA);
    const stored = readJSON(STORAGE_KEY);

    if (stored?.library) {
        const local = normalizeLibrary(stored.library);
        // Usa a cópia local se tiver alterações não publicadas ou for mais nova que o data.js
        if (stored.dirty || local.updatedAt >= published.updatedAt) {
            library = local;
            dirty = !!stored.dirty;
            return;
        }
    } else {
        const legacy = migrateLegacy();
        if (legacy) {
            library = legacy;
            dirty = true;
            persist(false);
            setTimeout(() => toast('Seus dados da versão antiga foram migrados.'), 400);
            return;
        }
    }
    library = published;
}

function persist(markDirty = true) {
    if (markDirty) {
        dirty = true;
        library.updatedAt = Date.now();
    }
    try {
        writeJSON(STORAGE_KEY, { dirty, library });
    } catch {
        toast('O armazenamento do navegador encheu. Prefira capas por URL ou exporte seus dados.', { type: 'error' });
    }
    renderNotice();
}

/* =========================================================
   Renderização
   ========================================================= */
const SORTS = {
    title: (a, b) => collator.compare(a.title, b.title),
    author: (a, b) => collator.compare(a.author, b.author) || collator.compare(a.title, b.title),
    year: (a, b) => (b.year ?? -9999) - (a.year ?? -9999) || collator.compare(a.title, b.title),
    rating: (a, b) => b.rating - a.rating || collator.compare(a.title, b.title),
    added: (a, b) => b.addedAt - a.addedAt || collator.compare(a.title, b.title),
};

function coverSrc(b) {
    if (b.cover) return b.cover;
    if (b.isbn) return `https://covers.openlibrary.org/b/isbn/${b.isbn}-L.jpg?default=false`;
    return '';
}

/** Capa gerada (sempre presente) + imagem real por cima; se a imagem falhar, ela é removida. */
function coverHTML(b) {
    const src = coverSrc(b);
    return `
        <div class="gen-cover" style="--h:${hashHue(b.title + b.author)}">
            <span class="gen-cover__title">${esc(b.title)}</span>
            <span class="gen-cover__author">${esc(b.author)}</span>
        </div>
        ${src ? `<img class="cover-img" src="${esc(src)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}`;
}

const starsText = (n) => '★'.repeat(n) + '☆'.repeat(5 - n);

function cardHTML(b) {
    const st = STATUS[b.status];
    return `
        <button type="button" class="book" data-id="${esc(b.id)}" aria-label="${esc(`${b.title}, de ${b.author}. ${st.label}`)}">
            <span class="cover">
                ${coverHTML(b)}
                <span class="badge badge--${st.cls}">${st.label}</span>
            </span>
            <span class="book__meta">
                <span class="book__title">${esc(b.title)}</span>
                <span class="book__author">${esc(b.author)}</span>
                ${b.rating ? `<span class="stars" aria-label="${b.rating} de 5">${'★'.repeat(b.rating)}</span>` : ''}
            </span>
        </button>`;
}

function filteredBooks() {
    const q = fold(ui.search);
    return library.books.filter((b) =>
        (ui.status === 'all' || b.status === ui.status) &&
        (ui.category === 'all' || b.category === ui.category) &&
        (!q || fold(`${b.title} ${b.subtitle} ${b.author} ${b.isbn}`).includes(q)));
}

function renderStats() {
    const books = library.books;
    const count = (s) => books.filter((b) => b.status === s).length;
    const pagesRead = books.filter((b) => b.status === 'read').reduce((sum, b) => sum + (b.pages || 0), 0);
    const items = [
        ['Livros', books.length],
        ['Lidos', count('read')],
        ['Lendo', count('currently-reading')],
        ['Quero ler', count('to-read')],
        ['Páginas lidas', pagesRead.toLocaleString('pt-BR')],
    ];
    $('#stats').innerHTML = items.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
}

function renderChips() {
    const used = library.categories.filter((c) => library.books.some((b) => b.category === c.name));
    if (ui.category !== 'all' && !used.some((c) => c.name === ui.category)) ui.category = 'all';
    const chip = (value, label, n) => `
        <button type="button" class="chip" data-category="${esc(value)}" aria-pressed="${ui.category === value}">
            ${label} <span class="chip__count">${n}</span>
        </button>`;
    $('#category-chips').innerHTML =
        chip('all', 'Todas', library.books.length) +
        used.map((c) => chip(c.name, `${esc(c.icon)} ${esc(c.name)}`,
            library.books.filter((b) => b.category === c.name).length)).join('');

    $('#category-list').innerHTML = library.categories.map((c) => `<option value="${esc(c.name)}">`).join('');
}

function renderShelves() {
    const main = $('#shelves');

    if (!library.books.length) {
        main.innerHTML = `
            <div class="empty">
                <p class="empty__icon">📚</p>
                <h2>Sua estante está vazia</h2>
                <p>Adicione seu primeiro livro ou importe sua lista do Goodreads.</p>
                <button type="button" class="btn btn--primary" data-empty-add>＋ Adicionar livro</button>
            </div>`;
        return;
    }

    const list = filteredBooks();
    if (!list.length) {
        main.innerHTML = `
            <div class="empty">
                <p class="empty__icon">🔍</p>
                <h2>Nenhum livro encontrado</h2>
                <p>Tente outra busca ou limpe os filtros.</p>
                <button type="button" class="btn" data-clear-filters>Limpar filtros</button>
            </div>`;
        return;
    }

    const groups = new Map();
    for (const b of list) {
        if (!groups.has(b.category)) groups.set(b.category, []);
        groups.get(b.category).push(b);
    }
    const order = library.categories.map((c) => c.name).filter((n) => groups.has(n));

    main.innerHTML = order.map((cat) => {
        const books = groups.get(cat).sort(SORTS[ui.sort] || SORTS.title);
        const collapsed = ui.collapsed.includes(cat) && !ui.search;
        return `
            <section class="shelf${collapsed ? ' is-collapsed' : ''}" data-category="${esc(cat)}">
                <button type="button" class="shelf__head" aria-expanded="${!collapsed}">
                    <span class="shelf__icon" aria-hidden="true">${esc(categoryIcon(cat))}</span>
                    <h2>${esc(cat)}</h2>
                    <span class="shelf__count">${books.length} ${books.length === 1 ? 'livro' : 'livros'}</span>
                    <span class="shelf__chevron" aria-hidden="true"></span>
                </button>
                <div class="shelf__body">
                    <div class="shelf__inner">
                        <div class="grid">${books.map(cardHTML).join('')}</div>
                    </div>
                </div>
            </section>`;
    }).join('');
}

function renderNotice() {
    $('#notice').hidden = !dirty;
}

function renderControls() {
    $$('#status-filter button').forEach((btn) => btn.setAttribute('aria-pressed', btn.dataset.status === ui.status));
    $('#sort').value = ui.sort;
}

function render() {
    renderStats();
    renderChips();
    renderControls();
    renderShelves();
    renderNotice();
}

/* =========================================================
   Detalhes do livro
   ========================================================= */
const detailDialog = $('#detail-dialog');
let detailId = null;

function renderDetail() {
    const b = findBook(detailId);
    if (!b) { detailDialog.close(); return; }
    const facts = [
        ['Ano', b.year],
        ['Páginas', b.pages],
        ['ISBN', b.isbn],
    ].filter(([, v]) => v);

    detailDialog.innerHTML = `
        <button type="button" class="icon-btn modal__close" data-close aria-label="Fechar">✕</button>
        <div class="detail">
            <div class="detail__cover cover cover--large">${coverHTML(b)}</div>
            <div class="detail__info">
                <p class="eyebrow">${esc(categoryIcon(b.category))} ${esc(b.category)}</p>
                <h2>${esc(b.title)}</h2>
                ${b.subtitle ? `<p class="detail__subtitle">${esc(b.subtitle)}</p>` : ''}
                <p class="detail__author">${esc(b.author)}</p>

                ${facts.length ? `<dl class="facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : ''}

                <div class="detail__block">
                    <span class="label">Status</span>
                    <div class="segmented segmented--status" role="group" aria-label="Status">
                        ${Object.entries(STATUS).map(([key, s]) => `
                            <button type="button" data-set-status="${key}" class="is-${s.cls}" aria-pressed="${b.status === key}">${s.label}</button>
                        `).join('')}
                    </div>
                </div>

                <div class="detail__block">
                    <span class="label">Minha avaliação</span>
                    <div class="star-input" role="group" aria-label="Avaliação">
                        ${[1, 2, 3, 4, 5].map((n) => `
                            <button type="button" data-set-rating="${n}" class="${n <= b.rating ? 'is-on' : ''}" aria-label="${n} estrela${n > 1 ? 's' : ''}">★</button>
                        `).join('')}
                    </div>
                </div>

                <div class="detail__block">
                    <span class="label">Minhas notas</span>
                    <p class="review">${b.review ? esc(b.review) : '<span class="muted">Nenhuma anotação ainda.</span>'}</p>
                </div>

                <div class="detail__actions">
                    <button type="button" class="btn" data-edit>✎ Editar</button>
                </div>
            </div>
        </div>`;
}

function openDetail(id) {
    detailId = id;
    renderDetail();
    if (!detailDialog.open) detailDialog.showModal();
}

detailDialog.addEventListener('click', (e) => {
    const b = findBook(detailId);
    if (e.target === detailDialog || e.target.closest('[data-close]')) return detailDialog.close();
    if (!b) return;

    const statusBtn = e.target.closest('[data-set-status]');
    if (statusBtn) {
        b.status = statusBtn.dataset.setStatus;
        persist(); render(); renderDetail();
        toast(`“${b.title}” marcado como ${STATUS[b.status].label.toLowerCase()}.`);
        return;
    }
    const ratingBtn = e.target.closest('[data-set-rating]');
    if (ratingBtn) {
        const n = Number(ratingBtn.dataset.setRating);
        b.rating = b.rating === n ? 0 : n;
        persist(); render(); renderDetail();
        return;
    }
    if (e.target.closest('[data-edit]')) openForm(b.id);
});

/* =========================================================
   Formulário (adicionar / editar)
   ========================================================= */
const formDialog = $('#form-dialog');
const form = $('#book-form');
const F = {
    title: $('#f-title'), subtitle: $('#f-subtitle'), author: $('#f-author'),
    category: $('#f-category'), status: $('#f-status'), year: $('#f-year'),
    pages: $('#f-pages'), isbn: $('#f-isbn'), review: $('#f-review'), cover: $('#f-cover'),
};
let editingId = null;
let formCover = '';
let formRating = 0;

function renderRatingInput() {
    $('#f-rating').innerHTML = [1, 2, 3, 4, 5].map((n) => `
        <button type="button" data-rate="${n}" class="${n <= formRating ? 'is-on' : ''}" aria-label="${n} estrela${n > 1 ? 's' : ''}">★</button>
    `).join('');
}

$('#f-rating').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-rate]');
    if (!btn) return;
    const n = Number(btn.dataset.rate);
    formRating = formRating === n ? 0 : n;
    renderRatingInput();
});

function setCover(value, { fromInput = false } = {}) {
    formCover = value || '';
    const img = $('#cover-preview');
    const hint = $('#cover-hint');
    if (!fromInput) F.cover.value = formCover.startsWith('data:') ? '' : formCover;
    F.cover.placeholder = formCover.startsWith('data:') ? '✓ Imagem enviada do computador' : '…ou cole a URL da imagem';
    if (formCover) {
        img.hidden = false;
        img.src = formCover;
        hint.hidden = true;
    } else {
        img.hidden = true;
        img.removeAttribute('src');
        hint.hidden = false;
    }
}

$('#cover-preview').addEventListener('error', () => {
    if (!formCover) return;
    $('#cover-preview').hidden = true;
    $('#cover-hint').hidden = false;
    toast('Não foi possível carregar essa imagem. Confira o link.', { type: 'error' });
});

function openForm(id = null) {
    editingId = id;
    const b = id ? findBook(id) : null;
    form.reset();
    $$('.field.is-invalid', form).forEach((f) => f.classList.remove('is-invalid'));
    $('#form-title').textContent = b ? 'Editar livro' : 'Adicionar livro';
    $('#btn-delete').hidden = !b;
    $('#lookup-results').innerHTML = '';
    lookupItems = [];

    if (b) {
        F.title.value = b.title;
        F.subtitle.value = b.subtitle;
        F.author.value = b.author;
        F.category.value = b.category;
        F.status.value = b.status;
        F.year.value = b.year ?? '';
        F.pages.value = b.pages ?? '';
        F.isbn.value = b.isbn;
        F.review.value = b.review;
        $('#lookup-q').value = b.isbn || `${b.title} ${b.author}`;
    } else {
        F.category.value = ui.category !== 'all' ? ui.category : '';
        F.status.value = 'to-read';
    }
    formRating = b?.rating || 0;
    renderRatingInput();
    setCover(b?.cover || '');

    formDialog.showModal();
    (b ? F.title : $('#lookup-q')).focus();
}

function closeForm() {
    formDialog.close();
}

formDialog.addEventListener('click', (e) => {
    if (e.target === formDialog || e.target.closest('[data-close]')) closeForm();
});

form.addEventListener('submit', (e) => {
    e.preventDefault();
    const required = [F.title, F.author, F.category];
    let invalid = false;
    required.forEach((input) => {
        const bad = !input.value.trim();
        input.closest('.field').classList.toggle('is-invalid', bad);
        if (bad && !invalid) { input.focus(); invalid = true; }
    });
    if (invalid) {
        toast('Preencha título, autor e categoria.', { type: 'error' });
        return;
    }

    const data = {
        title: F.title.value,
        subtitle: F.subtitle.value,
        author: F.author.value,
        category: resolveCategoryName(F.category.value),
        status: F.status.value,
        year: F.year.value,
        pages: F.pages.value,
        isbn: F.isbn.value,
        review: F.review.value.trim(),
        rating: formRating,
        cover: formCover,
    };

    if (editingId) {
        const book = findBook(editingId);
        Object.assign(book, normalizeBook({ ...book, ...data }));
        toast('Alterações salvas.');
    } else {
        const book = normalizeBook({ ...data, addedAt: Date.now() });
        if (library.books.some((b) => bookKey(b) === bookKey(book))) {
            toast('Esse livro já está na sua estante.', { type: 'error' });
            return;
        }
        library.books.push(book);
        toast(`“${book.title}” adicionado à estante.`);
    }
    ensureCategory(data.category);
    persist();
    render();
    closeForm();
    if (detailDialog.open) renderDetail();
});

$('#btn-delete').addEventListener('click', () => {
    const b = findBook(editingId);
    if (!b || !confirm(`Excluir “${b.title}” da estante?`)) return;
    const index = library.books.indexOf(b);
    library.books.splice(index, 1);
    persist(); render();
    closeForm();
    if (detailDialog.open) detailDialog.close();
    toast(`“${b.title}” excluído.`, {
        action: { label: 'Desfazer', fn: () => { library.books.splice(index, 0, b); persist(); render(); } },
    });
});

/* ---------- Busca online (Google Books + Open Library) ---------- */
let lookupItems = [];
let lookupToken = 0;

async function searchGoogleBooks(q, isbn) {
    const query = isbn ? `isbn:${isbn}` : q;
    const url = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(query)}&maxResults=10&printType=books`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Google Books ${res.status}`);
    const json = await res.json();
    return (json.items || []).map(({ volumeInfo: v = {} }) => {
        const ids = v.industryIdentifiers || [];
        const isbn13 = ids.find((i) => i.type === 'ISBN_13')?.identifier;
        const isbn10 = ids.find((i) => i.type === 'ISBN_10')?.identifier;
        const thumb = v.imageLinks?.thumbnail || v.imageLinks?.smallThumbnail || '';
        return {
            title: v.title || '',
            subtitle: v.subtitle || '',
            author: (v.authors || []).join(', '),
            year: parseInt(v.publishedDate, 10) || null,
            pages: v.pageCount || null,
            isbn: isbn13 || isbn10 || '',
            cover: thumb.replace(/^http:/, 'https:').replace('&edge=curl', ''),
            source: 'Google Books',
        };
    });
}

async function searchOpenLibrary(q, isbn) {
    const params = new URLSearchParams({
        limit: '10',
        fields: 'title,subtitle,author_name,first_publish_year,number_of_pages_median,isbn,cover_i',
    });
    params.set(isbn ? 'isbn' : 'q', isbn || q);
    const res = await fetch(`https://openlibrary.org/search.json?${params}`);
    if (!res.ok) throw new Error(`Open Library ${res.status}`);
    const json = await res.json();
    return (json.docs || []).map((d) => ({
        title: d.title || '',
        subtitle: d.subtitle || '',
        author: (d.author_name || []).slice(0, 3).join(', '),
        year: d.first_publish_year || null,
        pages: d.number_of_pages_median || null,
        isbn: isbn || (d.isbn || []).find((x) => x.length === 13) || (d.isbn || [])[0] || '',
        cover: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-L.jpg` : '',
        source: 'Open Library',
    }));
}

async function searchOnline(q) {
    const digits = cleanIsbn(q);
    const isbn = /^[\d\s-]+[\dXx]?$/.test(q.trim()) && (digits.length === 10 || digits.length === 13) ? digits : '';
    const [g, o] = await Promise.allSettled([searchGoogleBooks(q, isbn), searchOpenLibrary(q, isbn)]);
    if (g.status === 'rejected' && o.status === 'rejected') throw new Error('offline');

    const a = g.status === 'fulfilled' ? g.value : [];
    const b = o.status === 'fulfilled' ? o.value : [];
    const merged = new Map();
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
        for (const item of [a[i], b[i]]) {
            if (!item || !item.title) continue;
            const key = bookKey(item);
            const prev = merged.get(key);
            if (!prev) merged.set(key, item);
            else {
                // completa campos vazios com o outro serviço
                for (const k of ['subtitle', 'year', 'pages', 'isbn', 'cover']) if (!prev[k] && item[k]) prev[k] = item[k];
            }
        }
    }
    return [...merged.values()].slice(0, 12);
}

async function runLookup() {
    const q = $('#lookup-q').value.trim();
    const box = $('#lookup-results');
    if (!q) { $('#lookup-q').focus(); return; }
    const token = ++lookupToken;
    box.innerHTML = '<p class="lookup__msg"><span class="spinner"></span> Buscando…</p>';
    try {
        const items = await searchOnline(q);
        if (token !== lookupToken) return;
        lookupItems = items;
        box.innerHTML = items.length
            ? items.map((it, i) => `
                <button type="button" class="result" data-index="${i}">
                    <span class="result__cover">${it.cover ? `<img src="${esc(it.cover)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '📕'}</span>
                    <span class="result__text">
                        <strong>${esc(it.title)}</strong>
                        <small>${esc([it.author, it.year].filter(Boolean).join(' · '))}</small>
                        <small class="muted">${esc(it.source)}</small>
                    </span>
                </button>`).join('')
            : '<p class="lookup__msg">Nada encontrado. Tente outro termo ou preencha manualmente abaixo.</p>';
    } catch {
        if (token !== lookupToken) return;
        box.innerHTML = '<p class="lookup__msg">Não consegui buscar agora (sem internet?). Preencha manualmente abaixo.</p>';
    }
}

$('#lookup-btn').addEventListener('click', runLookup);
$('#lookup-q').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); runLookup(); }
});

$('#lookup-results').addEventListener('click', (e) => {
    const btn = e.target.closest('.result');
    if (!btn) return;
    const it = lookupItems[Number(btn.dataset.index)];
    $$('.result', e.currentTarget).forEach((r) => r.classList.toggle('is-selected', r === btn));
    F.title.value = it.title;
    F.subtitle.value = it.subtitle;
    F.author.value = it.author;
    if (it.year) F.year.value = it.year;
    if (it.pages) F.pages.value = it.pages;
    if (it.isbn) F.isbn.value = it.isbn;
    if (it.cover) setCover(it.cover);
    $$('.field.is-invalid', form).forEach((f) => f.classList.remove('is-invalid'));
    toast('Dados preenchidos. Confira, escolha a categoria e salve.');
    (F.category.value ? F.title : F.category).focus();
});

/* ---------- Capa: upload, arrastar, colar, URL, ISBN ---------- */
function imageFileToDataURL(file, maxW = 400, maxH = 600) {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
            const scale = Math.min(1, maxW / img.width, maxH / img.height);
            const canvas = document.createElement('canvas');
            canvas.width = Math.round(img.width * scale);
            canvas.height = Math.round(img.height * scale);
            canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
            URL.revokeObjectURL(url);
            resolve(canvas.toDataURL('image/jpeg', 0.85));
        };
        img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('imagem inválida')); };
        img.src = url;
    });
}

async function useCoverFile(file) {
    if (!file || !file.type.startsWith('image/')) {
        toast('Escolha um arquivo de imagem (JPG, PNG, WEBP…).', { type: 'error' });
        return;
    }
    try {
        setCover(await imageFileToDataURL(file));
        toast('Capa carregada.');
    } catch {
        toast('Não consegui ler essa imagem.', { type: 'error' });
    }
}

const drop = $('#cover-drop');
drop.addEventListener('click', () => $('#cover-file').click());
drop.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#cover-file').click(); }
});
$('#cover-file').addEventListener('change', (e) => {
    useCoverFile(e.target.files[0]);
    e.target.value = '';
});
['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => {
    e.preventDefault();
    drop.classList.add('is-dragging');
}));
['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, () => drop.classList.remove('is-dragging')));
drop.addEventListener('drop', (e) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file) return useCoverFile(file);
    const url = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain');
    if (/^https?:\/\//.test(url)) setCover(url.trim());
});

formDialog.addEventListener('paste', (e) => {
    const item = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith('image/'));
    if (item) {
        e.preventDefault();
        useCoverFile(item.getAsFile());
    }
});

F.cover.addEventListener('input', () => setCover(F.cover.value.trim(), { fromInput: true }));

$('#cover-clear').addEventListener('click', () => setCover(''));

function probeImage(url) {
    return new Promise((resolve) => {
        const img = new Image();
        img.onload = () => resolve(img.naturalWidth > 1);
        img.onerror = () => resolve(false);
        img.referrerPolicy = 'no-referrer';
        img.src = url;
    });
}

$('#cover-isbn').addEventListener('click', async () => {
    const isbn = cleanIsbn(F.isbn.value);
    if (!isbn) {
        toast('Preencha o ISBN primeiro.', { type: 'error' });
        F.isbn.focus();
        return;
    }
    toast('Procurando capa…');
    const ol = `https://covers.openlibrary.org/b/isbn/${isbn}-L.jpg?default=false`;
    if (await probeImage(ol)) return setCover(ol);
    try {
        const [first] = await searchGoogleBooks('', isbn);
        if (first?.cover) return setCover(first.cover);
    } catch { /* segue */ }
    toast('Nenhuma capa encontrada para esse ISBN.', { type: 'error' });
});

/* =========================================================
   Importar / exportar
   ========================================================= */
function download(filename, content, type) {
    const blob = new Blob([content], { type });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function exportData() {
    if (!library.updatedAt) library.updatedAt = Date.now();
    const content =
        '// Dados publicados da biblioteca.\n' +
        `// Gerado pelo site em ${new Date().toLocaleString('pt-BR')}.\n` +
        '// Para publicar: substitua este arquivo no repositório e faça commit.\n' +
        `window.LIBRARY_DATA = ${JSON.stringify(library, null, 2)};\n`;
    download('data.js', content, 'text/javascript');
    dirty = false;
    persist(false);
    toast('data.js baixado. Substitua o arquivo no repositório para publicar.');
}

function parseLibraryFile(text) {
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start < 0 || end < start) throw new Error('formato');
    const raw = JSON.parse(text.slice(start, end + 1));
    const lib = normalizeLibrary(raw);
    if (!lib.books.length) throw new Error('vazio');
    return lib;
}

$('#file-import').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
        const lib = parseLibraryFile(await file.text());
        if (!confirm(`Substituir sua estante atual pelos ${lib.books.length} livros do arquivo?`)) return;
        library = lib;
        persist();
        render();
        toast(`${lib.books.length} livros importados.`);
    } catch {
        toast('Arquivo inválido. Use um data.js ou .json exportado por este site.', { type: 'error' });
    }
});

function parseCSV(text) {
    text = text.replace(/^﻿/, '');
    const rows = [];
    let row = [];
    let field = '';
    let quoted = false;
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (quoted) {
            if (c === '"') {
                if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false;
            } else field += c;
        } else if (c === '"') quoted = true;
        else if (c === ',') { row.push(field); field = ''; }
        else if (c === '\n' || c === '\r') {
            if (c === '\r' && text[i + 1] === '\n') i++;
            row.push(field); rows.push(row); row = []; field = '';
        } else field += c;
    }
    if (field || row.length) { row.push(field); rows.push(row); }
    const [header, ...body] = rows.filter((r) => r.some((x) => x.trim()));
    return body.map((r) => Object.fromEntries(header.map((h, i) => [h.trim(), r[i] ?? ''])));
}

$('#file-goodreads').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
        const rows = parseCSV(await file.text());
        if (!rows.length || !('Title' in rows[0])) throw new Error('formato');
        const existing = new Set(library.books.map(bookKey));
        const shelvesToIgnore = new Set(['to-read', 'read', 'currently-reading']);
        let added = 0;
        for (const row of rows) {
            const shelf = String(row.Bookshelves || '').split(',').map((s) => s.trim()).find((s) => s && !shelvesToIgnore.has(s));
            const category = shelf ? resolveCategoryName(shelf.replace(/-/g, ' ').replace(/^\w/, (c) => c.toUpperCase())) : 'Importados do Goodreads';
            const book = fromGoodreads(row, category);
            if (!book.title || existing.has(bookKey(book))) continue;
            existing.add(bookKey(book));
            library.books.push(book);
            ensureCategory(book.category);
            added++;
        }
        persist();
        render();
        toast(added
            ? `${added} livro(s) importado(s). Os repetidos foram ignorados.`
            : 'Todos os livros do CSV já estavam na estante.');
    } catch {
        toast('Não reconheci esse CSV. Exporte em goodreads.com → My Books → Import and export.', { type: 'error' });
    }
});

/* =========================================================
   Toasts
   ========================================================= */
function toast(message, { type = 'info', action = null, duration = 4200 } = {}) {
    const el = document.createElement('div');
    el.className = `toast toast--${type}`;
    el.setAttribute('role', type === 'error' ? 'alert' : 'status');
    el.innerHTML = `<span>${esc(message)}</span>`;
    if (action) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = action.label;
        btn.onclick = () => { action.fn(); el.remove(); };
        el.append(btn);
    }
    // toasts aparecem acima de modais abertos
    const host = document.querySelector('dialog[open]') || document.body;
    let box = host.querySelector(':scope > .toasts');
    if (!box) {
        box = document.createElement('div');
        box.className = 'toasts';
        host.append(box);
    }
    box.append(el);
    setTimeout(() => {
        el.classList.add('is-leaving');
        setTimeout(() => el.remove(), 300);
    }, action ? duration + 3000 : duration);
}

/* =========================================================
   Eventos gerais
   ========================================================= */
// Imagens de capa que falharem são removidas, mostrando a capa gerada por baixo
document.addEventListener('error', (e) => {
    if (e.target instanceof HTMLImageElement && e.target.classList.contains('cover-img')) e.target.remove();
}, true);

$('#btn-add').addEventListener('click', () => openForm());

$('#search').addEventListener('input', (e) => {
    ui.search = e.target.value;
    renderShelves();
});

$('#status-filter').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-status]');
    if (!btn) return;
    ui.status = btn.dataset.status;
    saveUI();
    renderControls();
    renderShelves();
});

$('#sort').addEventListener('change', (e) => {
    ui.sort = e.target.value;
    saveUI();
    renderShelves();
});

$('#category-chips').addEventListener('click', (e) => {
    const chip = e.target.closest('[data-category]');
    if (!chip) return;
    ui.category = chip.dataset.category;
    renderChips();
    renderShelves();
});

$('#shelves').addEventListener('click', (e) => {
    const book = e.target.closest('.book');
    if (book) return openDetail(book.dataset.id);

    const head = e.target.closest('.shelf__head');
    if (head) {
        const shelf = head.closest('.shelf');
        const cat = shelf.dataset.category;
        const collapsed = shelf.classList.toggle('is-collapsed');
        head.setAttribute('aria-expanded', !collapsed);
        ui.collapsed = collapsed ? [...new Set([...ui.collapsed, cat])] : ui.collapsed.filter((c) => c !== cat);
        saveUI();
        return;
    }
    if (e.target.closest('[data-empty-add]')) return openForm();
    if (e.target.closest('[data-clear-filters]')) {
        Object.assign(ui, { search: '', status: 'all', category: 'all' });
        $('#search').value = '';
        saveUI();
        render();
    }
});

// Menu "⋯" e botões de ação
document.addEventListener('click', (e) => {
    const menu = $('#menu');
    if (menu.open && !menu.contains(e.target)) menu.open = false;

    const actionBtn = e.target.closest('[data-action]');
    if (!actionBtn) return;
    menu.open = false;
    switch (actionBtn.dataset.action) {
        case 'export': exportData(); break;
        case 'import': $('#file-import').click(); break;
        case 'goodreads': $('#file-goodreads').click(); break;
        case 'reset':
            if (confirm('Descartar as alterações deste navegador e voltar aos dados do data.js publicado?')) {
                library = normalizeLibrary(window.LIBRARY_DATA);
                dirty = false;
                persist(false);
                render();
                toast('Dados publicados restaurados.');
            }
            break;
    }
});

// Atalho: "/" foca a busca
document.addEventListener('keydown', (e) => {
    if (e.key === '/' && !e.target.closest('input, textarea, select') && !document.querySelector('dialog[open]')) {
        e.preventDefault();
        $('#search').focus();
    }
});

/* =========================================================
   Início
   ========================================================= */
loadLibrary();
render();
