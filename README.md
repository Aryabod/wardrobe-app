# Wardrobe

A phone app that picks what to wear each day from the clothes that are clean, today's weather and the occasion. It also keeps track of laundry and ironing. Made for one person's wardrobe, menswear only.

<p>
  <img src="docs/today.webp" width="24%" alt="Today: the weather and an outfit with a black coat, olive sweater, navy jeans and brown boots">
  <img src="docs/wardrobe.webp" width="24%" alt="Wardrobe: all clothes, each with its number of wears since the last wash">
  <img src="docs/care.webp" width="24%" alt="Care: three pieces waiting in the laundry">
  <img src="docs/shop.webp" width="24%" alt="Shop: ideas for clothes to buy within a budget">
</p>

*Screenshots from the iPhone simulator. The clothes, weather and suggestions are sample data.*

## What it does

- **Today's outfit:** one suggestion for the office, a normal day or going out. Each style, such as elegant or sporty, has its own rules. Accept it, ask for another, or swap a single piece. It can also be built around one piece, or for plans such as "dinner, then a walk". In the evening, tomorrow's outfit can be picked.
- **Diary:** every worn outfit is kept and can be worn again. If nothing was logged, the app asks about it once the next day.
- **Your taste:** two pieces that clash are never combined again, and saying twice in a row that you were too cold makes the next outfits warmer.
- **Adding clothes:** from a photo, which gets its background removed and its tags filled in, or from a description such as "black puffer jacket", which gets an example picture in the right colour. A piece with a name, such as a football jersey, keeps it, is drawn in its own colours and pattern, and can be looked up on the web to pick the right version. Every tag can be edited.
- **Lookbook:** photos of your own outfits teach it your style. A picture of an outfit you like can be copied with your own clothes.
- **Mirror check:** a photo before you leave gives one change, or none. It is not saved.
- **Laundry:** each type has a wear limit, for example 1 for a t-shirt, 3 for a sweater and 4 for jeans. Clothes at their limit are left out of outfits until they are washed. So is what is lent out or stored.
- **Ironing:** a list of what was washed and not ironed yet, with a Google Calendar reminder for Saturday that stays up to date.
- **Shopping:** ideas for pieces that add new outfits within a budget, and a check of a photo from the shop against what you already own, shown in outfits with your own clothes.
- **Your data:** everything can be exported to a file and imported again.

## How it works

Plain JavaScript modules, HTML and CSS. No framework, no build step and no packages to install.

- `app/core/` holds the rules: laundry, ironing, outfit scoring, wardrobe gaps. It does not depend on the platform.
- `app/platform.js` is a thin wrapper around the platform: database, photo storage, language model, web search and calendar.
- `app/views/` holds the screens.
- `app/cutout/` removes photo backgrounds on the device itself, with a small U²-Net model.

An outfit is chosen in two steps. The scoring rules first rank the clean clothes by weather, season, occasion and when they were last worn, and leave out what does not suit the day or the style. The language model then combines the best ones into outfits. If it can't be reached, the rules pick an outfit on their own.

## Running it

The app runs as a private [Claude artifact](https://support.claude.com/en/articles/17153992-what-are-artifacts-and-how-do-i-use-them), which provides the storage and the language model. Opened on its own, the page has no data to work with.

Everything in `app/` is published as one artifact, with `index.html` as its page. It has to declare these capabilities:

```json
{
  "db": { "rules": [{ "path": "", "read": "owner", "write": "owner" }] },
  "assets": {},
  "sample": { "images": true, "webSearch": true },
  "mcp": { "servers": [{ "server": "Google Calendar", "tools": ["list_events", "create_event", "update_event", "delete_event"] }] },
  "downloads": {},
  "ui": { "claims": "all" }
}
```

Without the calendar everything else still works. To move to another account, save a backup in Settings and load it there.

The tests run anywhere with a recent version of [Node.js](https://nodejs.org) (written with version 24):

```bash
npm test
```

One of them, `test/quality.test.js`, looks at the outfits themselves: for every occasion, style and kind of weather, also after many taps on "Not this", nothing may be wrong for the weather, too casual or out of style. What suits a style was judged separately from the rules, for every kind of clothing.

## Credits

Parts of the clothing vocabulary, scoring and prompts are adapted from [Wardrowbe](https://github.com/Anyesh/wardrowbe) (MIT). The licences of the background remover and the sources of the example pictures are in [NOTICE](NOTICE).
