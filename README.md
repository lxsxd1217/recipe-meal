# Recipe Finder
A minimalist Single Page Application (SPA) that helps people quickly find meals to cook from ingredients they already have. Search by ingredient, cuisine, or dish name, narrow the results with category and dietary filters, open any recipe to read its ingredients and step-by-step instructions, and save favorites to a collection that is stored in a SQL database. It is built for people who want to spend less money and throw out less food by cooking from their own kitchen.

## Target Browsers
Recipe Finder is a web app, so it runs in the browser on desktop, iOS, and Android. It is designed for the current versions of:

| Platform | Browsers |
|---|---|
| Desktop (Windows, macOS, Linux) | Google Chrome, Microsoft Edge, Mozilla Firefox, Safari |
| iOS / iPadOS (15.4 or later) | Safari, Chrome |
| Android (10 or later) | Chrome, Samsung Internet, Firefox |

The recipe popup uses the HTML `<dialog>` element, which is supported in these browsers. Internet Explorer and other very old browsers are not supported. The layout adapts to phones and tablets: the saved recipes panel becomes a slide-out drawer on small screens.

## Developer Manual Link
Future developers: see the [Developer Manual](#developer-manual) below (also saved as [`docs/developer-manual.md`](docs/developer-manual.md)) for installation, the database and API details, tests, known bugs and the road map.

## Key Features
- **Search-First Minimalist Interface**: Search by ingredient (separate several with commas), cuisine, or dish name directly in the search bar.
- **Filter Options**: Narrow down results using category and cuisine dropdowns and dietary filters (vegetarian, vegan, gluten-free, dairy-free, nut-free). Dietary tags are estimated from ingredient names, so check the ingredient list if you have allergies.
- **Visual Meal Grid**: Displays matching recipe cards with thumbnails, titles, and concise tags.
- **Interactive Detail Popup**: Click any recipe card to open a popup window containing full ingredient lists and step-by-step instructions. Click the X in the top-right corner of the popup to close it.
- **Saved Recipe Collection**: Save favorite recipes to a persistent sidebar collection backed by a database for easy retrieval.
- **About & Help Views**: Project background and mission, plus a Help page with step-by-step instructions for searching, filtering, the recipe popup, and saved recipes.

# Developer Manual
Recipe Finder is a single page web app. This manual is for developers taking over the project. It assumes you know HTML, CSS, JavaScript, REST APIs and SQL, but not how this system is put together.

**Contents:** [1. Install](#1-install-the-application) · [2. How it works](#2-how-the-system-works) · [3. Database setup](#3-database-setup) · [4. Run on a server](#4-run-the-application-on-a-server) · [5. Tests](#5-tests) · [6. API reference](#6-api-reference) · [7. Known bugs](#7-known-bugs-and-limitations) · [8. Road map](#8-road-map)

## 1. Install the application

### What you need
| Tool | Why |
|---|---|
| A current browser (Chrome, Edge, Firefox or Safari) | Runs the app |
| Git | Clone the repository |
| Any static file server, such as Python 3 (`python3 -m http.server`) | Serves the files locally |
| A free [Supabase](https://supabase.com) account | Hosts the SQL database (optional, see below) |

There is **no build step and no npm dependencies**. The app is plain HTML, CSS and JavaScript, so there is nothing to `npm install`. The only outside code it uses is loaded from the network at run time: the TheMealDB API and, optionally, the Supabase REST API.

### Steps
```
git clone https://github.com/lxsxd1217/recipe-meal.git
cd recipe-meal
```
Then set up the database in [section 3](#3-database-setup). You can skip that to try the app first. With `config.js` left blank, saved recipes are kept in the browser's `localStorage` instead of the database.

### Project files
| File | Purpose |
|---|---|
| `webpage.html` | Page structure and the Finder, About and Help views |
| `styles.css` | Layout and styling (all colors in `rgb()`, all sizes in `px`) |
| `webapp.js` | Search, filters, recipe popup, routing and saved-recipe logic |
| `localsave.sql` | Creates the `recipes` and `saved_recipes` tables and their access policies |
| `config.js` | Your Supabase project URL and publishable key (blank by default) |
| `docs/developer-manual.md` | This manual |

### Where to start reading the code
- `webapp.js` is one file, in this order: API helper, recipe formatting, dietary estimate, saved recipes (database or `localStorage`), search, recipe cards, popup and step cleaning, then routing and start-up.
- Page elements are built with `buildElement()` (no `innerHTML`), so text from the API can never inject markup.
- Views are switched by the URL hash (`#/`, `#/about`, `#/help`). `showView()` sets `document.body.dataset.view` and hides the sections that don't match.

## 2. How the System Works
1. **Search & Filter**: User inputs an ingredient/cuisine or applies a filter in the UI.
2. **Fetch Data**: The frontend requests matching recipe data from TheMealDB API.
3. **Render Results**: Results populate dynamically in a thumbnail grid display.
4. **Inspect Recipe**: Clicking a recipe card displays a popup window with ingredients and instructions.
5. **Bookmark Dish**: Clicking "Save" sends an insertion request to store the recipe in the SQL database.
6. **View Collection**: The saved recipes sidebar issues a fetch request to display stored favorites.


**Data shape.** `formatMeal()` turns a TheMealDB meal into `{ id, name, thumb, category, area, steps, ingredients: [{ name, measure }], youtube, source }`. That object is what gets stored in `recipes.recipe` and what the popup renders.

## 3. Database Setup
The app stores saved recipes in a database hosted on [Supabase](https://supabase.com).
 
1. Create a Supabase project. It comes with one database, so you only need to create tables, not a new database.
2. Open **SQL Editor**, paste the contents of `localsave.sql`, and click **Run**.
3. Open **Table Editor** and confirm that `recipes` and `saved_recipes` appear.
4. In the Supabase dashboard, copy the **Project URL** (under **Integrations > Data API**) and your **publishable key** (under **Settings > API Keys**; it starts with `sb_publishable_`), and paste them into `config.js`:
```js
window.SUPABASE_CONFIG = { url: "https://YOUR-PROJECT.supabase.co", key: "sb_publishable_YOUR-KEY" };
```
5. Reload the app. The note in the saved recipes sidebar should say **Saved to your SQL database.**
6. Test it: save a recipe, then check that one row appears in each table.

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
Row Level Security is on for both tables. The policies allow everyone to read dishes and saved links, add dishes and saved links, and remove saved links. Because the app has no user accounts, anyone with the public key could read all saved rows, which is acceptable for a class project. Use Supabase Auth if you need private lists.

#### Troubleshooting
| Problem | Fix |
|---|---|
| The sidebar says "Saved in this browser only" | `config.js` is missing your URL or key, or the page was not reloaded after you added them. |
| Saving fails with "column does not exist" | An older version of the tables exists. Uncomment the two `drop table` lines in `localsave.sql`, run it once, then comment them out again. |
| Saving fails right after running the SQL | Supabase may not have noticed the new tables yet. Run `notify pgrst, 'reload schema';` in the SQL Editor and try again. |
 

## 4. Run the application on a server

### Locally
From the project folder:
```
python3 -m http.server 8000
```
Open `http://localhost:8000/webpage.html`. Use a server instead of double-clicking the file, because some browsers restrict network requests from `file://` pages.

### Deploying (GitHub Pages)
1. Push the project to GitHub.
2. Open the repository's **Settings > Pages**, choose **Deploy from a branch**, pick `main` and the root folder, and save.
3. Your site is served at `https://<user>.github.io/<repository>/webpage.html`. Pages looks for `index.html` by default, so either use that full address or rename `webpage.html` to `index.html`.
4. Put your Supabase **Project URL** and **publishable key** in `config.js` before you push. That key is meant to be public.

Any other static host (Netlify, Vercel, an Nginx folder) works the same way, because there is no server code to run.

### Environment and secrets
- Only the `sb_publishable_...` key belongs in `config.js`.
- **Never** commit the `sb_secret_...` or `service_role` key. It bypasses Row Level Security.

## 5. Tests
The project has **no automated tests**. Check changes by hand with this list, using a desktop browser and a phone-width window (about 400 px wide):

| # | Check | Expected result |
|---|---|---|
| 1 | Open the page | A grid of featured recipes loads and the status line shows a count |
| 2 | Search `chicken, rice` in ingredient mode | Only recipes that contain both ingredients appear |
| 3 | Search `Italian` in cuisine mode, and `pie` in name mode | Results match each mode |
| 4 | Open **Filters** and pick a category, a cuisine and a dietary box | The grid narrows, and **Clear** resets it |
| 5 | Click a recipe card | The popup opens with tags, the image, numbered instructions and the ingredients |
| 6 | Click the X, click outside the popup, press Esc | The popup closes each time |
| 7 | Click **Save**, then reload | The recipe stays in the saved panel and the count badge updates |
| 8 | Open a saved recipe and click **Remove from saved** | It leaves the list |
| 9 | With a database configured, save a recipe | One row appears in `recipes` and one in `saved_recipes` |
| 10 | With `config.js` blank | The panel says **Saved in this browser only** and saving still works |
| 11 | Open `#/about` and `#/help` | The matching view shows and the nav link is highlighted |
| 12 | Narrow the window below 900 px and then 560 px | The saved panel becomes a drawer, then the grid becomes 2 columns with a floating Saved button |
| 13 | Turn off the network and search | The status line shows the "Couldn't reach TheMealDB" message |

Open the browser console while testing. There should be no errors.

## 6. API reference
Recipe Finder has **no server of its own**. It calls two external REST APIs directly from the browser. Both are documented below, as they are used by `webapp.js`. The app uses only GET, POST and DELETE. There is no PATCH or PUT.

### 6.1 TheMealDB (read-only)
Base URL: `https://www.themealdb.com/api/json/v1/1/` (the `1` is the free public key, so no sign-in is needed). All requests are `GET` and return `{ "meals": [...] }`, where `meals` is `null` when nothing matches (the app turns that into an empty list).

| Method | Endpoint | What it does |
|---|---|---|
| GET | `search.php?s={name}` | Search by dish name. Returns full recipes. |
| GET | `search.php?f={letter}` | List dishes starting with a letter. Used for the random "featured picks". |
| GET | `filter.php?i={ingredient}` | Dishes that contain an ingredient. Returns only `idMeal`, `strMeal` and `strMealThumb`. |
| GET | `filter.php?a={cuisine}` | Dishes from a cuisine or area. Same short fields. |
| GET | `filter.php?c={category}` | Dishes in a category. Same short fields. |
| GET | `lookup.php?i={id}` | Full recipe for one dish. The app calls this to fill in the short results from `filter.php`. |
| GET | `list.php?c=list` | All categories, for the dropdown |
| GET | `list.php?a=list` | All cuisines, for the dropdown |

Thumbnail images accept the suffixes `/preview`, `/small` and `/medium`. The app uses `/medium` (350 px). Searching by several ingredients is done in the app: it calls `filter.php?i=` once per term and keeps the dishes that appear in every list.

### 6.2 Supabase Data REST API (saved recipes)
Base URL: `https://<project>.supabase.co/rest/v1/`. Supabase builds this API automatically from the tables in `localsave.sql`. Every request sends these headers:

```
apikey: <publishable key>
Content-Type: application/json
```
(Older `anon` JWT keys also need `Authorization: Bearer <key>`. The app adds that header for keys that don't start with `sb_`.)

| Method | Endpoint | What it does |
|---|---|---|
| POST | `/recipes?on_conflict=meal_id` | Add a dish. `Prefer: resolution=ignore-duplicates` means a dish already stored is left alone. |
| POST | `/saved_recipes?on_conflict=client_id,meal_id` | Link a dish to this browser. Duplicates are ignored. |
| GET | `/saved_recipes?select=recipes(recipe)&client_id=eq.{clientId}&order=saved_time.desc` | List this browser's saved recipes, newest first (joins `recipes`). |
| DELETE | `/saved_recipes?client_id=eq.{clientId}&meal_id=eq.{id}` | Remove one saved recipe. The dish stays in `recipes`. |

**Example: add a dish**
```
curl -X POST "https://<project>.supabase.co/rest/v1/recipes?on_conflict=meal_id" \
  -H "apikey: <publishable key>" -H "Content-Type: application/json" \
  -H "Prefer: resolution=ignore-duplicates" \
  -d '{"meal_id":52772,"meal_name":"Teriyaki Chicken Casserole","thumbnail":"https://www.themealdb.com/images/media/meals/wvpsxx1468256321.jpg","category":"Chicken","cuisine":"Japanese","recipe":{}}'
```
Response: `201 Created` with no body.

**Example: list saved recipes**
```
curl "https://<project>.supabase.co/rest/v1/saved_recipes?select=recipes(recipe)&client_id=eq.<clientId>&order=saved_time.desc" \
  -H "apikey: <publishable key>"
```
Response: `200 OK`
```json
[ { "recipes": { "recipe": { "id": "52772", "name": "Teriyaki Chicken Casserole", "ingredients": [ ... ] } } } ]
```

**Example: remove a saved recipe**
```
curl -X DELETE "https://<project>.supabase.co/rest/v1/saved_recipes?client_id=eq.<clientId>&meal_id=eq.52772" \
  -H "apikey: <publishable key>"
```
Response: `204 No Content`.

`clientId` is a random UUID the app creates once per browser and stores in `localStorage.cid`. There are no user accounts. A failed request returns a JSON error from PostgREST (for example `42703` when a column is missing, or `PGRST205` when the tables are not found).

## 7. Known bugs and limitations
Treat these as the current expectations. None of them stops the app from working.

| Area | Issue | Impact |
|---|---|---|
| Instructions | TheMealDB's instruction text is messy, so `buildStepList()` cleans it with heuristics: it drops numbering, headings, ALL-CAPS labels, lone words and short noun-only lines such as "Dutch oven". | A real step can be dropped by mistake if it is very short, has no ending punctuation and starts with a verb that is not in `ACTION_WORDS`. Section titles are only detected for Title Case lines ending in a colon. |
| Dietary tags | Estimated by keyword matching on ingredient names (`DIET_WORDS`). | Can be wrong. Users with allergies must check the ingredient list. |
| Saving | When a database request fails, the app falls back to the local list and shows no error message. | A user may think a save worked when it didn't reach the database. |
| Security | No accounts, and Row Level Security allows everyone to read and add saved rows. | Anyone with the public key can read every browser's saved list. This is acceptable for a class project but not for production. |
| Old saved data | Recipes saved before the field rename (`ing` to `ingredients`) have the old shape. | Opening one throws an error. Delete the saved row and save the recipe again. |
| Results | Each search shows at most 36 recipes. | Large result sets are cut off. |
| Browser data | Saved lists are tied to one browser's `localStorage.cid`. | Clearing site data or using another device shows an empty list. |
| Testing | Only checked by hand and in headless Chromium. | Safari and Firefox layouts may need small fixes. |

## 8. Road map
In rough priority order:

1. **Show errors for failed saves** and a retry option, so users know when the database wasn't reached.
2. **Automated tests.** Start with unit tests for `formatMeal()`, `getDiets()` and `buildStepList()` (they are pure functions and need no browser), then add browser tests for search and saving.
3. **User accounts** with Supabase Auth, so saved lists follow a person and can be made private with stricter policies.
4. **Better instruction cleanup.** Replace the heuristics with a fixed parser, or store cleaned steps in the database when a recipe is saved.
5. **Verified dietary data** instead of keyword guesses, for example from a nutrition API.
6. **Pagination** or "load more" for searches that return more than 36 recipes.
7. **Cross-browser testing** on Safari, Firefox and phones, and fixes found there.
8. **Move to a build setup** (for example Vite) and split `webapp.js` into modules if the project grows.

## Credits & License
Recipe data and images come from [TheMealDB](https://www.themealdb.com/). Released under the CC0-1.0 license (see `LICENSE`).

**Author**: Anna Lin