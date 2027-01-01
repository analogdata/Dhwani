import overrides from './voice-genders.json';

const F = 'aaliyah abby abigail adriana alice alicia alina alison amanda amber amelia amy anna anne annie ariana ashley aurora ava barbara bella beth brenda brooke camila carla carol caroline cassandra catherine charlotte chloe claire clara daisy dana daphne diana elena eleanor elise ella ellie emily emma eva evelyn fiona freya gabriella grace hannah heather helen holly irene isabella isla ivy jade jane jasmine jennifer jessica jill joanna julia julie kate katherine kathy katie kayla kelly laura lauren layla leah lily linda lisa lucy luna mabel maria marie maya megan mia michelle mila molly nadia naomi natalie nicole nina nora olivia paige penelope phoebe priya rachel rebecca rose ruby samantha sarah sophia sophie stella susan sydney tara tessa victoria violet willow zara zoe zoey';
const M = 'adam aiden alan andrew anthony arthur austin ben benjamin brandon brian caleb carl charles christopher colin connor daniel david dean dennis derek dylan edward eli elijah eric ethan evan frank gabriel george gordon graham greg harry henry hugo ian isaac jack jacob jake james jason jeff jeremy joe john jonathan joseph joshua julian justin keith kevin kyle leo liam logan lucas luke marcus mark martin matt matthew max michael mike nathan neil nick noah oliver oscar owen patrick paul peter philip ralph richard robert ryan samuel scott sean simon stephen steve thomas tim timothy tom tyler victor vincent walter william zach zachary';
const FEMALE = new Set(F.split(' ')), MALE = new Set(M.split(' '));

const norm = (g) => {
  const s = String(g || '').toLowerCase().trim();
  if (/^(f|female|woman|feminine)$/.test(s)) return 'Female';
  if (/^(m|male|man|masculine)$/.test(s)) return 'Male';
  return '';
};

// Order of trust: your own overrides, a gender field in the catalog, the words female/male in its
// description, then a first-name guess. Returns 'Female', 'Male' or '' (unknown).
export function genderOf(name, row) {
  const o = norm(overrides[name]);
  if (o) return o;
  if (row) {
    const g = norm(row.gender ?? row.sex ?? row.voice_gender);
    if (g) return g;
    const blob = JSON.stringify(row).toLowerCase();
    if (/\b(female|woman)\b/.test(blob)) return 'Female';
    if (/\b(male|man)\b/.test(blob)) return 'Male';
  }
  const first = String(name).toLowerCase().replace(/[^a-zà-ÿ ]/g, ' ').trim().split(/\s+/)[0];
  if (FEMALE.has(first)) return 'Female';
  if (MALE.has(first)) return 'Male';
  return '';
}
