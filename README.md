# Porsche 3D Showroom

Explore six Porsche models in a scroll-driven Three.js showroom. Ride the lift, swipe between cars and select a part to customise it. This is an independent concept with no affiliation to Porsche AG.

![Red Porsche 911 in the interactive showroom](public/preview.jpg)

## Run locally

Use Node.js 24 and npm. The car models and wheels are included in `public/cars/`.

```sh
npm ci
npm run dev
```

Open [localhost:5911](http://localhost:5911). Try [the Taycan wheels](http://localhost:5911/#taycan/wheels) to jump straight to a part.

## Production build

```sh
npm run build
npx vite preview
```

Serve the contents of `dist/` on a static host. For absolute social preview links, set the `SITE` environment variable to the full deployment URL including its trailing slash before building.

## The five scenes

1. **The car and its details.** The car in the middle, four numbers around it with lines to the parts they belong to.
2. **Scroll: it rides down.** The platform sinks through the floor and the lights come on below.
3. **Swipe: the whole range.** Six cars on an oval. The next and previous car show at the edges in their own colour.
4. **Select: it all opens.** Doors, bonnet and rear open, the specifications appear.
5. **Click a part: change it.** Paint, wheels, brakes, cabin, lights, boot, engine or battery. A new paint also repaints the room.

## Links to a car or a part

Add the name to the address: `#taycan` opens that car, `#taycan/wheels` opens its wheels, `#911/engine` and `#macan/battery` work the same way. The Back button closes the part, then the car.

## Where things are

| To change | Look in |
| --- | --- |
| Numbers, colours, wheels, texts for each car | `src/data.js` |
| Camera position for each scene and part | `src/views.js` |
| Scenes, opening, swiping | `src/main.js` |
| Words and buttons on screen | `src/ui.js`, `src/site.css` |
| Building, floor, lights | `src/stage.js`, `src/looks.js` |
| Shape of a car | `tools/cars/<car>.mjs` |

## Rebuild

- One car after a shape change: `node tools/build-car.mjs 911`
- The single file: `node tools/pack.mjs dist/showroom.html`
- The web folder: `npx vite build`, then copy `dist/`
- Tab icon and link picture: `node tools/brand.mjs <folder>`
- The film: `bash tools/make-film.sh out.mp4`

## Checks

The browser checks use Windows browser paths in `tools/chrome.mjs`. Each line opens the finished site in a hidden Chrome window and says `ok` or `FAIL`. Put `EDGE=1` in front to use Edge, `DGPU=1` to use the NVIDIA chip.

| What it checks | Command |
| --- | --- |
| Mouse, keys, touch, window sizes, less motion, reload | `node tools/live2.mjs <file> <folder> hands`, `touch`, `resize`, `calm`, `reload` |
| Back button and links | `node tools/links.mjs <file> <folder> back`, `link`, `reload`, `hand`, `lost`, `phone` |
| Every option, every dot on a car | `node tools/tour.mjs <file> <folder> opts 0`, `dots 0` (0 to 5 is the car) |
| Clicks on the car, landing, older graphics chips, battery saver | `node tools/odd.mjs <file> <folder> click`, `land`, `formats`, `saver` |
| Slow or broken internet (web folder) | `node tools/net.mjs <web folder> <folder> slow`, `flaky`, `gone`, `deep`, `off` |
| Speed (run alone) | `node tools/live.mjs <file>`, `node tools/start.mjs <file>`, `node tools/hitch.mjs <file>` |

## Credits and limitations

- The cars are modelled by code from Porsche's published pictures and measurements. They are not Porsche's own 3D files.
- Specifications come from Porsche's model pages, options from its configurator. The 718 can no longer be configured there, so its options come from what Porsche's option pages still show in search.
- Paint colours, wheel shapes and wheel finishes are close, not exact.
- Not connected to Porsche AG. Ask Porsche before using the name in public.
