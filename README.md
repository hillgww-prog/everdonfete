# Everdon Grand Fete (`everdonfete.org`)

Static website for **Everdon Grand Fete**, rebuilt from WordPress to run **100% free on GitHub Pages** with zero database, zero plugins, and zero hosting fees.

## Key Features

- **Faithful visual design** — Preserves the classic *Book Lite* serif typography, bluebell woodland hero banner, drop caps, ornaments, 3-column homepage cards, 4-column photo gallery with interactive lightbox, and 3-column footer (with live Latest News, Constitution PDF, and Everdon map).
- **Automatic UK August Bank Holiday date** — Automatically calculates the **last Monday in August** in UK time (`Europe/London`) and rolls forward to next year's date starting the day after the Fete. Works both in the browser (`assets/js/fete-date.js`) and at build time (`scripts/build.mjs`), plus an annual September 1st GitHub Actions rebuild.
- **Preserves existing URLs** — All page and news URLs (`/about-everdon-fete/`, `/the-stalls/`, `/sponsors/`, `/gallery/`, `/news/`, `/donate-to-everdon-fete/`, `/the-dog-show/`, and every past news post) stay identical so existing links and bookmarks keep working.
- **Zero dependencies** — Built with plain HTML, CSS, vanilla JavaScript, and a single built-in Node.js build script (`scripts/build.mjs`).

---

## How to Add a News Story (1–2 times a year, no coding needed)

You have **three** easy, 100% free ways to add a news story — pick whichever feels easiest:

### Option 1: GitHub Issue Form (Easiest — built right into GitHub)
1. Open this repository on GitHub and click **Issues → New Issue**.
2. Choose **Publish a News Story**.
3. Enter the **Story Headline**, **Author Name**, and **Story Content** (you can drag and drop photos straight into the text box!).
4. Click **Submit new issue**.
5. Within ~1 minute, GitHub Actions automatically saves the story into `content/news/`, downloads any attached photos, rebuilds the site, updates **Latest News** in the footer, and publishes it live. *(Only repository owners/collaborators can trigger publishing.)*

### Option 2: Pages CMS (Free WordPress-like visual editor)
This repository includes a `.pages.yml` config for [Pages CMS](https://pagescms.org/) (free & open-source):
1. Visit [app.pagescms.org](https://app.pagescms.org/) and sign in with GitHub.
2. Select this repository.
3. Click **News Stories → Add an entry** to write with a visual editor and upload photos, or open **Site Settings** to update the yearly Sponsors or Stalls lists.

### Option 3: Direct Markdown file on GitHub
1. Open the [`content/news/`](content/news/) folder on GitHub and click **Add file → Create new file**.
2. Name it `YYYY-MM-DD-short-title.md` (for example `2027-03-01-save-the-date.md`).
3. Paste:
   ```markdown
   ---
   title: "Save the Date — August 30th 2027"
   date: "2027-03-01"
   author: "Katy Hill"
   ---

   Plans are underway for this year's Everdon Grand Fete!
   ```
4. Click **Commit changes** — GitHub Pages automatically rebuilds and publishes in ~20 seconds.

---

## Updating Sponsors or Stalls

Edit [`content/site.json`](content/site.json) directly on GitHub (or via Pages CMS) to update the Sponsors list, Stalls list, or Gallery photos, then commit.

---

## Free Hosting Setup on GitHub Pages

1. Push this repository to a **public** GitHub repository (GitHub Pages is free for public repositories).
2. In GitHub, go to **Settings → Pages**:
   - Under **Build and deployment → Source**, select **GitHub Actions**.
3. The site will automatically deploy to `https://hillgww-prog.github.io/everdonfete/`.
4. **When ready to switch `everdonfete.org` over from WordPress**:
   - Add a file named `CNAME` in the root of this repository containing a single line:
     ```
     everdonfete.org
     ```
   - At your domain registrar, point the DNS `A` records for `everdonfete.org` to GitHub Pages' four IP addresses:
     - `185.199.108.153`
     - `185.199.109.153`
     - `185.199.110.153`
     - `185.199.111.153`
   - Point `www` (`CNAME`) to `hillgww-prog.github.io`.
   - In **Settings → Pages**, tick **Enforce HTTPS** for free automatic SSL.

---

## Local Preview

```bash
node scripts/build.mjs
python3 -m http.server 8080 --directory dist
```

Then open `http://localhost:8080`.
