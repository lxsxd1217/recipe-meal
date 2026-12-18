const API = 'https://www.themealdb.com/api/json/v1/1/';
const $ = (s) => document.querySelector(s);
const cache = new Map();
const api = async (p) => (await (await fetch(API + p)).json()).meals || [];

// help build HTML element
function h(tag, attrs = {}, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs))
        k in e ? (e[k] = v) : e.setAttribute(k, v);
    e.append(...kids.flat().filter((k) => k != null));
    return e;
}

// recipe data
function normalize(m) {
    const ing = [];
    for (let i = 1; i <= 20; i++) {
        const n = (m['strIngredient' + i] || '').trim();
        if (n) ing.push({ n, m: (m['strMeasure' + i] || '').trim() });
    }
    return {
        id: m.idMeal,
        name: m.strMeal,
        thumb: m.strMealThumb,
        category: m.strCategory,
        area: m.strArea,
        steps: (m.strInstructions || '')
            .split(/\r?\n+/)
            .map((s) => s.trim())
            .filter((s) => s && !/^step \d+$/i.test(s)),
        ing,
        youtube: m.strYoutube,
        source: m.strSource,
    };
}
async function detail(m) {
    if (cache.has(m.idMeal)) return cache.get(m.idMeal);
    const full = m.strCategory ? m : (await api('lookup.php?i=' + m.idMeal))[0];
    const r = full && normalize(full);
    cache.set(m.idMeal, r);
    return r;
}

// dietary restriction
const W = {
    meat: /chicken|beef|pork|lamb|mutton|bacon|\bham\b|sausage|turkey|duck|veal|gammon|prosciutto|chorizo|goat|steak|mince|salami|pancetta/i,
    fish: /salmon|tuna|\bcod\b|prawn|shrimp|fish|anchov|mackerel|squid|crab|mussel|clam|haddock|oyster|sardine|herring|scallop|lobster/i,
    dairy: /milk|cheese|butter|cream|yogh?urt|ghee|parmesan|mozzarella|feta|cheddar/i,
    animal: /\begg|honey|gelatin/i,
    gluten: /flour|bread|pasta|noodle|spaghetti|couscous|soy sauce|biscuit|pastry|tortilla|bulgur|macaroni|lasagne|pita|panko|barley|beer/i,
    nuts: /almond|peanut|walnut|cashew|pecan|hazelnut|pistachio|\bnuts?\b/i,
};
function diets(r) {
    const has = (re) => r.ing.some((i) => re.test(i.n));
    const veg = !has(W.meat) && !has(W.fish);
    const out = [];
    if (veg) out.push('vegetarian');
    if (veg && !has(W.dairy) && !has(W.animal)) out.push('vegan');
    if (!has(W.gluten)) out.push('glutenfree');
    if (!has(W.dairy)) out.push('dairyfree');
    if (!has(W.nuts)) out.push('nutfree');
    return out;
}

// saved recipes
const CFG = window.SUPABASE_CONFIG || {};
const remote = !!(CFG.url && CFG.key);
const cid = localStorage.cid || (localStorage.cid = crypto.randomUUID());
const rest = (path, opt = {}) =>
    fetch(`${CFG.url}/rest/v1/${path}`, {
        ...opt,
        headers: {
            apikey: CFG.key,
            ...(CFG.key.startsWith('sb_')
                ? {}
                : { Authorization: 'Bearer ' + CFG.key }),
            'Content-Type': 'application/json',
            ...opt.headers,
        },
    });
const local = () => JSON.parse(localStorage.saved || '[]');
const store = {
    async list() {
        if (!remote) return local();
        const res = await rest(
            `saved_recipes?select=recipes(recipe)&client_id=eq.${cid}&order=saved_time.desc`,
        );
        return (await res.json()).map((row) => row.recipes.recipe);
    },
    async add(r) {
        if (!remote)
            return (localStorage.saved = JSON.stringify([
                r,
                ...local().filter((x) => x.id !== r.id),
            ]));
        const ignore = { Prefer: 'resolution=ignore-duplicates' };
        await rest('recipes?on_conflict=meal_id', {
            method: 'POST',
            headers: ignore, // add the dish once
            body: JSON.stringify({
                meal_id: +r.id,
                meal_name: r.name,
                thumbnail: r.thumb,
                category: r.category,
                cuisine: r.area,
                recipe: r,
            }),
        });
        await rest('saved_recipes?on_conflict=client_id,meal_id', {
            method: 'POST',
            headers: ignore, // then link it to this browser
            body: JSON.stringify({ client_id: cid, meal_id: +r.id }),
        });
    },
    async remove(id) {
        if (!remote)
            return (localStorage.saved = JSON.stringify(
                local().filter((x) => x.id !== id),
            ));
        await rest(`saved_recipes?client_id=eq.${cid}&meal_id=eq.${id}`, {
            method: 'DELETE',
        });
    },
};
let saved = [];
async function refreshSaved() {
    try {
        saved = await store.list();
    } catch {
        saved = local();
    }
    $('#savedCount').textContent = saved.length;
    $('#savedEmpty').hidden = saved.length > 0;
    $('#savedList').replaceChildren(
        ...saved.map((r) =>
            h(
                'li',
                {},
                h(
                    'button',
                    { className: 'open', onclick: () => openModal(r) },
                    h('img', { src: r.thumb, alt: '' }),
                    h(
                        'span',
                        {},
                        r.name,
                        r.category ? h('small', { className: 'tag' }, r.category) : null,
                    ),
                ),
                h(
                    'button',
                    {
                        className: 'rm',
                        ariaLabel: 'Remove ' + r.name,
                        onclick: async () => {
                            await store.remove(r.id);
                            refreshSaved();
                        },
                    },
                    '×',
                ),
            ),
        ),
    );
}

// search
const filterIds = async (key, val) =>
    api(`filter.php?${key}=${encodeURIComponent(val)}`);
async function baseResults() {
    const q = $('#q').value.trim(),
        mode = $('#mode').value,
        cat = $('#cat').value,
        area = $('#area').value;
    if (q && mode === 'name') return api('search.php?s=' + encodeURIComponent(q));
    if (q && mode === 'cuisine') return filterIds('a', q);
    if (q) {
        // ingredient(s): intersect results for each comma-separated term
        const lists = await Promise.all(
            q
                .split(',')
                .map((t) => t.trim().replace(/\s+/g, '_'))
                .filter(Boolean)
                .map((t) => filterIds('i', t)),
        );
        return lists.reduce((a, b) =>
            a.filter((m) => b.some((x) => x.idMeal === m.idMeal)),
        );
    }
    if (area) return filterIds('a', area);
    if (cat) return filterIds('c', cat);
    return api(
        'search.php?f=' + 'abcdefghijklmnoprst'[Math.floor(Math.random() * 19)],
    ); // featured picks
}
async function search() {
    const status = $('#status'),
        grid = $('#grid');
    const cat = $('#cat').value,
        area = $('#area').value;
    const need = [...document.querySelectorAll('#filters input:checked')].map(
        (i) => i.value,
    );
    status.textContent = 'Searching…';
    grid.replaceChildren();
    try {
        const base = await baseResults();
        let list = (await Promise.all(base.slice(0, 36).map(detail))).filter(
            Boolean,
        );
        list = list.filter(
            (r) =>
                (!cat || r.category === cat) &&
                (!area || r.area === area) &&
                need.every((n) => diets(r).includes(n)),
        );
        status.textContent = list.length
            ? `${list.length} recipe${list.length > 1 ? 's' : ''} found`
            : 'No matches. Try a different ingredient, or clear some filters.';
        grid.replaceChildren(...list.map(card));
    } catch {
        status.textContent =
            'Couldn’t reach TheMealDB. Check your connection and search again.';
    }
}
// only real values become tags, so a recipe with one tag shows one tag (no empty pill).
const tag = (v) =>
    v && v !== 'Unknown' ? h('span', { className: 'tag' }, v) : null;
const tags = (r) => [tag(r.category), tag(r.area)].filter(Boolean);
const card = (r) => {
    const t = tags(r);
    return h(
        'button',
        { className: 'card', onclick: () => openModal(r) },
        h('img', { src: r.thumb + '/medium', alt: '', loading: 'lazy' }),
        h(
            'div',
            { className: 'cap' },
            h('h3', {}, r.name),
            t.length ? h('div', { className: 'tags' }, ...t) : null,
        ),
    );
};

// modal
// section title is a short line that ends with ":" and is written in Title Case, like "Cook the Meat:".
// ordinary instruction that ends with a colon, like "Soak for twenty-four hours:", stays a normal numbered step.
// titles are shown as sub-headings and the numbering carries on after them (1, 2, then 3, 4 ...).
const SMALL = new Set([
    'a',
    'an',
    'the',
    'and',
    'or',
    'of',
    'for',
    'to',
    'in',
    'on',
    'at',
    'with',
    'from',
    'by',
    'into',
]);
const isTitle = (s) =>
    s.length <= 50 &&
    s.endsWith(':') &&
    s
        .slice(0, -1)
        .split(/\s+/)
        .every((w) => SMALL.has(w.toLowerCase()) || /^[A-Z0-9]/.test(w));
// some recipes contain lines that are only a number ("1", "2.", "3)") or a single bare word such as "Prepare".
// heading leftovers from the source site, so they are dropped instead of becoming steps.
// a short Title Case line with no ending punctuation is a heading or the recipe name, not a step
const isHeading = (s) =>
    s.length <= 60 &&
    !/[.!?:;,]$/.test(s) &&
    s.split(/\s+/).length >= 2 &&
    s
        .split(/\s+/)
        .every((w) => SMALL.has(w.toLowerCase()) || /^[("'&]?[A-Z0-9&]/.test(w));
// a short line with no ending punctuation and no action word is just a noun ("Dutch oven"), not a step
const ACTIONS = new Set([
    'add',
    'bake',
    'beat',
    'blend',
    'boil',
    'bring',
    'chill',
    'chop',
    'combine',
    'cook',
    'cool',
    'cover',
    'cut',
    'drain',
    'enjoy',
    'fold',
    'fry',
    'grill',
    'heat',
    'knead',
    'mash',
    'mix',
    'pour',
    'preheat',
    'reduce',
    'rest',
    'roast',
    'season',
    'serve',
    'simmer',
    'slice',
    'stir',
    'taste',
    'toss',
    'whisk',
]);
const isNoun = (s) =>
    s.split(/\s+/).length <= 3 &&
    !/[.!?:;]$/.test(s) &&
    !ACTIONS.has(s.split(/\s+/)[0].toLowerCase());
// all-capitals line is a section label, not a step
const isLabel = (s) =>
    (/^step\s*\d+\s*[-\u2013\u2014:.)]/i.test(s) && s.length <= 70) ||
    (/\p{L}/u.test(s) && s === s.toUpperCase() && s.length <= 70);
const isJustNumber = (s) => /^(step\s*)?\d+[.):]?$/i.test(s);
const isLoneWord = (s) => /^[A-Za-z][A-Za-z'-]*$/.test(s);
function stepList(steps) {
    // remove a number the source text already put in front of a step ("1. ", "2) ", "Step 3: "), because the list adds its own;
    // quantities such as "1.5 cups" or "1 salted cod" are left alone
    const list = steps
        .map((s) => {
            let t = s
                    .replace(/[\u00a0\u2007\u202f]/g, ' ')
                    .replace(
                      /[\p{C}\p{Zl}\p{Zp}\u200b-\u200f\u2060\ufeff\ufffc\ufffd\u25a0-\u25ff]/gu,
                      '',
                    )
                    .trim(),
                prev;
            do {
                prev = t;
                t = t
                    .replace(/^(?:step\s*)?\d+\s*[.):]\s*(?=\D)/i, '')
                    .replace(/^\d+\s+(?=[A-Z])/, '')
                    .trim();
            } while (t !== prev);
            return t;
        })
        .filter(
            (s) =>
                /[\p{L}\p{N}]/u.test(s) &&
                !isJustNumber(s) &&
                !isLoneWord(s) &&
                !isHeading(s) &&
                !isLabel(s) &&
                !isNoun(s),
        );
    const out = [];
    let ol = null,
        n = 0;
    for (let i = 0; i < list.length; i++) {
        let s = list[i];
        if (isTitle(s)) {
            out.push(h('h4', { className: 'popup-step-title' }, s));
            ol = null;
            continue;
        }
        // an ordinary step that ends with ":" introduces the next line, so the two are joined into one step
        if (s.endsWith(':') && i + 1 < list.length && !isTitle(list[i + 1]))
            s += ' ' + list[++i];
        if (!ol) {
            ol = h('ol', { start: n + 1 });
            out.push(ol);
        }
        ol.append(h('li', {}, s));
        n++;
    }
    return out;
}
function openModal(r) {
    const m = $('#popup'),
        isSaved = saved.some((s) => s.id === r.id);
    const btn = h(
        'button',
        { className: 'save' },
        isSaved ? 'Remove from saved' : 'Save',
    );
    btn.onclick = async () => {
        btn.disabled = true;
        await (isSaved ? store.remove(r.id) : store.add(r));
        await refreshSaved();
        openModal(r);
    };
    const link = (href, text) =>
        href
            ? h('p', {}, h('a', { href, target: '_blank', rel: 'noopener' }, text))
            : null;
    m.replaceChildren(
        h(
            'div',
            { className: 'popup-body' },
            h(
                'button',
                { className: 'x', ariaLabel: 'Close', onclick: () => m.close() },
                '×',
            ),
            h(
                'div',
                { className: 'popup-head' },
                h(
                    'div',
                    {},
                    h('h2', { id: 'popupTitle' }, r.name),
                    h('div', { className: 'tags', style: 'margin:0' }, ...tags(r)),
                ),
                h('img', { src: r.thumb + '/medium', alt: '' }),
            ),
            h(
                'div',
                { className: 'popup-scroll' },
                h('h3', {}, 'Instructions:'),
                ...stepList(r.steps),
                h('h3', {}, 'Ingredients:'),
                h('ul', {}, ...r.ing.map((i) => h('li', {}, `${i.m} ${i.n}`.trim()))),
                link(r.youtube, 'Watch video'),
                link(r.source, 'Original source'),
            ),
            btn,
        ),
    );
    if (!m.open) m.showModal();
}
$('#popup').addEventListener('click', (e) => {
    if (e.target.id === 'popup') e.target.close();
});
