# ⚔️ Bible Battle

A fast, free, Kahoot-style multiplayer game for learning Bible memory verses. Players use their phones in the browser. There's no app to install and no accounts.

Each round shows a verse and four real references from the set. Tap the right one before time runs out: the faster you answer, the more points you get.

## Run it

```bash
npm install
npm start          # http://localhost:3000
npm run dev        # restarts on file changes
npm test           # unit tests + a full simulated game with bot players
```

On startup the server prints the address phones on your Wi-Fi can use, e.g. `http://192.168.1.20:3000`. When the host screen is open on `localhost`, the lobby's QR code and "Join at" text show this LAN address automatically.

### Deploying

The app is a single Node process (Express + Socket.IO) that keeps games in memory. Any host that runs `npm start` and supports WebSockets will work: Render, Fly.io, Railway, a VPS. It reads these environment variables:

| Variable     | Purpose                                                                    |
|--------------|----------------------------------------------------------------------------|
| `PORT`       | Port to listen on (default 3000)                                           |
| `PUBLIC_URL` | Optional public base URL for join links and QR codes, e.g. `https://biblebattle.example.com` |
| `EMPTY_ROOM_MS` | How long a game stays open with nobody connected, so a host who switched apps can come back (default 300000) |
| `LOBBY_DROP_MS` | How long a player who drops in the lobby keeps their seat (default 90000) |
| `HOST_HANDOFF_MS` | How long a dropped host keeps sole control before a connected player can run the game (default 20000). The host takes control back on return. |

Run **one instance**: game state lives in that process's memory.

### Link preview card

Shared links unfurl with a title, description and a 1200×630 image ([public/og-image.jpg](public/og-image.jpg)).
- **Absolute URLs:** the server fills them into [public/index.html](public/index.html) from `PUBLIC_URL`, or from the request's host, so set `PUBLIC_URL` in production.
- **Editing the image:** change [assets/og-image.html](assets/og-image.html), then open it at 1200×630 and screenshot it.

## How to play

1. **Host** picks a verse set, which verses, how many questions, and how many seconds each.
   - 📺 **Big screen**: put the host screen on a TV or projector; everyone plays on phones.
   - 📱 **I'm playing too**: no big screen; the host plays along from their phone.
2. **Players** scan the QR code or enter the 4-letter code, then choose a name and avatar.
3. **Each question**: a correct answer scores 500–1000 points depending on speed. Each answer in a correct streak adds a +100 bonus, up to +500. The last question can be worth double.
4. **After each question**: everyone sees the full verse again, then a leaderboard.
5. **At the end**: a podium with confetti, then each player's stats and a **Verses to review** list of the verses they missed.

Optional extras:
- **Mix it up** adds reverse questions: "Which verse is Luke 4:13?"
- **Auto-advance** moves on after each reveal without the host tapping Next.

If a player reloads or drops, they rejoin automatically with their score. The host can also reload and keep control of the game.

## Adding a verse set

Drop a JSON file in [data/sets/](data/sets/). It shows up in the host's set picker automatically.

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

Rules:
- References must look like `Book Chapter:Verse` or `Book Chapter:Start-End`.
- A set needs at least 4 non-overlapping references.
- `npm test` checks every set file for these rules.

Wrong answers are always real references from the same set. As the game goes on, they get sneakier: same book, same chapter, or close verse numbers. References that overlap the answer (e.g. 1 Corinthians 6:20 vs 6:18-20) are never used as wrong answers.

## About the EMAW verses

[data/sets/emaw.json](data/sets/emaw.json) follows the official EMAW verse packs from [everymanawarrior.com](https://everymanawarrior.com/resources/downloads.html). It has one group per book:

| Book | Title | Verses |
|------|-------|--------|
| 1 | Walking with God | 7 |
| 2 | Marriage and Raising Children | 13 |
| 3 | Money, Sex, Work, Hard Times, and Making Your Life Count | 9 |
| 4 | Every Man A Pure Warrior | 23 |

The verse text matches the wording printed on the cards, so players see what they memorized:
- **Books 1–3:** mostly the 1984 NIV.
- **Book 4:** the current NIV.
- **Exceptions:** a few cards use another translation and carry their own `translation` label. These are 1 Peter 3:7 (NASB), Romans 6:23 (NASB) and Proverbs 22:7 (RSV).

A few verses differ from a simple card copy:
- **Proverbs 17:6** has no card of its own; it's cited on Book 2's "Three Biblical principles for raising children" card. It uses the NIV text.
- **Proverbs 18:21** is shortened on its card, and the game shows the shortened version.
- **Card typos:** obvious ones were corrected, e.g. "Give portion" → "Give portions" in Ecclesiastes 11:2.

Two optional fields describe groups and verses:
- `label` (e.g. "Book 1") is shown above each group's title in the host's picker.
- `translation` on a verse overrides the set's default translation label.

## Project layout

```
server.js            Express + Socket.IO wiring, QR codes, join URLs
src/game.js          Game state machine: lobby → get ready → question → reveal → leaderboard → podium
src/rooms.js         Room codes, settings validation, cleanup of idle rooms
src/questions.js     Question building and distractor selection
src/scoring.js       Points formula
src/sets.js          Loads data/sets/*.json, parses references
public/              The client: plain HTML/CSS/JS, no build step
  app.js             Screens, socket handling, animations, confetti
  sound.js           Synthesized sound effects and music (no audio files)
test/                node:test unit tests and full-game simulations
```
