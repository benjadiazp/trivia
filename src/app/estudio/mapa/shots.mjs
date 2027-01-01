// The shot list a story step can carry (journeys.json `scene.shots`, or in
// code for the special scenes), in plain JS so `npm run check:mapa` checks
// the same rules the map plays by. cinema.ts plays them.
//
// A shot starts at `at` (seconds into the step) and lasts until the next
// one starts (the last one, to the end of the step). Lengths are in metres;
// angles in degrees. A number that changes over the shot is written
// [from, to] and eased over it.

/** What each kind of shot does (the defaults are in cinema.ts). */
export const SHOT_KINDS = [
  "establish", // a high, wide view of the place, drifting slowly
  "dolly", // pushes in (or pulls out) toward the subject
  "orbit", // goes around the subject
  "crane", // rises (or comes down) over the subject
  "track", // follows a moving subject from behind or beside, with lag and look-ahead
  "ground", // at eye height among people, over the shoulder
  "path", // along a curve through keyframes (the workbench writes these)
  "locked", // stands still, framed on the subject as it was when the shot began
  "lookUp", // from the ground, looking up (the pillar of fire, the sky)
];

export const EASES = ["linear", "in", "out", "inOut"];

/**
 * What a shot can be about, besides a place id or [lat, lon]: the parts of
 * a story scene (story.ts).
 */
export const STORY_SUBJECTS = [
  "@from", // the place the step starts from
  "@to", // the place it goes to
  "@company", // the middle of those travelling
  "@leader", // the head of the company (the first person the step names)
  "@rear", // the last of them
  "@flood", // the ark of Noé, her middle at the ground or the water (flood.ts; the next five too)
  "@floodDoor", // her door
  "@floodWindow", // her window
  "@floodDove", // the dove
  "@floodSevens", // the clean animals, by sevens
  "@floodAltar", // Noé's altar
  "@inscription", // the altar with words on it (inscription.ts)
  "@riders", // María and the child on the donkey, José leading it (flight.ts)
  "@herd", // where the pigs of the gerasenos go into the lake (swine.ts)
  "@army", // the pursuers' lead chariots
  "@pillar", // the pillar of fire
  "@sea", // the middle of the way through the sea
  "@town", // the middle of the town whose walls fall
  "@wall", // a point at the foot of that wall, facing in
  "@marchers", // the middle of the column marching around it
  "@horns", // the seven priests with the horns
  "@ark", // the priests carrying the Ark
  // The battle for Gabaón (gabaon.ts):
  "@israel", // Israel's army (the head of the column on the night march)
  "@amorites", // the Amorites: Adoni-Zédec's camp, then the middle of their flight
  "@josue", // Josué (near the valley of Ayalón; at the cave of Maquedá)
  "@sun", // the sun as Josué sees it, standing over Gabaón
  "@moon", // the moon over the valley of Ayalón
  "@cave", // the mouth of the cave of Maquedá
  "@kings", // the five kings at the cave
  // The fall of Babilonia (babylon.ts):
  "@babylon", // the middle of the city (the Etemenanki)
  "@palace", // the palace by the river
  "@hall", // the middle of the banquet hall
  "@king", // Belsasar at his table
  "@daniel", // Daniel coming in, then before the wall
  "@writing", // the foot of the wall with the writing, facing into the hall
  "@troops", // the head of the column coming down the riverbed
  "@riverbed", // the river where it comes in under the north wall
  "@diversion", // where the river was turned into the canal
  "@camp", // the Persian camp west of the city
  "@ciro", // Ciro among his officers in it
  "@quay", // the gate onto the quay by the palace, where the troops come in
  "@hallDoor", // inside the banquet hall's door
  "@dario", // Darío el medo on the throne
  // The stories told with the weather (tales.ts):
  "@elias", // Elías (at his altar, on the summit, running to Jezreel)
  "@altar", // Jehová's altar on the Carmelo
  "@baal", // Baal's prophets' heap of stones
  "@crowd", // the people watching on the Carmelo
  "@servant", // Elías's servant looking to the sea
  "@raincloud", // the small cloud from the sea, growing
  "@chariot", // Acab's chariot on the way to Jezreel
  "@ship", // the ship from Jope in the storm; Pablo's on the way to Roma
  "@pablo", // Pablo aboard it (or in the small boat, at Mira)
  "@jonas", // Jonás thrown into the sea
  "@boat", // the disciples' boat on the Mar de Galilea
  "@jesus", // Jesús (in the stern; walking on the water)
  "@pedro", // Pedro (walking on the water)
  "@mountain", // Ras Safsafa, the mountain in smoke
  "@people", // Israel at the foot of the mountain
  "@ark", // the Ark at the head of the march
  "@juda", "@column", // the head of the marching column
  "@bush", // the thorn bush at the foot of Horeb
  // The accounts staged at their place (stages.ts):
  "@stage", // the middle of the scene, facing the way it does
  "@stage2", // its second place: the garden tomb, the three who sleep
  "@stageLead", // who it is about (Jesús, Jacob, José's chariot)
  // The accounts told in code by modules of their own (acts.ts; @ship, @people, @pablo, @army and @stage too):
  "@temple", // the temple of Salomón, burning (siege607.ts)
  "@captives", // the head of those led away
  "@tower", // the tower of Babel (babel.ts)
];

const NUMBERS = ["distance", "height", "angle", "tilt", "fov", "roll"];

const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const isPair = (v) => Array.isArray(v) && v.length === 2 && v.every(isNum);

/**
 * Problems with a shot list, as text (empty when it is fine). `isPlace`
 * says whether an id names a place.
 */
export function shotProblems(shots, isPlace = () => true) {
  const problems = [];
  if (!Array.isArray(shots) || !shots.length) return ["shots must be a non-empty list"];
  const subject = (v, i, key) => {
    if (v == null) return;
    if (Array.isArray(v)) {
      if (!(isPair(v) && v[0] > 22 && v[0] < 43 && v[1] > 10 && v[1] < 50)) problems.push(`shot ${i}: ${key} [lat, lon] outside the map`);
    } else if (typeof v !== "string") problems.push(`shot ${i}: ${key} must be a place id, a story subject or [lat, lon]`);
    else if (v.startsWith("@") ? !STORY_SUBJECTS.includes(v) : !isPlace(v)) problems.push(`shot ${i}: ${key} "${v}" unknown`);
  };
  let last = -1;
  shots.forEach((s, i) => {
    if (!SHOT_KINDS.includes(s.kind)) problems.push(`shot ${i}: kind "${s.kind}" unknown`);
    if (!isNum(s.at) || s.at < 0) problems.push(`shot ${i}: "at" must be seconds ≥ 0`);
    else if (s.at <= last) problems.push(`shot ${i}: shots must be in time order`);
    else last = s.at;
    for (const k of NUMBERS) if (s[k] != null && !isNum(s[k]) && !isPair(s[k])) problems.push(`shot ${i}: ${k} must be a number or [from, to]`);
    for (const v of [s.fov].flat()) if (v != null && isNum(v) && (v < 5 || v > 120)) problems.push(`shot ${i}: fov ${v} outside 5–120°`);
    for (const v of [s.roll].flat()) if (v != null && isNum(v) && Math.abs(v) > 15) problems.push(`shot ${i}: roll ${v} more than 15°`);
    for (const v of [s.distance].flat()) if (v != null && isNum(v) && v < 0) problems.push(`shot ${i}: distance must be ≥ 0`);
    for (const k of ["blend", "lag", "lead", "side", "aim"]) if (s[k] != null && !isNum(s[k])) problems.push(`shot ${i}: ${k} must be a number`);
    if (s.blend != null && s.blend < 0) problems.push(`shot ${i}: blend must be ≥ 0`);
    if (s.handheld != null && !(isNum(s.handheld) && s.handheld >= 0 && s.handheld <= 1)) problems.push(`shot ${i}: handheld must be 0–1`);
    if (s.ease != null && !EASES.includes(s.ease)) problems.push(`shot ${i}: ease "${s.ease}" unknown`);
    for (const k of ["relative", "sharp"]) if (s[k] != null && typeof s[k] !== "boolean") problems.push(`shot ${i}: ${k} must be true or false`);
    if (s.shift != null && !(isPair(s.shift) && s.shift.every((v) => Math.abs(v) <= 0.5))) problems.push(`shot ${i}: shift must be [x, y], each within ±0.5`);
    subject(s.subject, i, "subject");
    subject(s.look, i, "look");
    if (s.kind === "path") {
      const keys = s.keys;
      if (!Array.isArray(keys) || keys.length < 2) problems.push(`shot ${i}: a path needs 2 or more keys`);
      else
        keys.forEach((k, j) => {
          const vec = (v) => Array.isArray(v) && v.length === 3 && v.every(isNum);
          if (!isNum(k.t) || (j > 0 && k.t <= keys[j - 1].t)) problems.push(`shot ${i} key ${j}: t must grow`);
          if (!vec(k.pos) || !vec(k.look)) problems.push(`shot ${i} key ${j}: pos and look must be [x, y, z] metres`);
          if (k.fov != null && !(isNum(k.fov) && k.fov >= 5 && k.fov <= 120)) problems.push(`shot ${i} key ${j}: fov outside 5–120°`);
          if (k.roll != null && !(isNum(k.roll) && Math.abs(k.roll) <= 15)) problems.push(`shot ${i} key ${j}: roll more than 15°`);
        });
    } else if (s.keys != null) problems.push(`shot ${i}: only a path has keys`);
  });
  return problems;
}
