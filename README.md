<p align="center">
  <a href="https://biblebattle.app"><img src="docs/hero.jpg" alt="Bible Battle: a TV showing a memory verse question, surrounded by phones showing the join screen, answer tiles, a correct-answer streak and the final podium" width="100%"></a>
</p>

<h3 align="center">The memory verse showdown for your whole group.</h3>

<p align="center">
  One big screen. Everyone's phone. No app, no accounts, no cost.
</p>

<p align="center">
  <a href="https://biblebattle.app"><img src="https://img.shields.io/badge/%E2%96%B6%EF%B8%8F%20Play%20now-biblebattle.app-ffd34d?style=for-the-badge&labelColor=141a52" alt="Play now at biblebattle.app"></a>
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-3e63dd" alt="MIT license"></a>
  <img src="https://img.shields.io/badge/node-%E2%89%A518-27a567" alt="Node 18 or newer">
  <img src="https://img.shields.io/badge/build%20step-none-e89a12" alt="No build step">
  <img src="https://img.shields.io/badge/players-phones%20in%20a%20browser-e5484d" alt="Players use phones in a browser">
</p>

---

**Bible Battle** is a fast, free party quiz game for learning Bible memory verses. The host puts a verse on the screen, and everyone races to tap its reference on their phone. Faster answers score more, streaks earn bonuses, and the game ends on a podium with confetti. Then each player gets a list of the verses they missed, so the game also works as review.

It was built for small groups, youth nights, men's and women's groups, Sunday school and family game night. Anyone with a TV and a few phones can play.

## 🎮 How it plays

<table>
  <tr>
    <td align="center" width="25%"><img src="docs/screen-join.jpg" alt="Join screen with a name and avatar picker"><br><b>1. Join</b><br><sub>Scan the QR code or type the 4-letter code, then pick a name and avatar.</sub></td>
    <td align="center" width="25%"><img src="docs/screen-question.jpg" alt="Question screen with a verse and four colored answer tiles"><br><b>2. Name that reference</b><br><sub>Read the verse and tap the right reference before time runs out.</sub></td>
    <td align="center" width="25%"><img src="docs/screen-reveal.jpg" alt="Correct answer screen showing points and a 3-in-a-row streak"><br><b>3. Score and streak</b><br><sub>Faster answers score more, and a streak adds a bonus.</sub></td>
    <td align="center" width="25%"><img src="docs/screen-podium.jpg" alt="Final podium with player stats"><br><b>4. Podium</b><br><sub>Confetti, your stats, and the verses to review.</sub></td>
  </tr>
</table>

1. **The host** opens [biblebattle.app](https://biblebattle.app) and picks a verse set, which verses to use, how many questions, and how many seconds each.
   - 📺 **Big screen:** put the host screen on a TV or projector, and everyone plays on their phones.
   - 📱 **I'm playing too:** if there's no big screen, the host runs the game from their own phone and plays along.
2. **Players** scan the QR code or enter the code at biblebattle.app.
3. **Each question:** a correct answer is worth 500–1000 points depending on speed. Each answer in a correct streak adds +100 more, up to +500. The last question can be worth double.
4. **Between questions:** everyone sees the full verse again, then the leaderboard.
5. **At the end:** a podium, each player's accuracy, speed and best streak, and a **Verses to review** list.

<p align="center">
  <img src="docs/screen-tv-lobby.jpg" alt="Big-screen lobby with a join code, a QR code and six players" width="49%">
  <img src="docs/screen-tv-podium.jpg" alt="Big-screen podium and final standings" width="49%">
</p>

<a id="training-camp"></a>
## 🏕️ Training Camp (solo practice)

> *I have hidden your word in my heart that I might not sin against you.* (Psalm 119:11)

No group? Tap **Training Camp** on the home screen to practice on your own. There's no timer, no score and no leaderboard, only you and the verses. Each verse climbs a ladder from recognizing it to recalling it:

| Level | Drill |
|-------|-------|
| 1. Recognize | See the verse, pick its reference |
| 2. Recall the words | See the reference, pick its verse |
| 3. Fill the gaps | Put the missing words back into the verse |
| 4. Name it | Pick the book, then type the chapter and verse |
| ⭐ Mastered | Comes back now and then for review |

- A right answer moves a verse up a level, and a miss moves it down one. Either way you read the full verse and its reference again.
- Rounds are short (5, 10 or 20 prompts). A missed verse comes back a few prompts later in the same round.
- Each round starts with the verses due for review, then adds a few new ones, so a big set is never overwhelming.
- Progress is saved on the device, with no account needed. The camp screen shows a dot per verse colored by level, plus a daily streak.

## ✨ Features

- **Nothing to install:** it runs in any phone browser, with no accounts, no ads and no tracking. If you like, you can add it to your home screen and play it full screen like an app.
- **Wrong answers get sneakier:** they're always real references from the same set, and as the game goes on they come from the same book, then the same chapter, then nearby verses. References that overlap the answer are never used.
- **Mix it up:** optional reverse questions, like "Which verse is Luke 4:13?"
- **Auto-advance:** the game can move on after each reveal without the host tapping Next.
- **Solo Training Camp:** a step-by-step recall ladder for practicing on your own, with progress saved on your device (see [Training Camp](#training-camp) above).
- **Built for real rooms:** players who reload or lose signal rejoin automatically with their score. If the host drops, another player can keep the game going until the host returns.
- **Sound with no audio files:** music and effects are synthesized in the browser.
- **Open source:** run your own copy and add your own verse sets ([see below](#adding-your-own-verse-sets)).

## 📖 Included verses

The game comes with the **Every Man A Warrior** memory verses (52 verses across 4 books). The host can play all of them or pick just the books their group is working on.

**More verse sets are on the way.** Have a set your group memorizes? [Open an issue](https://github.com/TroyWolf/BibleBattle/issues) and tell us about it.

<details>
<summary><b>About the included Every Man A Warrior set</b></summary>
<br>

[data/sets/emaw.json](data/sets/emaw.json) follows the official verse packs from [Every Man A Warrior](https://everymanawarrior.com/resources/downloads.html), with one group per book:

| Book | Title | Verses |
|------|-------|--------|
| 1 | Walking with God | 7 |
| 2 | Marriage and Raising Children | 13 |
| 3 | Money, Sex, Work, Hard Times, and Making Your Life Count | 9 |
| 4 | Every Man A Pure Warrior | 23 |

The text matches the wording printed on the cards, so players see what they memorized. Books 1–3 mostly use the 1984 NIV, and Book 4 uses the current NIV. A few cards use another translation and carry their own `translation` label: 1 Peter 3:7 (NASB), Romans 6:23 (NASB) and Proverbs 22:7 (RSV).

A few verses differ from a plain copy of the cards:
- **Proverbs 17:6** has no card of its own; it's cited on Book 2's "Three Biblical principles for raising children" card, so it uses the NIV text.
- **Proverbs 18:21** is shortened on its card, and the game shows the shortened version.
- **Card typos:** obvious ones were corrected, e.g. "Give portion" → "Give portions" in Ecclesiastes 11:2.

</details>

## 🛠️ Run it yourself

You need Node 18 or newer.

```bash
npm install
npm start          # http://localhost:3000
npm run dev        # restarts on file changes
npm test           # unit tests, Training Camp logic, and a full simulated game with bot players
```

On startup the server prints an address that phones on your Wi-Fi can use, e.g. `http://192.168.1.20:3000`. When the host screen is open on `localhost`, the lobby's QR code and "Join at" text use that address automatically.

### Adding your own verse sets

When you run your own copy, you can add verse sets. Drop a JSON file in [data/sets/](data/sets/). It shows up in the host's set picker automatically.

```json
{
  "id": "romans-road",
  "name": "Romans Road",
  "description": "Short description for the picker.",
  "translation": "NIV",
  "copyright": "Copyright notice shown in the app",
  "groups": [
    { "id": "main", "name": "All", "verses": [ { "ref": "Romans 3:23", "text": "..." } ] }
  ]
}
```

- References must look like `Book Chapter:Verse` or `Book Chapter:Start-End`.
- A set needs at least 4 non-overlapping references.
- Optional fields: a group's `label` (e.g. "Book 1") is shown above its title in the picker, and a verse's `translation` overrides the set's default.
- `npm test` checks every set file against these rules.

Please include the translation's copyright notice in `copyright`, and stay within the publisher's quotation limits.

### Deploying

The app is a single Node process (Express + Socket.IO) that keeps games in memory. Any host that runs `npm start` and supports WebSockets will work, such as Render, Fly.io, Railway or a VPS. Run **one instance**, because game state lives in that process's memory.

| Variable          | Purpose |
|-------------------|---------|
| `PORT`            | Port to listen on (default `3000`). |
| `PUBLIC_URL`      | Public base URL for join links, QR codes and link previews, e.g. `https://biblebattle.app`. Set this in production. |
| `EMPTY_ROOM_MS`   | How long a game stays open with nobody connected, so a host who switched apps can come back (default `300000`). |
| `LOBBY_DROP_MS`   | How long a player who drops in the lobby keeps their seat (default `90000`). |
| `HOST_HANDOFF_MS` | How long a dropped host keeps sole control before a connected player can run the game (default `20000`). The host takes control back on return. |

**Link preview card:** shared links unfurl with a 1200×630 image ([public/og-image.jpg](public/og-image.jpg)). To change it, edit [assets/og-image.html](assets/og-image.html), open it at 1200×630 and screenshot it. The README banner is made the same way from [assets/readme-hero.html](assets/readme-hero.html), and the home screen icons from [assets/icon.html](assets/icon.html).

### Project layout

```
server.js            Express + Socket.IO wiring, QR codes, join URLs
src/game.js          Game state machine: lobby → get ready → question → reveal → leaderboard → podium
src/rooms.js         Room codes, settings validation, cleanup of idle rooms
src/questions.js     Question building and distractor selection (shared with the browser)
src/training.js      Training Camp: recall ladder, round planning, drills (shared with the browser)
src/refs.js          Reference parsing (shared with the browser)
src/scoring.js       Points formula
src/sets.js          Loads data/sets/*.json
public/              The client: plain HTML/CSS/JS, no build step
  app.js             Screens, socket handling, animations, confetti, Training Camp screens
  sound.js           Synthesized sound effects and music (no audio files)
data/sets/           Verse sets (one JSON file each)
test/                node:test unit tests and full-game simulations
```

## 🤝 Contributing

Issues and pull requests are welcome. More verse sets are planned, so suggestions and new sets are especially welcome. Please run `npm test` before you open a PR.

## 📜 License

The code is released under the [MIT License](LICENSE).

The Scripture text in [data/sets/](data/sets/) is **not** covered by that license; it belongs to its publishers. Each set file has the notice in its `copyright` field, and the app shows it on screen.
