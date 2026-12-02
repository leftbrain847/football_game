/**
 * Words the fictional league is made from. Real city names are fine (sports games commonly use them); the nicknames are
 * invented or plain words that no well-known real team uses, so no city + nickname the generator can make is a real
 * team. test/teams/names.test.ts checks these lists against a test-only fixture of real team names (never shipped).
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
  ['Anglers', 'anchor'], ['Ironclads', 'anchor'], ['Shipwrights', 'anchor'], ['Stevedores', 'anchor'], ['Breakwaters', 'anchor'],
  ['Ferrymen', 'anchor'], ['Lightkeepers', 'star'], ['Lamplighters', 'star'], ['Lodestars', 'star'], ['Polestars', 'star'],
  ['Wayfinders', 'star'], ['Starlings', 'feather'], ['Kestrels', 'wing'], ['Gyrfalcons', 'wing'], ['Goshawks', 'wing'],
  ['Shrikes', 'wing'], ['Albatrosses', 'wing'], ['Cormorants', 'feather'], ['Gannets', 'feather'], ['Petrels', 'wing'],
  ['Shearwaters', 'wing'], ['Gales', 'wave'], ['Squalls', 'wave'], ['Typhoons', 'wave'], ['Mistrals', 'wave'],
  ['Undertow', 'wave'], ['Swells', 'wave'], ['Ridgebacks', 'paw'], ['Martens', 'paw'], ['Ocelots', 'claw'],
  ['Caracals', 'claw'], ['Kodiaks', 'claw'], ['Glaciers', 'mountain'], ['Yetis', 'mountain'], ['Sequoias', 'mountain'],
  ['Ironwoods', 'mountain'], ['Foresters', 'mountain'], ['Prowlers', 'claw'], ['Stoats', 'paw'], ['Ibexes', 'horn'],
  ['Caribou', 'horn'], ['Oryx', 'horn'], ['Muskoxen', 'horn'], ['Kudus', 'horn'], ['Drovers', 'arrow'],
  ['Fletchers', 'arrow'], ['Bowyers', 'arrow'], ['Ironworkers', 'bolt'], ['Smelters', 'bolt'], ['Foundrymen', 'bolt'],
  ['Thunderheads', 'bolt'], ['Downbursts', 'bolt'], ['Tempest', 'bolt'], ['Embers', 'flame'], ['Cinders', 'flame'],
  ['Firewalkers', 'flame'], ['Torchbearers', 'flame'], ['Herons', 'feather'], ['Redtails', 'feather'], ['Kingfishers', 'feather'],
  ['Sandpipers', 'feather'], ['Plovers', 'feather'], ['Curlews', 'feather'], ['Egrets', 'feather'], ['Wardens', 'crown'],
  ['Margraves', 'crown'], ['Stewards', 'crown'], ['Voyagers', 'anchor'], ['Drifters', 'wave'], ['Peregrines', 'wing'],
];

export const LEAGUE_NAMES: readonly string[] = ['Gridiron League', 'Premier Gridiron League', 'Grand Football League', 'Pro Gridiron Association', 'Federal Football League'];
export const STADIUM_WORDS: readonly string[] = ['Riverside', 'Harbor', 'Summit', 'Union', 'Lakeshore', 'Ironworks', 'Founders', 'Heritage', 'Granite', 'Cedar', 'Prairie', 'Canyon', 'Bayfront', 'Millrace', 'Northgate', 'Keystone'];
export const STADIUM_FORMS: readonly string[] = ['{city} Stadium', '{city} Memorial Stadium', '{word} Field', '{word} Park', '{word} Stadium', '{city} Bowl'];
