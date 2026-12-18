const API = 'https://www.themealdb.com/api/json/v1/1/';
const cache = new Map();
const api = async (path) =>
    (await (await fetch(API + path)).json()).meals || [];

// help build HTML element
function buildElement(tagName, attributes = {}, ...children) {
    const element = document.createElement(tagName);
    for (const [name, value] of Object.entries(attributes))
        name in element
            ? (element[name] = value)
            : element.setAttribute(name, value);
    element.append(...children.flat().filter((child) => child != null));
    return element;
}

// recipe data
function formatMeal(meal) {
    const ingredients = [];
    for (let i = 1; i <= 20; i++) {
        const name = (meal['strIngredient' + i] || '').trim();
        if (name)
            ingredients.push({
                name,
                measure: (meal['strMeasure' + i] || '').trim(),
            });
    }
    return {
        id: meal.idMeal,
        name: meal.strMeal,
        thumb: meal.strMealThumb,
        category: meal.strCategory,
        area: meal.strArea,
        steps: (meal.strInstructions || '')
            .split(/\r?\n+/)
            .map((line) => line.trim())
            .filter((line) => line && !/^step \d+$/i.test(line)),
        ingredients,
        youtube: meal.strYoutube,
        source: meal.strSource,
    };
}
async function loadMealDetails(meal) {
    if (cache.has(meal.idMeal)) return cache.get(meal.idMeal);
    const fullMeal = meal.strCategory
        ? meal
        : (await api('lookup.php?i=' + meal.idMeal))[0];
    const recipe = fullMeal && formatMeal(fullMeal);
    cache.set(meal.idMeal, recipe);
    return recipe;
}

// dietary restriction
const DIET_WORDS = {
    meat: /chicken|beef|pork|lamb|mutton|bacon|\bham\b|sausage|turkey|duck|veal|gammon|prosciutto|chorizo|goat|steak|mince|salami|pancetta/i,
    fish: /salmon|tuna|\bcod\b|prawn|shrimp|fish|anchov|mackerel|squid|crab|mussel|clam|haddock|oyster|sardine|herring|scallop|lobster/i,
    dairy: /milk|cheese|butter|cream|yogh?urt|ghee|parmesan|mozzarella|feta|cheddar/i,
    animal: /\begg|honey|gelatin/i,
    gluten: /flour|bread|pasta|noodle|spaghetti|couscous|soy sauce|biscuit|pastry|tortilla|bulgur|macaroni|lasagne|pita|panko|barley|beer/i,
    nuts: /almond|peanut|walnut|cashew|pecan|hazelnut|pistachio|\bnuts?\b/i,
};
function getDiets(recipe) {
    const hasWord = (pattern) =>
        recipe.ingredients.some((item) => pattern.test(item.name));
    const vegetarian = !hasWord(DIET_WORDS.meat) && !hasWord(DIET_WORDS.fish);
    const diets = [];
    if (vegetarian) diets.push('vegetarian');
    if (vegetarian && !hasWord(DIET_WORDS.dairy) && !hasWord(DIET_WORDS.animal))
        diets.push('vegan');
    if (!hasWord(DIET_WORDS.gluten)) diets.push('glutenfree');
    if (!hasWord(DIET_WORDS.dairy)) diets.push('dairyfree');
    if (!hasWord(DIET_WORDS.nuts)) diets.push('nutfree');
    return diets;
}

// saved recipes
const config = window.SUPABASE_CONFIG || {};
const useDatabase = !!(config.url && config.key);
const clientId = localStorage.cid || (localStorage.cid = crypto.randomUUID());
const databaseRequest = (path, options = {}) =>
    fetch(`${config.url}/rest/v1/${path}`, {
        ...options,
        headers: {
            apikey: config.key,
            ...(config.key.startsWith('sb_')
                ? {}
                : { Authorization: 'Bearer ' + config.key }),
            'Content-Type': 'application/json',
            ...options.headers,
        },
    });
const getLocalSaved = () => JSON.parse(localStorage.saved || '[]');
const savedStore = {
    async list() {
        if (!useDatabase) return getLocalSaved();
        const response = await databaseRequest(
            `saved_recipes?select=recipes(recipe)&client_id=eq.${clientId}&order=saved_time.desc`,
        );
        return (await response.json()).map((row) => row.recipes.recipe);
    },
    async add(recipe) {
        if (!useDatabase)
            return (localStorage.saved = JSON.stringify([
                recipe,
                ...getLocalSaved().filter((item) => item.id !== recipe.id),
            ]));
        const ignoreDuplicates = { Prefer: 'resolution=ignore-duplicates' };
        await databaseRequest('recipes?on_conflict=meal_id', {
            method: 'POST',
            headers: ignoreDuplicates, // add the dish once
            body: JSON.stringify({
                meal_id: +recipe.id,
                meal_name: recipe.name,
                thumbnail: recipe.thumb,
                category: recipe.category,
                cuisine: recipe.area,
                recipe,
            }),
        });
        await databaseRequest('saved_recipes?on_conflict=client_id,meal_id', {
            method: 'POST',
            headers: ignoreDuplicates, // then link it to this browser
            body: JSON.stringify({ client_id: clientId, meal_id: +recipe.id }),
        });
    },
    async remove(id) {
        if (!useDatabase)
            return (localStorage.saved = JSON.stringify(
                getLocalSaved().filter((item) => item.id !== id),
            ));
        await databaseRequest(
            `saved_recipes?client_id=eq.${clientId}&meal_id=eq.${id}`,
            { method: 'DELETE' },
        );
    },
};
let savedRecipes = [];
async function loadSavedRecipes() {
    try {
        savedRecipes = await savedStore.list();
    } catch {
        savedRecipes = getLocalSaved();
    }
    document.getElementById('savedCount').textContent = savedRecipes.length;
    document.getElementById('savedEmpty').hidden = savedRecipes.length > 0;
    document.getElementById('savedList').replaceChildren(
        ...savedRecipes.map((recipe) =>
            buildElement(
                'li',
                {},
                buildElement(
                    'button',
                    { className: 'open', onclick: () => openPopup(recipe) },
                    buildElement('img', { src: recipe.thumb, alt: '' }),
                    buildElement(
                        'span',
                        {},
                        recipe.name,
                        recipe.category
                            ? buildElement(
                                  'small',
                                  { className: 'tag' },
                                  recipe.category,
                              )
                            : null,
                    ),
                ),
                buildElement(
                    'button',
                    {
                        className: 'rm',
                        ariaLabel: 'Remove ' + recipe.name,
                        onclick: async () => {
                            await savedStore.remove(recipe.id);
                            loadSavedRecipes();
                        },
                    },
                    '×',
                ),
            ),
        ),
    );
}

// search
const filterMeals = async (filterType, value) =>
    api(`filter.php?${filterType}=${encodeURIComponent(value)}`);
async function getBaseResults() {
    const query = document.getElementById('q').value.trim(),
        mode = document.getElementById('mode').value,
        category = document.getElementById('cat').value,
        area = document.getElementById('area').value;
    if (query && mode === 'name')
        return api('search.php?s=' + encodeURIComponent(query));
    if (query && mode === 'cuisine') return filterMeals('a', query);
    if (query) {
        // ingredient(s): intersect results for each comma-separated term
        const resultLists = await Promise.all(
            query
                .split(',')
                .map((term) => term.trim().replace(/\s+/g, '_'))
                .filter(Boolean)
                .map((term) => filterMeals('i', term)),
        );
        return resultLists.reduce((first, second) =>
            first.filter((meal) =>
                second.some((other) => other.idMeal === meal.idMeal),
            ),
        );
    }
    if (area) return filterMeals('a', area);
    if (category) return filterMeals('c', category);
    return api(
        'search.php?f=' + 'abcdefghijklmnoprst'[Math.floor(Math.random() * 19)],
    ); // featured picks
}
async function searchRecipes() {
    const status = document.getElementById('status'),
        grid = document.getElementById('grid');
    const category = document.getElementById('cat').value,
        area = document.getElementById('area').value;
    const requiredDiets = [
        ...document.querySelectorAll('#filters input:checked'),
    ].map((input) => input.value);
    status.textContent = 'Searching…';
    grid.replaceChildren();
    try {
        const baseResults = await getBaseResults();
        let recipes = (
            await Promise.all(baseResults.slice(0, 36).map(loadMealDetails))
        ).filter(Boolean);
        recipes = recipes.filter(
            (recipe) =>
                (!category || recipe.category === category) &&
                (!area || recipe.area === area) &&
                requiredDiets.every((diet) => getDiets(recipe).includes(diet)),
        );
        status.textContent = recipes.length
            ? `${recipes.length} recipe${recipes.length > 1 ? 's' : ''} found`
            : 'No matches. Try a different ingredient, or clear some filters.';
        grid.replaceChildren(...recipes.map(makeCard));
    } catch {
        status.textContent =
            'Couldn’t reach TheMealDB. Check your connection and search again.';
    }
}
// only real values become tags, so a recipe with one tag shows one tag (no empty pill).
const makeTag = (text) =>
    text && text !== 'Unknown'
        ? buildElement('span', { className: 'tag' }, text)
        : null;
const makeTags = (recipe) =>
    [makeTag(recipe.category), makeTag(recipe.area)].filter(Boolean);
const makeCard = (recipe) => {
    const tags = makeTags(recipe);
    return buildElement(
        'button',
        { className: 'card', onclick: () => openPopup(recipe) },
        buildElement('img', {
            src: recipe.thumb + '/medium',
            alt: '',
            loading: 'lazy',
        }),
        buildElement(
            'div',
            { className: 'cap' },
            buildElement('h3', {}, recipe.name),
            tags.length
                ? buildElement('div', { className: 'tags' }, ...tags)
                : null,
        ),
    );
};

// pop-up window
// section title is a short line that ends with ":" and is written in Title Case, like "Cook the Meat:".
// ordinary instruction that ends with a colon, like "Soak for twenty-four hours:", stays a normal numbered step.
// titles are shown as sub-headings and the numbering carries on after them (1, 2, then 3, 4 ...).
const SMALL_WORDS = new Set([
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
const isSectionTitle = (line) =>
    line.length <= 50 &&
    line.endsWith(':') &&
    line
        .slice(0, -1)
        .split(/\s+/)
        .every(
            (word) =>
                SMALL_WORDS.has(word.toLowerCase()) || /^[A-Z0-9]/.test(word),
        );
// some recipes contain lines that are only a number ("1", "2.", "3)") or a single bare word such as "Prepare".
// heading leftovers from the source site, so they are dropped instead of becoming steps.
// a short Title Case line with no ending punctuation is a heading or the recipe name, not a step
const isHeading = (line) =>
    line.length <= 60 &&
    !/[.!?:;,]$/.test(line) &&
    line.split(/\s+/).length >= 2 &&
    line
        .split(/\s+/)
        .every(
            (word) =>
                SMALL_WORDS.has(word.toLowerCase()) ||
                /^[("'&]?[A-Z0-9&]/.test(word),
        );
// a short line with no ending punctuation and no action word is just a noun ("Dutch oven"), not a step
const ACTION_WORDS = new Set([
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
const isNounOnly = (line) =>
    line.split(/\s+/).length <= 3 &&
    !/[.!?:;]$/.test(line) &&
    !ACTION_WORDS.has(line.split(/\s+/)[0].toLowerCase());
// "STEP 1 - MAKING THE SOUP" or an all-capitals line is a section label, not a step
const isLabel = (line) =>
    (/^step\s*\d+\s*[-\u2013\u2014:.)]/i.test(line) && line.length <= 70) ||
    (/\p{L}/u.test(line) && line === line.toUpperCase() && line.length <= 70);
const isJustNumber = (line) => /^(step\s*)?\d+[.):]?$/i.test(line);
const isLoneWord = (line) => /^[A-Za-z][A-Za-z'-]*$/.test(line);
function buildStepList(steps) {
    // remove a number the source text already put in front of a step ("1. ", "2) ", "Step 3: "), because the list adds its own;
    // quantities such as "1.5 cups" or "1 salted cod" are left alone
    const cleanSteps = steps
        .map((step) => {
            let text = step
                .replace(/[\u00a0\u2007\u202f]/g, ' ')
                .replace(
                    /[\p{C}\p{Zl}\p{Zp}\u200b-\u200f\u2060\ufeff\ufffc\ufffd\u25a0-\u25ff]/gu,
                    '',
                )
                .trim();
            let previous;
            do {
                previous = text;
                text = text
                    .replace(/^(?:step\s*)?\d+\s*[.):]\s*(?=\D)/i, '')
                    .replace(/^\d+\s+(?=[A-Z])/, '')
                    .trim();
            } while (text !== previous);
            return text;
        })
        .filter(
            (line) =>
                /[\p{L}\p{N}]/u.test(line) &&
                !isJustNumber(line) &&
                !isLoneWord(line) &&
                !isHeading(line) &&
                !isLabel(line) &&
                !isNounOnly(line),
        );
    const output = [];
    let orderedList = null,
        stepNumber = 0;
    for (let i = 0; i < cleanSteps.length; i++) {
        let line = cleanSteps[i];
        if (isSectionTitle(line)) {
            output.push(
                buildElement('h4', { className: 'popup-step-title' }, line),
            );
            orderedList = null;
            continue;
        }
        // an ordinary step that ends with ":" introduces the next line, so the two are joined into one step
        if (
            line.endsWith(':') &&
            i + 1 < cleanSteps.length &&
            !isSectionTitle(cleanSteps[i + 1])
        )
            line += ' ' + cleanSteps[++i];
        if (!orderedList) {
            orderedList = buildElement('ol', { start: stepNumber + 1 });
            output.push(orderedList);
        }
        orderedList.append(buildElement('li', {}, line));
        stepNumber++;
    }
    return output;
}
function openPopup(recipe) {
    const popup = document.getElementById('popup'),
        isSaved = savedRecipes.some((item) => item.id === recipe.id);
    const saveButton = buildElement(
        'button',
        { className: 'save' },
        isSaved ? 'Remove from saved' : 'Save',
    );
    saveButton.onclick = async () => {
        saveButton.disabled = true;
        await (isSaved ? savedStore.remove(recipe.id) : savedStore.add(recipe));
        await loadSavedRecipes();
        openPopup(recipe);
    };
    const makeLink = (href, text) =>
        href
            ? buildElement(
                  'p',
                  {},
                  buildElement(
                      'a',
                      { href, target: '_blank', rel: 'noopener' },
                      text,
                  ),
              )
            : null;
    popup.replaceChildren(
        buildElement(
            'div',
            { className: 'popup-body' },
            buildElement(
                'button',
                {
                    className: 'x',
                    ariaLabel: 'Close',
                    onclick: () => popup.close(),
                },
                '×',
            ),
            buildElement(
                'div',
                { className: 'popup-head' },
                buildElement(
                    'div',
                    {},
                    buildElement('h2', { id: 'popupTitle' }, recipe.name),
                    buildElement(
                        'div',
                        { className: 'tags', style: 'margin:0' },
                        ...makeTags(recipe),
                    ),
                ),
                buildElement('img', { src: recipe.thumb + '/medium', alt: '' }),
            ),
            buildElement(
                'div',
                { className: 'popup-scroll' },
                buildElement('h3', {}, 'Instructions:'),
                ...buildStepList(recipe.steps),
                buildElement('h3', {}, 'Ingredients:'),
                buildElement(
                    'ul',
                    {},
                    ...recipe.ingredients.map((item) =>
                        buildElement(
                            'li',
                            {},
                            `${item.measure} ${item.name}`.trim(),
                        ),
                    ),
                ),
                makeLink(recipe.youtube, 'Watch video'),
                makeLink(recipe.source, 'Original source'),
            ),
            saveButton,
        ),
    );
    if (!popup.open) popup.showModal();
}
document.getElementById('popup').addEventListener('click', (event) => {
    if (event.target.id === 'popup') event.target.close();
});
// routing & wiring
function showView() {
    const view = location.hash.replace('#/', '') || 'home';
    document.body.dataset.view = view;
    document
        .querySelectorAll('[data-view]')
        .forEach((section) => (section.hidden = section.dataset.view !== view));
    document
        .querySelectorAll('[data-nav]')
        .forEach((link) =>
            link.dataset.nav === view
                ? link.setAttribute('aria-current', 'page')
                : link.removeAttribute('aria-current'),
        );
}
document.getElementById('filterBtn').onclick = (event) => {
    const filters = document.getElementById('filters');
    filters.hidden = !filters.hidden;
    event.target.setAttribute('aria-expanded', !filters.hidden);
};
document.getElementById('savedToggle').onclick = (event) => {
    const isOpen = document.getElementById('saved').classList.toggle('open');
    event.currentTarget.setAttribute('aria-expanded', isOpen);
};
document.getElementById('savedClose').onclick = () => {
    document.getElementById('saved').classList.remove('open');
    document
        .getElementById('savedToggle')
        .setAttribute('aria-expanded', 'false');
    document.getElementById('savedToggle').focus();
};
document.getElementById('searchForm').onsubmit = (event) => {
    event.preventDefault();
    searchRecipes();
};
document.getElementById('filters').addEventListener('change', searchRecipes);
document.getElementById('clear').onclick = () => {
    document.getElementById('cat').value = document.getElementById(
        'area',
    ).value = '';
    document
        .querySelectorAll('#filters input')
        .forEach((input) => (input.checked = false));
    searchRecipes();
};
window.addEventListener('hashchange', showView);
(async function init() {
    showView();
    loadSavedRecipes();
    document.getElementById('storeNote').textContent = useDatabase
        ? 'Saved to your SQL database.'
        : 'Saved in this browser only. Add your database details to config.js to use SQL.';
    const [categories, areas] = await Promise.all([
        api('list.php?c=list'),
        api('list.php?a=list'),
    ]).catch(() => [[], []]);
    document
        .getElementById('cat')
        .append(
            ...categories.map((item) =>
                buildElement(
                    'option',
                    { value: item.strCategory },
                    item.strCategory,
                ),
            ),
        );
    document
        .getElementById('area')
        .append(
            ...areas.map((item) =>
                buildElement('option', { value: item.strArea }, item.strArea),
            ),
        );
    searchRecipes();
})();