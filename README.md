<div align="center">

# 🏮 Lantern League

**Night gully cricket in your browser.**<br>
Clear the rope, light the lanterns, and stay away from Aunty's balcony.

<br>

<a href="https://sunny-ctrl-alt-del.github.io/lantern-league/"><img src="docs/btn-play.png" alt="▶ Play now: free in your browser, no download, no sign-up" width="560"></a>

<h3><a href="https://sunny-ctrl-alt-del.github.io/lantern-league/">sunny-ctrl-alt-del.github.io/lantern-league</a></h3>

<a href="https://sunny-ctrl-alt-del.github.io/lantern-league/?play=daily"><img src="docs/btn-daily.png" alt="Daily challenge" height="54"></a>&nbsp;&nbsp;&nbsp;<a href="https://github.com/sunny-ctrl-alt-del/lantern-league/issues/new?template=1-idea.yml"><img src="docs/btn-idea.png" alt="Suggest an idea" height="54"></a>

<br><br>

<a href="https://sunny-ctrl-alt-del.github.io/lantern-league/"><img src="docs/title.jpg" alt="The Lantern League title screen: a lane at night under strings of lanterns" width="100%"></a>

</div>

---

## ▶ Play in 10 seconds

1. Open **[sunny-ctrl-alt-del.github.io/lantern-league](https://sunny-ctrl-alt-del.github.io/lantern-league/)** on a computer.
2. Click **Quick match**, then **Go to the toss**.
3. Aim with the **arrow keys**, hit along the ground with **Space**, loft it with **F**.

Works in current Chrome, Edge, Firefox and Safari. A phone version is on the way.

## 💡 Help build it: suggest anything, in plain words

Lantern League is built together with the people who play it. You don't need to write code: tell us what you'd like, and it gets built.

| | What you can send | |
| :---: | --- | --- |
| 💡 | **An idea.** A new mode, team, ground, rule or tweak, anything at all. | **[Suggest an idea →](https://github.com/sunny-ctrl-alt-del/lantern-league/issues/new?template=1-idea.yml)** |
| 📣 | **A commentary line** for the kids on the wall to shout after a six, a wicket or a lantern. | **[Write a line →](https://github.com/sunny-ctrl-alt-del/lantern-league/issues/new?template=2-commentary.yml)** |
| 🐞 | **A bug.** Something broke, froze or looked odd. | **[Report it →](https://github.com/sunny-ctrl-alt-del/lantern-league/issues/new?template=3-bug.yml)** |
| 👍 | **A vote.** Give a thumbs-up to the ideas you want most. | **[See the ideas board →](https://github.com/sunny-ctrl-alt-del/lantern-league/issues?q=is%3Aissue+is%3Aopen+label%3Aidea+sort%3Areactions-%2B1-desc)** |

**What happens next:** 💡 `idea` → 📌 `planned` → ✅ `shipped`. A shipped idea is live in the game a few minutes later, and its author is thanked by name in **[What's new](CHANGELOG.md)**.

Posting needs a free GitHub account. The same links are on the game's title screen and pause menu. More in **[how suggestions work](CONTRIBUTING.md)**.

## 📸 A look around

<table>
  <tr>
    <td width="50%"><img src="docs/batting.jpg" alt="Batting at Clocktower Chowk, with the aim arrow pointing to the leg side"></td>
    <td width="50%"><img src="docs/setup.jpg" alt="The Quick match setup page in three steps: the sides, the match and the night"></td>
  </tr>
  <tr>
    <td align="center"><b>Bat under the lanterns.</b> You choose every shot's direction.</td>
    <td align="center"><b>Set up a match in three steps.</b> Sides, format, and the night.</td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/daily.jpg" alt="The daily challenge card: defend 40 in 5 overs at Harbour Steps"></td>
    <td width="50%"><img src="docs/result.jpg" alt="A match result with the scorecard, honours and a share button"></td>
  </tr>
  <tr>
    <td align="center"><b>A new daily challenge every day,</b> the same for everybody.</td>
    <td align="center"><b>Full scorecards,</b> wagon wheels, records and honours.</td>
  </tr>
</table>

## 🏏 What's in it

- **Four ways to play.** Quick match, the Lantern Cup (a saved knockout), Nets, and a Daily challenge with a streak and a result you can share.
- **33 sides:** 18 world teams, 10 city clubs and 5 legends XIs, each with a full squad. There's a hidden 34th.
- **Batting by timing.** Only a Perfect loft clears the rope; a Good one goes into the deep, where it can be caught. You choose every shot's direction, and with no aim it goes straight back.
- **Bowlers who read you, and batters who read you back.** Keep hitting one area and a sweeper moves there. Bowl the same ball twice and it gets hit.
- **Three levels that feel different.** Friendly helps you aim and time. Street brings yorkers, bouncers and slower balls. Floodlit wants perfect timing.
- **Grounds, pitches and weather that matter.** Concrete is a batting paradise, dusty clay turns square, damp earth kills big hits. Dew, sea breeze and haze each change the night.
- **Autoplay** for batting or bowling: pick the overs and watch the scorecard fast-forward.
- **Replays** of every six and eight, lanterns, Aunty's balcony, wickets and the lane's surprises, in semi-slow motion from a broadcast camera.
- **Lanterns that come down**, a **golden lantern** once a match, and plenty of surprises around the lane for those who look.
- **Your save stays in your browser:** records, the Almanac, honours and your cup run. Back it up to a file from Settings.

### Controls

| | Keys |
| --- | --- |
| **Batting** | Arrows aim (none = straight) · **Space** along the ground · **F** loft · **C** block · **R** run · **X** send back |
| **Bowling** | Arrows move the target · **1**–**6** choose the ball · **V** change the field · **Space** run in and release |
| **Fielding** | **Space** to catch as the ring closes |
| **Any time** | **Esc** pause · any key skips a replay |

### House rules

| Rule | What happens |
| --- | --- |
| 🏮 Lanterns | Hit one on the full and a six becomes eight. It comes down for the rest of the innings. |
| ✨ Golden lantern | One a match, worth four extra. Once it falls it stays down. |
| 🪴 Aunty's balcony | Land one there on the full and you're out. |
| 🚫 No leg before | Nobody in the lane agrees on it. |

Lanterns and Aunty's balcony can be switched off in the match setup.

## 🛠 For developers

Lantern League is a static web page: plain JavaScript modules and [Three.js](https://threejs.org), no build step, no server. The art is drawn in code and the sound is synthesised, so the whole game is under 2 MB.

<details>
<summary><b>Run it on your own computer</b></summary>

You need [Node.js](https://nodejs.org) 20 or newer.

```sh
npm start   # then open http://localhost:8090
npm test    # the simulation tests
```

Any static file server works, but it must be served over HTTP: browsers don't load JavaScript modules from `file://`.

</details>

<details>
<summary><b>How updates go live</b></summary>

Every push to `main` runs the [Test and deploy](.github/workflows/deploy.yml) workflow. It runs the tests, stamps a version number (shown on the title screen as *Build …*), and publishes the game to GitHub Pages. If a test fails, nothing is published and the live game stays as it was. Pull requests are tested before they are merged.

</details>

<details>
<summary><b>Host your own copy</b></summary>

1. Click **Fork** at the top of this page.
2. In your fork, open **Settings → Pages** and set **Source** to **GitHub Actions**.
3. Open the **Actions** tab and enable workflows, then push any change to `main`.
4. Your copy is live at `https://YOUR-USERNAME.github.io/lantern-league/`.

To point the in-game links at your fork, change `REPO` in `src/ui/screens.js` and the addresses in `index.html`.

</details>

<details>
<summary><b>How it's put together</b></summary>

| Folder | What it holds |
| --- | --- |
| `src/sim/` | The match itself: physics, batting, bowling, fielding, AI, scoring, the cup, autoplay and the daily challenge. No graphics, so it runs in Node. |
| `src/render/` | Everything drawn in 3D with Three.js. It reads the match and never changes it. |
| `src/ui/` | Menus, scoreboard, commentary lines and controls. |
| `src/replay.js` | Records the last ball and plays highlights back. |
| `src/data/teams.js` | The teams. Change names, colours and skills here. |
| `tests/` | `npm test`: physics, the six rule, aiming, wickets, lanterns, autoplay, the cup and the daily challenge. |
| `sw.js` | The offline cache. |

Nothing is collected. Settings and records stay in the player's own browser.

</details>

## 📜 Licences

The game is under the MIT licence in [LICENSE](LICENSE). It includes [Three.js](https://threejs.org) (MIT, `vendor/THREE-LICENSE.txt`) and the [Bungee](https://github.com/djrrb/Bungee) and [Mukta](https://github.com/EkType/Mukta) fonts (SIL Open Font License, in `assets/fonts/`).

---

<sub>Lantern League is an original game. It uses none of the code of the projects that inspired it, such as Dhaiwat Pandya's [cricket07-browser](https://github.com/Dhaiwat10/cricket07-browser), only open-source libraries. All teams and players are affectionate fictional aliases; no official licence. Not affiliated with or endorsed by any cricket board, league or commercial cricket game.</sub>
