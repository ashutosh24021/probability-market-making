# Probability Market

A free, browser-based market-making and probability game for quant trading interview preparation.

I originally built this for my own quant prep. I wanted to practise the sort of probability and market-making games that I had come across on TraderMath, but did not want to pay for a subscription just to keep practising. I decided to build my own version, and I am now making it public so that anyone preparing for quant interviews can use it for free.

The idea is simple: estimate the fair value of an uncertain payoff, decide whether a bid or ask offers an edge, and manage your exposure against three simulated traders. Sometimes the best decision is to do nothing.

## Play locally

No installation, API key, account or subscription is required. You only need a modern browser.

1. Clone the repository:

   ```bash
   git clone https://github.com/ashutosh24021/probability-market-making.git
   cd probability-market-making
   ```

2. Open `index.html` in Chrome, Firefox, Edge or Safari. Double-clicking the file should work. Alternatively, from the repository directory:

   ```bash
   # macOS
   open index.html

   # Windows (PowerShell)
   Start-Process index.html

   # Linux
   xdg-open index.html
   ```

   If your browser restricts local files, start a lightweight local web server instead (Python 3 required):

   ```bash
   python3 -m http.server 8000
   ```

   On Windows, use `py -m http.server 8000` if needed. Visit <http://localhost:8000> and press Ctrl+C in the terminal when finished.

3. Choose a game, difficulty, number of rounds and timer. Click **Enter market**.

You can also download the repository using GitHub's **Code → Download ZIP**, extract it, and open `index.html`. To fetch updates after cloning, run `git pull` from inside the repository.

## The games

| Game | What you do | What it trains |
| --- | --- | --- |
| Card market taking | Buy, sell or pass on a randomly quoted sum of partially revealed cards. | Conditional expectation, mental arithmetic, taking liquidity |
| Rotating market making | Quote your own bid and ask; take liquidity when one of the three bots quotes. | Spread selection, adverse selection, execution |
| Dice event contracts | Trade a binary payoff over three stages as dice are gradually revealed. | Conditional probability, repricing, inventory management |

### 1. Card market taking

Each round draws 3–6 cards without replacement. Some cards are revealed and the rest stay hidden. The contract pays the sum of the card values. A standard deck uses ranks 2 through 14 (Ace = 14). With random card rules enabled, the market can switch to red-only cards, high cards, even ranks, a face-card bonus or reverse payoffs. The rule is announced before trading and applies to the actual deck or payoff.

The dealer's bid and ask are generated randomly around the conditional fair value, with variable spreads and occasional large quote deviations. Your three opponents trade independently against the same dealer. You can buy at the ask, sell at the bid, or pass. One decision settles the round and reveals the hidden cards.

### 2. Rotating market making

The four players rotate as market maker, one per round. Every round has a new card hand. On your turn, enter a bid and ask without seeing the engine's fair value. Bots decide whether to hit your bid, lift your ask or pass. On their turns, you trade against their randomized quotes.

If a bot buys two units at your ask of 35 and the final payoff is 31, you earn 8 credits and the bot loses 8. If the payoff is 40 instead, you lose 10. Every fill is recorded on both sides and settled once, so this mode is zero-sum across the four players. A quote with no fills has no P&L.

### 3. Dice event contracts

Three fair six-sided dice are rolled. The contract pays 100 if their sum reaches a randomly chosen threshold from 8 through 14, otherwise it pays 0. The first decision is made with no dice shown; one die is revealed before each subsequent decision. Dealer quotes change with the new information. You can build, reduce or reverse a position across the three stages. All positions settle after the third decision.

For example, if the threshold is 12 and the first two dice are 4 and 5, the last die must be at least 3. The probability is 4/6, giving a fair price of 66.67. A dealer quote of 60/64 has positive expected buy edge of 2.67 credits per unit, but the contract can still lose money at settlement.

## Difficulty levels

| Level | Quotes | Opponents |
| --- | --- | --- |
| Easy | Wider spreads and noisier quote centers | Noisier estimates, more random liquidity orders, up to 1 unit per order |
| Medium | Moderately tight, more accurate quotes | More selective estimates, up to 2 units per order |
| Hard | Tighter quotes and smaller typical pricing errors | More accurate and selective estimates, less random flow, up to 3 units per order |

All levels use the same public information as the player. Bots are rule-based agents, not LLMs or trained neural networks, and never use the hidden settlement outcome to decide trades. A hard bot can still make a bad decision or lose a round. Difficulty changes the simulation, not the underlying probability of a fair die or deck draw.

## Game mechanics

- **Starting cash:** 500 simulated credits per player. Cash is allowed to become negative; this is a training ledger, not a margin or solvency model.
- **Risk limits:** 1–3 units per order, a net position cap of ±10 per player per round. Positions reset at settlement.
- **Timer:** Untimed, 15s, 30s or 60s per decision. Timeouts automatically pass. Review screens are untimed.
- **Controls:** B = buy, S = sell, P = pass (when focus is outside an input or button). Use the buttons or keyboard navigation to post a market.
- **Analytics:** Conditional fair value and per-unit edge after each decision; cash, inventory, settled P&L, fill count, profitable rounds, passes and volume-weighted signed edge; final leaderboard and downloadable CSV decision log.
- **Replay:** Each session has a displayed seed. Enter the same seed, settings and actions to replay the same sequence. Different actions can change subsequent random draws because the simulation uses a shared seeded random stream.
- **Offline:** Everything runs in the browser. No backend, accounts, analytics trackers or external runtime libraries.

### The maths behind the engine

For card contracts, let `S` be the sum of the visible card payoffs, `H` the number of hidden cards, and `R` the multiset of eligible cards remaining in the deck after removing the visible ones. By linearity of expectation:

```text
Fair value = S + H × mean(payoffs in R)
```

For dice contracts, the engine counts the possible sums of the remaining dice using exact discrete convolution (dynamic programming), then computes:

```text
Fair value = 100 × P(final sum >= target | visible dice)
```

For a taker, the expected edge per unit is `fair − ask` on a buy and `bid − fair` on a sell. A maker receives the opposite signed edge on each fill. Realized P&L is calculated by transferring cash at execution and then adding `position × terminal payoff` at settlement. The engine does not add trade P&L a second time. Card and dice taking modes have an external dealer, so the four leaderboard players need not sum to zero in those modes.

The fair value is an exact conditional expectation, not a guarantee of profit. Quotes are noisy simulated prices; they are not derived from a real exchange or intended to be a calibrated financial market model.

## Project structure

```text
probability-market-making/
├── index.html                 # Lobby, trading screen and leaderboard
├── src/
│   ├── engine.js              # Probability, RNG, bots and settlement
│   ├── app.js                 # Browser UI, timers and CSV export
│   └── style.css              # Responsive interface
├── tests/
│   └── engine.test.js         # Dependency-free automated tests
├── .github/workflows/tests.yml # CI on pushes and pull requests
├── .gitignore
├── package.json
├── LICENSE
└── README.md
```

## Development and testing

The game is written in plain JavaScript, HTML and CSS. Node.js 18+ is required only for the automated tests, not for playing. No `npm install` is needed.

```bash
npm test
```

The tests cover conditional card valuation, exact dice probabilities, quote bounds, card rules, reproducibility, trade accounting, zero-sum market making, order rejection, inventory limits and full randomized sessions in all three modes at all three difficulty levels. GitHub Actions runs them automatically on pushes and pull requests.

To publish a playable version using GitHub Pages: open the repository's **Settings → Pages**, select **Deploy from a branch**, choose `main` and `/ (root)`, then save. The site is static and does not need a build step.

## Contributing

Ideas, issues and pull requests are welcome. Some interesting extensions would be correlated assets, a multi-dealer order book, more sophisticated inventory-aware quoting, and additional probability contracts. Keep the game free and easy to run locally.

## Inspiration and disclaimer

Inspired by [TraderMath's publicly described market games](https://www.tradermath.org/market-games) and my own interview preparation. This is an independent implementation with original game logic and interface; it is not affiliated with or endorsed by TraderMath. It does not reproduce any private question bank or paid content. All trading is simulated, with no real money involved.

Licensed under the [MIT License](LICENSE).
