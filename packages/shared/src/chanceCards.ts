import type { GameCard } from './types';

// Chance deck, adapted from the classic Monopoly cards to this board's tile
// layout. Tile references: 0 = GO, 5 = Reading Railroad, 10 = Jail,
// 24 = Illinois Avenue, 39 = Boardwalk.
const chanceCards: GameCard[] = [
  {
    message: 'Advance to GO and collect $200.',
    moveToTile: 0,
    reward: 200,
  },
  {
    message: 'Advance to Boardwalk.',
    moveToTile: 39,
  },
  {
    message: 'Advance to Illinois Avenue.',
    moveToTile: 24,
  },
  {
    message: 'Take a trip to Reading Railroad.',
    moveToTile: 5,
  },
  {
    message: 'Go back 3 spaces.',
    moveBy: -3,
  },
  {
    message: 'Go directly to jail. Do not pass GO, do not collect $200.',
    goToJail: true,
  },
  {
    message: 'Make general repairs on all your property. Pay $75.',
    penalty: 75,
  },
  {
    message: 'Speeding fine. Pay $15.',
    penalty: 15,
  },
  {
    message: 'You have been elected chairman of the board. Pay each player $50.',
    payEachPlayer: 50,
  },
  {
    message: 'Your building loan matures. Collect $150.',
    reward: 150,
  },
  {
    message: 'The bank pays you a dividend of $50.',
    reward: 50,
  },
  {
    message: 'Pay a poor tax of $15.',
    penalty: 15,
  },
  {
    message: 'Get out of jail free. Keep this card until needed.',
    getOutOfJailFree: true,
  },
];

export default chanceCards;
