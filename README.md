# Sketch Hour

Timed drawing practice with your own references: class-style gesture sessions, a curriculum of 30 units with references made for it, Pinterest boards that refresh every day, a reference viewer with value studies, a Studio for composition and checking your drawings, a drawing timer and a practice log.

Everything runs on **GitHub**: the site is static files published with **GitHub Pages**, and a GitHub Actions workflow syncs your Pinterest boards and deploys the site. No other hosting is needed.

```
app/                          the website and the app; this folder is what gets published
  index.html                  home page
  curriculum/  handbook/  support/  about/  changelog/  privacy/  terms/   (each an index.html)
  404.html
  practice/index.html         the app itself, at /practice/
  assets/
    styles.css                fonts, colors, type and every app component (palette at the top)
    fonts/                    Nunito and Open Sans (SIL Open Font License), served from the site
    site.css                  layout for the website pages
    studio.css                the Studio tab (composition checker and sketch comparison)
    learn.css                 the Learn tab (curriculum and progress)
    curriculum.json           the curriculum: tracks, units, exercises, reference sets (generated, see section 6)
    app.js                    the app's script
    img/                      home page images: session.webp (hero), home-*.webp (cropped app panels), strip/ (reference thumbnails)
    og.png                    the 1200 x 630 picture shown when someone shares a link to the site
  refs/                       the curriculum's rendered reference images (WebP)
boards.json                   the Pinterest boards the site shows (edit this)
scripts/
  sync-boards.js              fetches the boards in boards.json (run by the deploy workflow)
  prefix-base.js              fixes links for a project site at /<repo>/ (run by the deploy workflow)
  lib/                        Pinterest board reader
tools/
  build_curriculum.py         the curriculum's text and structure; writes app/assets/curriculum.json and app/learn/
  learn-pages.json            each unit's lesson page address and last-changed date
  museum.json                 the Art Institute of Chicago works used as references
  refs/                       the 3D renderer that made app/refs/
test/                         fake Pinterest, tests, local preview server
.github/workflows/
  deploy.yml                  publishes to GitHub Pages on every push and once a day
  test.yml                    runs the tests on every push
```

## 1. Put it live

1. On GitHub, create an empty repository called **`sketch-hour`**. With GitHub Pro it can be private, but **the published site is public either way**.
2. In the new repository: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Push the project:

   ```bash
   cd sketch-hour
   git init -b main
   git add .
   git commit -m "Sketch Hour 0.1"
   git remote add origin https://github.com/<you>/sketch-hour.git
   git push -u origin main
   ```

4. Open the **Actions** tab and watch **Deploy to GitHub Pages**. When it finishes, the site is at `https://<you>.github.io/sketch-hour/` and the app at `https://<you>.github.io/sketch-hour/practice/`.

If the first run failed because Pages wasn't switched on yet, do step 2 and then **Actions → Deploy to GitHub Pages → Run workflow**.

A different repository name works too; the deploy workflow reads the site's address from GitHub and fixes the links to match.

## 2. Your Pinterest boards

The boards the site shows are listed in `boards.json`:

```json
{
  "boards": [
    { "url": "https://www.pinterest.com/<username>/<board>/", "name": "100 heads" }
  ]
}
```

- `name` is optional; without it the board's Pinterest name is used.
- Add or remove boards, commit and push. The site updates in a minute or two.
- The deploy also runs **once a day** (03:23 UTC) to pick up pins you've saved. Run it any time from **Actions → Deploy to GitHub Pages → Run workflow**.
- Boards must be **public** on Pinterest. Pinterest shares the **newest 50 pins** of each board (the run warns when a board has more).
- If Pinterest refuses a board on a given day, the site keeps the copy that's already live, and the run shows a warning. A board that has never synced is skipped.

**Know the limits of this:**

- The sync reads the feed behind Pinterest's embeddable board widget (newest 50 pins), with the board's RSS feed (newest 25 or so) as a fallback. That isn't an official API. Pinterest blocked the web-app endpoints this used before (they answer 403 since autumn 2026) and can change these feeds too, without notice. If that happens, the boards stay as they were last synced; `scripts/lib/pinterest-public.js` is the file to fix.
- Pinterest's terms don't allow scraping. Fine for practicing from your own boards; for the public, paid version, plan to replace it with each user's own boards through Pinterest's official API, which needs a server (see section 8).
- Every visitor sees these boards, because the pin list is published with the site. The images load from Pinterest; they aren't copied into the repository.
- GitHub turns off scheduled workflows in **public** repositories after 60 days without activity. Push a commit or run the workflow by hand to restart it.

## 3. Before you share the link

- [x] Contact address: `hello@sketchhour.com` on the Support, Privacy and Terms pages. Cloudflare Email Routing forwards it to Gmail, and Gmail sends replies as hello@ through Gmail's own mail server. Keep the DMARC record at `p=none` while replies go through Gmail; a stricter setting would send them to spam.
- [ ] Have the Privacy and Terms pages reviewed. They describe what the code does in plain language but weren't written by a lawyer, and EU rules (GDPR) apply to visitors from Sweden and the rest of the EU.
- [ ] Check that the name and a domain are free to use (a web search found no drawing app called Sketch Hour, but that isn't a trademark search).
- [ ] Choose a license if the repository is public (none is included, which means all rights reserved).

## 4. Custom domain (optional)

**Settings → Pages → Custom domain**, then add the DNS records GitHub shows you (the site uses sketchhour.com, registered at Cloudflare). Nothing in the code needs to change: the deploy workflow notices the site now lives at the domain root.

## 5. Editing

- **Colors:** the PALETTE block at the top of `app/assets/styles.css` names the five colors plus the near-black `--ink`, and the ROLES block below it says which color does what, including the highlight gradient `--grad`. Dark mode has its own block under that.
- **Fonts:** Nunito 700/800 (headings, navigation, buttons) and Open Sans 400/600 (text) are in `app/assets/fonts/`; each file is a variable font covering both weights. The website's type scale is at the top of `app/assets/site.css`. The files are Latin and Latin Extended only, with their licences. They're served from the site, so visitors' browsers don't contact Google.
- **Website pages** are plain HTML. Keep links starting with `/` (for example `/handbook/`); the deploy workflow adds the `/sketch-hour` part. The header and footer are repeated in each page, so change them everywhere with search and replace across `app/**/*.html`.
- **Home page images** in `app/assets/img/`: `session.webp` is a full 1600 × 1000 capture; the `home-*.webp` files are crops of single panels taken at 2× so their text stays readable; `strip/` holds 360px-tall thumbnails of the photo references. The people in those photos need to sign releases before the images are used in paid marketing.
- **Link preview:** every page points `og:image` at `https://sketchhour.com/assets/og.png`. If the domain changes, change that address in each page's head.
- **Colours on the website** follow 60-30-10: off-white page, linen bands and cards, dusk blue for buttons, links and the shortcuts band. The rules are at the top of `app/assets/site.css`.
- **Changelog:** add a new section at the top of `app/changelog/index.html` for each release.
- **Curriculum:** see section 6.

## 6. The curriculum

The Learn tab and the `/curriculum/` page both read `app/assets/curriculum.json`. Don't edit that file by hand; it's generated, and the deploy regenerates it on every push:

```bash
python3 tools/build_curriculum.py
```

- **The text is written in Notion** ("Sketch Hour — Learn Curriculum", one page per track). `tools/notion_import.py` turns those pages into `tools/curriculum-content.json`, which is the source the build reads: tracks, units, steps, exercises, the "Before you move on" questions and the suggested path. Write the text in our own words; units that use a method from [Drawabox](https://drawabox.com/) credit it with links. Progress is saved by exercise ID (`per-1a`, `per-1b`…); the import keeps IDs when an exercise keeps its title or its place, and lists anything that would lose progress.
- **Drawings for a unit** go in `app/assets/img/learn/`, named by unit ID, and appear on the unit page by themselves after the next push:
  - `fig-1-guide.webp`: the hand-drawn guide sheet, 2:1 landscape (for example 1600 × 800). Black lines on transparent, or drawn on cream paper for value and color.
  - `fig-1-clip.mp4`: a short demo time-lapse, muted, under 1 MB if possible; `fig-1-clip.webp` is its still.
  - `fig-1-step-1.webp`, `fig-1-step-2.webp`…: square sketches for the "How to do it" steps, in order.
- **Museum references** are listed in `tools/museum.json` by Art Institute of Chicago artwork and image IDs. They're public-domain works the museum releases as CC0, and they load from the museum's image server, so they don't take space in the repository.
- **Rendered references** are in `app/refs/` (about 4 MB). To change or add some, edit `tools/refs/poses.js` or `tools/refs/jobs-all.js`, then run `cd tools/refs && npm install && npx playwright install chromium && npm run render`, and rebuild the curriculum.
- The same command updates the `/curriculum/` web page (the part between the `generated:curriculum` comments).
- **Lesson pages for search:** the same command also writes one public page per unit at `/learn/<slug>/` (for example `/learn/figure-drawing-gesture/`), with the goal, guide drawing, steps, exercises and questions as plain HTML, structured data, and a button into the app. Search engines can't see the app's `#learn/…` views (everything after `#` is one page to them), so these pages are what gets found and shared. Their addresses and last-changed dates live in `tools/learn-pages.json`: an address is set once and stays even if the unit is renamed, so links keep working. The command also adds them to `sitemap.xml`. Drawings with good alt text are what make these pages worth ranking.
- Progress is stored in each visitor's browser, like the rest of their data. Accounts that keep progress across devices need a server (see section 8).

## 7. Preview locally

```bash
node scripts/sync-boards.js     # optional: fetch your boards into app/data/boards.json (not committed)
node test/dev-server.js         # http://localhost:4280, app at /practice/
```

The preview server answers like GitHub Pages: folders open their `index.html`, and missing pages show `404.html`.

**Tests:** `node --test test/sync.test.js test/api.test.js` (board sync and the board API against a fake Pinterest, link prefixing). GitHub Actions runs them on every push.

**In-browser tests:** `node --test test/browser/*.test.js` drives the app in Chromium with Playwright: the practice log across tabs, timer entry, board loading, Pinterest links, player focus, Learn credit, Analyze wording, Two points by keyboard, phone layout, the Studio downloads, and touch in the session player and reference viewer (pinch, double tap, pan, swipe and cancelled gestures, sent as multi-finger touch through Chrome's DevTools protocol) at phone sizes in portrait and landscape. Simulated touch is not a real phone: check iOS Safari and Android Chrome by hand after touch changes. They need Playwright (`npm i -g playwright && npx playwright install chromium`, or `CHROME_PATH=/path/to/chrome`) and skip without it. Pinterest and the board API are faked; museum images on Learn pages load from the museum as usual.

## 8. What GitHub Pages can't do

GitHub Pages only serves files. The one thing that needs a server today, reading visitors' own Pinterest boards, runs on Azure (section 10). Still missing:

- signing in with Pinterest, accounts, and payments for paid features,
- sharing a library or curriculum progress between devices (everything a visitor adds stays in their browser).

## 9. Photo library on Azure (pilot)

`tools/azure/setup-library.sh` sets up storage for your own pose and portrait photos. Run it once in **Azure Cloud Shell** (portal.azure.com, the `>_` button at the top, choose Bash):

```bash
# upload setup-library.sh with the Manage files button, then:
ALERT_EMAIL=you@example.com bash setup-library.sh
```

It shows the subscription and names it will use and asks before creating anything. Running it again is safe.

| What | Name | Notes |
|---|---|---|
| Resource group | `rg-sketchhour` | Sweden Central |
| Storage account | `sketchhour` + 6 characters | Standard, locally redundant |
| Container `web` | web-size copies (WebP, about 1600px) | public by address, can't be listed |
| Container `originals` | full-size files | private, moves to the Cool tier after a day |
| Soft delete | 7 days | for photos and containers |
| Budget | `sketchhour-monthly`, 500 a month | in the billing currency (SEK here, about 50 USD; raise it as services are added); emails at 50, 80 and 100 % of actual cost, and when the forecast passes 100 % |

Change the defaults by putting them in front of the command, for example `BUDGET=1500 LOCATION=northeurope ALERT_EMAIL=… bash setup-library.sh`.

Upload from your computer with [azcopy](https://learn.microsoft.com/azure/storage/common/storage-use-azcopy-v10); the script prints the exact commands at the end. Give a web file a new name whenever its picture changes, because browsers are told to keep each one for a year.

Anyone who has a photo's address can open it, which is what the site needs. The full-size originals stay private.

**Credits:** startup credits are used up at normal pay-as-you-go prices, so a budget alert means real use of your credits. Not every sponsorship subscription supports budgets yet; if the last step fails, the script says so and you can watch spending under **Cost Management + Billing** in the portal instead (older sponsorships show it at microsoftazuresponsorships.com/usage). Credits and their expiry dates are on the Microsoft for Startups dashboard.

## 10. Board API on Azure (visitors' own Pinterest boards, beta)

Browsers can't read Pinterest boards directly, so **Sources → Add your board** asks a small server: an Azure Function in `api/`. It answers `GET /api/board?url=<board link>` with the board's name and pins, using the same reader as the daily sync (`scripts/lib/pinterest-public.js`). The app keeps the result in the visitor's browser.

- Only `https://sketchhour.com`, `https://www.sketchhour.com` and the local preview may call it (the `ALLOWED_ORIGINS` setting, plus Azure's CORS list).
- Each board is kept in memory for 15 minutes, and one visitor can add 30 boards per 10 minutes. Like the daily sync, it gets the newest 50 pins of a board.
- `tools/azure/pinterest-check.sh [username/board]` (read-only, run it in Cloud Shell) shows what each Pinterest feed answers, for when boards stop loading.
- The app finds the server through `<meta name="sh-api">` in `app/practice/index.html`; the same address is in that page's `connect-src`. If the address changes, change both.

**Build and deploy.** `bash tools/azure/build-api.sh` makes `dist/sketchhour-api.zip` (needs Node 20+). Upload that zip and `tools/azure/setup-board-api.sh` to Cloud Shell and run `bash setup-board-api.sh`. The first run creates the function app (Flex Consumption, Node 22) in `rg-sketchhour`; later runs only deploy the new zip. At the end it fetches the site's own board as a test.

**Beta, and why.** The reader uses Pinterest's website data, not their official API, and Pinterest's terms don't allow automated collection without their permission. Before the paid launch, switch to the official API (Sign in with Pinterest), which needs Pinterest to approve the app at developers.pinterest.com.
