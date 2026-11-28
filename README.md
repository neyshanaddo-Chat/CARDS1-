# CARDS1! Deck Builder

A private two-player deck building card game you play on your phones, over your own home wifi.
One computer at home runs the game. Both phones open it in Chrome. Nobody outside your wifi can reach it, and a PIN keeps out anyone else on the wifi.

## First time setup (Windows laptop, about 10 minutes)

1. **Install Node.js** (free, one time). Go to https://nodejs.org, download the **LTS** version, and click Next through the installer.
2. **Get the game files.** Download https://github.com/neyshanaddo-Chat/CARDS1-/archive/refs/heads/home-deck-builder.zip (the newest version). Right-click the ZIP in Downloads and choose **Extract All**.
3. **Start the game.** Open the extracted folder and double-click **start-game.bat**.
   A black window opens and shows an address like `http://192.168.1.23:8080` and a **PIN**.
4. **Allow it on your home network.** The first time, Windows asks if Node.js can use the network. Tick **Private networks** and click **Allow**. (Leave Public unticked.)
5. **Open it on both phones.** Make sure both phones are on the same wifi as the laptop. In Chrome, type the address from the black window, then enter the PIN.
6. Pick your name (**Lochlan**, **Neyshan** or **Daniel**). Each phone keeps its own name.
7. **Your friend joins without the PIN:** on Neyshan's phone open ⚙ Settings > **Show wifi QR code**. Your friend (on the same wifi) scans it with their camera. Each code works once, for 10 minutes.
8. Tap **Play**, pick **1 Player** or **2 Players** at the top, then **Apes Together Strong**, then a mode (Agent mode, Classic, Standard or Custom). For 2 players, your friend does the same and joins your game. Then tap **Start game**.

The **⚙ Settings** button (top right) has Home, your player name, colour themes, How to play and Clear seats.

Keep the black window open while you play. Close it to stop the game. Your game is saved, so if the laptop restarts, double-click start-game.bat again and carry on.

**Playing from the laptop itself:** open Chrome or Edge on the laptop and go to `http://localhost:8080`, enter the PIN, and take a seat. Your friend joins from their phone as usual.

Tip: in Chrome on your phone, tap ⋮ then **Add to Home screen** to get an icon for the game.

### If your friend's phone can't load the page

- Check both phones are on the **same wifi** as the laptop (not mobile data, not a guest network).
- On the laptop: Settings > Network & internet > Wi-Fi > your network > set **Network profile type** to **Private**.
- Some routers have "AP isolation" or "client isolation" turned on, which stops devices talking to each other. Turn it off in the router settings, or use the main (not guest) wifi.

## How to play

- You each start with 10 cards: 7 **Punches** (+1 power) and 3 **Vulnerabilities** (do nothing). Draw 5.
- On your turn, tap cards in your hand to play them (or **Play all**) and gain power.
- Spend power to buy from the **line-up** of 5 cards, buy a **Kick** (always available), or **defeat the Super-Villain**. Bought cards go to your discard pile and get shuffled into your deck later.
- **End turn:** played cards and your leftover hand go to your discard pile, and you draw 5. Empty line-up slots refill.
- **Attack** cards give your opponent a **Weakness** (-1 point) unless they have a **Defense** card in hand. Super-Villains attack both players when they first appear.
- **Remove** effects let you throw a weak card (Vulnerability, Wound) out of your deck for good.
- The game ends when the last Super-Villain is defeated, or the main deck runs out. Every card you own adds up its points (VP). Highest total wins.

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

## Files

- `start-game.bat` starts the game on Windows.
- `server.js` runs the game and the rules.
- `public/index.html` is the game screen; `public/maker.html` is the card maker.
- `cards/cards.json` holds the original placeholder cards. You can edit numbers here too.
- `accounts.json` (made when a name is changed) holds the player names.
- `config.json` (made on first start) holds the PIN. Change it there if you like, then restart.
