/**
 * Real pro football nicknames, current and well-known past ones (NFL and its old rivals, CFL, WLAF/NFL Europe, USFL,
 * XFL, AAF, UFL). The game ships none of these: the league generator never makes one and a test checks the shipped
 * word lists against it. Players may still type any name into their own teams. Lowercase, compared case-blind.
 */
export const REAL_PRO_NICKNAMES: readonly string[] = [
  // NFL, current
  'cardinals', 'falcons', 'ravens', 'bills', 'panthers', 'bears', 'bengals', 'browns', 'cowboys', 'broncos', 'lions',
  'packers', 'texans', 'colts', 'jaguars', 'chiefs', 'raiders', 'chargers', 'rams', 'dolphins', 'vikings', 'patriots',
  'saints', 'giants', 'jets', 'eagles', 'steelers', '49ers', 'niners', 'seahawks', 'buccaneers', 'bucs', 'titans',
  'commanders',
  // NFL, past names and AAFC/AFL clubs
  'oilers', 'redskins', 'football team', 'yanks', 'dons', 'bisons', 'yankees', 'spartans', 'bulldogs', 'yellow jackets',
  'steam roller', 'staleys', 'decatur staleys', 'pros', 'tigers', 'maroons', 'triangles', 'hornets', 'rockets',
  // CFL, current and past
  'stampeders', 'elks', 'eskimos', 'roughriders', 'rough riders', 'blue bombers', 'tiger-cats', 'tiger cats', 'ticats',
  'argonauts', 'argos', 'redblacks', 'alouettes', 'renegades', 'barracudas', 'pirates', 'posse', 'mad dogs', 'stallions',
  // WLAF / NFL Europe
  'monarchs', 'galaxy', 'fire', 'dragons', 'claymores', 'thunder', 'surge', 'riders', 'machine', 'knights', 'glory',
  'skyhawks', 'centurions', 'sea devils', 'admirals',
  // USFL (1983-85 and 2022-23)
  'generals', 'gamblers', 'breakers', 'maulers', 'bandits', 'stars', 'showboats', 'federals', 'gold', 'invaders',
  'express', 'wranglers', 'outlaws', 'blitz', 'bulls', 'gunslingers',
  // XFL (2001, 2020, 2023), AAF, UFL
  'maniax', 'demons', 'xtreme', 'enforcers', 'rage', 'hitmen', 'defenders', 'guardians', 'wildcats', 'roughnecks',
  'sea dragons', 'battlehawks', 'vipers', 'brahmas', 'apollos', 'fleet', 'hotshots', 'iron', 'legends', 'aviators',
];

const REAL = new Set(REAL_PRO_NICKNAMES);
/** True when a nickname is a real pro football team's (case and spacing ignored). */
export const isRealNickname = (name: string): boolean => REAL.has(name.trim().toLowerCase().replace(/\s+/g, ' '));
