// every request goes to our own back end (index.js), never straight to TheMealDB or Supabase
const API = '/api';
// there is no login, so each browser gets a random id that is sent with the saved-recipe requests
const clientId =
    localStorage.cid || (localStorage.cid = crypto.randomUUID());
const api = async (path, options = {}) => {
    console.log(`Attempting to call ${options.method || 'GET'} ${API + path}`);
    const response = await fetch(API + path, {
        ...options,
        headers: {
            'Content-Type': 'application/json',
            'x-client-id': clientId,
            ...options.headers,
        },
    });
    if (!response.ok) throw new Error(`${response.status} ${path}`);
    return response.status === 204 ? null : response.json();
};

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

// saved recipes (kept in the database by the back end)
const savedStore = {
    list: () => api('/saved'),
    add: (recipe) =>
        api('/saved', { method: 'POST', body: JSON.stringify({ id: recipe.id }) }),
    remove: (id) => api('/saved/' + id, { method: 'DELETE' }),
};
let savedRecipes = [];
const showNote = (text) => {
    document.getElementById('storeNote').textContent = text;
};

// chart of saved recipes by cuisine (Chart.js)
const CHART_COLORS = [
    'rgb(30, 58, 138)',
    'rgb(77, 127, 255)',
    'rgb(15, 23, 42)',
    'rgb(130, 160, 220)',
    'rgb(60, 90, 170)',
    'rgb(190, 205, 235)',
];
let cuisineChart = null;
function drawCuisineChart() {
    const counts = {};
    savedRecipes.forEach((recipe) => {
        const cuisine =
            recipe.area && recipe.area !== 'Unknown' ? recipe.area : 'Other';
        counts[cuisine] = (counts[cuisine] || 0) + 1;
    });
    const labels = Object.keys(counts);
    document.getElementById('chartBox').hidden = !labels.length || !window.Chart;
    if (cuisineChart) cuisineChart.destroy();
    if (!labels.length || !window.Chart) return;
    cuisineChart = new Chart(document.getElementById('cuisineChart'), {
        type: 'doughnut',
        data: {
            labels,
            datasets: [
                {
                    data: Object.values(counts),
                    backgroundColor: labels.map(
                        (_, i) => CHART_COLORS[i % CHART_COLORS.length],
                    ),
                    borderColor: 'rgb(241, 238, 226)',
                    borderWidth: 2,
                },
            ],
        },
        options: {
            maintainAspectRatio: false,
            plugins: {
                legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 11 } } },
            },
        },
    });
}

async function loadSavedRecipes() {
    try {
        savedRecipes = await savedStore.list();
        showNote('');
    } catch (error) {
        console.log(error);
        savedRecipes = [];
        showNote('Couldn’t load your saved recipes. Check your connection and reload.');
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
                            ? buildElement('small', { className: 'tag' }, recipe.category)
                            : null,
                    ),
                ),
                buildElement(
                    'button',
                    {
                        className: 'rm',
                        ariaLabel: 'Remove ' + recipe.name,
                        onclick: async () => {
                            try {
                                await savedStore.remove(recipe.id);
                            } catch (error) {
                                console.log(error);
                                showNote('Couldn’t remove that recipe. Try again.');
                            }
                            loadSavedRecipes();
                        },
                    },
                    '×',
                ),
            ),
        ),
    );
    drawCuisineChart();
}

// search
async function searchRecipes() {
    const status = document.getElementById('status'),
        grid = document.getElementById('grid');
    const params = new URLSearchParams({
        q: document.getElementById('q').value.trim(),
        mode: document.getElementById('mode').value,
        category: document.getElementById('cat').value,
        area: document.getElementById('area').value,
        diets: [...document.querySelectorAll('#filters input:checked')]
            .map((input) => input.value)
            .join(','),
    });
    status.textContent = 'Searching…';
    grid.replaceChildren();
    try {
        const recipes = await api('/recipes?' + params);
        status.textContent = recipes.length
            ? `${recipes.length} recipe${recipes.length > 1 ? 's' : ''} found`
            : 'No matches. Try a different ingredient, or clear some filters.';
        grid.replaceChildren(...recipes.map(makeCard));
    } catch (error) {
        console.log(error);
        status.textContent =
            'Couldn’t load recipes. Check your connection and search again.';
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
            tags.length ? buildElement('div', { className: 'tags' }, ...tags) : null,
        ),
    );
};

// popup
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
        try {
            await (isSaved ? savedStore.remove(recipe.id) : savedStore.add(recipe));
            showNote('');
        } catch (error) {
            console.log(error);
            showNote('Couldn’t update your saved recipes. Try again.');
        }
        await loadSavedRecipes();
        openPopup(recipe);
    };
    const makeLink = (href, text) =>
        href
            ? buildElement(
                  'p',
                  {},
                  buildElement('a', { href, target: '_blank', rel: 'noopener' }, text),
              )
            : null;
    popup.replaceChildren(
        buildElement(
            'div',
            { className: 'popup-body' },
            buildElement(
                'button',
                { className: 'x', ariaLabel: 'Close', onclick: () => popup.close() },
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
                        buildElement('li', {}, `${item.measure} ${item.name}`.trim()),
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

// wiring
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
    document.getElementById('savedToggle').setAttribute('aria-expanded', 'false');
    document.getElementById('savedToggle').focus();
};
document.getElementById('searchForm').onsubmit = (event) => {
    event.preventDefault();
    searchRecipes();
};
document.getElementById('filters').addEventListener('change', searchRecipes);
document.getElementById('clear').onclick = () => {
    document.getElementById('cat').value = document.getElementById('area').value =
        '';
    document
        .querySelectorAll('#filters input')
        .forEach((input) => (input.checked = false));
    searchRecipes();
};
(async function init() {
    // a search sent from the Home page arrives as finder.html?q=...&mode=...
    const startParams = new URLSearchParams(location.search);
    document.getElementById('q').value = startParams.get('q') || '';
    if (['ingredient', 'cuisine', 'name'].includes(startParams.get('mode')))
        document.getElementById('mode').value = startParams.get('mode');
    loadSavedRecipes();
    try {
        const { categories, areas } = await api('/filters');
        document
            .getElementById('cat')
            .append(
                ...categories.map((item) => buildElement('option', { value: item }, item)),
            );
        document
            .getElementById('area')
            .append(...areas.map((item) => buildElement('option', { value: item }, item)));
    } catch (error) {
        console.log(error);
    }
    searchRecipes();
})();