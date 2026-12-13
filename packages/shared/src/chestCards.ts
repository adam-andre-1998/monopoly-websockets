import type { GameCard } from './types';

// Effects used by the current US Monopoly Classic set (2025 G0009 refresh).
// Messages are concise in-app paraphrases of the physical card instructions.
const chestCards: GameCard[] = [
  { message: 'Move to GO and collect $200.', moveToTile: 0, reward: 200 },
  { message: 'A bank error worked in your favor. Collect $200.', reward: 200 },
  { message: 'You adopted a puppy. Pay $50.', penalty: 50 },
  { message: 'Collect $50 from a stock sale.', reward: 50 },
  { message: 'Keep this Get Out of Jail Free card until you need it.', getOutOfJailFree: true },
  { message: 'Go directly to Jail. Do not pass GO or collect $200.', goToJail: true },
  { message: 'Your holiday fund matured. Collect $100.', reward: 100 },
  { message: 'Collect a $20 income tax refund.', reward: 20 },
  { message: 'It is your birthday. Collect $10 from every other player.', collectFromEachPlayer: 10 },
  { message: 'Collect $100 from a matured life insurance policy.', reward: 100 },
  { message: 'Pay $100 in hospital fees.', penalty: 100 },
  { message: 'Pay $50 in school fees.', penalty: 50 },
  { message: 'Collect a $25 consultancy fee.', reward: 25 },
  { message: 'Pay street repairs: $40 per house and $115 per hotel.', repairPerHouse: 40, repairPerHotel: 115 },
  { message: 'Collect $10 for winning second prize in a beauty contest.', reward: 10 },
  { message: 'A mysterious inheritance brings you $100.', reward: 100 },
];

export default chestCards;
