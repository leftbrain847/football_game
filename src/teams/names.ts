/**
 * Words the fictional league is made from. Real city names are fine (Retro Bowl does the same); nicknames are made
 * up, and test/teams/names.test.ts fails if one matches a real pro football team's (real_names.ts).
 * Each nickname carries the emblem its random logo starts from.
 */
export type Region = 'east' | 'north' | 'south' | 'west';

export interface City { name: string; region: Region }

const region = (r: Region, names: string[]): City[] => names.map((name) => ({ name, region: r }));

export const CITIES: readonly City[] = [
  ...region('east', ['Boston', 'Brooklyn', 'Philadelphia', 'Pittsburgh', 'Hartford', 'Providence', 'Albany', 'Buffalo', 'Newark', 'Richmond', 'Norfolk', 'Syracuse', 'Burlington', 'Rochester', 'Harrisburg', 'Wilmington']),
  ...region('north', ['Chicago', 'Detroit', 'Cleveland', 'Columbus', 'Cincinnati', 'Indianapolis', 'Milwaukee', 'Minneapolis', 'St. Louis', 'Kansas City', 'Omaha', 'Des Moines', 'Toledo', 'Madison', 'Grand Rapids', 'Fargo']),
  ...region('south', ['Atlanta', 'Charlotte', 'Nashville', 'Memphis', 'Birmingham', 'New Orleans', 'Orlando', 'Tampa', 'Louisville', 'Raleigh', 'Charleston', 'Savannah', 'Houston', 'San Antonio', 'Austin', 'Oklahoma City']),
  ...region('west', ['Los Angeles', 'San Diego', 'San Francisco', 'Oakland', 'Sacramento', 'Portland', 'Seattle', 'Denver', 'Phoenix', 'Las Vegas', 'Salt Lake', 'Albuquerque', 'Boise', 'Tucson', 'Spokane', 'Honolulu']),
];

export const REGIONS: readonly Region[] = ['east', 'north', 'south', 'west'];

/** [nickname, emblem]: fictional nicknames only. */
export const NICKNAMES: readonly (readonly [string, string])[] = [
  ['Anglers', 'anchor'], ['Armada', 'anchor'], ['Barons', 'crown'], ['Beacons', 'star'], ['Comets', 'star'],
  ['Condors', 'wing'], ['Cyclones', 'wave'], ['Drifters', 'wave'], ['Foxes', 'paw'], ['Gales', 'wave'],
  ['Glaciers', 'mountain'], ['Gryphons', 'wing'], ['Harriers', 'feather'], ['Herons', 'feather'], ['Highlanders', 'mountain'],
  ['Hounds', 'paw'], ['Ironclads', 'anchor'], ['Jackals', 'claw'], ['Kestrels', 'wing'], ['Kodiaks', 'claw'],
  ['Lumberjacks', 'mountain'], ['Marauders', 'arrow'], ['Miners', 'mountain'], ['Moose', 'horn'], ['Nighthawks', 'wing'],
  ['Ospreys', 'wing'], ['Otters', 'paw'], ['Pilots', 'arrow'], ['Pioneers', 'arrow'], ['Prowlers', 'claw'],
  ['Pumas', 'claw'], ['Redtails', 'feather'], ['Riveters', 'bolt'], ['Rovers', 'arrow'], ['Sentinels', 'star'],
  ['Stags', 'horn'], ['Stingrays', 'wave'], ['Thunderbirds', 'bolt'], ['Tornadoes', 'bolt'], ['Tritons', 'wave'],
  ['Vanguard', 'arrow'], ['Voyagers', 'anchor'], ['Wardens', 'star'], ['Wolverines', 'claw'], ['Yetis', 'mountain'],
  ['Owls', 'feather'], ['Badgers', 'paw'], ['Cougars', 'claw'], ['Corsairs', 'anchor'], ['Dynamos', 'bolt'],
  ['Embers', 'flame'], ['Foresters', 'mountain'], ['Hammers', 'bolt'], ['Kingfishers', 'feather'], ['Lancers', 'arrow'],
  ['Navigators', 'star'], ['Nomads', 'arrow'], ['Orcas', 'wave'], ['Peregrines', 'wing'], ['Ramblers', 'arrow'],
  ['Ridgebacks', 'paw'], ['Sandpipers', 'feather'], ['Scorpions', 'claw'], ['Sequoias', 'mountain'], ['Sidewinders', 'bolt'],
  ['Typhoons', 'wave'], ['Wolfhounds', 'paw'], ['Zephyrs', 'wave'], ['Fireflies', 'flame'], ['Rockhounds', 'mountain'],
  ['Sailors', 'anchor'], ['Tempest', 'bolt'],
];

export const LEAGUE_NAMES: readonly string[] = ['Gridiron League', 'Premier Gridiron League', 'Grand Football League', 'Pro Gridiron Association', 'Federal Football League'];
export const STADIUM_WORDS: readonly string[] = ['Riverside', 'Harbor', 'Summit', 'Union', 'Lakeshore', 'Ironworks', 'Founders', 'Heritage', 'Granite', 'Cedar', 'Prairie', 'Canyon', 'Bayfront', 'Millrace', 'Northgate', 'Keystone'];
export const STADIUM_FORMS: readonly string[] = ['{city} Stadium', '{city} Memorial Stadium', '{word} Field', '{word} Park', '{word} Stadium', '{city} Bowl'];
