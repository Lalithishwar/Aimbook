import type { MockCatalogEntry, MockTrack, Question, TestPaper, TopicPaperEntry } from '../types';
import { EXAM_CONFIGS, getMarkingForTest } from '../utils/examEngine';

function seededRng(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function shuffleWithRng<T>(items: T[], rng: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

const ENGLISH_BANK: Array<{
  chapter: string;
  q: string;
  opts: [string, string, string, string];
  ans: number;
  exp: string;
  year: string;
}> = [
  { chapter: 'Idioms & Phrases', q: 'Meaning of "To burn the midnight oil":', opts: ['Waste fuel', 'Study or work late at night', 'Start an argument', 'Give up early'], ans: 1, exp: 'Means working or studying late into the night.', year: 'PYQ-2025' },
  { chapter: 'Idioms & Phrases', q: 'Meaning of "Once in a blue moon":', opts: ['Every month', 'Very rarely', 'At midnight', 'Without warning'], ans: 1, exp: 'Used for something that happens very rarely.', year: 'PYQ-2024' },
  { chapter: 'Idioms & Phrases', q: 'Meaning of "A bolt from the blue":', opts: ['A sudden shock', 'A rainstorm', 'A brave act', 'An easy task'], ans: 0, exp: 'Refers to an unexpected and shocking event.', year: 'PYQ-2025' },
  { chapter: 'Idioms & Phrases', q: 'Meaning of "Hit the nail on the head":', opts: ['Get injured', 'Describe something exactly right', 'Delay a task', 'Make a mistake'], ans: 1, exp: 'Means identifying the exact point or cause.', year: 'PYQ-2023' },
  { chapter: 'Idioms & Phrases', q: 'Meaning of "Break the ice":', opts: ['Cool down anger', 'Start a conversation', 'Cancel a plan', 'Leave quickly'], ans: 1, exp: 'Means easing tension and starting friendly talk.', year: 'PYQ-2024' },
  { chapter: 'Idioms & Phrases', q: 'Meaning of "Call it a day":', opts: ['Work overtime', 'Stop working for the day', 'Start a new job', 'Take a long holiday'], ans: 1, exp: 'Means deciding to finish work for the day.', year: 'PYQ-2022' },
  { chapter: 'Synonyms & Antonyms', q: 'Choose the antonym of "PRAGMATIC":', opts: ['Practical', 'Realistic', 'Idealistic', 'Sensible'], ans: 2, exp: 'Pragmatic means practical; idealistic is opposite.', year: 'PYQ-2025' },
  { chapter: 'Synonyms & Antonyms', q: 'Choose the synonym of "CANDID":', opts: ['Secretive', 'Frank', 'Rude', 'Shy'], ans: 1, exp: 'Candid means honest, open, and frank.', year: 'PYQ-2024' },
  { chapter: 'Synonyms & Antonyms', q: 'Choose the antonym of "MITIGATE":', opts: ['Reduce', 'Aggravate', 'Soften', 'Ease'], ans: 1, exp: 'Mitigate means lessen; aggravate means worsen.', year: 'PYQ-2025' },
  { chapter: 'Synonyms & Antonyms', q: 'Choose the synonym of "DILIGENT":', opts: ['Lazy', 'Hardworking', 'Careless', 'Quick'], ans: 1, exp: 'Diligent means steady and hardworking.', year: 'PYQ-2023' },
  { chapter: 'Synonyms & Antonyms', q: 'Choose the antonym of "LUCID":', opts: ['Clear', 'Simple', 'Obscure', 'Bright'], ans: 2, exp: 'Lucid means easy to understand; obscure means unclear.', year: 'PYQ-2024' },
  { chapter: 'Synonyms & Antonyms', q: 'Choose the synonym of "TENACIOUS":', opts: ['Weak', 'Persistent', 'Fragile', 'Brief'], ans: 1, exp: 'Tenacious means determined and persistent.', year: 'PYQ-2026' },
  { chapter: 'Error Spotting', q: 'Find the error: "Scarcely had the alarm rung / than the team / rushed outside / No error."', opts: ['Scarcely had the alarm rung', 'than the team', 'rushed outside', 'No error'], ans: 1, exp: '"Scarcely" always pairs with "when", not "than".', year: 'PYQ-2025' },
  { chapter: 'Error Spotting', q: 'Find the error: "Neither of the two officers / were present / at the briefing / No error."', opts: ['Neither of the two officers', 'were present', 'at the briefing', 'No error'], ans: 1, exp: '"Neither of" takes a singular verb ("was present").', year: 'PYQ-2024' },
  { chapter: 'Error Spotting', q: 'Find the error: "He prefers / coffee than / tea in the morning / No error."', opts: ['He prefers', 'coffee than', 'tea in the morning', 'No error'], ans: 1, exp: '"Prefer" takes "to", not "than".', year: 'PYQ-2023' },
  { chapter: 'Error Spotting', q: 'Find the error: "One of my friend / lives near / the airbase / No error."', opts: ['One of my friend', 'lives near', 'the airbase', 'No error'], ans: 0, exp: '"One of" is followed by a plural noun ("friends").', year: 'PYQ-2025' },
  { chapter: 'Parts of Speech', q: 'Part of speech of "swiftly": "The patrol moved swiftly across the ridge."', opts: ['Adjective', 'Adverb', 'Preposition', 'Conjunction'], ans: 1, exp: 'It modifies the verb "moved", so it is an adverb.', year: 'PYQ-2025' },
  { chapter: 'Parts of Speech', q: 'Part of speech of "under": "The file is under the desk."', opts: ['Verb', 'Adverb', 'Preposition', 'Noun'], ans: 2, exp: '"Under" shows position relative to "the desk".', year: 'PYQ-2024' },
  { chapter: 'Fill in the Blanks', q: 'The committee reached a ______ decision after hours of discussion.', opts: ['unanimous', 'erratic', 'fragile', 'random'], ans: 0, exp: '"Unanimous" means agreed by everyone.', year: 'PYQ-2024' },
  { chapter: 'Fill in the Blanks', q: 'She has been preparing for the exam ______ January.', opts: ['for', 'since', 'from', 'by'], ans: 1, exp: 'Use "since" for a specific starting point in time.', year: 'PYQ-2025' },
  { chapter: 'Fill in the Blanks', q: 'The aircraft landed safely ______ heavy fog.', opts: ['despite', 'although', 'because', 'unless'], ans: 0, exp: '"Despite" is followed directly by a noun phrase.', year: 'PYQ-2026' },
  { chapter: 'Sentence Ordering', q: 'Choose the best spelling:', opts: ['Acomodation', 'Accommodation', 'Accomodation', 'Acommodation'], ans: 1, exp: 'Correct spelling has double "c" and double "m".', year: 'PYQ-2023' },
  { chapter: 'Sentence Ordering', q: 'Choose the best spelling:', opts: ['Lieutenant', 'Leutenant', 'Liutenant', 'Lieutanant'], ans: 0, exp: 'Standard military rank spelling is Lieutenant.', year: 'PYQ-2025' },
  { chapter: 'Cloze Test', q: 'Passive voice of "The pilot flew the jet."', opts: ['The jet is flown by the pilot.', 'The jet was flown by the pilot.', 'The jet had flown by the pilot.', 'The jet flew the pilot.'], ans: 1, exp: 'Simple past active changes to "was + past participle".', year: 'PYQ-2024' },
];

const GS_BANK: Array<{
  chapter: string;
  q: string;
  qHi: string;
  opts: [string, string, string, string];
  optsHi: [string, string, string, string];
  ans: number;
  exp: string;
  stmt: boolean;
  year: string;
}> = [
  { chapter: 'Defence & Current Affairs', q: 'Where is the headquarters of Eastern Air Command of the IAF?', qHi: 'भारतीय वायु सेना के पूर्वी वायु कमान का मुख्यालय कहाँ है?', opts: ['Shillong', 'Prayagraj', 'Gandhinagar', 'Nagpur'], optsHi: ['शिलांग', 'प्रयागराज', 'गांधीनगर', 'नागपुर'], ans: 0, exp: 'Eastern Air Command is at Shillong, Meghalaya.', stmt: false, year: 'PYQ-2026' },
  { chapter: 'Defence & Current Affairs', q: 'Where is the Indian Military Academy (IMA) located?', qHi: 'भारतीय सैन्य अकादमी (IMA) कहाँ स्थित है?', opts: ['Pune', 'Dehradun', 'Gaya', 'Chennai'], optsHi: ['पुणे', 'देहरादून', 'गया', 'चेन्नई'], ans: 1, exp: 'IMA is in Dehradun; OTA is in Chennai; NDA is in Khadakwasla, Pune.', stmt: false, year: 'PYQ-2025' },
  { chapter: 'Polity', q: 'Which Article deals with Financial Emergency in India?', qHi: 'भारत में वित्तीय आपातकाल किस अनुच्छेद से संबंधित है?', opts: ['Article 352', 'Article 356', 'Article 360', 'Article 368'], optsHi: ['अनुच्छेद 352', 'अनुच्छेद 356', 'अनुच्छेद 360', 'अनुच्छेद 368'], ans: 2, exp: 'Article 360 covers Financial Emergency.', stmt: false, year: 'PYQ-2025' },
  { chapter: 'Polity', q: 'Consider statements about Money Bills (Article 110):\n1. Can only be introduced in Lok Sabha.\n2. Rajya Sabha can hold it for 30 days.\nWhich is correct?', qHi: 'धन विधेयक (अनुच्छेद 110) के बारे में:\n1. केवल लोकसभा में पेश होता है।\n2. राज्यसभा 30 दिनों तक रोक सकती है।\nकौन-सा सही है?', opts: ['1 only', '2 only', 'Both 1 and 2', 'Neither'], optsHi: ['केवल 1', 'केवल 2', '1 और 2 दोनों', 'कोई नहीं'], ans: 0, exp: 'Rajya Sabha can hold a Money Bill for at most 14 days.', stmt: true, year: 'PYQ-2026' },
  { chapter: 'Polity', q: 'Which writ is issued to produce a detained person before a court?', qHi: 'बंदी व्यक्ति को न्यायालय में पेश करने के लिए कौन-सी रिट जारी होती है?', opts: ['Mandamus', 'Habeas Corpus', 'Certiorari', 'Quo Warranto'], optsHi: ['परमादेश', 'बंदी प्रत्यक्षीकरण', 'उत्प्रेषण', 'अधिकार पृच्छा'], ans: 1, exp: 'Habeas Corpus literally means "to have the body".', stmt: false, year: 'PYQ-2024' },
  { chapter: 'Modern History', q: 'Consider Quit India Movement (1942):\n1. Passed at Bombay session.\n2. Largely leaderless initially after arrests.\nWhich is correct?', qHi: 'भारत छोड़ो आंदोलन (1942):\n1. बंबई अधिवेशन में पारित हुआ।\n2. गिरफ्तारी के बाद प्रारंभ में नेतृत्वविहीन रहा।\nकौन-सा सही है?', opts: ['1 only', '2 only', 'Both 1 and 2', 'Neither'], optsHi: ['केवल 1', 'केवल 2', '1 और 2 दोनों', 'कोई नहीं'], ans: 2, exp: 'Both statements are correct.', stmt: true, year: 'PYQ-2025' },
  { chapter: 'Modern History', q: 'Who founded the Forward Bloc in 1939?', qHi: '1939 में फॉरवर्ड ब्लॉक की स्थापना किसने की?', opts: ['Subhas Chandra Bose', 'Bhagat Singh', 'Jawaharlal Nehru', 'Lala Lajpat Rai'], optsHi: ['सुभाष चंद्र बोस', 'भगत सिंह', 'जवाहरलाल नेहरू', 'लाला लाजपत राय'], ans: 0, exp: 'Subhas Chandra Bose founded Forward Bloc in May 1939.', stmt: false, year: 'PYQ-2024' },
  { chapter: 'Modern History', q: 'In which year did the Battle of Plassey take place?', qHi: 'प्लासी का युद्ध किस वर्ष हुआ था?', opts: ['1757', '1764', '1857', '1748'], optsHi: ['1757', '1764', '1857', '1748'], ans: 0, exp: 'Battle of Plassey was fought on 23 June 1757.', stmt: false, year: 'PYQ-2023' },
  { chapter: 'Geography', q: 'Tropic of Cancer statements:\n1. Passes through 8 Indian states.\n2. Mahi River crosses it twice.\nWhich is correct?', qHi: 'कर्क रेखा:\n1. आठ राज्यों से गुजरती है।\n2. माही नदी इसे दो बार काटती है।\nकौन-सा सही है?', opts: ['1 only', '2 only', 'Both 1 and 2', 'Neither'], optsHi: ['केवल 1', 'केवल 2', '1 और 2 दोनों', 'कोई नहीं'], ans: 2, exp: 'Both statements are true.', stmt: true, year: 'PYQ-2025' },
  { chapter: 'Geography', q: 'Which is the longest river in peninsular India?', qHi: 'प्रायद्वीपीय भारत की सबसे लंबी नदी कौन-सी है?', opts: ['Krishna', 'Godavari', 'Kaveri', 'Narmada'], optsHi: ['कृष्णा', 'गोदावरी', 'कावेरी', 'नर्मदा'], ans: 1, exp: 'Godavari (~1465 km) is called Dakshin Ganga.', stmt: false, year: 'PYQ-2024' },
  { chapter: 'Geography', q: 'Which mountain pass connects Srinagar to Leh?', qHi: 'कौन-सा दर्रा श्रीनगर को लेह से जोड़ता है?', opts: ['Zoji La', 'Rohtang', 'Nathu La', 'Shipki La'], optsHi: ['जोज़िला', 'रोहतांग', 'नाथूला', 'शिपकी ला'], ans: 0, exp: 'Zoji La connects Srinagar and Leh in Ladakh.', stmt: false, year: 'PYQ-2025' },
  { chapter: 'Physics & Chemistry', q: 'Why does a clear daytime sky appear blue?', qHi: 'स्वच्छ दिन का आकाश नीला क्यों दिखाई देता है?', opts: ['Total internal reflection', 'Rayleigh scattering', 'Dispersion', 'Refraction'], optsHi: ['पूर्ण आंतरिक परावर्तन', 'रैले प्रकीर्णन', 'वर्ण विक्षेपण', 'अपवर्तन'], ans: 1, exp: 'Blue light scatters most strongly due to shorter wavelength.', stmt: false, year: 'PYQ-2024' },
  { chapter: 'Physics & Chemistry', q: 'What is the SI unit of electrical resistance?', qHi: 'विद्युत प्रतिरोध का SI मात्रक क्या है?', opts: ['Watt', 'Ohm', 'Volt', 'Ampere'], optsHi: ['वाट', 'ओम', 'वोल्ट', 'एम्पियर'], ans: 1, exp: 'Ohm (Ω) measures electrical resistance.', stmt: false, year: 'PYQ-2023' },
  { chapter: 'Physics & Chemistry', q: 'Which gas is most abundant in Earth’s atmosphere?', qHi: 'पृथ्वी के वायुमंडल में सबसे अधिक कौन-सी गैस है?', opts: ['Oxygen', 'Nitrogen', 'Argon', 'Carbon Dioxide'], optsHi: ['ऑक्सीजन', 'नाइट्रोजन', 'आर्गन', 'कार्बन डाइऑक्साइड'], ans: 1, exp: 'Nitrogen makes up about 78% of the atmosphere.', stmt: false, year: 'PYQ-2024' },
  { chapter: 'Biology', q: 'Which vitamin deficiency causes scurvy?', qHi: 'किस विटामिन की कमी से स्कर्वी रोग होता है?', opts: ['Vitamin A', 'Vitamin B12', 'Vitamin C', 'Vitamin D'], optsHi: ['विटामिन A', 'विटामिन B12', 'विटामिन C', 'विटामिन D'], ans: 2, exp: 'Vitamin C (ascorbic acid) prevents scurvy.', stmt: false, year: 'PYQ-2025' },
  { chapter: 'Biology', q: 'Powerhouse of the cell is:', qHi: 'कोशिका का पावरहाउस किसे कहा जाता है?', opts: ['Ribosome', 'Mitochondria', 'Golgi body', 'Nucleus'], optsHi: ['राइबोसोम', 'माइटोकॉन्ड्रिया', 'गॉल्जी बॉडी', 'नाभिक'], ans: 1, exp: 'Mitochondria generates ATP energy.', stmt: false, year: 'PYQ-2023' },
  { chapter: 'Economics', q: 'Which body regulates monetary policy in India?', qHi: 'भारत में मौद्रिक नीति कौन नियंत्रित करता है?', opts: ['SEBI', 'RBI', 'NITI Aayog', 'Finance Commission'], optsHi: ['सेबी', 'आरबीआई', 'नीति आयोग', 'वित्त आयोग'], ans: 1, exp: 'Reserve Bank of India (RBI) sets repo rate and monetary policy.', stmt: false, year: 'PYQ-2025' },
  { chapter: 'Economics', q: 'GDP stands for:', qHi: 'GDP का पूर्ण रूप क्या है?', opts: ['Gross Domestic Product', 'General Debt Policy', 'Global Demand Price', 'Gross Development Plan'], optsHi: ['सकल घरेलू उत्पाद', 'सामान्य ऋण नीति', 'वैश्विक मांग मूल्य', 'सकल विकास योजना'], ans: 0, exp: 'Gross Domestic Product measures total domestic output.', stmt: false, year: 'PYQ-2024' },
];

function makeMathsQuestion(index: number, exam: 'AFCAT' | 'CDS', rng: () => number): Question {
  const kind = index % 6;
  const id = `m-${exam}-${index}-${Math.floor(rng() * 10000)}`;
  if (kind === 0) {
    const a = 6 + Math.floor(rng() * 12);
    const b = 6 + Math.floor(rng() * 12);
    const prod = a * b;
    const sum = a + b;
    const ansVal = (prod / sum).toFixed(2);
    const opts = shuffleWithRng(
      [ansVal, ((prod / sum) + 1.2).toFixed(2), (Math.max(1, prod / sum - 1.1)).toFixed(2), ((a + b) / 2).toFixed(2)],
      rng,
    ) as [string, string, string, string];
    return {
      id, exam, subject: 'Maths', chapter: 'Time & Work', yearTag: 'PYQ-Pattern', isStatementBased: false, caQuarter: null,
      qText: `A finishes a job in ${a} days and B in ${b} days. Working together, how many days will they take?`,
      qTextHi: `A एक काम ${a} दिनों में और B ${b} दिनों में पूरा करता है। दोनों मिलकर कितने दिनों में पूरा करेंगे?`,
      options: opts.map((x) => `${x} days`) as [string, string, string, string],
      optionsHi: opts.map((x) => `${x} दिन`) as [string, string, string, string],
      correctIndex: opts.indexOf(ansVal),
      explanation: `Use ab/(a+b) = (${a}×${b})/(${a}+${b}) = ${ansVal} days.`,
    };
  }
  if (kind === 1) {
    const mark = 10 + Math.floor(rng() * 30);
    const disc = 5 + Math.floor(rng() * 20);
    const net = Math.round((mark - disc - (mark * disc) / 100) * 100) / 100;
    const ansStr = `${net}%`;
    const wrong1 = `${Math.round((mark - disc) * 100) / 100}%`;
    const wrong2 = `${Math.round((net + 2.5) * 100) / 100}%`;
    const wrong3 = `${Math.round((net - 2.0) * 100) / 100}%`;
    const opts = shuffleWithRng([ansStr, wrong1, wrong2, wrong3], rng) as [string, string, string, string];
    return {
      id, exam, subject: 'Maths', chapter: 'Profit & Loss', yearTag: 'PYQ-Pattern', isStatementBased: false, caQuarter: null,
      qText: `An item is marked ${mark}% above cost price and sold at ${disc}% discount. Find net profit/loss %.`,
      qTextHi: `एक वस्तु का अंकित मूल्य क्रय मूल्य से ${mark}% अधिक है और ${disc}% छूट दी जाती है। शुद्ध लाभ/हानि % ज्ञात करें।`,
      options: opts,
      optionsHi: opts,
      correctIndex: opts.indexOf(ansStr),
      explanation: `Formula: x - y - xy/100 = ${mark} - ${disc} - ${(mark * disc) / 100} = ${net}%.`,
    };
  }
  if (kind === 2) {
    const speedKmh = 36 + Math.floor(rng() * 8) * 18;
    const speedMs = (speedKmh * 5) / 18;
    const time = 10 + Math.floor(rng() * 15);
    const dist = speedMs * time;
    const ansStr = `${dist} m`;
    const opts = shuffleWithRng([ansStr, `${dist + 40} m`, `${dist - 30} m`, `${dist + 80} m`], rng) as [string, string, string, string];
    return {
      id, exam, subject: 'Maths', chapter: 'Speed, Time & Distance', yearTag: 'PYQ-Pattern', isStatementBased: false, caQuarter: null,
      qText: `A train moves at ${speedKmh} km/h and crosses a pole in ${time} seconds. What is the length of the train?`,
      qTextHi: `एक ट्रेन ${speedKmh} किमी/घंटा की गति से एक खंभे को ${time} सेकंड में पार करती है। ट्रेन की लंबाई क्या है?`,
      options: opts,
      optionsHi: opts,
      correctIndex: opts.indexOf(ansStr),
      explanation: `Speed = ${speedKmh} × 5/18 = ${speedMs} m/s. Length = ${speedMs} × ${time} = ${dist} m.`,
    };
  }
  if (kind === 3) {
    const k = 3 + Math.floor(rng() * 8);
    const ans = k * k - 2;
    const ansStr = String(ans);
    const opts = shuffleWithRng([ansStr, String(k * k), String(k * k + 2), String(ans - 2)], rng) as [string, string, string, string];
    return {
      id, exam, subject: 'Maths', chapter: 'Algebra', yearTag: 'PYQ-Pattern', isStatementBased: false, caQuarter: null,
      qText: `If x + 1/x = ${k}, find the value of x² + 1/x².`,
      qTextHi: `यदि x + 1/x = ${k} हो, तो x² + 1/x² का मान क्या होगा?`,
      options: opts,
      optionsHi: opts,
      correctIndex: opts.indexOf(ansStr),
      explanation: `Square both sides: (x + 1/x)² - 2 = ${k * k} - 2 = ${ans}.`,
    };
  }
  if (kind === 4) {
    const p = (1 + Math.floor(rng() * 9)) * 1000;
    const r = 5 + Math.floor(rng() * 10);
    const t = 2 + Math.floor(rng() * 3);
    const si = (p * r * t) / 100;
    const ansStr = `₹${si}`;
    const opts = shuffleWithRng([ansStr, `₹${si + 200}`, `₹${Math.max(100, si - 150)}`, `₹${si + 400}`], rng) as [string, string, string, string];
    return {
      id, exam, subject: 'Maths', chapter: 'Simple & Compound Interest', yearTag: 'PYQ-Pattern', isStatementBased: false, caQuarter: null,
      qText: `Find the simple interest on ₹${p} at ${r}% per annum for ${t} years.`,
      qTextHi: `₹${p} पर ${r}% वार्षिक दर से ${t} वर्षों का साधारण ब्याज ज्ञात करें।`,
      options: opts,
      optionsHi: opts,
      correctIndex: opts.indexOf(ansStr),
      explanation: `SI = (P × R × T) / 100 = (${p} × ${r} × ${t}) / 100 = ₹${si}.`,
    };
  }
  const n1 = 10 + Math.floor(rng() * 20);
  const n2 = 20 + Math.floor(rng() * 20);
  const n3 = 30 + Math.floor(rng() * 20);
  const avg = Math.round(((n1 + n2 + n3) / 3) * 100) / 100;
  const ansStr = String(avg);
  const opts = shuffleWithRng([ansStr, String(Math.round((avg + 3) * 100) / 100), String(Math.round((avg - 2.5) * 100) / 100), String(Math.round((avg + 5.5) * 100) / 100)], rng) as [string, string, string, string];
  return {
    id, exam, subject: 'Maths', chapter: 'Average', yearTag: 'PYQ-Pattern', isStatementBased: false, caQuarter: null,
    qText: `Find the average of ${n1}, ${n2}, and ${n3}.`,
    qTextHi: `${n1}, ${n2} और ${n3} का औसत ज्ञात करें।`,
    options: opts,
    optionsHi: opts,
    correctIndex: opts.indexOf(ansStr),
    explanation: `Average = (${n1} + ${n2} + ${n3}) / 3 = ${avg}.`,
  };
}

function makeReasoningQuestion(index: number, rng: () => number): Question {
  const id = `r-afcat-${index}-${Math.floor(rng() * 10000)}`;
  if (index % 2 === 0) {
    const start = 2 + Math.floor(rng() * 6);
    const mult = 2;
    const add = 1 + Math.floor(rng() * 3);
    const seq: number[] = [start];
    for (let i = 0; i < 4; i += 1) seq.push(seq[seq.length - 1] * mult + add);
    const ans = seq[seq.length - 1] * mult + add;
    const opts = shuffleWithRng([String(ans), String(ans + 2), String(ans - 3), String(ans + 6)], rng) as [string, string, string, string];
    return {
      id, exam: 'AFCAT', subject: 'Reasoning', chapter: 'Series & Analogy', yearTag: 'PYQ-Pattern', isStatementBased: false, caQuarter: null,
      qText: `Find the next number in the series: ${seq.join(', ')}, ?`,
      options: opts,
      correctIndex: opts.indexOf(String(ans)),
      explanation: `Pattern: multiply by ${mult} and add ${add}. Next = ${ans}.`,
    };
  }
  const triples: Array<[number, number, number]> = [
    [3, 4, 5], [6, 8, 10], [5, 12, 13], [9, 12, 15], [8, 15, 17],
  ];
  const [a, b, c] = triples[Math.floor(rng() * triples.length)];
  const mult = 1 + Math.floor(rng() * 5);
  const ans = `${c * mult} km`;
  const opts = shuffleWithRng([ans, `${(a + b) * mult} km`, `${(c + 2) * mult} km`, `${(c - 1) * mult} km`], rng) as [string, string, string, string];
  return {
    id, exam: 'AFCAT', subject: 'Reasoning', chapter: 'Direction Sense', yearTag: 'PYQ-Pattern', isStatementBased: false, caQuarter: null,
    qText: `A pilot flies ${a * mult} km North and then ${b * mult} km East. Shortest distance back to base?`,
    options: opts,
    correctIndex: opts.indexOf(ans),
    explanation: `Right triangle rule: √((${a * mult})² + (${b * mult})²) = ${c * mult} km.`,
  };
}

function buildEnglishQ(i: number, exam: 'AFCAT' | 'CDS', rng: () => number): Question {
  const tpl = ENGLISH_BANK[i % ENGLISH_BANK.length];
  return {
    id: `en-${exam}-${i}-${Math.floor(rng() * 10000)}`,
    exam,
    subject: 'English',
    chapter: tpl.chapter,
    yearTag: tpl.year,
    isStatementBased: false,
    caQuarter: null,
    qText: tpl.q,
    options: [...tpl.opts] as [string, string, string, string],
    correctIndex: tpl.ans,
    explanation: tpl.exp,
  };
}

function buildGsQ(i: number, exam: 'AFCAT' | 'CDS', rng: () => number): Question {
  const tpl = GS_BANK[i % GS_BANK.length];
  return {
    id: `gs-${exam}-${i}-${Math.floor(rng() * 10000)}`,
    exam,
    subject: exam === 'AFCAT' ? 'GA' : 'GS',
    chapter: tpl.chapter,
    yearTag: tpl.year,
    isStatementBased: tpl.stmt,
    caQuarter: '2026-Q4',
    qText: tpl.q,
    qTextHi: tpl.qHi,
    options: [...tpl.opts] as [string, string, string, string],
    optionsHi: [...tpl.optsHi] as [string, string, string, string],
    correctIndex: tpl.ans,
    explanation: tpl.exp,
  };
}

export function createMockCatalog(): MockCatalogEntry[] {
  const entries: MockCatalogEntry[] = [];

  for (let n = 1; n <= 30; n += 1) {
    entries.push({
      id: `mock-afcat-${n}`,
      track: 'AFCAT',
      number: n,
      title: `AFCAT Mock ${n}`,
      exam: 'AFCAT',
      subject: 'All Subjects',
      questionCount: 100,
      totalMarks: 300,
      durationSeconds: 7200,
      marking: { correct: 3, wrong: -1 },
    });
  }
  for (let n = 1; n <= 30; n += 1) {
    entries.push({
      id: `mock-cds-eng-${n}`,
      track: 'CDS_ENG',
      number: n,
      title: `CDS English Mock ${n}`,
      exam: 'CDS',
      subject: 'English',
      questionCount: 120,
      totalMarks: 100,
      durationSeconds: 7200,
      marking: { correct: 0.83, wrong: -0.27 },
    });
  }
  for (let n = 1; n <= 30; n += 1) {
    entries.push({
      id: `mock-cds-math-${n}`,
      track: 'CDS_MATH',
      number: n,
      title: `CDS Maths Mock ${n}`,
      exam: 'CDS',
      subject: 'Maths',
      questionCount: 100,
      totalMarks: 100,
      durationSeconds: 7200,
      marking: { correct: 1, wrong: -0.33 },
    });
  }
  for (let n = 1; n <= 30; n += 1) {
    entries.push({
      id: `mock-cds-gs-${n}`,
      track: 'CDS_GS',
      number: n,
      title: `CDS GS Mock ${n}`,
      exam: 'CDS',
      subject: 'GS',
      questionCount: 120,
      totalMarks: 100,
      durationSeconds: 7200,
      marking: { correct: 0.83, wrong: -0.27 },
    });
  }

  return entries;
}

export const MOCK_CATALOG: MockCatalogEntry[] = createMockCatalog();

export const MOCK_TRACK_META: Record<
  MockTrack,
  { label: string; summary: string; count: number }
> = {
  AFCAT: { label: 'AFCAT', summary: '30 full mocks · 100 Qs · 2 hrs · +3 / -1', count: 30 },
  CDS_ENG: { label: 'CDS English', summary: '30 full mocks · 120 Qs · 2 hrs · +0.83 / -0.27', count: 30 },
  CDS_MATH: { label: 'CDS Maths', summary: '30 full mocks · 100 Qs · 2 hrs · +1 / -0.33', count: 30 },
  CDS_GS: { label: 'CDS GS', summary: '30 full mocks · 120 Qs · 2 hrs · +0.83 / -0.27', count: 30 },
};

export function buildMockPaper(entry: MockCatalogEntry): TestPaper {
  const seedBase =
    entry.track === 'AFCAT'
      ? 1000
      : entry.track === 'CDS_ENG'
        ? 2000
        : entry.track === 'CDS_MATH'
          ? 3000
          : 4000;
  const rng = seededRng(seedBase + entry.number * 97);

  let questions: Question[] = [];
  if (entry.track === 'AFCAT') {
    // Keep AFCAT strictly section-grouped just like the real paper:
    // English (30) -> GA (25) -> Maths (20) -> Reasoning (25)
    const englishQs: Question[] = [];
    const gaQs: Question[] = [];
    const mathsQs: Question[] = [];
    const reasoningQs: Question[] = [];
    for (let i = 0; i < 30; i += 1) englishQs.push(buildEnglishQ(i + entry.number, 'AFCAT', rng));
    for (let i = 0; i < 25; i += 1) gaQs.push(buildGsQ(i + entry.number, 'AFCAT', rng));
    for (let i = 0; i < 20; i += 1) mathsQs.push(makeMathsQuestion(i + entry.number * 3, 'AFCAT', rng));
    for (let i = 0; i < 25; i += 1) reasoningQs.push(makeReasoningQuestion(i + entry.number * 2, rng));
    questions = [
      ...shuffleWithRng(englishQs, rng),
      ...shuffleWithRng(gaQs, rng),
      ...shuffleWithRng(mathsQs, rng),
      ...shuffleWithRng(reasoningQs, rng),
    ];
  } else if (entry.track === 'CDS_ENG') {
    for (let i = 0; i < 120; i += 1) questions.push(buildEnglishQ(i + entry.number * 5, 'CDS', rng));
    questions = shuffleWithRng(questions, rng);
  } else if (entry.track === 'CDS_MATH') {
    for (let i = 0; i < 100; i += 1) questions.push(makeMathsQuestion(i + entry.number * 7, 'CDS', rng));
    questions = shuffleWithRng(questions, rng);
  } else {
    for (let i = 0; i < 120; i += 1) questions.push(buildGsQ(i + entry.number * 5, 'CDS', rng));
    questions = shuffleWithRng(questions, rng);
  }

  return {
    id: entry.id,
    title: entry.title,
    source: 'FULL_MOCK',
    exam: entry.exam,
    subject: entry.subject,
    durationSeconds: entry.durationSeconds,
    marking: entry.marking,
    questions,
    createdBy: 'SYSTEM',
    createdAt: '2026-12-26T00:00:00.000Z',
  };
}

function createTopicPapers(): TopicPaperEntry[] {
  const entries: TopicPaperEntry[] = [];
  const slugify = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');

  for (const exam of ['AFCAT', 'CDS'] as const) {
    const meta = EXAM_CONFIGS[exam];
    for (const subject of meta.subjects) {
      const chapters = meta.chaptersBySubject[subject] || [];
      for (const topic of chapters) {
        for (let p = 1; p <= 5; p += 1) {
          const marking = getMarkingForTest(exam, subject);
          const durationSeconds = exam === 'AFCAT' ? 720 : subject === 'Maths' ? 720 : 600;
          entries.push({
            id: `topic-${exam.toLowerCase()}-${slugify(subject)}-${slugify(topic)}-${p}`,
            exam,
            subject,
            topic,
            paperNumber: p,
            title: `${topic} — Set ${p}`,
            questionCount: 10,
            durationSeconds,
            marking,
          });
        }
      }
    }
  }
  return entries;
}

export const TOPIC_PAPERS: TopicPaperEntry[] = createTopicPapers();

export function buildTopicPaper(entry: TopicPaperEntry): TestPaper {
  let seed = entry.paperNumber * 131;
  for (let i = 0; i < entry.id.length; i += 1) {
    seed = (seed + entry.id.charCodeAt(i) * (i + 7)) % 100000;
  }
  const rng = seededRng(seed);

  const questions: Question[] = [];
  const subjLower = entry.subject.toLowerCase();
  for (let i = 0; i < entry.questionCount; i += 1) {
    let q: Question;
    if (subjLower.includes('english')) {
      q = buildEnglishQ(i + entry.paperNumber * 3, entry.exam, rng);
    } else if (subjLower.includes('math')) {
      q = makeMathsQuestion(i + entry.paperNumber * 5, entry.exam, rng);
    } else if (subjLower.includes('reason')) {
      q = makeReasoningQuestion(i + entry.paperNumber * 4, rng);
    } else {
      q = buildGsQ(i + entry.paperNumber * 3, entry.exam, rng);
    }
    questions.push({
      ...q,
      id: `${entry.id}-q${i + 1}`,
      subject: entry.subject,
      chapter: entry.topic,
    });
  }

  return {
    id: entry.id,
    title: `${entry.exam} ${entry.subject}: ${entry.title}`,
    source: 'CHAPTER_DRILL',
    exam: entry.exam,
    subject: entry.subject,
    durationSeconds: entry.durationSeconds,
    marking: entry.marking,
    questions,
    createdBy: 'SYSTEM',
    createdAt: '2026-12-26T00:00:00.000Z',
  };
}
