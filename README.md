# Carousel From Post

Send a full post to a Telegram bot and get back Instagram and LinkedIn carousel slides. No AI is involved: a plain rule-based splitter cuts the post into slides, you edit them by replying in Telegram, and a headless browser renders the result.

- Eight designs (classic, minimal, cartoon, bold, pixel, terminal, sunset, lilac) and saved colour styles
- Style recommender: send `style?` (or start a post with `style: auto`) and it suggests a design with the reason, using plain rules
- Portrait, square and story sizes, plus a vector PDF for LinkedIn
- Edit before rendering: change, delete, move or add slides, pick icons and colours
- Caption with hashtags, and a history log in n8n
- 25 original line icons chosen automatically from the slide text
- Runs as a small Docker service next to n8n

![Designs](docs/designs.png)
![Colour combinations](docs/colour-combinations.png)

**Stack:** Node.js, Playwright (Chromium), Docker, n8n, Telegram Bot API.

Built by Ann Chisom Sokwue ([annchisom.com](https://annchisom.com)). Licensed under MIT.

## Quick start (local)

```
npm install
npx playwright install chromium
node post-to-slides.js examples/post1.txt slides.json
node render.js slides.json out
```

For the server, copy `.env.example` to `.env`, set `API_KEY`, and run `node server.js`.

---

# Instagram carousel renderer

Turns a JSON file of slide text into PNG slides (portrait 1080x1350, square 1080x1080, story 1080x1920) and a PDF for LinkedIn.

## From a full post (no AI involved)

Paste the whole post into a text file and run:

```
node post-to-slides.js post.txt slides.json
node render.js slides.json out
```

The splitter uses plain rules: the first sentence becomes the cover, "Label: text" bullets become numbered slides, short bullets become a list slide, short standalone lines become quote slides, long paragraphs are cut into slides, and a call to action is added at the end. Your signature lines are removed. It warns when the result has more than 10 slides. Options: `--handle @name`, `--cta "Title"`, `--cta-text "Line"`, `--button "Text"`, `--theme dark|light|teal`.

A carousel works best from a short post. Trim a 350-word post to about 150 words first. Always read the generated `slides.json` before rendering, because rules cannot judge what is important.

## Run it

```
npm install
npx playwright install chromium
node render.js slides.json out
```

Slides are written to `out/portrait/slide-01.png` and so on (one folder per size), plus `out/carousel.pdf`. Pick sizes with `--sizes portrait,square,story`. Exit code 2 means a slide still overflowed after the text was shrunk, so shorten it.

## slides.json

```
{
  "meta": { "handle": "@sonwailabs", "theme": "dark" },
  "slides": [ { "layout": "cover", "title": "..." }, ... ]
}
```

Themes: `dark`, `light`, `teal`. Set one in `meta` and override it on any slide with `"theme"`.

| Layout | Fields |
| --- | --- |
| `cover` | `kicker`, `title`, `subtitle` |
| `content` | `number` or `kicker`, `title`, `text` |
| `list` | `kicker`, `title`, `items` (array) |
| `quote` | `text`, `by` |
| `cta` | `title`, `text`, `button` |

Wrap words in `**double asterisks**` inside `text` or list items to highlight them in the accent colour.

## Change the look

- Colours: edit `THEMES` at the top of `render.js`.
- Your own font: put `.woff2` files in a `fonts/` folder named like `Brand-400.woff2` and `Brand-700.woff2`. They are embedded automatically.
- Layouts: edit the `layout()` function and the `CSS` string.

## Use it from n8n

1. A trigger (form, Telegram, Notion row) provides the slide text as JSON.
2. An approval step lets you read and edit the text.
3. A Code or HTTP node writes the JSON to `slides.json` on the VPS and runs `node render.js` (Execute Command node, if available on your n8n).
4. A Read Binary Files node loads the PNGs, then send them to Telegram or save them to storage.
5. Post by hand, or use the Instagram Graph API for auto-posting (needs a Business or Creator account linked to a Facebook Page and a Meta app; check Meta's current publishing rules and limits).

## Run it as a server for n8n

`server.js` lets n8n call the renderer over HTTP.

```
npm install
npx playwright install --with-deps chromium
API_KEY=a-long-random-secret node server.js
```

- Listens on `127.0.0.1:3100` by default. Change with `HOST` and `PORT`. If n8n runs in Docker, it cannot reach `127.0.0.1` on the host, so bind to the Docker bridge address or use the host's address, and block the port from the public internet with your firewall.
- Every request except `/health` needs the header `x-api-key: <API_KEY>`.
- `POST /split` with `{"post": "..."}` returns the slide JSON.
- `POST /render` with `{"slides": {...}}` or `{"post": "..."}` returns base64 PNGs.
- Keep it running with pm2 or a systemd service.

## n8n workflow "Carousel From Post"

1. Send the full post to your bot on Telegram.
2. The workflow splits it into slides and sends you the slide text with Render and Cancel buttons.
3. After you approve, it renders the slides and sends them back as PNG files, in order.

Before you publish the workflow, create a new Telegram bot with BotFather and use its credential (a Telegram bot can only point to one trigger at a time), set your Telegram user ID on the trigger, set the two server URLs, and create the credential for the server key.

## Colours

Start your post with colour lines, then a blank line, then the post:

```
bg: beige
accent: burnt orange

Your post starts here...
```

- Use a colour name (beige, cream, burnt orange, terracotta, rust, mustard, olive, green, teal, navy, brown, black, white and a few more) or a `#RRGGBB` code.
- You only need `bg` and `accent`. Text, muted text and lines are worked out so the text stays readable. You can also set `ink`, `muted` and `line`.
- `theme: sand` or `theme: terracotta` gives you a ready-made beige and burnt orange look. The others are `dark`, `light` and `teal`.
- In `slides.json`, the same colours go in `meta.colors`, or in `colors` on a single slide.
- Colours must be `#RRGGBB`. Anything else is ignored.

## Install on the VPS with Docker (next to n8n)

1. Copy the `carousel` folder to `/opt/n8n/carousel` on the VPS.
2. Add the lines from `compose-snippet.yml` under `services:` in `/opt/n8n/docker-compose.yml`.
3. Add `CAROUSEL_API_KEY=your-long-random-secret` to `/opt/n8n/.env`.
4. Run, one at a time: `cd /opt/n8n`, `docker compose build carousel`, `docker compose up -d carousel`.
5. Check it: `docker compose logs carousel` should say "carousel server on http://0.0.0.0:3100".
6. In the n8n workflow, set the Chat Server URL to `http://carousel:3100/chat`, and use the same secret in the "Carousel Server Key" credential.

The service has no `ports:` line on purpose, so it can only be reached from inside Docker, not from the internet. Do not run compose from `/docker/n8n`.

## Icons

Each slide gets an icon that matches what it says. The slide title is checked first, then the rest of the text: "Email to record" gets an envelope, "Deadline tracking" a calendar, "Billing runs" a receipt, "Audit trail" a shield. If nothing matches, it uses a lightning bolt.

- The icons are original line drawings in `icons.js`. Add your own by adding its shapes to `ICONS` and keywords to `RULES`.
- To force an icon in `slides.json`, set `"icon": "lock"` on a slide.
- To turn icons off, set `"icons": false` in `meta`.
- Available names: mail, folder, doc, calendar, clock, check, shield, receipt, coins, bell, users, chart, lock, sliders, search, chat, bolt, sync, target, phone, warning, scale, building, list, arrow.

### Choosing an icon from your post

Add `{icon: name}` at the end of a bullet, a paragraph or the first line of your post, and that slide uses that icon. The tag is removed from the slide text.

```
- Deadline tracking: alerts at 30, 14 and 3 days {icon: bell}
```

## Telegram chat flow (edit, caption, history)

The server has a `/chat` endpoint that the n8n workflow uses. Send a post to your bot and you get a numbered preview. Reply with edits until it looks right, then `ok`.

| You send | What happens |
| --- | --- |
| a full post | split into slides, numbered preview |
| `3: New title | New body` | change slide 3 (without the `|` only the main text changes) |
| `delete 4` | remove slide 4 |
| `move 5 to 2` | reorder |
| `add after 3: Title | Body` | insert a slide |
| `icon 3 bell` | choose an icon |
| `bg beige`, `accent burnt orange` | colours (name or #RRGGBB) |
| `style sonwailabs` | saved style |
| `sizes portrait square story` or `sizes all` | choose sizes |
| `ok` | render: PNGs for every size, the PDF, then a caption |
| `cancel`, `help` | drop the draft, show commands |

Drafts are kept for 24 hours in the `/data` volume.

### Saved styles
`styles.json` holds saved looks. `sonwailabs` is beige and burnt orange with your handle and closing slide. Put `style: sonwailabs` on the first line of a post. Colour lines under it override the style. Add more styles by copying the block.

### Sizes and PDF
`sizes: all` at the top of a post gives portrait, square and story. Story slides keep text out of the top and bottom areas that Instagram covers with buttons. The PDF (made from the first size) is a vector file you can upload straight to LinkedIn as a document post.

### Caption
After rendering you get a caption: your post text without the signature and hashtags, plus up to six hashtags picked by keywords. It is rule-based, not AI.

### History
Every render adds a row to the n8n data table "Carousel History" (date, title, slides, sizes, style).

## Designs (different looks, not just colours)

Put `design: minimal` (or `cartoon`, `bold`, `classic`) at the top of a post, or send `design cartoon` in Telegram while editing. In `styles.json` a style can carry `"design": "cartoon"`.

- `classic`: the icon badge look.
- `minimal`: lots of white space, no icons, thin lines, quiet type.
- `cartoon`: yellow and blue, thick outlines, hard shadows, rounded stickers.
- `bold`: black with lime, big uppercase type, square blocks.

With no colours chosen, each design uses its own palette. If a style or colour lines are set, those colours are kept and only the look changes. Send `theme reset` to go back to the design's own colours.


## Pixel design

Blue and near-black slides, a pink `{ swipe }` tag, pixel headlines. The pixel lettering is Pixelify Sans (SIL OFL), included as `fonts/Pixel-500.ttf`. If the file is removed, headlines fall back to the Brand font. Use it with `design: pixel` in a post, `design pixel` in Telegram, or `style: auto` to let the recommender choose.

## Extra slide types

Add them in Telegram with `add after N:`
- `stat Track record | 28,000+ = in volume ; 200 = users` big numbers (up to 3)
- `note Quote text | Source` sticky-note quote
- `awards Wins | 1st place / Event ; Grant / Programme` star list (up to 6)

In `slides.json` they are layouts `stat` (`stats: [{value,label}]`), `note` (`text`, `by`) and `awards` (`items: ["Name | sub"]`).

## Photo backgrounds

Any slide can use a photo as its background (shown in black and white with a dark overlay so text stays readable).
- In `slides.json`: `"photo": "cover.jpg"` on a slide.
- Add `"photoStyle": "light"` for a bright photo with dark text.
- In Telegram: `photo 1 cover.jpg light` makes it bright. `photos` lists what is available, `photo 1 cover.jpg` sets slide 1's background, `photo 1 off` removes it.
- Where photos live: `photos/` locally, or `/data/photos` in Docker (`PHOTOS_DIR` overrides). Copy one in with `docker cp me.jpg n8n-carousel-1:/data/photos/` (create the folder first with `docker exec n8n-carousel-1 mkdir -p /data/photos`). Files up to 8 MB; .jpg, .png and .webp.
- Works in every design. Looks best on the cover, a story slide and the closing slide, as in the sample carousel.


## Stickers
A sticker is a cut-out picture (transparent PNG) placed on a slide with a white outline. Put the PNG in the photos folder, then send `sticker 1 name right` (left, right or center; add `big` or `small`). `sticker 1 off` removes it. In JSON: `"sticker": "name", "stickerPos": "r|l|c", "stickerSize": "big|small"`. It works together with photo backgrounds.
