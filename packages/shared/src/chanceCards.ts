import type { GameCard } from './types';

// Effects used by the current US Monopoly Classic set (2025 G0009 refresh).
// Messages are concise in-app paraphrases of the physical card instructions.
const chanceCards: GameCard[] = [
  { message: 'Move to Boardwalk.', moveToTile: 39 },
  { message: 'Move to GO and collect $200.', moveToTile: 0, reward: 200 },
  { message: 'Move to Illinois Avenue. Collect $200 if you pass GO.', moveToTile: 24 },
  { message: 'Move to St. Charles Place. Collect $200 if you pass GO.', moveToTile: 11 },
  { message: 'Move to the next Railroad. Collect $200 if you pass GO; pay twice the usual rent if owned.', moveToNearest: 'railroad', railroadRentMultiplier: 2 },
  { message: 'Move to the next Railroad. Collect $200 if you pass GO; pay twice the usual rent if owned.', moveToNearest: 'railroad', railroadRentMultiplier: 2 },
  { message: 'Move to the next Utility. Collect $200 if you pass GO; if owned, roll and pay ten times the roll.', moveToNearest: 'utility', utilityRentMultiplier: 10 },
  { message: 'Collect a $50 dividend from the Bank.', reward: 50 },
  { message: 'Keep this Get Out of Jail Free card until you need it.', getOutOfJailFree: true },
  { message: 'Move back three spaces.', moveBy: -3 },
  { message: 'Go directly to Jail. Do not pass GO or collect $200.', goToJail: true },
  { message: 'Pay for repairs: $25 per house and $100 per hotel.', repairPerHouse: 25, repairPerHotel: 100 },
  { message: 'Pay a $15 speeding fine.', penalty: 15 },
  { message: 'Travel to Reading Railroad. Collect $200 if you pass GO.', moveToTile: 5 },
  { message: 'Pay each other player $50.', payEachPlayer: 50 },
  { message: 'Collect $150 when your building loan matures.', reward: 150 },
];

export default chanceCards;
