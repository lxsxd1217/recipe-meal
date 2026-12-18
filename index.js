const express = require('express');
const path = require('path');
const dotenv = require('dotenv');
const {createClient} = require('@supabase/supabase-js');

dotenv.config({ quiet: true });

const app = express();
const port = process.env.PORT || 3000;

// TheMealDB: free public key "1", no sign-in. MEALDB_URL can be changed for testing.
const MEALDB_URL =
  process.env.MEALDB_URL || 'https://www.themealdb.com/api/json/v1/1/';

app.use(express.json({ limit: '10kb' }));
app.use(express.static(path.join(__dirname, 'public')));

// Initialize Supabase client (created on first use so the site still starts without keys)
let supabase = null;
function getSupabase() {
  if (!supabase && process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_PUBLISHABLE_KEY) {
    supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY);
  }
  return supabase;
}

/* ---------- TheMealDB helpers ---------- */

const mealCache = new Map();

async function fetchMeals(requestPath) {
  const response = await fetch(MEALDB_URL + requestPath);
  if (!response.ok) throw new Error(`TheMealDB returned ${response.status}`);
  return (await response.json()).meals || [];
}

const filterMeals = (filterType, value) =>
  fetchMeals(`filter.php?${filterType}=${encodeURIComponent(value)}`);

// turn a TheMealDB meal into the smaller object the front end uses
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
  const recipe = {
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
  recipe.diets = getDiets(recipe);
  return recipe;
}

// the search results only hold a few fields, so look up the full recipe when needed
async function loadMealDetails(meal) {
  if (mealCache.has(meal.idMeal)) return mealCache.get(meal.idMeal);
  const fullMeal = meal.strCategory
    ? meal
    : (await fetchMeals('lookup.php?i=' + encodeURIComponent(meal.idMeal)))[0];
  const recipe = fullMeal ? formatMeal(fullMeal) : null;
  if (recipe) mealCache.set(meal.idMeal, recipe);
  return recipe;
}

/* ---------- dietary estimate (keyword match on ingredient names) ---------- */

const DIET_WORDS = {
  meat: /chicken|beef|pork|lamb|mutton|bacon|\bham\b|sausage|turkey|duck|veal|gammon|prosciutto|chorizo|goat|steak|mince|salami|pancetta/i,
  fish: /salmon|tuna|\bcod\b|prawn|shrimp|fish|anchov|mackerel|squid|crab|mussel|clam|haddock|oyster|sardine|herring|scallop|lobster/i,
  dairy: /milk|cheese|butter|cream|yogh?urt|ghee|parmesan|mozzarella|feta|cheddar/i,
  animal: /\begg|honey|gelatin/i,
  gluten: /flour|bread|pasta|noodle|spaghetti|couscous|soy sauce|biscuit|pastry|tortilla|bulgur|macaroni|lasagne|pita|panko|barley|beer/i,
  nuts: /almond|peanut|walnut|cashew|pecan|hazelnut|pistachio|\bnuts?\b/i,
};
const DIET_NAMES = ['vegetarian', 'vegan', 'glutenfree', 'dairyfree', 'nutfree'];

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

/* ---------- request checks ---------- */

// every browser creates its own random id (there is no login)
function getClientId(req) {
  const clientId = req.get('x-client-id') || '';
  return /^[A-Za-z0-9-]{8,64}$/.test(clientId) ? clientId : null;
}

function databaseOrError(res) {
  const client = getSupabase();
  if (!client) {
    res.statusCode = 503;
    res.json({
      message: 'The database is not set up yet. Add SUPABASE_URL and SUPABASE_KEY.',
    });
  }
  return client;
}

/* ---------- API endpoints ---------- */

// 1. EXTERNAL DATA: search recipes from TheMealDB
//    GET /api/recipes?q=chicken,rice&mode=ingredient&category=&area=&diets=vegan,nutfree&limit=36
app.get('/api/recipes', async (req, res) => {
  console.log('Attempting to search recipes');
  console.log(`Query: ${JSON.stringify(req.query)}`);

  const query = String(req.query.q || '').trim().slice(0, 100);
  const mode = String(req.query.mode || 'ingredient');
  const category = String(req.query.category || '');
  const area = String(req.query.area || '');
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 36, 1), 36);
  const requiredDiets = String(req.query.diets || '')
    .split(',')
    .filter(Boolean);

  if (!['ingredient', 'cuisine', 'name'].includes(mode)) {
    res.statusCode = 400;
    res.json({ message: `${mode} is not a valid search mode` });
    return;
  }
  const badDiet = requiredDiets.find((diet) => !DIET_NAMES.includes(diet));
  if (badDiet) {
    res.statusCode = 400;
    res.json({ message: `${badDiet} is not a valid dietary filter` });
    return;
  }

  try {
    let found;
    if (query && mode === 'name') {
      found = await fetchMeals('search.php?s=' + encodeURIComponent(query));
    } else if (query && mode === 'cuisine') {
      found = await filterMeals('a', query);
    } else if (query) {
      // ingredient(s): keep only the dishes that appear in every comma-separated term
      const resultLists = await Promise.all(
        query
          .split(',')
          .map((term) => term.trim().replace(/\s+/g, '_'))
          .filter(Boolean)
          .slice(0, 5)
          .map((term) => filterMeals('i', term)),
      );
      found = resultLists.reduce((first, second) =>
        first.filter((meal) =>
          second.some((other) => other.idMeal === meal.idMeal),
        ),
      );
    } else if (area) {
      found = await filterMeals('a', area);
    } else if (category) {
      found = await filterMeals('c', category);
    } else {
      // featured picks: dishes that start with a random letter
      found = await fetchMeals(
        'search.php?f=' +
          'abcdefghijklmnoprst'[Math.floor(Math.random() * 19)],
      );
    }

    let recipes = (await Promise.all(found.slice(0, limit).map(loadMealDetails))).filter(
      Boolean,
    );
    recipes = recipes.filter(
      (recipe) =>
        (!category || recipe.category === category) &&
        (!area || recipe.area === area) &&
        requiredDiets.every((diet) => recipe.diets.includes(diet)),
    );
    console.log(`Found ${recipes.length} recipes`);
    res.json(recipes);
  } catch (error) {
    console.log(`Error: ${error.message}`);
    res.statusCode = 502;
    res.json({
      message: 'An error occurred when attempting to reach TheMealDB',
    });
  }
});

// categories and cuisines for the filter dropdowns (also external data)
app.get('/api/filters', async (req, res) => {
  console.log('Attempting to get categories and cuisines');
  try {
    const [categories, areas] = await Promise.all([
      fetchMeals('list.php?c=list'),
      fetchMeals('list.php?a=list'),
    ]);
    res.json({
      categories: categories.map((item) => item.strCategory),
      areas: areas.map((item) => item.strArea),
    });
  } catch (error) {
    console.log(`Error: ${error.message}`);
    res.statusCode = 502;
    res.json({
      message: 'An error occurred when attempting to reach TheMealDB',
    });
  }
});

// 2. DATABASE READ: list this browser's saved recipes, newest first
//    GET /api/saved   (header: x-client-id)
app.get('/api/saved', async (req, res) => {
  console.log('Attempting to get saved recipes');
  const clientId = getClientId(req);
  if (!clientId) {
    res.statusCode = 400;
    res.json({ message: 'A valid x-client-id header is required' });
    return;
  }
  const client = databaseOrError(res);
  if (!client) return;

  const { data, error } = await client
    .from('saved_recipes')
    .select('recipes(recipe)')
    .eq('client_id', clientId)
    .order('saved_time', { ascending: false });

  if (error) {
    console.log(`Error: ${JSON.stringify(error)}`);
    res.statusCode = 500;
    res.json({
      message: 'An error occurred when attempting to retrieve your data',
    });
  } else {
    console.log(`Received ${data.length} saved recipes`);
    res.json(data.map((row) => row.recipes.recipe));
  }
});

// 3. DATABASE WRITE: save a recipe for this browser
//    POST /api/saved   body: { "id": "52772" }   (header: x-client-id)
//    The back end looks the dish up in TheMealDB itself, so the browser cannot store made-up recipe data.
app.post('/api/saved', async (req, res) => {
  console.log('Attempting to save a recipe');
  console.log(`Request: ${JSON.stringify(req.body)}`);
  const clientId = getClientId(req);
  if (!clientId) {
    res.statusCode = 400;
    res.json({ message: 'A valid x-client-id header is required' });
    return;
  }
  const mealId = String((req.body && req.body.id) || '');
  if (!/^\d{1,9}$/.test(mealId)) {
    res.statusCode = 400;
    res.json({ message: `${mealId} is not a valid recipe id` });
    return;
  }
  const client = databaseOrError(res);
  if (!client) return;

  let recipe;
  try {
    recipe = await loadMealDetails({ idMeal: mealId });
  } catch (error) {
    console.log(`Error: ${error.message}`);
    res.statusCode = 502;
    res.json({
      message: 'An error occurred when attempting to reach TheMealDB',
    });
    return;
  }
  if (!recipe) {
    res.statusCode = 404;
    res.json({ message: `Recipe ${mealId} was not found` });
    return;
  }

  // add the dish once, then link it to this browser
  const dish = await client.from('recipes').upsert(
    {
      meal_id: Number(recipe.id),
      meal_name: recipe.name,
      thumbnail: recipe.thumb,
      category: recipe.category,
      cuisine: recipe.area,
      recipe,
    },
    { onConflict: 'meal_id', ignoreDuplicates: true },
  );
  const link = dish.error
    ? dish
    : await client
        .from('saved_recipes')
        .upsert(
          { client_id: clientId, meal_id: Number(recipe.id) },
          { onConflict: 'client_id,meal_id', ignoreDuplicates: true },
        );

  if (link.error) {
    console.log(`Error: ${JSON.stringify(link.error)}`);
    res.statusCode = 500;
    res.json({ message: 'An error occurred when attempting to save your data' });
  } else {
    console.log(`Saved recipe ${recipe.id}`);
    res.statusCode = 201;
    res.json({ message: `Saved ${recipe.name}`, id: recipe.id });
  }
});

// 4. DATABASE DELETE: remove a saved recipe for this browser (the dish itself stays in `recipes`)
//    DELETE /api/saved/52772   (header: x-client-id)
app.delete('/api/saved/:mealId', async (req, res) => {
  console.log('Attempting to remove a saved recipe');
  const clientId = getClientId(req);
  if (!clientId) {
    res.statusCode = 400;
    res.json({ message: 'A valid x-client-id header is required' });
    return;
  }
  if (!/^\d{1,9}$/.test(req.params.mealId)) {
    res.statusCode = 400;
    res.json({ message: `${req.params.mealId} is not a valid recipe id` });
    return;
  }
  const client = databaseOrError(res);
  if (!client) return;

  const { error } = await client
    .from('saved_recipes')
    .delete()
    .eq('client_id', clientId)
    .eq('meal_id', Number(req.params.mealId));

  if (error) {
    console.log(`Error: ${JSON.stringify(error)}`);
    res.statusCode = 500;
    res.json({
      message: 'An error occurred when attempting to remove your data',
    });
  } else {
    res.statusCode = 204;
    res.end();
  }
});

// anything else under /api is not an endpoint
app.use('/api', (req, res) => {
  res.statusCode = 404;
  res.json({ message: `${req.method} ${req.originalUrl} does not exist` });
});

// Vercel runs the exported app. Locally, `node index.js` starts the server.
if (require.main === module) {
  app.listen(port, () => {
    console.log(`App is available on port: ${port}`);
  });
}

module.exports = app;