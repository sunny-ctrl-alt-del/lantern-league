# Help build Lantern League

Lantern League gets better with every idea its players send in. You don't need to write code: tell us in plain words, and it gets built.

## Ways to help, no code needed

| | |
| --- | --- |
| 💡 **[Suggest an idea](https://github.com/sunny-ctrl-alt-del/lantern-league/issues/new?template=1-idea.yml)** | Anything you'd add, change or take out: a mode, a team, a ground, a rule, a sound. One idea per form works best. |
| 📣 **[Write a commentary line](https://github.com/sunny-ctrl-alt-del/lantern-league/issues/new?template=2-commentary.yml)** | The kids on the wall shout a line after every big moment. Give them a new one. |
| 🐞 **[Report a bug](https://github.com/sunny-ctrl-alt-del/lantern-league/issues/new?template=3-bug.yml)** | Something broke, froze or looked wrong. The link in the game fills in your version for you. |
| 👍 **[Vote on ideas](https://github.com/sunny-ctrl-alt-del/lantern-league/issues?q=is%3Aissue+is%3Aopen+label%3Aidea+sort%3Areactions-%2B1-desc)** | Give a thumbs-up to the ideas you want most. The most-wanted get looked at first. |

You need a free GitHub account to post or vote.

## What happens to your suggestion

| Label | What it means |
| --- | --- |
| 💡 `idea` / 📣 `commentary` | It's in, waiting to be read. |
| 📌 `planned` | It's going into the game. |
| ✅ `shipped` | It's live. The issue is closed with a link to the change, and you're thanked by name in [What's new](CHANGELOG.md). |

Some ideas won't fit the game. When that happens, you'll get a short reply saying why.

## A few house rules

- **Be kind.** Everyone here is building a game for fun.
- **Keep it family-friendly**, especially commentary lines.
- **Keep it original.** Please don't suggest names, art, music or levels taken from other games, films or TV.
- **One idea per form**, so each can be tracked, voted on and credited.

## If you'd like to write code

1. Fork the repository and clone it.
2. Run `npm start` and open http://localhost:8090. You need Node.js 20 or newer.
3. Make your change. There's no build step: the game is plain JavaScript modules.
   - `src/sim/` is the match itself, with no graphics, and is covered by tests.
   - `src/render/` draws the match and never changes it.
   - `src/ui/` holds menus, the scoreboard and the commentary lines.
4. Run `npm test`, then play it in the browser.
5. Open a pull request and say which idea or bug it's for, for example *Closes #12*.

Tests run on every pull request. Once a change is merged into `main`, the live game updates by itself within a few minutes.
