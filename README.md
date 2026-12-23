# Hógömb

**A snow globe that grows from a name, and writes your message in its snow.**

[Open it](https://lovi78.github.io/hogomb/) · [Magyarul](#magyarul)

![A snow globe is shaken; the snow swirls up and settles into the words "Merry Christmas, everyone!"](docs/hogomb.webp)

Type somebody's name and a small world grows for them: a village on the plain, a mountain hamlet, a northern harbour or a little town, at one of five hours of the day. The same name always grows the same globe. Add a message, copy the link and send it. They shake the globe, and the snowflakes gather into your words before they fall back onto the roofs.

(*Hógömb* is Hungarian for snow globe. Say *HOH-gumb*.)

![Six globes: Yuki, Anna, Kristóf, Emma, Bence and Fanni](docs/names.jpg)

## Things to try

- **Drag** to turn it. Turn it upside down and wait: the snow gathers in the dome.
- **Jerk** it back and forth, double-click, press space, or shake your phone.
- **Wind the brass key.** Each name has its own tune, built from its letters. When the spring runs down, the music slows and stops.
- **Look at the church clock.** It shows the right time.
- **Scroll in and search.** Somebody is hiding in every globe. There are eleven of them, and some are rare.

![A whale under the ice, a fox, a cat on a roof, a sleigh, a snowman and a sleeping dragon](docs/guests.jpg)

## How it works

Plain JavaScript and WebGL2. There are no libraries, no image, model or sound files, and no build step. Everything you see and hear is computed when the page opens.

| | |
|---|---|
| **Water** | A Navier–Stokes solver on a 24³ grid, inside a sphere with a floor. Sliding a real globe stirs nothing, because pressure cancels it; twisting does. The solver does nearly the same, so shaking here adds a few whirls of its own. |
| **Snow** | 24,000 flakes, 13,000 on phones. A flake is either in the water or part of the snow cover, never both and never neither. When the roofs go bare, that is the snow you see swirling. |
| **Writing** | The message is drawn once, off screen. Its pixels become places, and flakes are pulled to them by springs. |
| **World** | The name seeds an integer random generator, which places hills, ponds, houses, roads, rails and trees so that nothing overlaps. |
| **Light** | Moonlight has a shadow map. Lamp and window light is traced across the ground once, with shadows, when the world grows. |
| **Glass** | The inside is rendered first, then seen through a magnifying ball with a bent rim, reflections and a trace of colour fringing. |
| **Music** | A sixteen-bar tune on synthesised steel teeth. Their overtones are those of a clamped bar, which is why it sounds like a music box and not a bell. |

It runs at 60 frames per second at 2530 × 1581 on an Apple M3 Pro, the only machine it has been measured on. If a computer cannot keep up, the page lowers its resolution.

## Privacy

There is no server, account, cookie or tracker. Your browser remembers the language and whether the music is on, and nothing else. The name and message travel in the part of the link after `#`, which browsers do not send to the host. The link is encoded, not encrypted: anyone who has it can read the message.

## Run it yourself

You need Node 20 or newer, and nothing to install.

```sh
npm start        # http://localhost:4173
npm test
npm run build    # dist/hogomb.html, one file that opens with a double click
```

To host your own, serve the folder from anywhere static. A link made from the double-click file only works on your own computer.

## Magyarul

**Egy hógömb, amely egy névből nő ki, és a havával írja ki az üzenetedet.**

Írd be valakinek a nevét, és megszületik a saját kis világa: alföldi falu gémeskúttal, hegyi falu, északi kikötő vagy kisváros. Ugyanabból a névből mindig ugyanaz a gömb lesz. Írj hozzá üzenetet, másold ki a linket, és küldd el. Aki megkapja, megrázza, és a hópelyhek kiírják, amit üzentél.

Fordítsd fejjel lefelé, húzd fel a rézkulcsot, nézd meg a toronyórát (a pontos időt mutatja), és keresd meg, ki bújt el benne.

## Licence

[MIT](LICENSE). Made at Christmas 2026 by [Lovi78](https://github.com/Lovi78) and Claude.
