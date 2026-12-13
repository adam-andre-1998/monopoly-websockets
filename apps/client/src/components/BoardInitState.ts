export interface BoardInitTile {
  streetName: string;
  color?: string;
  price?: number;
  ownedBy?: boolean;
  houses?: number;
}

const initialState: BoardInitTile[] = [
  {
    streetName: '',
  },
  {
    streetName: 'Mediterranean Avenue',
    color: 'brown',
    price: 60,
    ownedBy: false,
    houses: 0,
  },
  {
    streetName: 'Community Chest',
  },
  {
    streetName: 'Baltic Avenue',
    color: 'brown',
    price: 60,
    ownedBy: false,
    houses: 0,
  },
  {
    streetName: 'Income Tax',
    price: 200,
  },
  {
    streetName: 'Reading Railroad',
    color: 'railroad',
    price: 200,
  },
  {
    streetName: 'Oriental Avenue',
    color: 'lightblue',
    price: 100,
    ownedBy: false,
    houses: 0,
  },
  {
    streetName: 'Chance',
  },
  {
    streetName: 'Vermont Avenue',
    color: 'lightblue',
    price: 100,
    ownedBy: false,
    houses: 0,
  },
  {
    streetName: 'Connecticut Avenue',
    color: 'lightblue',
    price: 120,
    ownedBy: false,
    houses: 0,
  },
  {
    streetName: 'Jail',
  },
  {
    streetName: 'St. Charles Place',
    color: 'pink',
    price: 140,
    ownedBy: false,
    houses: 0,
  },
  {
    streetName: 'Electric Company',
    price: 150,
  },
  {
    streetName: 'States Avenue',
    color: 'pink',
    price: 140,
    ownedBy: false,
    houses: 0,
  },
  {
    streetName: 'Virginia Avenue',
    color: 'pink',
    price: 160,
    ownedBy: false,
    houses: 0,
  },
  {
    streetName: 'Pennsylvania Railroad',
    color: 'railroad',
    price: 200,
  },
  {
    streetName: 'St. James Place',
    color: 'orange',
    price: 180,
    ownedBy: false,
    houses: 0,
  },
  {
    streetName: 'Chance',
  },
  {
    streetName: 'Tennessee Avenue',
    color: 'orange',
    price: 180,
    ownedBy: false,
    houses: 0,
  },
  {
    streetName: 'New York Avenue',
    color: 'orange',
    price: 200,
    ownedBy: false,
    houses: 0,
  },
  {
    streetName: 'Free Parking',
  },
  {
    streetName: 'Kentucky Avenue',
    color: 'red',
    price: 220,
    ownedBy: false,
    houses: 0,
  },
  {
    streetName: 'Chance',
  },
  {
    streetName: 'Indiana Avenue',
    color: 'red',
    price: 220,
    ownedBy: false,
    houses: 0,
  },
  {
    streetName: 'Illinois Avenue',
    color: 'red',
    price: 240,
    ownedBy: false,
    houses: 0,
  },
  {
    streetName: 'Short Line',
    color: 'railroad',
    price: 200,
  },
  {
    streetName: 'Atlantic Avenue',
    color: 'yellow',
    price: 260,
    ownedBy: false,
    houses: 0,
  },
  {
    streetName: 'Ventnor Avenue',
    color: 'yellow',
    price: 260,
    ownedBy: false,
    houses: 0,
  },
  {
    streetName: 'Water Works',
    price: 150,
  },
  {
    streetName: 'Marvin Gardens',
    color: 'yellow',
    price: 280,
    ownedBy: false,
    houses: 0,
  },
  {
    streetName: 'Go To Jail',
  },
  {
    streetName: 'Pacific Avenue',
    color: 'green',
    price: 300,
    ownedBy: false,
    houses: 0,
  },
  {
    streetName: 'North Carolina Avenue',
    color: 'green',
    price: 300,
    ownedBy: false,
    houses: 0,
  },
  {
    streetName: 'Community Chest',
  },
  {
    streetName: 'Pennsylvania Avenue',
    color: 'green',
    price: 320,
    ownedBy: false,
    houses: 0,
  },
  {
    streetName: 'B. & O. Railroad',
    color: 'railroad',
    price: 200,
  },
  {
    streetName: 'Chance',
  },
  {
    streetName: 'Park Place',
    color: 'blue',
    price: 350,
    ownedBy: false,
    houses: 0,
  },
  {
    streetName: 'Luxury Tax',
    price: 75,
  },
  {
    streetName: 'Boardwalk',
    color: 'blue',
    price: 400,
    ownedBy: false,
    houses: 0,
  },
];

export default initialState;
