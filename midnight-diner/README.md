# Midnight Diner 🍔

Cooking time-management for Free Offline Games (marker `midnight-diner-1`).

Walk the floor of three venues on the Midnight Mile — the neon **Midnight
Diner**, Kenji's **Sushi Moon** (unlock 600 🪙) and Colette's **Patisserie
Lune** (unlock 1,500 🪙). Customers sit, order and lose patience; cook dishes
at stations (grill, fryer, rice bar, oven…), keep the tray moving, serve fast
for tips, restock the pantry, hire a sous-chef and waiter, upgrade tables /
kitchen / decor / tray / pantry, and follow the 12-chapter story against the
rival Velvet Fork.

- Shifts: 105s, coin goal + stars, wages and restock settled at close
  (idempotent per shift), reputation, critic customers.
- Economy caps (council standard): dish price ≤1.3× ingredient cost, tip
  ≤38% of price, total payment ≤1.8× ingredient cost. Earned currency only,
  no offline earnings, one-action Aunt Rosa float instead of debt.
- Save `midnight-diner-save-v1` with backup recovery; Arcade Passport slug
  `midnight-diner`.
- Mobile (joystick + tap) and desktop (WASD + click), synthesized sounds,
  fully offline, zero external assets.

Files: `index.html`, `style.css`, `engine.js` (pure logic), `game.js`
(renderer/input). Tests: `hidden_files/midnight-diner-test.js`.
