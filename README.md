# CARDS1! Deck Builder

A private two-player deck building card game you play on your phones.

## Three ways to play together

| Way | What you need | Internet? |
|---|---|---|
| **1. Laptop hosts** | The laptop runs the game. Both phones on the same wifi or the same phone hotspot as the laptop. | No |
| **2. Phone to phone** | Both phones have the phone version. One taps **Host game** and shows a QR code, the other taps **Join game** and scans it. Both on the same hotspot or wifi. | No |
| **3. Pass & Play** | One phone. You take turns, and a cover screen hides your cards when you hand it over. | No |

Ways 2 and 3 need no laptop at all. See **Phone version** below.

## First time setup (Windows laptop, about 10 minutes)

1. **Install Node.js** (free, one time). Go to https://nodejs.org, download the **LTS** version, and click Next through the installer.
2. **Get the game files.** Download https://github.com/neyshanaddo-Chat/CARDS1-/archive/refs/heads/main.zip (the newest version). In Downloads, **right-click the ZIP and choose Extract All**, then **Extract**. Use the new folder that opens, not the ZIP. (If you double-click start-game.bat inside the ZIP, it tells you to unzip first.)
3. **Start the game.** In the extracted folder, double-click **start-game.bat**.
4. **One-time firewall setup.** The first time, the black window asks to let the phones connect. Press **Y**, then click **Yes** when Windows asks. This lets in only devices on the same wifi or hotspot, and it works on phone hotspots too. If Windows also shows its own "Allow access" box for Node.js, tick **Private networks** and click **Allow**.
5. **Open it on both phones.** The black window shows one address, like `http://192.168.1.23:8080`, a QR code and a **PIN**. Point the phone camera at the QR code (or type the address into Chrome), then enter the PIN.
6. Pick your name (**Lochlan**, **Neyshan** or **Daniel**). Each phone keeps its own name.
7. **Your friend joins without the PIN:** on Neyshan's phone open ⚙ Settings > **Show wifi QR code**. Your friend (on the same wifi) scans it with their camera. Each code works once, for 10 minutes.
8. Tap **Play**, pick **1 Player** or **2 Players** at the top, then **Apes Together Strong**, then a mode (Agent mode, Classic, Standard or Custom). For 2 players, your friend does the same and joins your game. Then tap **Start game**.

The **⚙ Settings** button (top right) has Home, your player name, colour themes, How to play and Clear seats.

Keep the black window open while you play. Close it to stop the game. Your game is saved, so if the laptop restarts, double-click start-game.bat again and carry on.

**Playing from the laptop itself:** open Chrome or Edge on the laptop and go to `http://localhost:8080`, enter the PIN, and take a seat. Your friend joins from their phone as usual.

Tip: in Chrome on your phone, tap ⋮ then **Add to Home screen** to get an icon for the game.

**Apes Together Strong as its own app:** open `http://<laptop address>:8080/apes` (or `apes.html` in the phone version) and tap ⋮ then **Add to Home screen**. It gets its own ape icon and opens straight to Apes Together Strong.

### Laptop hosting on a phone hotspot (no wifi around)

1. Turn on the hotspot on one phone (Settings > Connections > Mobile Hotspot and Tethering on Samsung).
2. Connect the laptop and the other phone to that hotspot. The hotspot phone itself is already on it.
3. Double-click **start-game.bat**. The black window shows the new address (often `192.168.something` or `10.something`). Scan the QR code or type it on both phones.

The game itself uses no mobile data. Only the phones and laptop talk to each other over the hotspot.

### If a phone can't load the page

- **"This site can't be reached" or it loads forever:** the firewall is blocking it. Close the black window, start the game again and press **Y** at the firewall question. (If you have Norton, McAfee or Avast, allow Node.js in that app too.)
- **Use the address in the black window, nothing else.** The game picks the right one for you. If your laptop has Tailscale or another VPN, ignore any `100.something` address: phones next to you can't use it.
- Both phones must be on the **same wifi or hotspot** as the laptop (not mobile data, not a guest network). Some routers have "AP isolation" or "client isolation" that stops devices talking to each other: turn it off, or use a phone hotspot instead.
- **"The game is already running in another window":** you started it twice. Use the black window that is already open.
- **The black window says it needs a newer Node.js:** install the LTS version from https://nodejs.org and start again.
- **The camera won't scan inside the game on the laptop address:** phones only allow the camera on secure (https) pages. Use the phone's normal camera app to scan instead, or take a photo of the code when the game asks.

## Phone version (no laptop)

The phone version is one file, `public/phone.html`, that holds the whole game. It runs on the phone, saves on the phone, and works with no internet.

**Getting it onto a phone:** open the phone version's web address in Chrome, then tap ⋮ > **Add to Home screen** (or **Install app**). After the first visit it opens offline. While the laptop is running you can also open `http://<laptop address>:8080/phone`, but the camera only works from a secure (https) address, so on the laptop address you paste codes instead of scanning.

**Phone to phone:**
1. Both phones join the same hotspot or wifi. (The phone sharing the hotspot counts as on it.)
2. Phone A: Play > **2 Players** > **Host game**. Allow the camera. A QR code appears.
3. Phone B: Play > **2 Players** > **Join game**. Scan Phone A's code. Phone B now shows its own reply code.
4. Phone A: tap **Scan your friend's reply code** and scan Phone B's screen. You're connected.
5. Phone A picks **Apes Together Strong** and a mode, Phone B joins it, then tap **Start game**.

Phone A runs the game and keeps the save. If the connection drops, Phone B taps **Disconnect** and you can connect again.

If the phones won't connect: check both allowed the camera (this lets them find each other), both are on the same hotspot or wifi, and try swapping which phone taps **Host game**, especially if one of them is sharing the hotspot.

**Pass & Play:** Play > **2 Players** > **Pass & Play**, pick who you're playing with. When your turn ends, hand the phone over and the other player taps **show my cards**.

The phone version has no Create (card maker) yet. That stays on the laptop.

**For whoever edits the game:** after changing `server.js`, `public/index.html`, `cards/` or `phone/`, run `node tools/build-phone.js` to rebuild `public/phone.html`.

## How to play

- You each start with 10 cards: 7 **Punches** (+1 power) and 3 **Vulnerabilities** (do nothing). Draw 5.
- On your turn, tap cards in your hand to play them (or **Play all**) and gain power.
- Spend power to buy from the **line-up** of 5 cards, buy a **Kick** (always available), or **defeat the Super-Villain**. Bought cards go to your discard pile and get shuffled into your deck later.
- **End turn:** played cards and your leftover hand go to your discard pile, and you draw 5. Empty line-up slots refill.
- **Attack** cards give your opponent a **Weakness** (-1 point) unless they have a **Defense** card in hand. Super-Villains attack both players when they first appear.
- **Remove** effects let you throw a weak card (Vulnerability, Wound) out of your deck for good.
- The game ends when the last Super-Villain is defeated, or the main deck runs out. Every card you own adds up its points (VP). Highest total wins.

## Cards you collect, Card Swap and card values

The main screen has **Play**, **Card Swap**, then **Card Collection**, **Card Lab**, **Game Creation**, **Discover**, **Creator Profiles** and the **Card calculator**.

- **Every card copy has its own number**, like *Oracle Helm #2 of 5*. A normal card has **5 copies** in total for everyone on this game, and each **Super-Villain has 1**. Weakness, Punch and Vulnerability have more copies (30, 20 and 10 to start), always in that order. Neyshan's phone can change those three in Card Lab > Economy. Nobody can raise the 5 or the 1.
- **Card Collection**: your copies, the Shop (a new copy from the bank) and card packs (5 random cards; Weakness turns up most, a Super-Villain least). A new player starts with 100 coins and 2 free packs. Games still pay 15 coins, plus 10 for a win.
- **Card Swap**: list a copy for swapping, browse what others listed, see the cards people want and suggested swaps, make an offer (cards and coins), accept or reject, cancel your own offers and listings, and see every finished swap. A swap moves the real copies; it never makes new ones. Tap a copy and choose **Ownership history** to see everywhere it has been.
- **Rarity, popularity and value are three different things.** Rarity is how hard a card is to get. Popularity is how much people like, want, own, swap and play it. Estimated value comes mostly from popularity, plus a little for scarcity, so a Common card everyone wants can be worth far more than a Unique Super-Villain nobody wants. Values are estimates in coins, not sale prices. Card Lab > How value works shows the formula.
- **Fair play**: one like and one want per player per card, your likes on your own cards don't count, liking too fast or flipping the same like gets refused and flagged, and swapping the same card back and forth with the same friend only counts once.

**For whoever edits the game:** all the economy numbers are in `ECONOMY_DEFAULTS` near the Card economy section of `server.js` (or put the same keys in an `economy.json` file next to `server.js`). The tests are `node tests/economy.test.js`. Collections saved by the old Card Lab are turned into numbered copies the first time the new version starts; any copies over the new limits are paid back in coins.

## Characters

In the lobby, each player picks a character (or gets a random one). Each has an ability that lasts the whole game:

- **Bolt Herald:** once per turn, pay 4 power to claim the top card of the main deck, onto your deck or into your discard pile. Tap **Pay 4**.
- **Talon Warden:** +1 power for each Hero you play.
- **Gale Engine:** once per turn, +2 power when your discard pile holds 4+ different card types.
- **Midnight Swift:** first Equipment each turn gives +1 power; the second draws a card.
- **Echo Lark:** +1 power for each different Villain you play.
- **Duskglider:** once per turn, discard a Punch to draw a card. Tap **Swap Punch**.
- **Gilded Ace:** +1 power for each Defense card you play; draw a card when you block an attack.

## Adding your own cards from photos

Tap **Create** on the home screen (or ⚙ Settings > Card maker). On your phone:

1. Tap **Choose file** and take a photo of a card.
2. Leave **Photo is the whole card** ticked for photos of real cards. Untick it to use the photo as artwork with the effects drawn on.
3. Fill in the cost, points, power, and what it does, and how many copies to put in the deck.
4. Tap **Save card**. New games shuffle it into the main deck (or the Super-Villain pile, if its type is Boss).

In the lobby, untick **Include placeholder cards** to play with only your own cards (placeholders fill in while you have fewer than 15).

Your photos and cards are stored only on the laptop, in `cards/my-cards.json` and `cards/images/`. They are never uploaded to GitHub (see `.gitignore`).

## Designing a card in the Card Creator

In Card Studio, the **Look** section opens on the 🎨 Card Creator. It goes one step at a time, with the card shown live beside the steps:

1. **Preset**: 12 ready-made looks (Urban Ronin, Neon Outlaw and more). Everything stays editable.
2. **Style**: the same character drawn six ways, from pencil sketch to painted.
3. **Character**: pick one of the 60 characters to start from, name them, and change skin, hair, background and outfit colours. Characters you have saved on cards come back under **My characters**.
4. **Colours**: 15 palettes or your own primary, secondary and accent, matte or metallic.
5. **Layout**: Shadow King, Portrait, Editorial or Dossier.
6. **Text**: the big title, a 3-line tagline and a quote.

Saving turns the design into a picture for the card, and the game always shows that card with the look you chose.

## Files

- `start-game.bat` starts the game on Windows. It checks the game was unzipped, that Node.js is installed and that the firewall lets the phones in.
- `tools/allow-phones.ps1` adds the firewall rule (start-game.bat runs it when needed). To undo it, delete the "Deck Builder (phones)" rule in Windows Defender Firewall > Advanced settings > Inbound Rules.
- `server.js` runs the game and the rules.
- `public/index.html` is the game screen; `public/maker.html` is the card maker.
- `public/creator.js` draws Card Creator cards; `public/artkit.js` is the character drawing kit, built by `tools/artkit/build.py` from `tools/artkit/src`.
- `public/phone.html` is the phone version (built by `tools/build-phone.js` from `phone/` and the files above).
- `cards/cards.json` holds the original placeholder cards. You can edit numbers here too.
- `accounts.json` (made when a name is changed) holds the player names.
- `config.json` (made on first start) holds the PIN. Change it there if you like, then restart.

## Comics & Episodes

On the main screen, tap **🎬 Comics & Episodes**.

- **My comics:** tap **➕ New comic** (or **🎲 Make one for me**), add panels from any card, and give each one a caption, a sound word (like POW!) and a camera move. Saving is free and only you see it. Tap **▶ Preview** to watch it yourself.
- **Make episode:** pay coins to release it for everyone: 20 coins plus 5 for each panel. You can edit it later and re-release it; it keeps its number, likes and views.
- **Watch:** your friend's episodes show here with a NEW badge. Tap the right side for the next panel, the left side to go back, the middle to pause. When a friend watches your episode to the end for the first time, you get 3 coins.
- The prices are in `ECONOMY_DEFAULTS.episode` in server.js (or `economy.json`). Tests: `node tests/episodes.test.js`.
