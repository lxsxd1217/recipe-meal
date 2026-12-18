# Recipe Finder
A minimalist web app that helps people quickly find meals to cook from ingredients they already have. Search by ingredient, cuisine, or dish name, narrow the results with category and dietary filters, open any recipe to read its ingredients and step-by-step instructions, and save favorites to a collection that is stored in a SQL database. It has three pages (Home, Finder and About Us, plus a Help page), an Express back end and a Supabase database, and it is deployed on Vercel. It is built for people who want to spend less money and throw out less food by cooking from their own kitchen.

## Target Browsers
Recipe Finder is a web app, so it runs in the browser on desktop, iOS, and Android. It is designed for the current versions of:

| Platform | Browsers |
|---|---|
| Desktop (Windows, macOS, Linux) | Google Chrome, Microsoft Edge, Mozilla Firefox, Safari |
| iOS / iPadOS (15.4 or later) | Safari, Chrome |
| Android (10 or later) | Chrome, Samsung Internet, Firefox |

The recipe popup uses the HTML `<dialog>` element, which is supported in these browsers. Internet Explorer and other very old browsers are not supported. The layout adapts to phones and tablets: the saved recipes panel becomes a slide-out drawer on small screens.

## Developer Manual Link
Future developers: see the [Developer Manual](#developer-manual) below (also saved as [`docs/developer-manual.md`](docs/developer-manual.md)) for installation, running and deploying the app, tests, the API endpoints, known bugs and the road map.

## Key Features
- **Search-First Minimalist Interface**: Search by ingredient (separate several with commas), cuisine, or dish name directly in the search bar.
- **Filter Options**: Narrow down results using category and cuisine dropdowns and dietary filters (vegetarian, vegan, gluten-free, dairy-free, nut-free). Dietary tags are estimated from ingredient names, so check the ingredient list if you have allergies.
- **Visual Meal Grid**: Displays matching recipe cards with thumbnails, titles, and concise tags.
- **Interactive Detail Popup**: Click any recipe card to open a popup window containing full ingredient lists and step-by-step instructions. Click the X in the top-right corner of the popup to close it.
- **Saved Recipe Collection**: Save favorite recipes to a persistent sidebar collection backed by a database for easy retrieval.
- **Featured Recipe Slider**: The Home page shows a slider of featured recipes. Select one to search for it in the Finder.
- **About & Help Pages**: Project background and mission, plus a Help page with step-by-step instructions for searching, filtering, the recipe popup, and saved recipes.

# Developer Manual
Recipe Finder is a small web app with an **Express back end** (`index.js`) and a plain HTML, CSS and JavaScript front end (`public/`). The back end gets recipes from TheMealDB and stores saved recipes in a Supabase (Postgres) database. This manual is for developers taking over the project. It assumes you know HTML, CSS, JavaScript, REST APIs and SQL, but not how this system is put together.

**Contents:** [1. Install](#1-install-the-application) · [2. How it works](#2-how-the-system-works) · [3. Database setup](#3-database-setup) · [4. Run on a server](#4-run-the-application-on-a-server) · [5. Tests](#5-tests) · [6. API reference](#6-api-reference) · [7. Known bugs](#7-known-bugs-and-limitations) · [8. Road map](#8-road-map)

## 1. Install the application

### What you need
| Tool | Why |
|---|---|
| [Node.js](https://nodejs.org) 18 or newer (with npm) | Runs the Express server |
| Git | Clone the repository |
| A free [Supabase](https://supabase.com) account | Hosts the SQL database |
| A free [Vercel](https://vercel.com) account | Hosts the deployed site (optional for local work) |

### Steps
```
git clone https://github.com/lxsxd1217/recipe-meal.git
cd recipe-meal
npm install
```
`npm install` installs these dependencies from `package.json`:

| Package | Used for |
|---|---|
| `express` | The web server and the API endpoints |
| `@supabase/supabase-js` | The back end's connection to the Supabase database |
| `dotenv` | Reads `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` from the `.env` file |

The front end uses one JavaScript library that loads from the jsDelivr CDN, so there is nothing to install for it: **Swiper** (the featured-recipe slider on the Home page).

Next, set up the database ([section 3](#3-database-setup)) and create your `.env` file:
```
cp .env.example .env
```
Then fill in `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`. The `.env` file is ignored by Git. **Never commit it.**

### Project files
| File | Purpose |
|---|---|
| `index.js` | Express server: serves `public/` and defines every `/api` endpoint |
| `package.json` | Dependencies and the `npm start` script |
| `vercel.json` | Tells Vercel to run `index.js` for every request and to include the `public/` files |
| `.env.example` | Template for the environment variables (copy to `.env`) |
| `localsave.sql` | Creates the `recipes` and `saved_recipes` tables and their access policies |
| `public/index.html`, `home.js` | Home page: search box and the Swiper slider of featured recipes |
| `public/finder.html`, `webapp.js` | Finder page: search, filters, recipe popup and saved list |
| `public/about.html`, `public/help.html` | About Us and Help pages |
| `public/styles.css` | Styling for every page (all colors in `rgb()`, all sizes in `px`) |
| `public/profile.jpg` | Developer photo used on the About page |
| `docs/developer-manual.md` | This manual |

## 2. How the System Works
1. **Search & Filter**: On the Finder page the user enters an ingredient, cuisine or dish name and applies filters.
2. **Fetch Data**: The browser calls `GET /api/recipes` on our own server. The server calls TheMealDB, looks up full recipe details, estimates dietary tags and returns clean recipe objects.
3. **Render Results**: `webapp.js` shows the recipes as a thumbnail grid.
4. **Inspect Recipe**: Clicking a card opens a popup with the ingredients and instructions.
5. **Bookmark Dish**: Clicking **Save** sends `POST /api/saved` with only the recipe id. The server looks the recipe up again in TheMealDB and stores it in Supabase, so the browser can never write made-up recipe data.
6. **View Collection**: The saved panel calls `GET /api/saved` and lists the saved recipes..

The browser never talks to TheMealDB or Supabase directly (only the thumbnail images load from TheMealDB's image host). Every data request goes to `/api/...` on our server.

**Who is who.** There are no user accounts. Each browser creates a random id once (`localStorage.cid`) and sends it in the `x-client-id` header, and the server uses it to keep each browser's saved list separate.

**Data shape.** `formatMeal()` in `index.js` turns a TheMealDB meal into `{ id, name, thumb, category, area, steps, ingredients: [{ name, measure }], youtube, source, diets }`. That object is what the API returns and what is stored in `recipes.recipe`.

**Front-end notes.**
- Page elements are built with `buildElement()` (no `innerHTML`), so text from the API can never inject markup.
- TheMealDB's instruction text is messy, so `buildStepList()` in `webapp.js` cleans it (removes duplicate numbers, headings and stray symbols) before showing it as a numbered list.

## 3. Database Setup
The app stores saved recipes in a database hosted on [Supabase](https://supabase.com).

1. Create a Supabase project. It comes with one database, so you only need to create tables, not a new database.
2. Open **SQL Editor**, paste the contents of `localsave.sql`, and click **Run**.
3. Open **Table Editor** and confirm that `recipes` and `saved_recipes` appear.
4. In the Supabase dashboard, copy the **Project URL** (under **Integrations > Data API**) and your **publishable key** (under **Settings > API Keys**; it starts with `sb_publishable_`). Put them in `.env`:
```
SUPABASE_URL=https://YOUR-PROJECT.supabase.co
SUPABASE_KEY=sb_publishable_YOUR-KEY
```
5. Start the server (section 4) and save a recipe on the Finder page.
6. Check that one row appears in each table.

The keys stay on the server. They are never sent to the browser. Never use the `sb_secret_...` or `service_role` key unless you also remove the public access policies in `localsave.sql`, because that key bypasses Row Level Security.

### 3.1 SQL tables
**`recipes`** holds one row per dish, so a dish's details are stored and edited in one place.
 
| Column | Type | Purpose |
|---|---|---|
| `meal_id` | int, primary key | TheMealDB's ID for the dish |
| `meal_name` | VARCHAR(255), required | Dish title |
| `thumbnail` | VARCHAR(255) | Image URL |
| `category` | VARCHAR(255) | Type of dish (e.g. Dessert, Seafood) |
| `cuisine` | VARCHAR(255) | Region or country the dish comes from (e.g. Italian) |
| `recipe` | jsonb, required | Ingredients, steps, and links |
 
**`saved_recipes`** records which browser saved which dish.
 
| Column | Type | Purpose |
|---|---|---|
| `client_id` | VARCHAR(255), required | Random ID created once per browser (there is no login) |
| `meal_id` | int, required | Foreign key to `recipes(meal_id)`; saved rows are deleted automatically if the dish is deleted |
| `saved_time` | timestamptz, default now() | When it was saved and used to list newest first |
 
The primary key `(client_id, meal_id)` prevents the same browser saving the same dish twice.

#### Running the script again
- The script is safe to run more than once. Existing tables and their data are kept, and the access policies are replaced.
- If you change the table columns, uncomment the two `drop table` lines at the top of `localsave.sql` and run it once. This **deletes all saved recipes**. Comment the lines out again afterwards.

#### Access rules
Row Level Security is on for both tables. The policies allow everyone to read dishes and saved links, add dishes and saved links, and remove saved links. Because the app has no user accounts, anyone who can reach the API could read all saved rows, which is acceptable for a class project. Use Supabase Auth if you need private lists.

#### Troubleshooting
| Problem | Fix |
|---|---|
| The sidebar says "Couldn’t load your saved recipes", or `/api/saved` returns 503 | `SUPABASE_URL` or `SUPABASE_KEY` is missing. Add them to `.env` (local) or the Vercel project settings (deployed) and restart or redeploy. |
| Saving fails with "column does not exist" | An older version of the tables exists. Uncomment the two `drop table` lines in `localsave.sql`, run it once, then comment them out again. |
| Saving fails right after running the SQL | Supabase may not have noticed the new tables yet. Run `notify pgrst, 'reload schema';` in the SQL Editor and try again. |
 

## 4. Run the application on a server

### Locally
```
npm start
```
Open `http://localhost:3000`. (`npm start` runs `node index.js`. Set `PORT` in `.env` to use another port.) You need a `.env` file for saving recipes. Without it, search still works and saving returns a clear "database is not set up" message.

### Deploying to Vercel
`vercel.json` tells Vercel to run `index.js` for every request, so the Express app serves the `public/` folder and the `/api` endpoints.
1. Push the project to GitHub (do **not** push `.env`).
2. In Vercel choose **Add New > Project** and import the repository.
3. Use these settings:

| Setting | Value |
|---|---|
| Framework Preset | **Other** (`vercel.json` already tells Vercel how to build) |
| Root Directory | `./` (the folder that holds `index.js` and `package.json`) |
| Build Command / Output Directory | Leave the defaults (empty) |
| Environment Variables | `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` (same values as `.env`) |

Add the two variables yourself under **Settings > Environment Variables**, using exactly these names. If you connect Supabase with Vercel's Supabase integration instead, check that it created variables with these exact names, because `index.js` only reads these two.

4. Click **Deploy**. Vercel gives you a URL such as `https://your-project.vercel.app`.
5. Open the URL and check the Home page, the Finder page and a save/remove (see the checklist in section 5).

Environment variables are read when a deployment is built, so after you change them, redeploy.

## 5. Tests
The project has **no automated test files**. Check changes with the steps below. Open the browser console while testing. There should be no errors.

### 5.1 Check the API from the command line
With the server running (`npm start`), run these in another terminal. Use any id of 8 or more letters, numbers and dashes as the client id.
```
curl "http://localhost:3000/api/recipes?q=chicken,rice&mode=ingredient"
curl "http://localhost:3000/api/filters"
curl -X POST -H "x-client-id: test-client-0001" -H "Content-Type: application/json" -d '{"id":"52772"}' http://localhost:3000/api/saved
curl -H "x-client-id: test-client-0001" http://localhost:3000/api/saved
curl -X DELETE -H "x-client-id: test-client-0001" http://localhost:3000/api/saved/52772
```
Expected: the search returns a JSON array of recipes, filters returns `categories` and `areas`, the POST returns `201`, the list contains the saved recipe, and the DELETE returns `204`. Calls with a bad mode, a bad id or a missing `x-client-id` header return `400` with a `message`.

### 5.2 Check the pages by hand
Use a desktop browser and a phone-width window (about 400 px wide).

| # | Check | Expected result |
|---|---|---|
| 1 | Open the Home page | The Swiper slider shows featured recipes and the arrows and dots work |
| 2 | Type `chicken, rice` in the Home search box and press Enter | The Finder page opens and shows only recipes that contain both ingredients |
| 3 | On the Finder page, search `Italian` in cuisine mode and `pie` in name mode | Results match each mode |
| 4 | Open **Filters** and pick a category, a cuisine and a dietary box | The grid narrows, and **Clear filters** resets it |
| 5 | Click a recipe card | The popup opens with tags, the image, numbered instructions and the ingredients |
| 6 | Click the X, click outside the popup, press Esc | The popup closes each time |
| 7 | Click **Save**, then reload | The recipe stays in the saved panel, and the count badge updates |
| 8 | Open a saved recipe and click **Remove from saved** | It leaves the list |
| 9 | Check the Supabase **Table Editor** after saving | One row appears in `recipes` and one in `saved_recipes` |
| 10 | Open the About Us and Help pages | Each page loads and its nav link is highlighted |
| 11 | Narrow the window below 900 px and then 560 px | The saved panel becomes a drawer, then the grid becomes 2 columns with a floating Saved button |
| 12 | Stop the server or turn off the network and search | The status line shows the "Couldn’t load recipes" message |

## 6. API reference
All endpoints are on our own Express server (`index.js`), start with `/api` and return JSON. The browser uses every one of them.

| Method | Endpoint | Data source | What it does |
|---|---|---|---|
| GET | `/api/recipes` | TheMealDB (external) | Search recipes and return full recipe objects |
| GET | `/api/filters` | TheMealDB (external) | List the categories and cuisines for the filter dropdowns |
| GET | `/api/saved` | Supabase (read) | List this browser's saved recipes, newest first |
| POST | `/api/saved` | Supabase (write) | Save a recipe for this browser |
| DELETE | `/api/saved/:mealId` | Supabase (write) | Remove a saved recipe for this browser |

The app uses no PATCH or PUT. Any other `/api/...` path returns `404` with a `message`.

### GET /api/recipes
Query parameters (all optional):

| Parameter | Meaning |
|---|---|
| `q` | Search text. For ingredients, separate terms with commas (a dish must contain all of them; at most 5 terms). |
| `mode` | `ingredient` (default), `cuisine` or `name` |
| `category`, `area` | Keep only recipes in this category or cuisine |
| `diets` | Comma-separated: `vegetarian`, `vegan`, `glutenfree`, `dairyfree`, `nutfree` |
| `limit` | 1 to 36 (default 36) |

With no `q`, `category` or `area`, it returns featured picks (dishes that start with a random letter). Response `200`:
```json
[
  {
    "id": "52772",
    "name": "Teriyaki Chicken Casserole",
    "thumb": "https://www.themealdb.com/images/media/meals/wvpsxx1468256321.jpg",
    "category": "Chicken",
    "area": "Japanese",
    "steps": ["Preheat oven to 350° F.", "..."],
    "ingredients": [{ "name": "soy sauce", "measure": "3/4 cup" }],
    "youtube": "https://www.youtube.com/watch?v=4aZr5hZXP_s",
    "source": "",
    "diets": ["dairyfree", "nutfree"]
  }
]
```
Errors: `400` for an invalid `mode` or `diets` value, `502` if TheMealDB cannot be reached.

### GET /api/filters
Response `200`: `{ "categories": ["Beef", "Chicken", "..."], "areas": ["American", "British", "..."] }`. Error: `502` if TheMealDB cannot be reached.

### GET /api/saved
Header: `x-client-id: <browser id>`. Response `200`: an array of recipe objects (same shape as above). Errors: `400` for a missing or invalid `x-client-id`, `503` if the database is not configured, `500` for a database error.

### POST /api/saved
Header: `x-client-id: <browser id>`, `Content-Type: application/json`. Body: `{ "id": "52772" }`. The server loads that recipe from TheMealDB and stores it: it adds the dish to `recipes` once, then links it to this browser in `saved_recipes`. Saving the same dish twice is safe. Response `201`: `{ "message": "Saved Teriyaki Chicken Casserole", "id": "52772" }`. Errors: `400` (bad id or client id), `404` (TheMealDB has no such recipe), `502`, `503`, `500`.

### DELETE /api/saved/:mealId
Header: `x-client-id: <browser id>`. Removes the link between this browser and the dish. The dish stays in `recipes`. Response `204` (no body). Errors: `400`, `503`, `500`.

### External APIs the back end calls
**TheMealDB** (`https://www.themealdb.com/api/json/v1/1/`, free key `1`, no sign-in). Set `MEALDB_URL` to point at a different base URL when testing.

| Endpoint | Used for |
|---|---|
| `search.php?s={name}` and `search.php?f={letter}` | Search by dish name, and featured picks |
| `filter.php?i=`, `filter.php?a=`, `filter.php?c=` | Dishes by ingredient, cuisine or category (short results) |
| `lookup.php?i={id}` | Full recipe details |
| `list.php?c=list` and `list.php?a=list` | Categories and cuisines |

**Supabase** (through `@supabase/supabase-js`): `upsert` into `recipes` and `saved_recipes`, `select` from `saved_recipes` joined to `recipes`, and `delete` from `saved_recipes`.

## 7. Known bugs and limitations
Treat these as the current expectations. None of them stops the app from working.

| Area | Issue | Impact |
|---|---|---|
| Instructions | TheMealDB's instruction text is messy, so `buildStepList()` cleans it with heuristics: it drops numbering, headings, ALL-CAPS labels, lone words and short noun-only lines such as "Dutch oven". | A real step can be dropped by mistake if it is very short, has no ending punctuation and starts with a verb that is not in `ACTION_WORDS`. Section titles are only detected for Title Case lines ending in a colon. |
| Dietary tags | Estimated by keyword matching on ingredient names (`DIET_WORDS` in `index.js`). | Can be wrong. Users with allergies must check the ingredient list. |
| Security | No accounts, and the Row Level Security policies in `localsave.sql` allow everyone to read and add saved rows. The browser id is not a secret. | Anyone who knows another browser's id could read or change its list. Acceptable for a class project, not for production. |
| Database errors | A failed save or load shows a short note in the saved panel, but there is no retry button. | The user has to try again by hand. |
| Search size | Each search returns at most 36 recipes, and every result needs its own TheMealDB lookup. | Large searches can be slow, and big result sets are cut off. |
| Server memory | The recipe cache in `index.js` lives in memory. | On Vercel it resets whenever the function restarts, so the first searches after a pause are slower. |
| Browser data | Saved lists are tied to one browser's `localStorage.cid`. | Clearing site data or using another device shows an empty list. |
| Testing | Only checked by hand and in headless Chromium. | Safari and Firefox layouts may need small fixes. |

## 8. Road map
In rough priority order:

1. **Automated tests.** Start with unit tests for `formatMeal()`, `getDiets()` and `buildStepList()` (they are pure functions), then API tests for each endpoint (for example with Jest and Supertest).
2. **User accounts** with Supabase Auth, so saved lists follow a person and can be made private with stricter policies.
3. **Better instruction cleanup.** Replace the heuristics with a fixed parser, or store cleaned steps in the database when a recipe is saved.
4. **Retry and offline messages** for failed saves and loads.
5. **Verified dietary data** instead of keyword guesses, for example from a nutrition API.
6. **Pagination** or "load more" for searches that return more than 36 recipes, and a shared cache (for example in the database) to speed up repeat searches.
7. **Cross-browser testing** on Safari, Firefox and phones, and fixes found there.
8. **Move to a build setup** (for example Vite) and split `webapp.js` into modules if the project grows.

## Credits & License
Recipe data and images come from [TheMealDB](https://www.themealdb.com/). Released under the CC0-1.0 license (see `LICENSE`).

**Author**: Anna Lin