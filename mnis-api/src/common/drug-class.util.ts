/**
 * Maps a medicine name (English or Arabic, brand or generic) to the drug classes the ministry AI
 * tracks. Returns null when the name matches none of them (it is then not counted in any class).
 */
export type DrugClassKey =
  'ANTIBIOTICS' | 'ANTIPYRETICS' | 'ORS' | 'IV_FLUIDS' | 'CARDIO' | 'INSULIN' | 'ANTIMALARIALS';

const RULES: Array<[DrugClassKey, RegExp]> = [
  ['INSULIN', /insulin|lantus|novorapid|mixtard|humulin|انسولين|أنسولين/i],
  [
    'ORS',
    /\bors\b|oral rehydration|rehydration salt|hydrolyte|rehydran|محلول(?: معالجة)? الجفاف|محاليل الإرواء|ارواء|إرواء/i,
  ],
  ['IV_FLUIDS', /saline|ringer|dextrose|glucose \d|iv fluid|محلول ملح|رينجر|جلوكوز|محاليل وريدية/i],
  [
    'ANTIMALARIALS',
    /artemether|lumefantrine|coartem|chloroquine|quinine|primaquine|mebendazole|albendazole|ملاريا|كوارتم|كلوروكين/i,
  ],
  [
    'ANTIBIOTICS',
    /amoxi|augmentin|clavul|azithro|zithromax|clarithro|cef|cipro|levoflox|doxy|metronidazole|flagyl|penicillin|ampicillin|gentamicin|vancomycin|meropenem|مضاد حيوي|اموكسي|أموكسي|اوجمنتين|أوجمنتين|ازيثرو|أزيثرو|سيبرو|فلاجيل/i,
  ],
  [
    'ANTIPYRETICS',
    /paracetamol|acetaminophen|panadol|ibuprofen|brufen|diclofenac|cataflam|metamizole|novalgin|aspirin \d{3}|باراسيتامول|بنادول|ايبوبروفين|بروفين|كتافلام|نوفالجين/i,
  ],
  [
    'CARDIO',
    /amlodipine|norvasc|bisoprolol|concor|atenolol|valsartan|losartan|lisinopril|enalapril|captopril|furosemide|lasix|atorvastatin|lipitor|clopidogrel|plavix|aspirin 75|aspirin 81|نورفاسك|كونكور|لازكس|بلافيكس|ضغط|قلب/i,
  ],
];

export function drugClassOf(name: string): DrugClassKey | null {
  for (const [key, re] of RULES) if (re.test(name)) return key;
  return null;
}
