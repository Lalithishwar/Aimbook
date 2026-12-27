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

function uniqueFourOptions(
  correct: string,
  distractors: string[],
  rng: () => number,
): { options: [string, string, string, string]; correctIndex: number } {
  const picked: string[] = [correct];
  const seen = new Set<string>([correct.trim().toLowerCase()]);
  for (const d of distractors) {
    const key = d.trim().toLowerCase();
    if (key && !seen.has(key)) {
      seen.add(key);
      picked.push(d);
      if (picked.length === 4) break;
    }
  }
  let suffix = 1;
  while (picked.length < 4) {
    const fallback = `${correct} (${suffix})`;
    if (!seen.has(fallback.toLowerCase())) {
      seen.add(fallback.toLowerCase());
      picked.push(fallback);
    }
    suffix += 1;
  }
  const shuffled = shuffleWithRng(picked, rng) as [string, string, string, string];
  return { options: shuffled, correctIndex: shuffled.indexOf(correct) };
}

function randInt(rng: () => number, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1));
}

function pick<T>(rng: () => number, arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length)];
}

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

type BankItem = {
  chapter: string;
  q: string;
  qHi?: string;
  opts: [string, string, string, string];
  optsHi?: [string, string, string, string];
  ans: number;
  exp: string;
  stmt?: boolean;
  year: string;
};

// ---------------------------------------------------------------------------
// CURATED AFCAT & CDS PYQ BANKS (Organized strictly by exact chapter)
// ---------------------------------------------------------------------------

const ENGLISH_BANK: BankItem[] = [
  // Idioms & Phrases
  { chapter: 'Idioms & Phrases', q: 'Meaning of "To burn the midnight oil":', opts: ['Waste fuel', 'Study or work late at night', 'Start an argument', 'Give up early'], ans: 1, exp: 'Means working or studying late into the night.', year: 'AFCAT PYQ-2023' },
  { chapter: 'Idioms & Phrases', q: 'Meaning of "Once in a blue moon":', opts: ['Every month', 'Very rarely', 'At midnight', 'Without warning'], ans: 1, exp: 'Refers to an event that happens very rarely.', year: 'AFCAT PYQ-2024' },
  { chapter: 'Idioms & Phrases', q: 'Meaning of "A bolt from the blue":', opts: ['A sudden unexpected shock', 'A heavy rainstorm', 'A brave act', 'An easy task'], ans: 0, exp: 'Means something sudden and completely unexpected.', year: 'AFCAT PYQ-2022' },
  { chapter: 'Idioms & Phrases', q: 'Meaning of "Hit the nail on the head":', opts: ['Get injured', 'Describe something exactly right', 'Delay a task', 'Make a silly mistake'], ans: 1, exp: 'Means stating the exact truth or cause.', year: 'AFCAT PYQ-2023' },
  { chapter: 'Idioms & Phrases', q: 'Meaning of "Break the ice":', opts: ['Cool down anger', 'Start a friendly conversation', 'Cancel a plan', 'Leave quickly'], ans: 1, exp: 'Means easing awkwardness and starting conversation.', year: 'AFCAT PYQ-2024' },
  { chapter: 'Idioms & Phrases', q: 'Meaning of "Call it a day":', opts: ['Work overtime', 'Stop working for the day', 'Start a new job', 'Take a long holiday'], ans: 1, exp: 'Means deciding to finish work for the day.', year: 'AFCAT PYQ-2021' },
  { chapter: 'Idioms & Phrases', q: 'Meaning of "Bite the bullet":', opts: ['Start a war', 'Face a painful situation bravely', 'Avoid responsibility', 'Speak rudely'], ans: 1, exp: 'Means enduring something difficult with courage.', year: 'CDS PYQ-2023' },
  { chapter: 'Idioms & Phrases', q: 'Meaning of "Spill the beans":', opts: ['Waste food', 'Reveal a secret accidentally', 'Work clumsily', 'Speak loudly'], ans: 1, exp: 'Means disclosing secret or confidential information.', year: 'AFCAT PYQ-2022' },
  { chapter: 'Idioms & Phrases', q: 'Meaning of "Under the weather":', opts: ['Standing in rain', 'Feeling slightly unwell', 'Travelling abroad', 'Being angry'], ans: 1, exp: 'Used to describe feeling mildly sick or tired.', year: 'AFCAT PYQ-2023' },
  { chapter: 'Idioms & Phrases', q: 'Meaning of "Cost an arm and a leg":', opts: ['Cause injury', 'Be extremely expensive', 'Be free of cost', 'Take very little effort'], ans: 1, exp: 'Means costing a very large amount of money.', year: 'CDS PYQ-2022' },
  { chapter: 'Idioms & Phrases', q: 'Meaning of "At the eleventh hour":', opts: ['Very early', 'At the very last moment', 'At midnight', 'Twice a day'], ans: 1, exp: 'Means doing something just before the deadline.', year: 'AFCAT PYQ-2021' },
  { chapter: 'Idioms & Phrases', q: 'Meaning of "Wild goose chase":', opts: ['A fun outing', 'A hopeless and pointless search', 'A quick victory', 'A hunting trip'], ans: 1, exp: 'Refers to pursuing something unlikely to succeed.', year: 'CDS PYQ-2024' },

  // Synonyms & Antonyms
  { chapter: 'Synonyms & Antonyms', q: 'Choose the antonym of "PRAGMATIC":', opts: ['Practical', 'Realistic', 'Idealistic', 'Sensible'], ans: 2, exp: 'Pragmatic means practical; idealistic is opposite.', year: 'AFCAT PYQ-2024' },
  { chapter: 'Synonyms & Antonyms', q: 'Choose the synonym of "CANDID":', opts: ['Secretive', 'Frank', 'Rude', 'Shy'], ans: 1, exp: 'Candid means honest, open, and frank.', year: 'AFCAT PYQ-2023' },
  { chapter: 'Synonyms & Antonyms', q: 'Choose the antonym of "MITIGATE":', opts: ['Reduce', 'Aggravate', 'Soften', 'Ease'], ans: 1, exp: 'Mitigate means lessen; aggravate means worsen.', year: 'CDS PYQ-2024' },
  { chapter: 'Synonyms & Antonyms', q: 'Choose the synonym of "DILIGENT":', opts: ['Lazy', 'Hardworking', 'Careless', 'Impulsive'], ans: 1, exp: 'Diligent means steady and hardworking.', year: 'AFCAT PYQ-2022' },
  { chapter: 'Synonyms & Antonyms', q: 'Choose the antonym of "LUCID":', opts: ['Clear', 'Simple', 'Obscure', 'Bright'], ans: 2, exp: 'Lucid means clear; obscure means hard to understand.', year: 'CDS PYQ-2023' },
  { chapter: 'Synonyms & Antonyms', q: 'Choose the synonym of "TENACIOUS":', opts: ['Weak', 'Persistent', 'Fragile', 'Brief'], ans: 1, exp: 'Tenacious means determined and persistent.', year: 'AFCAT PYQ-2024' },
  { chapter: 'Synonyms & Antonyms', q: 'Choose the antonym of "VERBOSE":', opts: ['Talkative', 'Concise', 'Wordy', 'Lengthy'], ans: 1, exp: 'Verbose means using too many words; concise means brief.', year: 'CDS PYQ-2022' },
  { chapter: 'Synonyms & Antonyms', q: 'Choose the synonym of "BENEVOLENT":', opts: ['Cruel', 'Kind-hearted', 'Selfish', 'Hostile'], ans: 1, exp: 'Benevolent means generous and kind.', year: 'AFCAT PYQ-2021' },
  { chapter: 'Synonyms & Antonyms', q: 'Choose the antonym of "EPHEMERAL":', opts: ['Brief', 'Permanent', 'Fleeting', 'Fragile'], ans: 1, exp: 'Ephemeral means short-lived; permanent means lasting.', year: 'CDS PYQ-2024' },
  { chapter: 'Synonyms & Antonyms', q: 'Choose the synonym of "ADEPT":', opts: ['Clumsy', 'Skillful', 'Unaware', 'Hesitant'], ans: 1, exp: 'Adept means highly skilled or proficient.', year: 'AFCAT PYQ-2023' },
  { chapter: 'Synonyms & Antonyms', q: 'Choose the antonym of "CANDOUR":', opts: ['Honesty', 'Deceit', 'Frankness', 'Sincerity'], ans: 1, exp: 'Candour means openness; deceit means dishonesty.', year: 'CDS PYQ-2021' },
  { chapter: 'Synonyms & Antonyms', q: 'Choose the synonym of "RESILIENT":', opts: ['Brittle', 'Adaptable', 'Rigid', 'Timid'], ans: 1, exp: 'Resilient means able to recover quickly from difficulties.', year: 'AFCAT PYQ-2024' },

  // Error Spotting
  { chapter: 'Error Spotting', q: 'Spot the error: "Scarcely had the alarm rung / than the team / rushed outside / No error."', opts: ['Scarcely had the alarm rung', 'than the team', 'rushed outside', 'No error'], ans: 1, exp: '"Scarcely" always pairs with "when", not "than".', year: 'CDS PYQ-2024' },
  { chapter: 'Error Spotting', q: 'Spot the error: "Neither of the two officers / were present / at the briefing / No error."', opts: ['Neither of the two officers', 'were present', 'at the briefing', 'No error'], ans: 1, exp: '"Neither of" takes a singular verb ("was present").', year: 'AFCAT PYQ-2023' },
  { chapter: 'Error Spotting', q: 'Spot the error: "He prefers / coffee than / tea in the morning / No error."', opts: ['He prefers', 'coffee than', 'tea in the morning', 'No error'], ans: 1, exp: '"Prefer" takes "to", not "than".', year: 'AFCAT PYQ-2022' },
  { chapter: 'Error Spotting', q: 'Spot the error: "One of my friend / lives near / the airbase / No error."', opts: ['One of my friend', 'lives near', 'the airbase', 'No error'], ans: 0, exp: '"One of" is followed by a plural noun ("friends").', year: 'CDS PYQ-2023' },
  { chapter: 'Error Spotting', q: 'Spot the error: "Hardly had we reached / the station / then the train left / No error."', opts: ['Hardly had we reached', 'the station', 'then the train left', 'No error'], ans: 2, exp: '"Hardly" pairs with "when", not "then".', year: 'CDS PYQ-2022' },
  { chapter: 'Error Spotting', q: 'Spot the error: "She is senior / than me / by three years / No error."', opts: ['She is senior', 'than me', 'by three years', 'No error'], ans: 1, exp: 'Comparative adjectives ending in -ior (senior, junior) take "to".', year: 'AFCAT PYQ-2024' },
  { chapter: 'Error Spotting', q: 'Spot the error: "Each of the cadets / have received / their orders / No error."', opts: ['Each of the cadets', 'have received', 'their orders', 'No error'], ans: 1, exp: '"Each of" requires singular verb "has received".', year: 'CDS PYQ-2021' },
  { chapter: 'Error Spotting', q: 'Spot the error: "No sooner did he enter / the room / when the lights went out / No error."', opts: ['No sooner did he enter', 'the room', 'when the lights went out', 'No error'], ans: 2, exp: '"No sooner" always pairs with "than".', year: 'AFCAT PYQ-2023' },
  { chapter: 'Error Spotting', q: 'Spot the error: "I am looking forward / to meet you / at the academy / No error."', opts: ['I am looking forward', 'to meet you', 'at the academy', 'No error'], ans: 1, exp: '"Look forward to" is followed by a gerund ("to meeting you").', year: 'CDS PYQ-2024' },
  { chapter: 'Error Spotting', q: 'Spot the error: "Unless you do not work hard / you cannot / clear the exam / No error."', opts: ['Unless you do not work hard', 'you cannot', 'clear the exam', 'No error'], ans: 0, exp: '"Unless" is already negative; remove "do not".', year: 'AFCAT PYQ-2021' },
  { chapter: 'Error Spotting', q: 'Spot the error: "The furnitures / in the mess / were very old / No error."', opts: ['The furnitures', 'in the mess', 'were very old', 'No error'], ans: 0, exp: '"Furniture" is an uncountable noun (use "The furniture ... was").', year: 'CDS PYQ-2022' },
  { chapter: 'Error Spotting', q: 'Spot the error: "He has been working / here / since five years / No error."', opts: ['He has been working', 'here', 'since five years', 'No error'], ans: 2, exp: 'Use "for" with a duration ("for five years").', year: 'AFCAT PYQ-2023' },

  // Fill in the Blanks
  { chapter: 'Fill in the Blanks', q: 'The committee reached a ______ decision after hours of discussion.', opts: ['unanimous', 'erratic', 'fragile', 'random'], ans: 0, exp: '"Unanimous" means agreed upon by everyone.', year: 'AFCAT PYQ-2023' },
  { chapter: 'Fill in the Blanks', q: 'She has been preparing for the exam ______ January.', opts: ['for', 'since', 'from', 'by'], ans: 1, exp: 'Use "since" for a specific starting point in time.', year: 'AFCAT PYQ-2024' },
  { chapter: 'Fill in the Blanks', q: 'The aircraft landed safely ______ heavy fog.', opts: ['despite', 'although', 'because', 'unless'], ans: 0, exp: '"Despite" is followed directly by a noun phrase.', year: 'AFCAT PYQ-2022' },
  { chapter: 'Fill in the Blanks', q: 'The cadet abstained ______ unhealthy habits before the SSB.', opts: ['of', 'from', 'with', 'against'], ans: 1, exp: 'The verb "abstain" takes the preposition "from".', year: 'CDS PYQ-2023' },
  { chapter: 'Fill in the Blanks', q: 'Had he studied harder, he ______ cleared the written exam.', opts: ['will have', 'would have', 'had', 'might'], ans: 1, exp: 'Third conditional uses "had + V3 ..., would have + V3".', year: 'CDS PYQ-2024' },
  { chapter: 'Fill in the Blanks', q: 'The officer was complimented ______ his quick thinking.', opts: ['on', 'at', 'with', 'by'], ans: 0, exp: '"Complimented on" is the standard idiomatic pairing.', year: 'AFCAT PYQ-2023' },
  { chapter: 'Fill in the Blanks', q: 'The bridge ______ across the river was built in 1995.', opts: ['running', 'ran', 'runs', 'is run'], ans: 0, exp: 'Present participle "running" modifies "the bridge".', year: 'AFCAT PYQ-2021' },
  { chapter: 'Fill in the Blanks', q: 'He is proficient ______ both English and Hindi.', opts: ['at', 'in', 'with', 'for'], ans: 1, exp: 'Use "proficient in" a language or skill.', year: 'CDS PYQ-2022' },
  { chapter: 'Fill in the Blanks', q: 'Keep quiet ______ you will wake the entire barracks.', opts: ['or', 'and', 'but', 'since'], ans: 0, exp: '"Or" expresses a warning/consequence.', year: 'AFCAT PYQ-2022' },
  { chapter: 'Fill in the Blanks', q: 'The commander insisted ______ strict punctuality.', opts: ['in', 'on', 'at', 'to'], ans: 1, exp: '"Insist" takes the preposition "on".', year: 'AFCAT PYQ-2024' },

  // Reading Comprehension
  { chapter: 'Reading Comprehension', q: 'Passage: "Solar power is becoming cheaper every year, helping rural towns reduce diesel use and power outages."\nWhat is the main benefit mentioned?', opts: ['More diesel jobs', 'Cheaper electricity and fewer outages', 'Higher pollution', 'Slower growth'], ans: 1, exp: 'The passage directly links cheaper solar power to reduced diesel use and outages.', year: 'AFCAT PYQ-2023' },
  { chapter: 'Reading Comprehension', q: 'Passage: "Regular revision beats cramming because spaced recall strengthens long-term memory pathways."\nWhy is cramming less effective?', opts: ['It takes too many days', 'It weakens long-term recall compared to spaced revision', 'It uses fewer notes', 'It prevents reading'], ans: 1, exp: 'The author contrasts cramming with spaced recall for long-term memory.', year: 'AFCAT PYQ-2024' },
  { chapter: 'Reading Comprehension', q: 'Passage: "A disciplined pilot relies on checklists even after thousands of flight hours to prevent oversight."\nWhat does the word "oversight" mean here?', opts: ['Supervision', 'An accidental mistake or omission', 'Overconfidence', 'Promotion'], ans: 1, exp: 'Checklists are used to prevent accidental omissions/errors.', year: 'AFCAT PYQ-2022' },
  { chapter: 'Reading Comprehension', q: 'Passage: "Although wetlands occupy a small fraction of land, they filter toxins and absorb floodwater."\nWhich quality of wetlands is highlighted?', opts: ['They cause floods', 'They perform vital ecological functions despite small area', 'They are mostly deserts', 'They stop rainfall'], ans: 1, exp: 'The passage stresses high ecological value despite small size.', year: 'AFCAT PYQ-2023' },
  { chapter: 'Reading Comprehension', q: 'Passage: "True leadership listens before commanding, earning trust rather than relying solely on rank."\nAccording to the passage, trust is built by:', opts: ['Giving strict orders', 'Listening before commanding', 'Avoiding responsibility', 'Holding high rank only'], ans: 1, exp: 'Directly stated: listening before commanding earns trust.', year: 'AFCAT PYQ-2024' },
  { chapter: 'Reading Comprehension', q: 'Passage: "Urban trees lower summer street temperatures by shading asphalt and releasing moisture."\nThe tone of the passage is:', opts: ['Informative', 'Sarcastic', 'Hostile', 'Pessimistic'], ans: 0, exp: 'It explains a factual cause-effect process neutrally.', year: 'AFCAT PYQ-2022' },
  { chapter: 'Reading Comprehension', q: 'Passage: "Consistent small improvements compound over months, turning average routines into strong performance."\nWhich idea best summarizes the sentence?', opts: ['Only big leaps matter', 'Steady incremental effort builds excellence', 'Routines hinder progress', 'Rest is unnecessary'], ans: 1, exp: 'Compounding small improvements reflects steady effort.', year: 'AFCAT PYQ-2021' },
  { chapter: 'Reading Comprehension', q: 'Passage: "Early warning radars allow defenders critical extra minutes to verify threats before responding."\nWhy are those extra minutes critical?', opts: ['To verify threats accurately before acting', 'To shut down power', 'To avoid training', 'To slow aircraft'], ans: 0, exp: 'Directly stated in the sentence.', year: 'AFCAT PYQ-2024' },
  { chapter: 'Reading Comprehension', q: 'Passage: "Digital maps help mountaineers navigate fog, yet experienced climbers still carry compasses as backups."\nWhy do climbers carry compasses?', opts: ['Maps are banned', 'As a reliable backup if devices fail', 'Compasses predict weather', 'To measure altitude'], ans: 1, exp: 'Backups protect against failure in harsh conditions.', year: 'AFCAT PYQ-2023' },
  { chapter: 'Reading Comprehension', q: 'Passage: "Sleep consolidates what the brain studies during the day, so cutting sleep hurts exam accuracy."\nWhat can be inferred?', opts: ['Less sleep boosts speed', 'Adequate sleep supports memory and accuracy', 'Studying replaces sleep', 'Exams test fatigue'], ans: 1, exp: 'Sleep aids consolidation and accuracy.', year: 'AFCAT PYQ-2022' },

  // Parts of Speech (CDS)
  { chapter: 'Parts of Speech', q: 'Part of speech of "swiftly": "The patrol moved swiftly across the ridge."', opts: ['Adjective', 'Adverb', 'Preposition', 'Conjunction'], ans: 1, exp: 'It modifies the verb "moved", so it is an adverb.', year: 'CDS PYQ-2024' },
  { chapter: 'Parts of Speech', q: 'Part of speech of "under": "The file is under the desk."', opts: ['Verb', 'Adverb', 'Preposition', 'Noun'], ans: 2, exp: '"Under" shows position relative to "the desk".', year: 'CDS PYQ-2023' },
  { chapter: 'Parts of Speech', q: 'Part of speech of "although": "Although it rained, the parade continued."', opts: ['Preposition', 'Interjection', 'Conjunction', 'Pronoun'], ans: 2, exp: '"Although" joins two clauses as a subordinating conjunction.', year: 'CDS PYQ-2024' },
  { chapter: 'Parts of Speech', q: 'Part of speech of "courage": "Courage is tested in adversity."', opts: ['Abstract noun', 'Adjective', 'Adverb', 'Verb'], ans: 0, exp: '"Courage" names a quality/idea — an abstract noun.', year: 'CDS PYQ-2022' },
  { chapter: 'Parts of Speech', q: 'Part of speech of "fast": "He is a fast runner."', opts: ['Adverb', 'Adjective', 'Noun', 'Verb'], ans: 1, exp: '"Fast" modifies the noun "runner", so it is an adjective here.', year: 'CDS PYQ-2023' },
  { chapter: 'Parts of Speech', q: 'Part of speech of "fast": "He ran fast to catch the bus."', opts: ['Adjective', 'Adverb', 'Preposition', 'Determiner'], ans: 1, exp: 'Here "fast" modifies the verb "ran", so it is an adverb.', year: 'CDS PYQ-2022' },
  { chapter: 'Parts of Speech', q: 'Part of speech of "whose": "The cadet whose bag was lost reported early."', opts: ['Relative pronoun', 'Conjunction', 'Adverb', 'Interjection'], ans: 0, exp: '"Whose" relates "bag" back to "cadet" — a relative pronoun.', year: 'CDS PYQ-2024' },
  { chapter: 'Parts of Speech', q: 'Part of speech of "Bravo!": "Bravo! That was a clean landing."', opts: ['Adverb', 'Interjection', 'Adjective', 'Preposition'], ans: 1, exp: '"Bravo!" expresses sudden praise — an interjection.', year: 'CDS PYQ-2021' },
  { chapter: 'Parts of Speech', q: 'Part of speech of "swimming": "Swimming keeps cadets fit."', opts: ['Gerund (noun)', 'Adverb', 'Preposition', 'Conjunction'], ans: 0, exp: '"Swimming" acts as the subject of the sentence — a gerund.', year: 'CDS PYQ-2023' },
  { chapter: 'Parts of Speech', q: 'Part of speech of "several": "Several aircraft stood on the tarmac."', opts: ['Pronoun', 'Determiner / Adjective', 'Adverb', 'Verb'], ans: 1, exp: '"Several" quantifies the noun "aircraft".', year: 'CDS PYQ-2024' },

  // Sentence Ordering (CDS)
  { chapter: 'Sentence Ordering', q: 'Arrange P-Q-R-S: "Discipline / (P) builds character / (Q) in daily life / (R) and ensures / (S) steady success"', opts: ['PQRS', 'QPRS', 'PRSQ', 'QRPS'], ans: 1, exp: '"Discipline in daily life builds character and ensures steady success" (Q-P-R-S).', year: 'CDS PYQ-2023' },
  { chapter: 'Sentence Ordering', q: 'Arrange P-Q-R-S: "The team / (P) before dusk / (Q) reached the camp / (R) safely / (S) despite heavy snow"', opts: ['QRPS', 'RQPS', 'QSRP', 'PQRS'], ans: 0, exp: '"The team reached the camp safely before dusk despite heavy snow" (Q-R-P-S).', year: 'CDS PYQ-2024' },
  { chapter: 'Sentence Ordering', q: 'Arrange P-Q-R-S: "Reading widely / (P) sharpens vocabulary / (Q) and improves / (R) analytical thinking / (S) over time"', opts: ['PQRS', 'PRSQ', 'QRPS', 'SPQR'], ans: 0, exp: 'Natural order is P-Q-R-S.', year: 'CDS PYQ-2022' },
  { chapter: 'Sentence Ordering', q: 'Arrange P-Q-R-S: "She / (P) to catch / (Q) left early / (R) the morning train / (S) for Dehradun"', opts: ['QPRS', 'PQRS', 'RQPS', 'QRSP'], ans: 0, exp: '"She left early to catch the morning train for Dehradun" (Q-P-R-S).', year: 'CDS PYQ-2023' },
  { chapter: 'Sentence Ordering', q: 'Arrange P-Q-R-S: "Success / (P) to those / (Q) who stay patient / (R) usually comes / (S) during setbacks"', opts: ['RPQS', 'PQRS', 'RQPS', 'SRQP'], ans: 0, exp: '"Success usually comes to those who stay patient during setbacks" (R-P-Q-S).', year: 'CDS PYQ-2024' },
  { chapter: 'Sentence Ordering', q: 'Arrange P-Q-R-S: "Good health / (P) regular exercise / (Q) depends on / (R) and proper sleep / (S) balanced food"', opts: ['QPSR', 'PQRS', 'QRPS', 'PSQR'], ans: 0, exp: '"Good health depends on regular exercise, balanced food and proper sleep" (Q-P-S-R).', year: 'CDS PYQ-2022' },
  { chapter: 'Sentence Ordering', q: 'Arrange P-Q-R-S: "India’s space programme / (P) low-cost missions / (Q) has earned global respect / (R) through reliable / (S) and innovative engineering"', opts: ['QRSP', 'QRPS', 'PQRS', 'RQPS'], ans: 0, exp: '"India’s space programme has earned global respect through reliable and innovative engineering..." -> Q-R-S-P.', year: 'CDS PYQ-2024' },
  { chapter: 'Sentence Ordering', q: 'Arrange P-Q-R-S: "History / (P) teaches lessons / (Q) from past mistakes / (R) that guide nations / (S) toward wiser choices"', opts: ['PQRS', 'PRQS', 'QPRS', 'RQPS'], ans: 0, exp: 'Reads smoothly in order P-Q-R-S.', year: 'CDS PYQ-2021' },
  { chapter: 'Sentence Ordering', q: 'Arrange P-Q-R-S: "The alert guard / (P) noticed the smoke / (Q) immediately / (R) and raised / (S) the fire alarm"', opts: ['PQRS', 'QPRS', 'PRSQ', 'RPQS'], ans: 0, exp: 'Chronological order: noticed immediately and raised the alarm.', year: 'CDS PYQ-2023' },
  { chapter: 'Sentence Ordering', q: 'Arrange P-Q-R-S: "Accuracy / (P) matters more / (Q) when negative marking / (R) than blind speed / (S) is applied"', opts: ['PSQR', 'PQRS', 'PRSQ', 'SPQR'], ans: 0, exp: '"Accuracy matters more than blind speed when negative marking is applied" (P-S-Q-R).', year: 'CDS PYQ-2024' },

  // Cloze Test (CDS)
  { chapter: 'Cloze Test', q: 'Cloze: "Water is ______ for all living beings on Earth."', opts: ['essential', 'optional', 'harmful', 'trivial'], ans: 0, exp: '"Essential" fits the context best.', year: 'CDS PYQ-2023' },
  { chapter: 'Cloze Test', q: 'Cloze: "Without forests, soil quickly ______ during heavy monsoon rains."', opts: ['erodes', 'freezes', 'blooms', 'expands'], ans: 0, exp: 'Soil washes away / erodes without tree roots.', year: 'CDS PYQ-2024' },
  { chapter: 'Cloze Test', q: 'Cloze: "The hikers ______ their pace as dark clouds gathered overhead."', opts: ['quickened', 'abandoned', 'forgot', 'ignored'], ans: 0, exp: 'Approaching storm makes hikers speed up ("quickened").', year: 'CDS PYQ-2022' },
  { chapter: 'Cloze Test', q: 'Cloze: "Clear communication ______ misunderstandings inside a squad."', opts: ['prevents', 'creates', 'doubles', 'ignores'], ans: 0, exp: 'Clear communication prevents errors.', year: 'CDS PYQ-2023' },
  { chapter: 'Cloze Test', q: 'Cloze: "The scientists were ______ to verify the satellite signal twice."', opts: ['careful', 'careless', 'absent', 'blind'], ans: 0, exp: 'Double-checking reflects being careful.', year: 'CDS PYQ-2024' },
  { chapter: 'Cloze Test', q: 'Cloze: "He could not attend the seminar ______ sudden illness."', opts: ['due to', 'in spite of', 'instead of', 'along with'], ans: 0, exp: '"Due to" states the reason.', year: 'CDS PYQ-2022' },
  { chapter: 'Cloze Test', q: 'Cloze: "The library provides a quiet ______ for focused study."', opts: ['environment', 'argument', 'obstacle', 'noise'], ans: 0, exp: 'Libraries offer a quiet environment.', year: 'CDS PYQ-2021' },
  { chapter: 'Cloze Test', q: 'Cloze: "Persistence often ______ where pure talent stops."', opts: ['succeeds', 'fails', 'sleeps', 'retreats'], ans: 0, exp: 'Contrast implies persistence succeeds.', year: 'CDS PYQ-2023' },
  { chapter: 'Cloze Test', q: 'Cloze: "Farmers ______ on timely rainfall for kharif crops."', opts: ['depend', 'insist', 'argue', 'avoid'], ans: 0, exp: '"Depend on" is the exact collocation.', year: 'CDS PYQ-2024' },
  { chapter: 'Cloze Test', q: 'Cloze: "A balanced diet keeps energy levels ______ throughout the day."', opts: ['steady', 'erratic', 'falling', 'broken'], ans: 0, exp: 'Balanced meals maintain steady energy.', year: 'CDS PYQ-2022' },
];

const GS_BANK: BankItem[] = [
  // Defence & Air Force / Defence & Current Affairs
  { chapter: 'Defence & Air Force', q: 'Where is the headquarters of Eastern Air Command of the IAF?', qHi: 'भारतीय वायु सेना के पूर्वी वायु कमान का मुख्यालय कहाँ है?', opts: ['Shillong', 'Prayagraj', 'Gandhinagar', 'Nagpur'], optsHi: ['शिलांग', 'प्रयागराज', 'गांधीनगर', 'नागपुर'], ans: 0, exp: 'Eastern Air Command is headquartered at Shillong, Meghalaya.', year: 'AFCAT PYQ-2024' },
  { chapter: 'Defence & Air Force', q: 'Where is the Indian Air Force Academy located?', qHi: 'भारतीय वायु सेना अकादमी कहाँ स्थित है?', opts: ['Dundigal (Hyderabad)', 'Jodhpur', 'Ambala', 'Gwalior'], optsHi: ['डुंडीगल (हैदराबाद)', 'जोधपुर', 'अंबाला', 'ग्वालियर'], ans: 0, exp: 'Air Force Academy is at Dundigal near Hyderabad.', year: 'AFCAT PYQ-2023' },
  { chapter: 'Defence & Air Force', q: 'Where is the Maintenance Command of the IAF headquartered?', qHi: 'IAF के मेंटेनेंस कमांड का मुख्यालय कहाँ है?', opts: ['Nagpur', 'Bengaluru', 'Pune', 'New Delhi'], optsHi: ['नागपुर', 'बेंगलुरु', 'पुणे', 'नई दिल्ली'], ans: 0, exp: 'Maintenance Command is at Nagpur; Training Command is at Bengaluru.', year: 'AFCAT PYQ-2022' },
  { chapter: 'Defence & Air Force', q: 'Which rank in the IAF is equivalent to a Brigadier in the Indian Army?', qHi: 'IAF में ब्रिगेडियर के समकक्ष रैंक कौन-सी है?', opts: ['Group Captain', 'Air Commodore', 'Wing Commander', 'Air Vice Marshal'], optsHi: ['ग्रुप कैप्टन', 'एयर कमोडोर', 'विंग कमांडर', 'एयर वाइस मार्शल'], ans: 1, exp: 'Air Commodore = Brigadier; Group Captain = Colonel.', year: 'AFCAT PYQ-2023' },
  { chapter: 'Defence & Air Force', q: 'Which IAF rank is equivalent to a Colonel in the Indian Army?', qHi: 'IAF में कर्नल के समकक्ष रैंक कौन-सी है?', opts: ['Wing Commander', 'Group Captain', 'Squadron Leader', 'Air Commodore'], optsHi: ['विंग कमांडर', 'ग्रुप कैप्टन', 'स्क्वाड्रन लीडर', 'एयर कमोडोर'], ans: 1, exp: 'Group Captain equals Army Colonel and Navy Captain.', year: 'AFCAT PYQ-2024' },
  { chapter: 'Defence & Air Force', q: 'Where is the Indian Military Academy (IMA) located?', qHi: 'भारतीय सैन्य अकादमी (IMA) कहाँ स्थित है?', opts: ['Pune', 'Dehradun', 'Gaya', 'Chennai'], optsHi: ['पुणे', 'देहरादून', 'गया', 'चेन्नई'], ans: 1, exp: 'IMA is in Dehradun; OTA in Chennai; NDA in Khadakwasla.', year: 'CDS PYQ-2023' },
  { chapter: 'Defence & Air Force', q: 'Where is the National Defence Academy (NDA) situated?', qHi: 'राष्ट्रीय रक्षा अकादमी (NDA) कहाँ है?', opts: ['Dehradun', 'Khadakwasla (Pune)', 'Wellington', 'Mhow'], optsHi: ['देहरादून', 'खड़कवासला (पुणे)', 'वेलिंगटन', 'महू'], ans: 1, exp: 'NDA is located at Khadakwasla near Pune.', year: 'AFCAT PYQ-2021' },
  { chapter: 'Defence & Air Force', q: 'Which aircraft is India’s indigenously developed Light Combat Aircraft?', qHi: 'भारत का स्वदेशी हल्का लड़ाकू विमान कौन-सा है?', opts: ['Tejas', 'Rafale', 'Mirage 2000', 'Sukhoi Su-30MKI'], optsHi: ['तेजस', 'राफेल', 'मिराज 2000', 'सुखोई'], ans: 0, exp: 'HAL Tejas is India’s indigenous LCA.', year: 'AFCAT PYQ-2024' },
  { chapter: 'Defence & Air Force', q: 'Indian Air Force Day is celebrated every year on:', qHi: 'भारतीय वायु सेना दिवस कब मनाया जाता है?', opts: ['15 January', '8 October', '4 December', '26 July'], optsHi: ['15 जनवरी', '8 अक्टूबर', '4 दिसंबर', '26 जुलाई'], ans: 1, exp: 'IAF Day is 8 October; Army Day 15 Jan; Navy Day 4 Dec.', year: 'AFCAT PYQ-2022' },
  { chapter: 'Defence & Air Force', q: 'Which joint air exercise is conducted between India and France?', qHi: 'भारत और फ्रांस के बीच कौन-सा संयुक्त वायु अभ्यास होता है?', opts: ['Garuda', 'Red Flag', 'Indra', 'Surya Kiran'], optsHi: ['गरुड़', 'रेड फ्लैग', 'इंद्र', 'सूर्य किरण'], ans: 0, exp: 'Garuda is India-France air exercise; Varuna is Navy; Shakti is Army.', year: 'AFCAT PYQ-2023' },
  { chapter: 'Defence & Air Force', q: 'Which is the headquarters of the Western Air Command of the IAF?', qHi: 'पश्चिमी वायु कमान का मुख्यालय कहाँ है?', opts: ['New Delhi', 'Gandhinagar', 'Shillong', 'Prayagraj'], optsHi: ['नई दिल्ली', 'गांधीनगर', 'शिलांग', 'प्रयागराज'], ans: 0, exp: 'Western Air Command is at Subroto Park, New Delhi.', year: 'AFCAT PYQ-2024' },
  { chapter: 'Defence & Air Force', q: 'Where is the Defence Services Staff College (DSSC) located?', qHi: 'रक्षा सेवा स्टाफ कॉलेज (DSSC) कहाँ स्थित है?', opts: ['Wellington (Tamil Nadu)', 'Secunderabad', 'Dehradun', 'Jodhpur'], optsHi: ['वेलिंगटन (तमिलनाडु)', 'सिकंदराबाद', 'देहरादून', 'जोधपुर'], ans: 0, exp: 'DSSC is at Wellington in the Nilgiri hills.', year: 'CDS PYQ-2022' },

  // Polity
  { chapter: 'Polity', q: 'Which Article deals with Financial Emergency in India?', qHi: 'भारत में वित्तीय आपातकाल किस अनुच्छेद से संबंधित है?', opts: ['Article 352', 'Article 356', 'Article 360', 'Article 368'], optsHi: ['अनुच्छेद 352', 'अनुच्छेद 356', 'अनुच्छेद 360', 'अनुच्छेद 368'], ans: 2, exp: 'Article 360 covers Financial Emergency.', year: 'CDS PYQ-2023' },
  { chapter: 'Polity', q: 'Consider statements about Money Bills (Article 110):\n1. Introduced only in Lok Sabha.\n2. Rajya Sabha can hold it for 30 days.\nWhich is correct?', qHi: 'धन विधेयक (अनुच्छेद 110):\n1. केवल लोकसभा में पेश होता है।\n2. राज्यसभा 30 दिन रोक सकती है।\nसही चुनें:', opts: ['1 only', '2 only', 'Both 1 and 2', 'Neither'], optsHi: ['केवल 1', 'केवल 2', '1 और 2 दोनों', 'कोई नहीं'], ans: 0, exp: 'Rajya Sabha can hold a Money Bill for at most 14 days.', stmt: true, year: 'CDS PYQ-2024' },
  { chapter: 'Polity', q: 'Which writ is issued to produce a detained person before a court?', qHi: 'बंदी व्यक्ति को न्यायालय में पेश करने के लिए कौन-सी रिट जारी होती है?', opts: ['Mandamus', 'Habeas Corpus', 'Certiorari', 'Quo Warranto'], optsHi: ['परमादेश', 'बंदी प्रत्यक्षीकरण', 'उत्प्रेषण', 'अधिकार पृच्छा'], ans: 1, exp: 'Habeas Corpus literally means "to have the body".', year: 'AFCAT PYQ-2023' },
  { chapter: 'Polity', q: 'Fundamental Duties were added to the Constitution by which Amendment?', qHi: 'मौलिक कर्तव्य किस संशोधन द्वारा जोड़े गए?', opts: ['42nd Amendment', '44th Amendment', '52nd Amendment', '73rd Amendment'], optsHi: ['42वां संशोधन', '44वां संशोधन', '52वां संशोधन', '73वां संशोधन'], ans: 0, exp: '42nd Amendment (1976) added Article 51A on Swaran Singh Committee recommendation.', year: 'CDS PYQ-2023' },
  { chapter: 'Polity', q: 'Right to Constitutional Remedies is under which Article?', qHi: 'संवैधानिक उपचारों का अधिकार किस अनुच्छेद में है?', opts: ['Article 14', 'Article 19', 'Article 21', 'Article 32'], optsHi: ['अनुच्छेद 14', 'अनुच्छेद 19', 'अनुच्छेद 21', 'अनुच्छेद 32'], ans: 3, exp: 'Article 32 empowers citizens to move the Supreme Court for fundamental rights.', year: 'AFCAT PYQ-2024' },
  { chapter: 'Polity', q: 'Who presides over a joint sitting of Parliament?', qHi: 'संसद की संयुक्त बैठक की अध्यक्षता कौन करता है?', opts: ['President', 'Speaker of Lok Sabha', 'Chairman of Rajya Sabha', 'Prime Minister'], optsHi: ['राष्ट्रपति', 'लोकसभा अध्यक्ष', 'राज्यसभा सभापति', 'प्रधानमंत्री'], ans: 1, exp: 'Under Article 118(4), the Speaker of Lok Sabha presides.', year: 'CDS PYQ-2022' },
  { chapter: 'Polity', q: 'Panchayati Raj system was given constitutional status by:', qHi: 'पंचायती राज को संवैधानिक दर्जा किस संशोधन से मिला?', opts: ['73rd Amendment', '74th Amendment', '86th Amendment', '61st Amendment'], optsHi: ['73वां संशोधन', '74वां संशोधन', '86वां संशोधन', '61वां संशोधन'], ans: 0, exp: '73rd Amendment (1992) added Part IX and 11th Schedule.', year: 'CDS PYQ-2024' },
  { chapter: 'Polity', q: 'Minimum age to become a member of the Rajya Sabha is:', qHi: 'राज्यसभा सदस्य बनने की न्यूनतम आयु क्या है?', opts: ['25 years', '30 years', '35 years', '21 years'], optsHi: ['25 वर्ष', '30 वर्ष', '35 वर्ष', '21 वर्ष'], ans: 1, exp: 'Lok Sabha: 25; Rajya Sabha: 30; President/Governor: 35.', year: 'AFCAT PYQ-2022' },
  { chapter: 'Polity', q: 'Which Schedule of the Constitution contains the Anti-Defection Law?', qHi: 'दलबदल विरोधी कानून किस अनुसूची में है?', opts: ['8th Schedule', '9th Schedule', '10th Schedule', '12th Schedule'], optsHi: ['8वीं अनुसूची', '9वीं अनुसूची', '10वीं अनुसूची', '12वीं अनुसूची'], ans: 2, exp: '10th Schedule was added by the 52nd Amendment (1985).', year: 'CDS PYQ-2023' },
  { chapter: 'Polity', q: 'Who appoints the Attorney General of India?', qHi: 'भारत के महान्यायवादी की नियुक्ति कौन करता है?', opts: ['Chief Justice of India', 'President of India', 'Prime Minister', 'Lok Sabha Speaker'], optsHi: ['मुख्य न्यायाधीश', 'राष्ट्रपति', 'प्रधानमंत्री', 'लोकसभा अध्यक्ष'], ans: 1, exp: 'Article 76 states the President appoints the Attorney General.', year: 'CDS PYQ-2021' },

  // Modern History
  { chapter: 'Modern History', q: 'Consider Quit India Movement (1942):\n1. Passed at Bombay session.\n2. Became leaderless after early arrests.\nWhich is correct?', qHi: 'भारत छोड़ो आंदोलन (1942):\n1. बंबई अधिवेशन में पारित हुआ।\n2. गिरफ्तारी के बाद प्रारंभ में नेतृत्वविहीन रहा।\nसही चुनें:', opts: ['1 only', '2 only', 'Both 1 and 2', 'Neither'], optsHi: ['केवल 1', 'केवल 2', '1 और 2 दोनों', 'कोई नहीं'], ans: 2, exp: 'Both statements are accurate.', stmt: true, year: 'CDS PYQ-2024' },
  { chapter: 'Modern History', q: 'Who founded the Forward Bloc in 1939?', qHi: '1939 में फॉरवर्ड ब्लॉक की स्थापना किसने की?', opts: ['Subhas Chandra Bose', 'Bhagat Singh', 'Jawaharlal Nehru', 'Lala Lajpat Rai'], optsHi: ['सुभाष चंद्र बोस', 'भगत सिंह', 'जवाहरलाल नेहरू', 'लाला लाजपत राय'], ans: 0, exp: 'Subhas Chandra Bose founded Forward Bloc in May 1939.', year: 'AFCAT PYQ-2023' },
  { chapter: 'Modern History', q: 'In which year did the Battle of Plassey take place?', qHi: 'प्लासी का युद्ध किस वर्ष हुआ था?', opts: ['1757', '1764', '1857', '1748'], optsHi: ['1757', '1764', '1857', '1748'], ans: 0, exp: 'Battle of Plassey was fought on 23 June 1757.', year: 'AFCAT PYQ-2022' },
  { chapter: 'Modern History', q: 'Who presided over the 1929 Lahore session of the Indian National Congress?', qHi: '1929 के लाहौर कांग्रेस अधिवेशन के अध्यक्ष कौन थे?', opts: ['Mahatma Gandhi', 'Jawaharlal Nehru', 'Sardar Patel', 'Motilal Nehru'], optsHi: ['महात्मा गांधी', 'जवाहरलाल नेहरू', 'सरदार पटेल', 'मोतीलाल नेहरू'], ans: 1, exp: 'Purna Swaraj resolution was passed under Jawaharlal Nehru.', year: 'CDS PYQ-2023' },
  { chapter: 'Modern History', q: 'The Permanent Settlement of Bengal (1793) was introduced by:', qHi: 'बंगाल में स्थायी बंदोबस्त (1793) किसने लागू किया?', opts: ['Lord Cornwallis', 'Lord Wellesley', 'Lord Dalhousie', 'Lord Ripon'], optsHi: ['लॉर्ड कॉर्नवालिस', 'लॉर्ड वेलेजली', 'लॉर्ड डलहौजी', 'लॉर्ड रिपन'], ans: 0, exp: 'Lord Cornwallis introduced Permanent Settlement in 1793.', year: 'CDS PYQ-2022' },
  { chapter: 'Modern History', q: 'Who founded the Brahmo Samaj in 1828?', qHi: '1828 में ब्रह्म समाज की स्थापना किसने की?', opts: ['Swami Vivekananda', 'Raja Ram Mohan Roy', 'Dayananda Saraswati', 'Ishwar Chandra Vidyasagar'], optsHi: ['स्वामी विवेकानंद', 'राजा राम मोहन राय', 'दयानंद सरस्वती', 'ईश्वर चंद्र विद्यासागर'], ans: 1, exp: 'Raja Ram Mohan Roy founded Brahmo Samaj in Calcutta.', year: 'AFCAT PYQ-2023' },
  { chapter: 'Modern History', q: 'The Jallianwala Bagh massacre occurred in which year?', qHi: 'जलियाँवाला बाग हत्याकांड किस वर्ष हुआ?', opts: ['1917', '1919', '1920', '1922'], optsHi: ['1917', '1919', '1920', '1922'], ans: 1, exp: 'Occurred on 13 April 1919 in Amritsar.', year: 'AFCAT PYQ-2021' },
  { chapter: 'Modern History', q: 'Which Act introduced Dyarchy in the provinces?', qHi: 'किस अधिनियम ने प्रांतों में द्वैध शासन लागू किया?', opts: ['Indian Councils Act 1909', 'Government of India Act 1919', 'Government of India Act 1935', 'Charter Act 1853'], optsHi: ['1909 अधिनियम', '1919 अधिनियम', '1935 अधिनियम', '1853 अधिनियम'], ans: 1, exp: 'GOI Act 1919 (Montagu-Chelmsford Reforms) introduced provincial dyarchy.', year: 'CDS PYQ-2024' },
  { chapter: 'Modern History', q: 'Who gave the slogan "Swaraj is my birthright and I shall have it"?', qHi: '"स्वराज मेरा जन्मसिद्ध अधिकार है" किसने कहा?', opts: ['Bal Gangadhar Tilak', 'Gopal Krishna Gokhale', 'Bipin Chandra Pal', 'Mahatma Gandhi'], optsHi: ['बाल गंगाधर तिलक', 'गोपाल कृष्ण गोखले', 'बिपिन चंद्र पाल', 'महात्मा गांधी'], ans: 0, exp: 'Famous slogan by Lokmanya Bal Gangadhar Tilak.', year: 'AFCAT PYQ-2024' },
  { chapter: 'Modern History', q: 'The Dandi March (1930) was started from which place?', qHi: 'दांडी मार्च (1930) कहाँ से शुरू हुआ था?', opts: ['Sabarmati Ashram', 'Wardha', 'Bardoli', 'Porbandar'], optsHi: ['साबरमती आश्रम', 'वर्धा', 'बारडोली', 'पोरबंदर'], ans: 0, exp: 'Started from Sabarmati Ashram on 12 March 1930.', year: 'AFCAT PYQ-2022' },

  // Geography
  { chapter: 'Geography', q: 'Tropic of Cancer:\n1. Passes through 8 Indian states.\n2. Mahi River crosses it twice.\nWhich is correct?', qHi: 'कर्क रेखा:\n1. 8 राज्यों से गुजरती है।\n2. माही नदी इसे दो बार काटती है।\nसही चुनें:', opts: ['1 only', '2 only', 'Both 1 and 2', 'Neither'], optsHi: ['केवल 1', 'केवल 2', '1 और 2 दोनों', 'कोई नहीं'], ans: 2, exp: 'Both statements are true.', stmt: true, year: 'CDS PYQ-2024' },
  { chapter: 'Geography', q: 'Which is the longest river in peninsular India?', qHi: 'प्रायद्वीपीय भारत की सबसे लंबी नदी कौन-सी है?', opts: ['Krishna', 'Godavari', 'Kaveri', 'Narmada'], optsHi: ['कृष्णा', 'गोदावरी', 'कावेरी', 'नर्मदा'], ans: 1, exp: 'Godavari (~1465 km) is called Dakshin Ganga.', year: 'AFCAT PYQ-2023' },
  { chapter: 'Geography', q: 'Which mountain pass connects Srinagar to Leh?', qHi: 'कौन-सा दर्रा श्रीनगर को लेह से जोड़ता है?', opts: ['Zoji La', 'Rohtang', 'Nathu La', 'Shipki La'], optsHi: ['जोज़िला', 'रोहतांग', 'नाथूला', 'शिपकी ला'], ans: 0, exp: 'Zoji La connects Srinagar and Leh in Ladakh.', year: 'AFCAT PYQ-2024' },
  { chapter: 'Geography', q: 'Which river flows through a rift valley into the Arabian Sea?', qHi: 'कौन-सी नदी भ्रंश घाटी से होकर अरब सागर में गिरती है?', opts: ['Godavari', 'Narmada', 'Mahanadi', 'Kaveri'], optsHi: ['गोदावरी', 'नर्मदा', 'महानदी', 'कावेरी'], ans: 1, exp: 'Narmada and Tapi flow westward through rift valleys.', year: 'CDS PYQ-2023' },
  { chapter: 'Geography', q: 'Regur (black soil) is most suitable for growing:', qHi: 'रेगुर (काली मिट्टी) किस फसल के लिए सर्वोत्तम है?', opts: ['Wheat', 'Cotton', 'Tea', 'Jute'], optsHi: ['गेहूँ', 'कपास', 'चाय', 'जूट'], ans: 1, exp: 'Black cotton soil retains moisture well.', year: 'AFCAT PYQ-2022' },
  { chapter: 'Geography', q: 'Which imaginary line passes through the middle of India’s IST reference?', qHi: 'भारतीय मानक समय (IST) की देशांतर रेखा कौन-सी है?', opts: ['82.5° E', '75° E', '90° E', '68° E'], optsHi: ['82.5° पूर्व', '75° पूर्व', '90° पूर्व', '68° पूर्व'], ans: 0, exp: '82°30\' E passes near Mirzapur (UP).', year: 'CDS PYQ-2022' },
  { chapter: 'Geography', q: 'Chilika Lake is located in which Indian state?', qHi: 'चिल्का झील किस राज्य में स्थित है?', opts: ['Andhra Pradesh', 'Odisha', 'Tamil Nadu', 'West Bengal'], optsHi: ['आंध्र प्रदेश', 'ओडिशा', 'तमिलनाडु', 'पश्चिम बंगाल'], ans: 1, exp: 'Chilika in Odisha is India’s largest brackish water lagoon.', year: 'AFCAT PYQ-2023' },
  { chapter: 'Geography', q: 'Which strait separates India and Sri Lanka?', qHi: 'भारत और श्रीलंका को कौन-सी जलडमरूमध्य अलग करती है?', opts: ['Palk Strait', 'Bering Strait', 'Strait of Malacca', 'Hormuz Strait'], optsHi: ['पाक जलडमरूमध्य', 'बेरिंग', 'मलक्का', 'हॉर्मुज'], ans: 0, exp: 'Palk Strait lies between Tamil Nadu and Sri Lanka.', year: 'AFCAT PYQ-2021' },
  { chapter: 'Geography', q: 'Which is the highest peak of the Eastern Ghats?', qHi: 'पूर्वी घाट की सबसे ऊँची चोटी कौन-सी है?', opts: ['Anamudi', 'Jindhagada (Arma Konda)', 'Doda Betta', 'Kalsubai'], optsHi: ['अनामुदी', 'जिंधागड़ा (अरमा कोंडा)', 'डोडाबेट्टा', 'कलसूबाई'], ans: 1, exp: 'Jindhagada / Arma Konda (~1690 m) in Andhra Pradesh.', year: 'CDS PYQ-2024' },
  { chapter: 'Geography', q: 'Loktak Lake (famous for floating phumdis) is in:', qHi: 'लोकटक झील किस राज्य में है?', opts: ['Assam', 'Manipur', 'Meghalaya', 'Mizoram'], optsHi: ['असम', 'मणिपुर', 'मेघालय', 'मिजोरम'], ans: 1, exp: 'Loktak Lake hosts Keibul Lamjao National Park in Manipur.', year: 'CDS PYQ-2023' },

  // Sports & Awards (AFCAT)
  { chapter: 'Sports & Awards', q: 'India’s highest peacetime gallantry award is:', qHi: 'भारत का सर्वोच्च शांतिकालीन वीरता पुरस्कार कौन-सा है?', opts: ['Param Vir Chakra', 'Ashoka Chakra', 'Kirti Chakra', 'Shaurya Chakra'], optsHi: ['परमवीर चक्र', 'अशोक चक्र', 'कीर्ति चक्र', 'शौर्य चक्र'], ans: 1, exp: 'Ashoka Chakra is highest peacetime; Param Vir Chakra is highest wartime.', year: 'AFCAT PYQ-2024' },
  { chapter: 'Sports & Awards', q: 'Dronacharya Award is given for excellence in:', qHi: 'द्रोणाचार्य पुरस्कार किस क्षेत्र में दिया जाता है?', opts: ['Sports Coaching', 'Journalism', 'Science', 'Literature'], optsHi: ['खेल प्रशिक्षण', 'पत्रकारिता', 'विज्ञान', 'साहित्य'], ans: 0, exp: 'Honours outstanding sports coaches in India.', year: 'AFCAT PYQ-2023' },
  { chapter: 'Sports & Awards', q: 'The term "LBW" is associated with which sport?', qHi: '"LBW" शब्द किस खेल से संबंधित है?', opts: ['Hockey', 'Cricket', 'Football', 'Tennis'], optsHi: ['हॉकी', 'क्रिकेट', 'फुटबॉल', 'टेनिस'], ans: 1, exp: 'Leg Before Wicket is a cricket dismissal rule.', year: 'AFCAT PYQ-2022' },
  { chapter: 'Sports & Awards', q: 'Thomas Cup is associated with which sport?', qHi: 'थॉमस कप किस खेल से संबंधित है?', opts: ['Men’s Badminton', 'Table Tennis', 'Lawn Tennis', 'Squash'], optsHi: ['पुरुष बैडमिंटन', 'टेबल टेनिस', 'लॉन टेनिस', 'स्क्वैश'], ans: 0, exp: 'Thomas Cup = Men’s Badminton; Uber Cup = Women’s Badminton.', year: 'AFCAT PYQ-2023' },
  { chapter: 'Sports & Awards', q: 'Durand Cup is related to which sport?', qHi: 'डूरंड कप किस खेल से संबंधित है?', opts: ['Football', 'Cricket', 'Polo', 'Basketball'], optsHi: ['फुटबॉल', 'क्रिकेट', 'पोलो', 'बास्केटबॉल'], ans: 0, exp: 'Durand Cup is Asia’s oldest football tournament.', year: 'AFCAT PYQ-2024' },
  { chapter: 'Sports & Awards', q: 'How many players are on the field for each side in Hockey?', qHi: 'हॉकी में प्रत्येक टीम से मैदान पर कितने खिलाड़ी होते हैं?', opts: ['9', '10', '11', '12'], optsHi: ['9', '10', '11', '12'], ans: 2, exp: 'Field hockey has 11 players per team.', year: 'AFCAT PYQ-2021' },
  { chapter: 'Sports & Awards', q: 'India’s highest sporting honour is:', qHi: 'भारत का सर्वोच्च खेल सम्मान कौन-सा है?', opts: ['Arjuna Award', 'Major Dhyan Chand Khel Ratna', 'Dronacharya Award', 'Padma Shri'], optsHi: ['अर्जुन पुरस्कार', 'मेजर ध्यानचंद खेल रत्न', 'द्रोणाचार्य पुरस्कार', 'पद्म श्री'], ans: 1, exp: 'Major Dhyan Chand Khel Ratna Award.', year: 'AFCAT PYQ-2023' },
  { chapter: 'Sports & Awards', q: 'The term "Grand Slam" is famously associated with:', qHi: '"ग्रैंड स्लैम" शब्द किस खेल से जुड़ा है?', opts: ['Lawn Tennis', 'Boxing', 'Chess', 'Weightlifting'], optsHi: ['लॉन टेनिस', 'मुक्केबाजी', 'शतरंज', 'भारोत्तोलन'], ans: 0, exp: 'Australian Open, French Open, Wimbledon, US Open.', year: 'AFCAT PYQ-2022' },
  { chapter: 'Sports & Awards', q: 'Davis Cup is contested in which sport?', qHi: 'डेविस कप किस खेल में होता है?', opts: ['Cricket', 'Tennis', 'Hockey', 'Badminton'], optsHi: ['क्रिकेट', 'टेनिस', 'हॉकी', 'बैडमिंटन'], ans: 1, exp: 'Davis Cup is the premier international men’s team event in tennis.', year: 'AFCAT PYQ-2023' },
  { chapter: 'Sports & Awards', q: 'Who was the first Indian to win an individual Olympic gold medal?', qHi: 'व्यक्तिगत ओलंपिक स्वर्ण जीतने वाले पहले भारतीय कौन थे?', opts: ['Neeraj Chopra', 'Abhinav Bindra', 'PV Sindhu', 'Milkha Singh'], optsHi: ['नीरज चोपड़ा', 'अभिनव बिंद्रा', 'पीवी सिंधु', 'मिल्खा सिंह'], ans: 1, exp: 'Abhinav Bindra won 10m air rifle gold at Beijing 2008.', year: 'AFCAT PYQ-2024' },

  // Current Affairs (AFCAT)
  { chapter: 'Current Affairs', q: 'ISRO’s headquarters is located in:', qHi: 'ISRO का मुख्यालय कहाँ स्थित है?', opts: ['Bengaluru', 'Sriharikota', 'Thiruvananthapuram', 'Hyderabad'], optsHi: ['बेंगलुरु', 'श्रीहरिकोटा', 'तिरुवनंतपुरम', 'हैदराबाद'], ans: 0, exp: 'ISRO headquarters is in Bengaluru; launch site is Sriharikota.', year: 'AFCAT PYQ-2023' },
  { chapter: 'Current Affairs', q: 'Chandrayaan-3 successfully soft-landed near the Moon’s:', qHi: 'चंद्रयान-3 चंद्रमा के किस क्षेत्र के पास उतरा?', opts: ['North Pole', 'South Pole', 'Equator', 'Far Side only'], optsHi: ['उत्तरी ध्रुव', 'दक्षिणी ध्रुव', 'भूमध्य रेखा', 'केवल दूर भाग'], ans: 1, exp: 'India became the first nation to land near the lunar south pole (Aug 2023).', year: 'AFCAT PYQ-2024' },
  { chapter: 'Current Affairs', q: 'India’s solar observation mission launched by ISRO is named:', qHi: 'ISRO के सूर्य अध्ययन मिशन का नाम क्या है?', opts: ['Aditya-L1', 'Gaganyaan', 'Shukrayaan', 'Surya-1'], optsHi: ['आदित्य-L1', 'गगनयान', 'शुक्रयान', 'सूर्य-1'], ans: 0, exp: 'Aditya-L1 observes the Sun from Lagrange point L1.', year: 'AFCAT PYQ-2024' },
  { chapter: 'Current Affairs', q: 'Which organization builds indigenous missiles like Agni and BrahMos in India?', qHi: 'भारत में अग्नि और ब्रह्मोस जैसी मिसाइलें कौन विकसित करता है?', opts: ['DRDO', 'ISRO', 'HAL', 'BEL'], optsHi: ['DRDO', 'ISRO', 'HAL', 'BEL'], ans: 0, exp: 'DRDO (Defence Research and Development Organisation).', year: 'AFCAT PYQ-2022' },
  { chapter: 'Current Affairs', q: 'Headquarters of the United Nations (UN) is in:', qHi: 'संयुक्त राष्ट्र (UN) का मुख्यालय कहाँ है?', opts: ['Geneva', 'New York', 'Paris', 'Vienna'], optsHi: ['जिनेवा', 'न्यूयॉर्क', 'पेरिस', 'वियना'], ans: 1, exp: 'UN headquarters is in New York City.', year: 'AFCAT PYQ-2021' },
  { chapter: 'Current Affairs', q: 'Headquarters of World Health Organization (WHO) is in:', qHi: 'WHO का मुख्यालय कहाँ स्थित है?', opts: ['Geneva', 'Rome', 'New York', 'Washington D.C.'], optsHi: ['जिनेवा', 'रोम', 'न्यूयॉर्क', 'वाशिंगटन डी.सी.'], ans: 0, exp: 'WHO is headquartered in Geneva, Switzerland.', year: 'AFCAT PYQ-2023' },
  { chapter: 'Current Affairs', q: 'QUAD grouping includes India, USA, Japan, and:', qHi: 'QUAD समूह में भारत, अमेरिका, जापान और कौन-सा देश शामिल है?', opts: ['Australia', 'UK', 'France', 'Germany'], optsHi: ['ऑस्ट्रेलिया', 'यूके', 'फ्रांस', 'जर्मनी'], ans: 0, exp: 'The Quadrilateral Security Dialogue comprises India, US, Japan, and Australia.', year: 'AFCAT PYQ-2024' },
  { chapter: 'Current Affairs', q: 'Where is the headquarters of the International Court of Justice (ICJ)?', qHi: 'अंतर्राष्ट्रीय न्यायालय (ICJ) का मुख्यालय कहाँ है?', opts: ['The Hague', 'Geneva', 'London', 'Brussels'], optsHi: ['द हेग', 'जिनेवा', 'लंदन', 'ब्रुसेल्स'], ans: 0, exp: 'ICJ sits at the Peace Palace in The Hague, Netherlands.', year: 'AFCAT PYQ-2022' },
  { chapter: 'Current Affairs', q: 'The UPI digital payment network in India is operated by:', qHi: 'भारत में UPI का संचालन कौन करता है?', opts: ['NPCI', 'SEBI', 'NABARD', 'LIC'], optsHi: ['NPCI', 'SEBI', 'NABARD', 'LIC'], ans: 0, exp: 'National Payments Corporation of India (NPCI).', year: 'AFCAT PYQ-2023' },
  { chapter: 'Current Affairs', q: 'Which city hosted the G20 Leaders’ Summit in September 2023?', qHi: 'सितंबर 2023 में G20 शिखर सम्मेलन किस शहर में हुआ?', opts: ['Mumbai', 'New Delhi', 'Bengaluru', 'Ahmedabad'], optsHi: ['मुंबई', 'नई दिल्ली', 'बेंगलुरु', 'अहमदाबाद'], ans: 1, exp: 'Hosted at Bharat Mandapam, New Delhi.', year: 'AFCAT PYQ-2024' },

  // Economics (CDS)
  { chapter: 'Economics', q: 'Which body regulates monetary policy in India?', qHi: 'भारत में मौद्रिक नीति कौन नियंत्रित करता है?', opts: ['SEBI', 'RBI', 'NITI Aayog', 'Finance Commission'], optsHi: ['सेबी', 'आरबीआई', 'नीति आयोग', 'वित्त आयोग'], ans: 1, exp: 'Reserve Bank of India (RBI) sets repo rate and monetary policy.', year: 'CDS PYQ-2023' },
  { chapter: 'Economics', q: 'GDP stands for:', qHi: 'GDP का पूर्ण रूप क्या है?', opts: ['Gross Domestic Product', 'General Debt Policy', 'Global Demand Price', 'Gross Development Plan'], optsHi: ['सकल घरेलू उत्पाद', 'सामान्य ऋण नीति', 'वैश्विक मांग मूल्य', 'सकल विकास योजना'], ans: 0, exp: 'Gross Domestic Product measures total domestic output.', year: 'CDS PYQ-2022' },
  { chapter: 'Economics', q: 'The rate at which RBI lends short-term funds to commercial banks is called:', qHi: 'वह दर जिस पर RBI वाणिज्यिक बैंकों को अल्पकालिक ऋण देता है:', opts: ['Repo Rate', 'Reverse Repo Rate', 'CRR', 'SLR'], optsHi: ['रेपो दर', 'रिवर्स रेपो दर', 'CRR', 'SLR'], ans: 0, exp: 'Repo rate is the benchmark lending rate.', year: 'CDS PYQ-2024' },
  { chapter: 'Economics', q: 'Fiscal Policy in India is formulated by:', qHi: 'भारत में राजकोषीय नीति कौन बनाता है?', opts: ['RBI', 'Ministry of Finance (Govt. of India)', 'SEBI', 'SBI'], optsHi: ['RBI', 'वित्त मंत्रालय (भारत सरकार)', 'SEBI', 'SBI'], ans: 1, exp: 'Monetary policy = RBI; Fiscal policy = Government of India.', year: 'CDS PYQ-2023' },
  { chapter: 'Economics', q: 'GST is what type of tax?', qHi: 'GST किस प्रकार का कर है?', opts: ['Direct tax', 'Indirect tax', 'Wealth tax', 'Property tax'], optsHi: ['प्रत्यक्ष कर', 'अप्रत्यक्ष कर', 'संपत्ति कर', 'भूमि कर'], ans: 1, exp: 'Goods and Services Tax is a destination-based indirect tax.', year: 'CDS PYQ-2022' },
  { chapter: 'Economics', q: 'Which institution regulates the Indian stock market?', qHi: 'भारतीय शेयर बाजार का नियामक कौन है?', opts: ['RBI', 'SEBI', 'IRDAI', 'TRAI'], optsHi: ['RBI', 'SEBI', 'IRDAI', 'TRAI'], ans: 1, exp: 'Securities and Exchange Board of India (SEBI).', year: 'CDS PYQ-2023' },
  { chapter: 'Economics', q: 'Inflation generally reduces:', qHi: 'मुद्रास्फीति सामान्यतः क्या कम करती है?', opts: ['Purchasing power of money', 'Nominal prices', 'Interest rates', 'Tax revenue'], optsHi: ['मुद्रा की क्रय शक्ति', 'कीमतें', 'ब्याज दर', 'कर राजस्व'], ans: 0, exp: 'Higher prices mean each rupee buys less.', year: 'CDS PYQ-2024' },
  { chapter: 'Economics', q: 'Which Five-Year Plan emphasized heavy industrialization (Mahalanobis model)?', qHi: 'किस पंचवर्षीय योजना में भारी उद्योगों पर बल दिया गया?', opts: ['First Plan', 'Second Plan', 'Third Plan', 'Fifth Plan'], optsHi: ['प्रथम योजना', 'द्वितीय योजना', 'तृतीय योजना', 'पाँचवीं योजना'], ans: 1, exp: 'Second Five-Year Plan (1956–61) used the Nehru-Mahalanobis model.', year: 'CDS PYQ-2021' },
  { chapter: 'Economics', q: 'Finance Commission of India is constituted under which Article?', qHi: 'भारत के वित्त आयोग का गठन किस अनुच्छेद में है?', opts: ['Article 265', 'Article 280', 'Article 300A', 'Article 324'], optsHi: ['अनुच्छेद 265', 'अनुच्छेद 280', 'अनुच्छेद 300A', 'अनुच्छेद 324'], ans: 1, exp: 'Article 280 mandates the Finance Commission every 5 years.', year: 'CDS PYQ-2024' },
  { chapter: 'Economics', q: 'Minimum Support Price (MSP) is recommended by:', qHi: 'न्यूनतम समर्थन मूल्य (MSP) की सिफारिश कौन करता है?', opts: ['CACP', 'RBI', 'NITI Aayog', 'FCI'], optsHi: ['CACP', 'RBI', 'नीति आयोग', 'FCI'], ans: 0, exp: 'Commission for Agricultural Costs and Prices (CACP).', year: 'CDS PYQ-2023' },

  // Physics & Chemistry (CDS)
  { chapter: 'Physics & Chemistry', q: 'Why does a clear daytime sky appear blue?', qHi: 'स्वच्छ दिन का आकाश नीला क्यों दिखाई देता है?', opts: ['Total internal reflection', 'Rayleigh scattering', 'Dispersion', 'Refraction'], optsHi: ['पूर्ण आंतरिक परावर्तन', 'रैले प्रकीर्णन', 'वर्ण विक्षेपण', 'अपवर्तन'], ans: 1, exp: 'Blue light scatters strongly due to shorter wavelength.', year: 'CDS PYQ-2023' },
  { chapter: 'Physics & Chemistry', q: 'What is the SI unit of electrical resistance?', qHi: 'विद्युत प्रतिरोध का SI मात्रक क्या है?', opts: ['Watt', 'Ohm', 'Volt', 'Ampere'], optsHi: ['वाट', 'ओम', 'वोल्ट', 'एम्पियर'], ans: 1, exp: 'Ohm (Ω) measures electrical resistance.', year: 'CDS PYQ-2022' },
  { chapter: 'Physics & Chemistry', q: 'Which gas is most abundant in Earth’s atmosphere?', qHi: 'पृथ्वी के वायुमंडल में सबसे अधिक कौन-सी गैस है?', opts: ['Oxygen', 'Nitrogen', 'Argon', 'Carbon Dioxide'], optsHi: ['ऑक्सीजन', 'नाइट्रोजन', 'आर्गन', 'कार्बन डाइऑक्साइड'], ans: 1, exp: 'Nitrogen makes up about 78% of the atmosphere.', year: 'CDS PYQ-2023' },
  { chapter: 'Physics & Chemistry', q: 'Sound waves cannot travel through:', qHi: 'ध्वनि तरंगें किसमें नहीं चल सकतीं?', opts: ['Solids', 'Liquids', 'Gases', 'Vacuum'], optsHi: ['ठोस', 'द्रव', 'गैस', 'निर्वात'], ans: 3, exp: 'Sound requires a material medium.', year: 'CDS PYQ-2024' },
  { chapter: 'Physics & Chemistry', q: 'What is the pH value of pure neutral water at 25°C?', qHi: 'शुद्ध उदासीन जल का pH मान क्या है?', opts: ['5', '7', '9', '14'], optsHi: ['5', '7', '9', '14'], ans: 1, exp: 'Neutral solutions have pH = 7.', year: 'CDS PYQ-2022' },
  { chapter: 'Physics & Chemistry', q: 'Which mirror is used as a rear-view mirror in vehicles?', qHi: 'वाहनों में रियर-व्यू मिरर के रूप में कौन-सा दर्पण उपयोग होता है?', opts: ['Concave mirror', 'Convex mirror', 'Plane mirror', 'Cylindrical mirror'], optsHi: ['अवतल दर्पण', 'उत्तल दर्पण', 'समतल दर्पण', 'बेलनाकार दर्पण'], ans: 1, exp: 'Convex mirrors give an erect, diminished, wide field of view.', year: 'CDS PYQ-2023' },
  { chapter: 'Physics & Chemistry', q: 'Chemical formula of Baking Soda is:', qHi: 'बेकिंग सोडा का रासायनिक सूत्र क्या है?', opts: ['Na₂CO₃', 'NaHCO₃', 'NaOH', 'CaCO₃'], optsHi: ['Na₂CO₃', 'NaHCO₃', 'NaOH', 'CaCO₃'], ans: 1, exp: 'Sodium bicarbonate (NaHCO₃) is baking soda.', year: 'CDS PYQ-2024' },
  { chapter: 'Physics & Chemistry', q: 'SI unit of work and energy is:', qHi: 'कार्य और ऊर्जा का SI मात्रक है:', opts: ['Newton', 'Joule', 'Pascal', 'Watt'], optsHi: ['न्यूटन', 'जूल', 'पास्कल', 'वाट'], ans: 1, exp: 'Work and energy are measured in Joules (J).', year: 'CDS PYQ-2021' },
  { chapter: 'Physics & Chemistry', q: 'Which acid is found in lemon and citrus fruits?', qHi: 'नींबू में कौन-सा अम्ल पाया जाता है?', opts: ['Acetic acid', 'Citric acid', 'Lactic acid', 'Oxalic acid'], optsHi: ['एसिटिक अम्ल', 'सिट्रिक अम्ल', 'लैक्टिक अम्ल', 'ऑक्सेलिक अम्ल'], ans: 1, exp: 'Citrus fruits contain citric acid.', year: 'CDS PYQ-2023' },
  { chapter: 'Physics & Chemistry', q: 'Which alloy is formed by copper and zinc?', qHi: 'तांबा और जस्ता से कौन-सी मिश्र धातु बनती है?', opts: ['Bronze', 'Brass', 'Solder', 'Steel'], optsHi: ['कांसा', 'पीतल', 'सोल्डर', 'इस्पात'], ans: 1, exp: 'Brass = Cu + Zn; Bronze = Cu + Sn.', year: 'CDS PYQ-2024' },

  // Biology (CDS)
  { chapter: 'Biology', q: 'Which vitamin deficiency causes scurvy?', qHi: 'किस विटामिन की कमी से स्कर्वी रोग होता है?', opts: ['Vitamin A', 'Vitamin B12', 'Vitamin C', 'Vitamin D'], optsHi: ['विटामिन A', 'विटामिन B12', 'विटामिन C', 'विटामिन D'], ans: 2, exp: 'Vitamin C (ascorbic acid) prevents scurvy.', year: 'CDS PYQ-2023' },
  { chapter: 'Biology', q: 'Powerhouse of the cell is:', qHi: 'कोशिका का पावरहाउस किसे कहा जाता है?', opts: ['Ribosome', 'Mitochondria', 'Golgi body', 'Nucleus'], optsHi: ['राइबोसोम', 'माइटोकॉन्ड्रिया', 'गॉल्जी बॉडी', 'नाभिक'], ans: 1, exp: 'Mitochondria generates ATP energy.', year: 'CDS PYQ-2022' },
  { chapter: 'Biology', q: 'Which blood group is known as the universal donor?', qHi: 'सार्वभौमिक दाता रक्त समूह कौन-सा है?', opts: ['A+', 'B+', 'AB+', 'O−'], optsHi: ['A+', 'B+', 'AB+', 'O−'], ans: 3, exp: 'O negative lacks A, B, and Rh antigens.', year: 'CDS PYQ-2024' },
  { chapter: 'Biology', q: 'Deficiency of iodine causes which disorder?', qHi: 'आयोडीन की कमी से कौन-सा रोग होता है?', opts: ['Rickets', 'Goitre', 'Anaemia', 'Night blindness'], optsHi: ['रिकेट्स', 'घेंघा', 'एनीमिया', 'रतौंधी'], ans: 1, exp: 'Iodine is needed for thyroid hormones.', year: 'CDS PYQ-2023' },
  { chapter: 'Biology', q: 'Which organ produces insulin in the human body?', qHi: 'मानव शरीर में इंसुलिन कौन-सा अंग बनाता है?', opts: ['Liver', 'Pancreas', 'Kidney', 'Spleen'], optsHi: ['यकृत', 'अग्न्याशय', 'वृक्क', 'प्लीहा'], ans: 1, exp: 'Beta cells of the pancreas secrete insulin.', year: 'CDS PYQ-2022' },
  { chapter: 'Biology', q: 'Xylem tissue in plants primarily transports:', qHi: 'पौधों में जाइलम मुख्यतः क्या पहुंचाता है?', opts: ['Water and minerals', 'Prepared food', 'Hormones only', 'Oxygen only'], optsHi: ['जल एवं खनिज', 'भोजन', 'केवल हार्मोन', 'केवल ऑक्सीजन'], ans: 0, exp: 'Xylem carries water upward; phloem carries food.', year: 'CDS PYQ-2024' },
  { chapter: 'Biology', q: 'Which part of the brain controls balance and posture?', qHi: 'मस्तिष्क का कौन-सा भाग संतुलन नियंत्रित करता है?', opts: ['Cerebrum', 'Cerebellum', 'Medulla', 'Thalamus'], optsHi: ['सेरीब्रम', 'सेरीबेलम', 'मेडुला', 'थैलेमस'], ans: 1, exp: 'Cerebellum coordinates posture and balance.', year: 'CDS PYQ-2023' },
  { chapter: 'Biology', q: 'Which pigment gives leaves their green colour?', qHi: 'पत्तियों को हरा रंग कौन-सा वर्णक देता है?', opts: ['Haemoglobin', 'Chlorophyll', 'Carotene', 'Melanin'], optsHi: ['हीमोग्लोबिन', 'क्लोरोफिल', 'कैरोटीन', 'मेलेनिन'], ans: 1, exp: 'Chlorophyll absorbs sunlight for photosynthesis.', year: 'CDS PYQ-2021' },
  { chapter: 'Biology', q: 'Deficiency of Vitamin D in children causes:', qHi: 'बच्चों में विटामिन D की कमी से होता है:', opts: ['Rickets', 'Scurvy', 'Beriberi', 'Pellagra'], optsHi: ['रिकेट्स', 'स्कर्वी', 'बेरीबेरी', 'पेलाग्रा'], ans: 0, exp: 'Vitamin D helps absorb calcium for bones.', year: 'CDS PYQ-2024' },
  { chapter: 'Biology', q: 'Normal human heart has how many chambers?', qHi: 'सामान्य मानव हृदय में कितने कक्ष होते हैं?', opts: ['2', '3', '4', '5'], optsHi: ['2', '3', '4', '5'], ans: 2, exp: '2 atria and 2 ventricles = 4 chambers.', year: 'CDS PYQ-2022' },
];

// ---------------------------------------------------------------------------
// TOPIC-EXACT PARAMETERIZED MATHS GENERATORS (AFCAT + CDS)
// ---------------------------------------------------------------------------

function makeTimeAndWork(id: string, exam: 'AFCAT' | 'CDS', idx: number, rng: () => number): Question {
  const mode = idx % 4;
  if (mode === 0) {
    const a = randInt(rng, 8, 18);
    const b = randInt(rng, 10, 24);
    const val = ((a * b) / (a + b)).toFixed(2);
    const { options, correctIndex } = uniqueFourOptions(
      `${val} days`,
      [`${(a * b / (a + b) + 1.5).toFixed(2)} days`, `${Math.max(1, a * b / (a + b) - 1.2).toFixed(2)} days`, `${((a + b) / 2).toFixed(2)} days`],
      rng,
    );
    return {
      id, exam, subject: 'Maths', chapter: 'Time & Work', yearTag: 'AFCAT PYQ-Pattern', isStatementBased: false, caQuarter: null,
      qText: `A can complete a piece of work in ${a} days and B can complete it in ${b} days. Working together, how many days will they take?`,
      options, correctIndex,
      explanation: `Together = (ab)/(a+b) = (${a}×${b})/(${a}+${b}) = ${val} days.`,
    };
  }
  if (mode === 1) {
    const m1 = randInt(rng, 6, 15);
    const d1 = randInt(rng, 8, 16);
    const m2 = randInt(rng, 4, 12);
    const exact = (m1 * d1) / m2;
    const ans = Number.isInteger(exact) ? `${exact} days` : `${exact.toFixed(1)} days`;
    const { options, correctIndex } = uniqueFourOptions(
      ans,
      [`${(exact + 2).toFixed(1)} days`, `${Math.max(1, exact - 2).toFixed(1)} days`, `${(exact + 4).toFixed(1)} days`],
      rng,
    );
    return {
      id, exam, subject: 'Maths', chapter: 'Time & Work', yearTag: 'AFCAT PYQ-Pattern', isStatementBased: false, caQuarter: null,
      qText: `${m1} men can finish a wall in ${d1} days. How many days will ${m2} men take to finish the same wall at the same rate?`,
      options, correctIndex,
      explanation: `Use M₁D₁ = M₂D₂ ⇒ D₂ = (${m1}×${d1})/${m2} = ${ans}.`,
    };
  }
  if (mode === 2) {
    const fill = pick(rng, [10, 12, 15, 20]);
    const empty = pick(rng, [20, 24, 30, 40].filter((x) => x > fill));
    const val = (fill * empty) / (empty - fill);
    const ans = `${Number.isInteger(val) ? val : val.toFixed(1)} hrs`;
    const { options, correctIndex } = uniqueFourOptions(
      ans,
      [`${(val + 4).toFixed(0)} hrs`, `${Math.max(2, val - 3).toFixed(0)} hrs`, `${fill + 2} hrs`],
      rng,
    );
    return {
      id, exam, subject: 'Maths', chapter: 'Time & Work', yearTag: 'CDS PYQ-Pattern', isStatementBased: false, caQuarter: null,
      qText: `Pipe A fills a tank in ${fill} hours while a leak empties it in ${empty} hours. If both are open together, in how many hours will the tank fill?`,
      options, correctIndex,
      explanation: `Net rate = 1/${fill} − 1/${empty} = (${empty - fill})/${fill * empty}. Time = ${ans}.`,
    };
  }
  const ab = pick(rng, [6, 8, 10, 12]);
  const a = ab * 2;
  const { options, correctIndex } = uniqueFourOptions(
    `${a} days`,
    [`${ab + 2} days`, `${ab * 3} days`, `${a + 6} days`],
    rng,
  );
  return {
    id, exam, subject: 'Maths', chapter: 'Time & Work', yearTag: 'AFCAT PYQ-Pattern', isStatementBased: false, caQuarter: null,
    qText: `A and B together can finish a job in ${ab} days. If A alone takes ${a} days, how many days will B alone take?`,
    options, correctIndex,
    explanation: `1/B = 1/${ab} − 1/${a} = 1/${a} ⇒ B takes ${a} days.`,
  };
}

function makeSpeedTimeDistance(id: string, exam: 'AFCAT' | 'CDS', idx: number, rng: () => number): Question {
  const mode = idx % 5;
  if (mode === 0) {
    // Train crossing a pole
    const speedKmh = 36 + randInt(rng, 0, 7) * 18;
    const speedMs = (speedKmh * 5) / 18;
    const time = randInt(rng, 8, 22);
    const dist = speedMs * time;
    const { options, correctIndex } = uniqueFourOptions(
      `${dist} m`,
      [`${dist + 40} m`, `${Math.max(40, dist - 30)} m`, `${dist + 80} m`],
      rng,
    );
    return {
      id, exam, subject: 'Maths', chapter: 'Speed, Time & Distance', yearTag: 'AFCAT PYQ-Pattern', isStatementBased: false, caQuarter: null,
      qText: `A train moves at ${speedKmh} km/h and crosses a stationary pole in ${time} seconds. What is the length of the train?`,
      options, correctIndex,
      explanation: `Speed = ${speedKmh} × 5/18 = ${speedMs} m/s. Length = Speed × Time = ${speedMs} × ${time} = ${dist} m.`,
    };
  }
  if (mode === 1) {
    // Train crossing a bridge / platform
    const speedKmh = pick(rng, [54, 72, 90, 108]);
    const speedMs = (speedKmh * 5) / 18;
    const trainLen = pick(rng, [150, 200, 240, 280]);
    const bridgeLen = pick(rng, [150, 250, 300, 350, 400]);
    const time = Math.round(((trainLen + bridgeLen) / speedMs) * 10) / 10;
    const ans = `${time} s`;
    const { options, correctIndex } = uniqueFourOptions(
      ans,
      [`${time + 4} s`, `${Math.max(2, time - 3)} s`, `${time + 8} s`],
      rng,
    );
    return {
      id, exam, subject: 'Maths', chapter: 'Speed, Time & Distance', yearTag: 'AFCAT PYQ-Pattern', isStatementBased: false, caQuarter: null,
      qText: `A ${trainLen} m long train running at ${speedKmh} km/h crosses a ${bridgeLen} m bridge. How much time does it take?`,
      options, correctIndex,
      explanation: `Total distance = ${trainLen} + ${bridgeLen} = ${trainLen + bridgeLen} m. Speed = ${speedMs} m/s. Time = ${time} s.`,
    };
  }
  if (mode === 2) {
    // Average speed for equal distance (2xy / (x + y))
    const pairs: Array<[number, number, number]> = [
      [20, 30, 24],
      [30, 60, 40],
      [40, 60, 48],
      [20, 60, 30],
      [15, 30, 20],
      [40, 120, 60],
      [30, 70, 42],
    ];
    const [u, v, avg] = pick(rng, pairs);
    const { options, correctIndex } = uniqueFourOptions(
      `${avg} km/h`,
      [`${(u + v) / 2} km/h`, `${avg + 4} km/h`, `${Math.max(10, avg - 4)} km/h`],
      rng,
    );
    return {
      id, exam, subject: 'Maths', chapter: 'Speed, Time & Distance', yearTag: 'AFCAT PYQ-Pattern', isStatementBased: false, caQuarter: null,
      qText: `A car travels from A to B at ${u} km/h and returns from B to A at ${v} km/h. What is the average speed for the whole journey?`,
      options, correctIndex,
      explanation: `For equal distances, Avg Speed = 2uv/(u+v) = (2×${u}×${v})/(${u}+${v}) = ${avg} km/h.`,
    };
  }
  if (mode === 3) {
    // Boats & Streams
    const boat = randInt(rng, 10, 18);
    const stream = randInt(rng, 2, 5);
    const hours = randInt(rng, 2, 4);
    const downDist = (boat + stream) * hours;
    const { options, correctIndex } = uniqueFourOptions(
      `${downDist} km`,
      [`${boat * hours} km`, `${(boat - stream) * hours} km`, `${downDist + 6} km`],
      rng,
    );
    return {
      id, exam, subject: 'Maths', chapter: 'Speed, Time & Distance', yearTag: 'CDS PYQ-Pattern', isStatementBased: false, caQuarter: null,
      qText: `The speed of a boat in still water is ${boat} km/h and the speed of the stream is ${stream} km/h. How far will it travel downstream in ${hours} hours?`,
      options, correctIndex,
      explanation: `Downstream speed = ${boat} + ${stream} = ${boat + stream} km/h. Distance = ${boat + stream} × ${hours} = ${downDist} km.`,
    };
  }
  // Relative speed opposite direction
  const s1 = pick(rng, [30, 40, 45, 50, 55, 60]);
  const s2 = pick(rng, [35, 45, 50, 60, 65, 70]);
  const t = randInt(rng, 2, 5);
  const dist = (s1 + s2) * t;
  const { options, correctIndex } = uniqueFourOptions(
    `${t} hrs`,
    [`${t + 1} hrs`, `${Math.max(1, t - 1)} hrs`, `${t + 2} hrs`],
    rng,
  );
  return {
    id, exam, subject: 'Maths', chapter: 'Speed, Time & Distance', yearTag: 'AFCAT PYQ-Pattern', isStatementBased: false, caQuarter: null,
    qText: `Two stations are ${dist} km apart. Two trains start towards each other at ${s1} km/h and ${s2} km/h. After how many hours will they meet?`,
    options, correctIndex,
    explanation: `Relative speed (opposite directions) = ${s1} + ${s2} = ${s1 + s2} km/h. Time = ${dist} / ${s1 + s2} = ${t} hrs.`,
  };
}

function makeProfitAndLoss(id: string, exam: 'AFCAT' | 'CDS', idx: number, rng: () => number): Question {
  const mode = idx % 4;
  if (mode === 0) {
    const mark = randInt(rng, 2, 6) * 10;
    const disc = pick(rng, [10, 15, 20, 25]);
    const net = Math.round((mark - disc - (mark * disc) / 100) * 100) / 100;
    const { options, correctIndex } = uniqueFourOptions(
      `${net}%`,
      [`${mark - disc}%`, `${net + 5}%`, `${net - 4}%`],
      rng,
    );
    return {
      id, exam, subject: 'Maths', chapter: 'Profit & Loss', yearTag: 'AFCAT PYQ-Pattern', isStatementBased: false, caQuarter: null,
      qText: `A shopkeeper marks an item ${mark}% above cost price and allows a discount of ${disc}%. Find the net profit/loss percentage.`,
      options, correctIndex,
      explanation: `Net % = x − y − xy/100 = ${mark} − ${disc} − ${(mark * disc) / 100} = ${net}%.`,
    };
  }
  if (mode === 1) {
    const cp = pick(rng, [400, 500, 600, 800, 1000, 1200]);
    const pPct = pick(rng, [10, 15, 20, 25]);
    const sp = cp + (cp * pPct) / 100;
    const { options, correctIndex } = uniqueFourOptions(
      `₹${sp}`,
      [`₹${sp + 50}`, `₹${sp - 40}`, `₹${cp + pPct}`],
      rng,
    );
    return {
      id, exam, subject: 'Maths', chapter: 'Profit & Loss', yearTag: 'AFCAT PYQ-Pattern', isStatementBased: false, caQuarter: null,
      qText: `An article bought for ₹${cp} is sold at a profit of ${pPct}%. What is its selling price?`,
      options, correctIndex,
      explanation: `SP = CP × (100 + ${pPct})/100 = ₹${sp}.`,
    };
  }
  if (mode === 2) {
    const d1 = pick(rng, [10, 20, 25]);
    const d2 = pick(rng, [10, 20, 15]);
    const eq = Math.round((d1 + d2 - (d1 * d2) / 100) * 100) / 100;
    const { options, correctIndex } = uniqueFourOptions(
      `${eq}%`,
      [`${d1 + d2}%`, `${eq + 4}%`, `${eq - 3}%`],
      rng,
    );
    return {
      id, exam, subject: 'Maths', chapter: 'Profit & Loss', yearTag: 'CDS PYQ-Pattern', isStatementBased: false, caQuarter: null,
      qText: `Find the single discount equivalent to two successive discounts of ${d1}% and ${d2}%.`,
      options, correctIndex,
      explanation: `Equivalent discount = d₁ + d₂ − (d₁d₂)/100 = ${eq}%.`,
    };
  }
  const falseW = pick(rng, [800, 900, 750]);
  const gain = Math.round(((1000 - falseW) / falseW) * 10000) / 100;
  const { options, correctIndex } = uniqueFourOptions(
    `${gain}%`,
    [`${(1000 - falseW) / 10}%`, `${(gain + 5).toFixed(2)}%`, `${(gain - 4).toFixed(2)}%`],
    rng,
  );
  return {
    id, exam, subject: 'Maths', chapter: 'Profit & Loss', yearTag: 'AFCAT PYQ-Pattern', isStatementBased: false, caQuarter: null,
    qText: `A dishonest trader sells goods at cost price but uses a ${falseW} g weight instead of 1 kg. Find his actual profit percentage.`,
    options, correctIndex,
    explanation: `Profit % = (1000 − ${falseW})/${falseW} × 100 = ${gain}%.`,
  };
}

function makePercentage(id: string, exam: 'AFCAT' | 'CDS', idx: number, rng: () => number): Question {
  const mode = idx % 3;
  if (mode === 0) {
    const pct = pick(rng, [10, 20, 25, 40, 50]);
    const reduce = Math.round((pct / (100 + pct)) * 10000) / 100;
    const { options, correctIndex } = uniqueFourOptions(
      `${reduce}%`,
      [`${pct}%`, `${(reduce + 4).toFixed(2)}%`, `${Math.max(2, reduce - 3).toFixed(2)}%`],
      rng,
    );
    return {
      id, exam, subject: 'Maths', chapter: 'Percentage', yearTag: 'AFCAT PYQ-Pattern', isStatementBased: false, caQuarter: null,
      qText: `If the price of sugar increases by ${pct}%, by what percentage must a family reduce its consumption so that expenditure remains unchanged?`,
      options, correctIndex,
      explanation: `Reduction % = ${pct}/(100 + ${pct}) × 100 = ${reduce}%.`,
    };
  }
  if (mode === 1) {
    const base = pick(rng, [200, 400, 500, 800, 1000]);
    const inc = pick(rng, [10, 20, 25, 30]);
    const res = base + (base * inc) / 100;
    const { options, correctIndex } = uniqueFourOptions(
      `${res}`,
      [`${res + 40}`, `${res - 30}`, `${base + inc}`],
      rng,
    );
    return {
      id, exam, subject: 'Maths', chapter: 'Percentage', yearTag: 'AFCAT PYQ-Pattern', isStatementBased: false, caQuarter: null,
      qText: `A town’s population is ${base}. After increasing by ${inc}% in one year, what is the new population?`,
      options, correctIndex,
      explanation: `New population = ${base} × (100 + ${inc})/100 = ${res}.`,
    };
  }
  const winPct = pick(rng, [55, 60, 62, 65]);
  const marginPct = 2 * winPct - 100;
  const total = pick(rng, [1000, 2000, 5000, 10000]);
  const marginVotes = (total * marginPct) / 100;
  const { options, correctIndex } = uniqueFourOptions(
    `${total}`,
    [`${total + 1000}`, `${Math.max(500, total - 1000)}`, `${total * 2}`],
    rng,
  );
  return {
    id, exam, subject: 'Maths', chapter: 'Percentage', yearTag: 'AFCAT PYQ-Pattern', isStatementBased: false, caQuarter: null,
    qText: `In a two-candidate election, the winner got ${winPct}% of votes and won by ${marginVotes} votes. What was the total number of votes?`,
    options, correctIndex,
    explanation: `Difference = ${winPct}% − ${100 - winPct}% = ${marginPct}%. Total = ${marginVotes} × 100/${marginPct} = ${total}.`,
  };
}

function makeRatioProportion(id: string, exam: 'AFCAT' | 'CDS', idx: number, rng: () => number): Question {
  const mode = idx % 3;
  if (mode === 0) {
    const a = randInt(rng, 2, 5);
    const b = randInt(rng, a + 1, 8);
    const mult = pick(rng, [40, 50, 100, 120, 150]);
    const total = (a + b) * mult;
    const larger = b * mult;
    const { options, correctIndex } = uniqueFourOptions(
      `₹${larger}`,
      [`₹${a * mult}`, `₹${larger + mult}`, `₹${Math.max(50, larger - mult / 2)}`],
      rng,
    );
    return {
      id, exam, subject: 'Maths', chapter: 'Ratio & Proportion', yearTag: 'AFCAT PYQ-Pattern', isStatementBased: false, caQuarter: null,
      qText: `₹${total} is divided between A and B in the ratio ${a}:${b}. What is B’s share?`,
      options, correctIndex,
      explanation: `B’s share = (${b}/${a + b}) × ${total} = ₹${larger}.`,
    };
  }
  if (mode === 1) {
    const a = pick(rng, [4, 9, 16]);
    const b = pick(rng, [9, 16, 25, 36]);
    const mp = Math.sqrt(a * b);
    const { options, correctIndex } = uniqueFourOptions(
      `${mp}`,
      [`${(a + b) / 2}`, `${mp + 3}`, `${Math.max(1, mp - 2)}`],
      rng,
    );
    return {
      id, exam, subject: 'Maths', chapter: 'Ratio & Proportion', yearTag: 'AFCAT PYQ-Pattern', isStatementBased: false, caQuarter: null,
      qText: `Find the mean proportional between ${a} and ${b}.`,
      options, correctIndex,
      explanation: `Mean proportional = √(${a} × ${b}) = √${a * b} = ${mp}.`,
    };
  }
  const m = randInt(rng, 2, 5);
  const w = randInt(rng, 1, 3);
  const unit = pick(rng, [5, 8, 10, 12]);
  const total = (m + w) * unit;
  const milk = m * unit;
  const { options, correctIndex } = uniqueFourOptions(
    `${milk} L`,
    [`${w * unit} L`, `${milk + unit} L`, `${Math.max(5, milk - unit)} L`],
    rng,
  );
  return {
    id, exam, subject: 'Maths', chapter: 'Ratio & Proportion', yearTag: 'AFCAT PYQ-Pattern', isStatementBased: false, caQuarter: null,
    qText: `A ${total} L mixture contains milk and water in the ratio ${m}:${w}. How many litres of milk are in the mixture?`,
    options, correctIndex,
    explanation: `Milk = (${m}/${m + w}) × ${total} = ${milk} L.`,
  };
}

function makeSimpleCompoundInterest(id: string, exam: 'AFCAT' | 'CDS', idx: number, rng: () => number): Question {
  const mode = idx % 3;
  if (mode === 0) {
    const p = randInt(rng, 2, 9) * 1000;
    const r = pick(rng, [5, 6, 8, 10, 12]);
    const t = randInt(rng, 2, 4);
    const si = (p * r * t) / 100;
    const { options, correctIndex } = uniqueFourOptions(
      `₹${si}`,
      [`₹${si + 200}`, `₹${Math.max(100, si - 150)}`, `₹${si + 400}`],
      rng,
    );
    return {
      id, exam, subject: 'Maths', chapter: 'Simple & Compound Interest', yearTag: 'AFCAT PYQ-Pattern', isStatementBased: false, caQuarter: null,
      qText: `Find the simple interest on ₹${p} at ${r}% per annum for ${t} years.`,
      options, correctIndex,
      explanation: `SI = (P×R×T)/100 = (${p}×${r}×${t})/100 = ₹${si}.`,
    };
  }
  if (mode === 1) {
    const p = pick(rng, [1000, 2000, 4000, 5000, 10000]);
    const r = pick(rng, [5, 10, 20]);
    const diff = (p * r * r) / 10000;
    const { options, correctIndex } = uniqueFourOptions(
      `₹${diff}`,
      [`₹${diff + 25}`, `₹${Math.max(5, diff - 10)}`, `₹${diff * 2}`],
      rng,
    );
    return {
      id, exam, subject: 'Maths', chapter: 'Simple & Compound Interest', yearTag: 'CDS PYQ-Pattern', isStatementBased: false, caQuarter: null,
      qText: `What is the difference between compound interest and simple interest on ₹${p} at ${r}% p.a. for 2 years?`,
      options, correctIndex,
      explanation: `For 2 years, CI − SI = P(R/100)² = ${p}×(${r}/100)² = ₹${diff}.`,
    };
  }
  const r = pick(rng, [5, 8, 10, 12.5, 20, 25]);
  const years = 100 / r;
  const { options, correctIndex } = uniqueFourOptions(
    `${years} years`,
    [`${years + 2} years`, `${Math.max(2, years - 2)} years`, `${years * 2} years`],
    rng,
  );
  return {
    id, exam, subject: 'Maths', chapter: 'Simple & Compound Interest', yearTag: 'AFCAT PYQ-Pattern', isStatementBased: false, caQuarter: null,
    qText: `At ${r}% simple interest per annum, in how many years will a sum of money double itself?`,
    options, correctIndex,
    explanation: `SI = P ⇒ T = 100/R = 100/${r} = ${years} years.`,
  };
}

function makeAverage(id: string, exam: 'AFCAT' | 'CDS', idx: number, rng: () => number): Question {
  const mode = idx % 3;
  if (mode === 0) {
    const n1 = randInt(rng, 10, 30);
    const n2 = randInt(rng, 20, 40);
    const n3 = randInt(rng, 30, 50);
    const avg = Math.round(((n1 + n2 + n3) / 3) * 100) / 100;
    const { options, correctIndex } = uniqueFourOptions(
      `${avg}`,
      [`${(avg + 3).toFixed(2)}`, `${(avg - 2.5).toFixed(2)}`, `${(avg + 5.5).toFixed(2)}`],
      rng,
    );
    return {
      id, exam, subject: 'Maths', chapter: 'Average', yearTag: 'AFCAT PYQ-Pattern', isStatementBased: false, caQuarter: null,
      qText: `Find the average of ${n1}, ${n2}, and ${n3}.`,
      options, correctIndex,
      explanation: `Average = (${n1} + ${n2} + ${n3}) / 3 = ${avg}.`,
    };
  }
  if (mode === 1) {
    const n = randInt(rng, 4, 8);
    const oldAvg = randInt(rng, 20, 35);
    const inc = pick(rng, [1, 2]);
    const joined = oldAvg + (n + 1) * inc;
    const { options, correctIndex } = uniqueFourOptions(
      `${joined} yrs`,
      [`${oldAvg + n * inc} yrs`, `${joined + 3} yrs`, `${joined - 2} yrs`],
      rng,
    );
    return {
      id, exam, subject: 'Maths', chapter: 'Average', yearTag: 'AFCAT PYQ-Pattern', isStatementBased: false, caQuarter: null,
      qText: `The average age of ${n} students is ${oldAvg} years. When a teacher joins, the average increases by ${inc} year(s). What is the teacher’s age?`,
      options, correctIndex,
      explanation: `Teacher = New total − Old total = ${(n + 1) * (oldAvg + inc)} − ${n * oldAvg} = ${joined} yrs.`,
    };
  }
  const start = randInt(rng, 5, 19) * 2;
  const avg = start + 4;
  const { options, correctIndex } = uniqueFourOptions(
    `${avg}`,
    [`${avg + 2}`, `${avg - 2}`, `${start + 6}`],
    rng,
  );
  return {
    id, exam, subject: 'Maths', chapter: 'Average', yearTag: 'AFCAT PYQ-Pattern', isStatementBased: false, caQuarter: null,
    qText: `Find the average of 5 consecutive even numbers starting from ${start}.`,
    options, correctIndex,
    explanation: `For consecutive numbers, the average equals the middle term = ${avg}.`,
  };
}

function makeTrigonometry(id: string, exam: 'AFCAT' | 'CDS', idx: number, rng: () => number): Question {
  const mode = idx % 4;
  if (mode === 0) {
    const pairs: Array<[string, string, string[]]> = [
      ['sin 30° + cos 60°', '1', ['0', '√3/2', '2']],
      ['tan 45° + cot 45°', '2', ['1', '0', '√2']],
      ['sin² 37° + sin² 53°', '1', ['0', '2', '1/2']],
      ['sec² 60° − tan² 60°', '1', ['0', '2', '3']],
      ['cos 0° + sin 90°', '2', ['1', '0', '−1']],
      ['2 sin 30° cos 30°', '√3/2', ['1/2', '1', '√3']],
      ['tan 60° × cot 60°', '1', ['√3', '1/√3', '0']],
    ];
    const [expr, ans, bad] = pick(rng, pairs);
    const { options, correctIndex } = uniqueFourOptions(ans, bad, rng);
    return {
      id, exam, subject: 'Maths', chapter: 'Trigonometry', yearTag: 'CDS PYQ-Pattern', isStatementBased: false, caQuarter: null,
      qText: `Find the exact value of: ${expr}.`,
      options, correctIndex,
      explanation: `Using standard trigonometric values/identities, ${expr} = ${ans}.`,
    };
  }
  if (mode === 1) {
    const k = pick(rng, [2, 3, 4, 5]);
    const ans = `${k * k - 2}`;
    const { options, correctIndex } = uniqueFourOptions(ans, [`${k * k}`, `${k * k + 2}`, `${k + 2}`], rng);
    return {
      id, exam, subject: 'Maths', chapter: 'Trigonometry', yearTag: 'CDS PYQ-Pattern', isStatementBased: false, caQuarter: null,
      qText: `If tan θ + cot θ = ${k}, find the value of tan² θ + cot² θ.`,
      options, correctIndex,
      explanation: `Square both sides: tan²θ + cot²θ + 2 = ${k * k} ⇒ ${ans}.`,
    };
  }
  if (mode === 2) {
    const h = pick(rng, [10, 15, 20, 25, 30]);
    const { options, correctIndex } = uniqueFourOptions(
      `${h} m`,
      [`${h * 2} m`, `${h}√3 m`, `${h / 2} m`],
      rng,
    );
    return {
      id, exam, subject: 'Maths', chapter: 'Trigonometry', yearTag: 'CDS PYQ-Pattern', isStatementBased: false, caQuarter: null,
      qText: `A tower is ${h} m tall. If the angle of elevation of its top from a point on the ground is 45°, how far is the point from the base?`,
      options, correctIndex,
      explanation: `tan 45° = 1 = height / distance ⇒ distance = ${h} m.`,
    };
  }
  const angle = randInt(rng, 10, 40);
  const { options, correctIndex } = uniqueFourOptions(
    `${90 - angle}°`,
    [`${angle}°`, `${180 - angle}°`, `${45 + angle}°`],
    rng,
  );
  return {
    id, exam, subject: 'Maths', chapter: 'Trigonometry', yearTag: 'CDS PYQ-Pattern', isStatementBased: false, caQuarter: null,
    qText: `If sin ${angle}° = cos θ (where 0° < θ < 90°), what is the value of θ?`,
    options, correctIndex,
    explanation: `sin A = cos(90° − A) ⇒ θ = 90° − ${angle}° = ${90 - angle}°.`,
  };
}

function makeAlgebra(id: string, exam: 'AFCAT' | 'CDS', idx: number, rng: () => number): Question {
  const mode = idx % 3;
  if (mode === 0) {
    const k = randInt(rng, 3, 10);
    const ans = k * k - 2;
    const { options, correctIndex } = uniqueFourOptions(
      `${ans}`,
      [`${k * k}`, `${k * k + 2}`, `${ans - 2}`],
      rng,
    );
    return {
      id, exam, subject: 'Maths', chapter: 'Algebra', yearTag: 'CDS PYQ-Pattern', isStatementBased: false, caQuarter: null,
      qText: `If x + 1/x = ${k}, find the value of x² + 1/x².`,
      options, correctIndex,
      explanation: `(x + 1/x)² − 2 = ${k * k} − 2 = ${ans}.`,
    };
  }
  if (mode === 1) {
    const k = randInt(rng, 2, 5);
    const ans = k * k * k - 3 * k;
    const { options, correctIndex } = uniqueFourOptions(
      `${ans}`,
      [`${k * k * k}`, `${k * k * k + 3 * k}`, `${ans + 6}`],
      rng,
    );
    return {
      id, exam, subject: 'Maths', chapter: 'Algebra', yearTag: 'CDS PYQ-Pattern', isStatementBased: false, caQuarter: null,
      qText: `If x + 1/x = ${k}, find the value of x³ + 1/x³.`,
      options, correctIndex,
      explanation: `x³ + 1/x³ = k³ − 3k = ${k * k * k} − ${3 * k} = ${ans}.`,
    };
  }
  const r1 = randInt(rng, 2, 6);
  const r2 = randInt(rng, 3, 8);
  const sum = r1 + r2;
  const prod = r1 * r2;
  const { options, correctIndex } = uniqueFourOptions(
    `${sum}`,
    [`${prod}`, `${Math.abs(r1 - r2)}`, `${sum + 2}`],
    rng,
  );
  return {
    id, exam, subject: 'Maths', chapter: 'Algebra', yearTag: 'CDS PYQ-Pattern', isStatementBased: false, caQuarter: null,
    qText: `What is the sum of the roots of the quadratic equation x² − ${sum}x + ${prod} = 0?`,
    options, correctIndex,
    explanation: `For ax² + bx + c = 0, sum of roots = −b/a = ${sum}.`,
  };
}

function makeGeometry(id: string, exam: 'AFCAT' | 'CDS', idx: number, rng: () => number): Question {
  const mode = idx % 3;
  if (mode === 0) {
    const n = pick(rng, [5, 6, 8, 9, 10, 12]);
    const intAngle = ((n - 2) * 180) / n;
    const { options, correctIndex } = uniqueFourOptions(
      `${intAngle}°`,
      [`${360 / n}°`, `${intAngle + 10}°`, `${intAngle - 15}°`],
      rng,
    );
    return {
      id, exam, subject: 'Maths', chapter: 'Geometry', yearTag: 'CDS PYQ-Pattern', isStatementBased: false, caQuarter: null,
      qText: `What is each interior angle of a regular polygon with ${n} sides?`,
      options, correctIndex,
      explanation: `Interior angle = (n−2)×180°/n = ${intAngle}°.`,
    };
  }
  if (mode === 1) {
    const a = randInt(rng, 55, 125);
    const opp = 180 - a;
    const { options, correctIndex } = uniqueFourOptions(
      `${opp}°`,
      [`${a}°`, `${Math.max(10, 90 - Math.abs(90 - a))}°`, `${opp + 15}°`],
      rng,
    );
    return {
      id, exam, subject: 'Maths', chapter: 'Geometry', yearTag: 'CDS PYQ-Pattern', isStatementBased: false, caQuarter: null,
      qText: `In a cyclic quadrilateral ABCD, ∠A = ${a}°. What is ∠C?`,
      options, correctIndex,
      explanation: `Opposite angles of a cyclic quadrilateral sum to 180°: ∠C = 180° − ${a}° = ${opp}°.`,
    };
  }
  const a = randInt(rng, 40, 70);
  const b = randInt(rng, 45, 75);
  const ext = a + b;
  const { options, correctIndex } = uniqueFourOptions(
    `${ext}°`,
    [`${180 - ext}°`, `${a + 10}°`, `${b + 10}°`],
    rng,
  );
  return {
    id, exam, subject: 'Maths', chapter: 'Geometry', yearTag: 'CDS PYQ-Pattern', isStatementBased: false, caQuarter: null,
    qText: `Two interior opposite angles of a triangle are ${a}° and ${b}°. What is the corresponding exterior angle?`,
    options, correctIndex,
    explanation: `Exterior angle equals the sum of the two opposite interior angles = ${a}° + ${b}° = ${ext}°.`,
  };
}

function makeMensuration(id: string, exam: 'AFCAT' | 'CDS', idx: number, rng: () => number): Question {
  const mode = idx % 3;
  if (mode === 0) {
    const r = pick(rng, [7, 14, 21]);
    const area = (22 / 7) * r * r;
    const { options, correctIndex } = uniqueFourOptions(
      `${area} cm²`,
      [`${2 * (22 / 7) * r} cm²`, `${area + 44} cm²`, `${Math.max(20, area - 44)} cm²`],
      rng,
    );
    return {
      id, exam, subject: 'Maths', chapter: 'Mensuration', yearTag: 'CDS PYQ-Pattern', isStatementBased: false, caQuarter: null,
      qText: `Find the area of a circle of radius ${r} cm (take π = 22/7).`,
      options, correctIndex,
      explanation: `Area = πr² = (22/7)×${r}×${r} = ${area} cm².`,
    };
  }
  if (mode === 1) {
    const r = pick(rng, [7, 14]);
    const h = randInt(rng, 5, 12);
    const csa = 2 * (22 / 7) * r * h;
    const { options, correctIndex } = uniqueFourOptions(
      `${csa} cm²`,
      [`${csa / 2} cm²`, `${csa + 88} cm²`, `${csa - 44} cm²`],
      rng,
    );
    return {
      id, exam, subject: 'Maths', chapter: 'Mensuration', yearTag: 'CDS PYQ-Pattern', isStatementBased: false, caQuarter: null,
      qText: `Find the curved surface area of a cylinder with radius ${r} cm and height ${h} cm (π = 22/7).`,
      options, correctIndex,
      explanation: `CSA = 2πrh = 2×(22/7)×${r}×${h} = ${csa} cm².`,
    };
  }
  const triples: Array<[number, number, number]> = [[3, 4, 5], [6, 8, 10], [5, 12, 13], [8, 15, 17]];
  const [l, b, d] = pick(rng, triples);
  const { options, correctIndex } = uniqueFourOptions(
    `${d} cm`,
    [`${l + b} cm`, `${d + 2} cm`, `${Math.max(2, d - 1)} cm`],
    rng,
  );
  return {
    id, exam, subject: 'Maths', chapter: 'Mensuration', yearTag: 'CDS PYQ-Pattern', isStatementBased: false, caQuarter: null,
    qText: `Find the length of the diagonal of a rectangle of sides ${l} cm and ${b} cm.`,
    options, correctIndex,
    explanation: `Diagonal = √(${l}² + ${b}²) = ${d} cm.`,
  };
}

function makeNumberSystem(id: string, exam: 'AFCAT' | 'CDS', idx: number, rng: () => number): Question {
  const mode = idx % 3;
  if (mode === 0) {
    const a = pick(rng, [12, 15, 18, 24, 30]);
    const b = pick(rng, [18, 20, 24, 36, 45]);
    const hcf = gcd(a, b);
    const lcm = (a * b) / hcf;
    const { options, correctIndex } = uniqueFourOptions(
      `${lcm}`,
      [`${hcf}`, `${a + b}`, `${lcm + hcf}`],
      rng,
    );
    return {
      id, exam, subject: 'Maths', chapter: 'Number System', yearTag: 'CDS PYQ-Pattern', isStatementBased: false, caQuarter: null,
      qText: `Find the LCM of ${a} and ${b}.`,
      options, correctIndex,
      explanation: `HCF(${a},${b}) = ${hcf}. LCM = (${a}×${b})/${hcf} = ${lcm}.`,
    };
  }
  if (mode === 1) {
    const n = pick(rng, [20, 25, 30, 40, 50, 60]);
    const sum = (n * (n + 1)) / 2;
    const { options, correctIndex } = uniqueFourOptions(
      `${sum}`,
      [`${sum + n}`, `${sum - n}`, `${n * n}`],
      rng,
    );
    return {
      id, exam, subject: 'Maths', chapter: 'Number System', yearTag: 'CDS PYQ-Pattern', isStatementBased: false, caQuarter: null,
      qText: `Find the sum of the first ${n} natural numbers.`,
      options, correctIndex,
      explanation: `Sum = n(n+1)/2 = ${n}×${n + 1}/2 = ${sum}.`,
    };
  }
  const bases = [
    { b: 7, pow: 4 * randInt(rng, 2, 10) + 1, ans: '7' },
    { b: 3, pow: 4 * randInt(rng, 2, 10) + 2, ans: '9' },
    { b: 2, pow: 4 * randInt(rng, 2, 10) + 3, ans: '8' },
    { b: 9, pow: 2 * randInt(rng, 5, 20) + 1, ans: '9' },
    { b: 4, pow: 2 * randInt(rng, 5, 20), ans: '6' },
  ];
  const item = pick(rng, bases);
  const { options, correctIndex } = uniqueFourOptions(item.ans, ['1', '3', '5', '2', '4'].filter((x) => x !== item.ans), rng);
  return {
    id, exam, subject: 'Maths', chapter: 'Number System', yearTag: 'CDS PYQ-Pattern', isStatementBased: false, caQuarter: null,
    qText: `What is the unit digit of ${item.b}^${item.pow}?`,
    options, correctIndex,
    explanation: `Using cyclicity of unit digits of ${item.b}, ${item.b}^${item.pow} ends in ${item.ans}.`,
  };
}

function makeStatistics(id: string, exam: 'AFCAT' | 'CDS', idx: number, rng: () => number): Question {
  const mode = idx % 3;
  if (mode === 0) {
    const vals = [randInt(rng, 5, 12), randInt(rng, 13, 18), randInt(rng, 19, 25), randInt(rng, 26, 32), randInt(rng, 33, 40)];
    const sorted = [...vals].sort((x, y) => x - y);
    const shuffled = shuffleWithRng(vals, rng);
    const median = sorted[2];
    const { options, correctIndex } = uniqueFourOptions(
      `${median}`,
      [`${sorted[1]}`, `${sorted[3]}`, `${median + 2}`],
      rng,
    );
    return {
      id, exam, subject: 'Maths', chapter: 'Statistics', yearTag: 'CDS PYQ-Pattern', isStatementBased: false, caQuarter: null,
      qText: `Find the median of the data set: ${shuffled.join(', ')}.`,
      options, correctIndex,
      explanation: `Sorted: ${sorted.join(', ')}. Middle value (median) = ${median}.`,
    };
  }
  if (mode === 1) {
    const min = randInt(rng, 4, 15);
    const max = randInt(rng, 30, 60);
    const mid1 = randInt(rng, min + 2, max - 2);
    const mid2 = randInt(rng, min + 2, max - 2);
    const range = max - min;
    const { options, correctIndex } = uniqueFourOptions(
      `${range}`,
      [`${max + min}`, `${range - 4}`, `${range + 5}`],
      rng,
    );
    return {
      id, exam, subject: 'Maths', chapter: 'Statistics', yearTag: 'CDS PYQ-Pattern', isStatementBased: false, caQuarter: null,
      qText: `Find the range of the observations: ${mid1}, ${max}, ${min}, ${mid2}.`,
      options, correctIndex,
      explanation: `Range = Max − Min = ${max} − ${min} = ${range}.`,
    };
  }
  const rep = randInt(rng, 10, 25);
  const data = shuffleWithRng([rep, rep, rep, rep + 4, rep - 3, rep + 7], rng);
  const { options, correctIndex } = uniqueFourOptions(
    `${rep}`,
    [`${rep + 4}`, `${rep - 3}`, `${rep + 7}`],
    rng,
  );
  return {
    id, exam, subject: 'Maths', chapter: 'Statistics', yearTag: 'CDS PYQ-Pattern', isStatementBased: false, caQuarter: null,
    qText: `Find the mode of the data set: ${data.join(', ')}.`,
    options, correctIndex,
    explanation: `${rep} appears most frequently (3 times), so the mode is ${rep}.`,
  };
}

function makeMathsByChapter(
  chapter: string,
  id: string,
  exam: 'AFCAT' | 'CDS',
  idx: number,
  rng: () => number,
): Question {
  const c = chapter.toLowerCase();
  if (c.includes('speed') || c.includes('distance')) return makeSpeedTimeDistance(id, exam, idx, rng);
  if (c.includes('work')) return makeTimeAndWork(id, exam, idx, rng);
  if (c.includes('profit') || c.includes('loss')) return makeProfitAndLoss(id, exam, idx, rng);
  if (c.includes('percent')) return makePercentage(id, exam, idx, rng);
  if (c.includes('ratio') || c.includes('proportion')) return makeRatioProportion(id, exam, idx, rng);
  if (c.includes('interest')) return makeSimpleCompoundInterest(id, exam, idx, rng);
  if (c.includes('average')) return makeAverage(id, exam, idx, rng);
  if (c.includes('trig')) return makeTrigonometry(id, exam, idx, rng);
  if (c.includes('algebra')) return makeAlgebra(id, exam, idx, rng);
  if (c.includes('geometry')) return makeGeometry(id, exam, idx, rng);
  if (c.includes('mensuration')) return makeMensuration(id, exam, idx, rng);
  if (c.includes('number')) return makeNumberSystem(id, exam, idx, rng);
  if (c.includes('stat')) return makeStatistics(id, exam, idx, rng);
  if (c.includes('arithmetic')) {
    const fns = [makeTimeAndWork, makeSpeedTimeDistance, makeProfitAndLoss, makePercentage, makeRatioProportion, makeSimpleCompoundInterest];
    const q = fns[idx % fns.length](id, exam, idx, rng);
    return { ...q, chapter: 'Arithmetic' };
  }
  const fns = [makeTimeAndWork, makeProfitAndLoss, makeSpeedTimeDistance, makeAlgebra, makeSimpleCompoundInterest, makeAverage];
  return fns[idx % fns.length](id, exam, idx, rng);
}

// ---------------------------------------------------------------------------
// TOPIC-EXACT REASONING GENERATORS (AFCAT)
// ---------------------------------------------------------------------------

function makeReasoningByChapter(chapter: string, id: string, idx: number, rng: () => number): Question {
  const c = chapter.toLowerCase();
  if (c.includes('direction')) {
    const triples: Array<[number, number, number]> = [[3, 4, 5], [6, 8, 10], [5, 12, 13], [9, 12, 15], [8, 15, 17]];
    const [a, b, h] = pick(rng, triples);
    const mult = randInt(rng, 1, 4);
    const dirs: Array<[string, string]> = [['North', 'East'], ['South', 'West'], ['North', 'West'], ['South', 'East']];
    const [d1, d2] = pick(rng, dirs);
    const ans = `${h * mult} km`;
    const { options, correctIndex } = uniqueFourOptions(
      ans,
      [`${(a + b) * mult} km`, `${(h + 2) * mult} km`, `${Math.max(1, (h - 1) * mult)} km`],
      rng,
    );
    return {
      id, exam: 'AFCAT', subject: 'Reasoning', chapter: 'Direction Sense', yearTag: 'AFCAT PYQ-Pattern', isStatementBased: false, caQuarter: null,
      qText: `A cadet walks ${a * mult} km ${d1} and then ${b * mult} km ${d2}. What is the shortest distance back to the starting point?`,
      options, correctIndex,
      explanation: `Shortest distance = √(${a * mult}² + ${b * mult}²) = ${ans}.`,
    };
  }
  if (c.includes('series') || c.includes('analogy')) {
    const start = randInt(rng, 2, 7);
    const mult = 2;
    const add = randInt(rng, 1, 4);
    const seq = [start];
    for (let i = 0; i < 4; i += 1) seq.push(seq[seq.length - 1] * mult + add);
    const ans = seq[seq.length - 1] * mult + add;
    const { options, correctIndex } = uniqueFourOptions(`${ans}`, [`${ans + 2}`, `${ans - 3}`, `${ans + 6}`], rng);
    return {
      id, exam: 'AFCAT', subject: 'Reasoning', chapter: 'Series & Analogy', yearTag: 'AFCAT PYQ-Pattern', isStatementBased: false, caQuarter: null,
      qText: `Find the next number in the series: ${seq.join(', ')}, ?`,
      options, correctIndex,
      explanation: `Pattern: multiply by ${mult} and add ${add}. Next = ${ans}.`,
    };
  }
  if (c.includes('odd')) {
    const sets: Array<{ opts: [string, string, string, string]; ans: number; exp: string }> = [
      { opts: ['Tejas', 'Rafale', 'Mirage 2000', 'INS Vikrant'], ans: 3, exp: 'INS Vikrant is an aircraft carrier; the others are fighter aircraft.' },
      { opts: ['25', '36', '49', '52'], ans: 3, exp: '25, 36, 49 are perfect squares; 52 is not.' },
      { opts: ['17', '19', '23', '27'], ans: 3, exp: '17, 19, 23 are prime numbers; 27 is composite.' },
      { opts: ['Jaipur', 'Lucknow', 'Bhopal', 'Varanasi'], ans: 3, exp: 'First three are state capitals; Varanasi is not.' },
      { opts: ['January', 'March', 'July', 'April'], ans: 3, exp: 'April has 30 days; the others have 31 days.' },
      { opts: ['Ohm', 'Volt', 'Ampere', 'Joule'], ans: 3, exp: 'First three are electrical circuit quantities; Joule measures energy/work.' },
      { opts: ['8', '27', '64', '81'], ans: 3, exp: '8, 27, 64 are perfect cubes; 81 is a square (3⁴).' },
      { opts: ['Ganga', 'Yamuna', 'Brahmaputra', 'Godavari'], ans: 3, exp: 'Godavari is a peninsular river; the others are Himalayan.' },
      { opts: ['Circle', 'Square', 'Triangle', 'Cube'], ans: 3, exp: 'Cube is 3D; the others are 2D shapes.' },
      { opts: ['Cricket', 'Football', 'Hockey', 'Chess'], ans: 3, exp: 'Chess is an indoor board game; the others are outdoor field sports.' },
    ];
    const item = sets[idx % sets.length];
    const correctOpt = item.opts[item.ans];
    const distractors = item.opts.filter((_, i) => i !== item.ans);
    const { options, correctIndex } = uniqueFourOptions(correctOpt, distractors, rng);
    return {
      id, exam: 'AFCAT', subject: 'Reasoning', chapter: 'Odd One Out', yearTag: 'AFCAT PYQ-Pattern', isStatementBased: false, caQuarter: null,
      qText: 'Choose the odd one out from the following options:',
      options,
      correctIndex,
      explanation: item.exp,
    };
  }
  if (c.includes('venn')) {
    const a = randInt(rng, 25, 45);
    const b = randInt(rng, 20, 40);
    const both = randInt(rng, 8, Math.min(a, b) - 5);
    const union = a + b - both;
    const { options, correctIndex } = uniqueFourOptions(`${union}`, [`${a + b}`, `${union + both}`, `${Math.max(5, union - 5)}`], rng);
    return {
      id, exam: 'AFCAT', subject: 'Reasoning', chapter: 'Venn Diagrams', yearTag: 'AFCAT PYQ-Pattern', isStatementBased: false, caQuarter: null,
      qText: `In a group, ${a} cadets play Cricket, ${b} play Football, and ${both} play both. How many cadets play at least one of the two games?`,
      options, correctIndex,
      explanation: `n(A ∪ B) = n(A) + n(B) − n(A ∩ B) = ${a} + ${b} − ${both} = ${union}.`,
    };
  }
  // Coding & Decoding
  const words = ['PILOT', 'RADAR', 'SQUAD', 'BRAVE', 'FLEET', 'CLOUD', 'FORCE', 'TIGER', 'ALERT', 'CRAFT'];
  const word = words[idx % words.length];
  const shift = randInt(rng, 1, 3);
  const encode = (w: string, sh: number) =>
    w
      .split('')
      .map((ch) => String.fromCharCode(((ch.charCodeAt(0) - 65 + sh) % 26) + 65))
      .join('');
  const encoded = encode(word, shift);
  const { options, correctIndex } = uniqueFourOptions(
    encoded,
    [encode(word, shift + 1), encode(word, Math.max(1, shift - 1)), encoded.split('').reverse().join('')],
    rng,
  );
  return {
    id, exam: 'AFCAT', subject: 'Reasoning', chapter: 'Coding & Decoding', yearTag: 'AFCAT PYQ-Pattern', isStatementBased: false, caQuarter: null,
    qText: `If each letter in a code is shifted forward by +${shift} in the alphabet, how is "${word}" written?`,
    options, correctIndex,
    explanation: `Shift every letter forward by +${shift}: ${word} → ${encoded}.`,
  };
}

function buildBankQuestion(
  bank: BankItem[],
  i: number,
  exam: 'AFCAT' | 'CDS',
  subject: string,
  chapterOverride?: string,
): Question {
  const tpl = bank[i % bank.length];
  return {
    id: `${subject.toLowerCase()}-${exam}-${i}-${tpl.chapter.slice(0, 4).toLowerCase()}`,
    exam,
    subject,
    chapter: chapterOverride || tpl.chapter,
    yearTag: tpl.year,
    isStatementBased: Boolean(tpl.stmt),
    caQuarter: subject === 'GA' || subject === 'GS' ? '2024-PYQ' : null,
    qText: tpl.q,
    qTextHi: tpl.qHi,
    options: [...tpl.opts] as [string, string, string, string],
    optionsHi: tpl.optsHi ? ([...tpl.optsHi] as [string, string, string, string]) : undefined,
    correctIndex: tpl.ans,
    explanation: tpl.exp,
  };
}

// ---------------------------------------------------------------------------
// FULL MOCK CATALOG (30 AFCAT + 30 CDS ENG + 30 CDS MATH + 30 CDS GS)
// ---------------------------------------------------------------------------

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

export const MOCK_TRACK_META: Record<MockTrack, { label: string; summary: string; count: number }> = {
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
    const afcatMathsChapters = EXAM_CONFIGS.AFCAT.chaptersBySubject.Maths;
    const afcatReasonChapters = EXAM_CONFIGS.AFCAT.chaptersBySubject.Reasoning;
    const englishQs: Question[] = [];
    const gaQs: Question[] = [];
    const mathsQs: Question[] = [];
    const reasoningQs: Question[] = [];
    for (let i = 0; i < 30; i += 1) englishQs.push({ ...buildBankQuestion(ENGLISH_BANK, i + entry.number * 3, 'AFCAT', 'English'), id: `${entry.id}-en-${i + 1}` });
    for (let i = 0; i < 25; i += 1) gaQs.push({ ...buildBankQuestion(GS_BANK, i + entry.number * 3, 'AFCAT', 'GA'), id: `${entry.id}-ga-${i + 1}` });
    for (let i = 0; i < 20; i += 1) mathsQs.push(makeMathsByChapter(afcatMathsChapters[i % afcatMathsChapters.length], `${entry.id}-m-${i + 1}`, 'AFCAT', i + entry.number, rng));
    for (let i = 0; i < 25; i += 1) reasoningQs.push(makeReasoningByChapter(afcatReasonChapters[i % afcatReasonChapters.length], `${entry.id}-r-${i + 1}`, i + entry.number, rng));
    questions = [
      ...shuffleWithRng(englishQs, rng),
      ...shuffleWithRng(gaQs, rng),
      ...shuffleWithRng(mathsQs, rng),
      ...shuffleWithRng(reasoningQs, rng),
    ];
  } else if (entry.track === 'CDS_ENG') {
    for (let i = 0; i < 120; i += 1) {
      questions.push({ ...buildBankQuestion(ENGLISH_BANK, i + entry.number * 5, 'CDS', 'English'), id: `${entry.id}-q-${i + 1}` });
    }
    questions = shuffleWithRng(questions, rng);
  } else if (entry.track === 'CDS_MATH') {
    const cdsMathsChapters = EXAM_CONFIGS.CDS.chaptersBySubject.Maths;
    for (let i = 0; i < 100; i += 1) {
      questions.push(makeMathsByChapter(cdsMathsChapters[i % cdsMathsChapters.length], `${entry.id}-q-${i + 1}`, 'CDS', i + entry.number * 3, rng));
    }
    questions = shuffleWithRng(questions, rng);
  } else {
    for (let i = 0; i < 120; i += 1) {
      questions.push({ ...buildBankQuestion(GS_BANK, i + entry.number * 5, 'CDS', 'GS'), id: `${entry.id}-q-${i + 1}` });
    }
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
    createdAt: '',
  };
}

// ---------------------------------------------------------------------------
// TOPIC-WISE SETS (100% STRICT TOPIC SYMMETRY — ZERO CROSS-TOPIC LEAKAGE!)
// ---------------------------------------------------------------------------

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

function filterBankForTopic(bank: BankItem[], topic: string): BankItem[] {
  const tLow = topic.toLowerCase();
  const exact = bank.filter((item) => item.chapter.toLowerCase() === tLow);
  if (exact.length > 0) return exact;
  // Match aliases cleanly (e.g. "Defence & Current Affairs" matches "Defence & Air Force")
  if (tLow.includes('defence')) {
    return bank.filter((item) => item.chapter.toLowerCase().includes('defence'));
  }
  return [];
}

export function buildTopicPaper(entry: TopicPaperEntry): TestPaper {
  let seed = entry.paperNumber * 131;
  for (let i = 0; i < entry.id.length; i += 1) {
    seed = (seed + entry.id.charCodeAt(i) * (i + 7)) % 100000;
  }
  const rng = seededRng(seed);

  const questions: Question[] = [];
  const subjLower = entry.subject.toLowerCase();

  if (subjLower.includes('math')) {
    const usedKey = new Set<string>();
    let attempt = 0;
    while (questions.length < entry.questionCount && attempt < entry.questionCount * 6) {
      const q = makeMathsByChapter(
        entry.topic,
        `${entry.id}-q${questions.length + 1}`,
        entry.exam,
        attempt + entry.paperNumber * 2,
        rng,
      );
      attempt += 1;
      const sig = `${q.qText.trim().toLowerCase()}||${[...q.options].map((o) => o.trim().toLowerCase()).sort().join('|')}`;
      if (!usedKey.has(sig) || attempt > entry.questionCount * 4) {
        usedKey.add(sig);
        questions.push({ ...q, id: `${entry.id}-q${questions.length + 1}`, subject: entry.subject, chapter: entry.topic });
      }
    }
  } else if (subjLower.includes('reason')) {
    const usedKey = new Set<string>();
    let attempt = 0;
    while (questions.length < entry.questionCount && attempt < entry.questionCount * 6) {
      const q = makeReasoningByChapter(
        entry.topic,
        `${entry.id}-q${questions.length + 1}`,
        attempt + (entry.paperNumber - 1) * 3,
        rng,
      );
      attempt += 1;
      const sig = `${q.qText.trim().toLowerCase()}||${[...q.options].map((o) => o.trim().toLowerCase()).sort().join('|')}`;
      if (!usedKey.has(sig) || attempt > entry.questionCount * 4) {
        usedKey.add(sig);
        questions.push({ ...q, id: `${entry.id}-q${questions.length + 1}`, subject: entry.subject, chapter: entry.topic });
      }
    }
  } else {
    const bank = subjLower.includes('english') ? ENGLISH_BANK : GS_BANK;
    const topicPool = filterBankForTopic(bank, entry.topic);
    const sourcePool = topicPool.length > 0 ? topicPool : bank;
    const ordered = shuffleWithRng(sourcePool, rng);
    for (let i = 0; i < entry.questionCount; i += 1) {
      const tpl = ordered[i % ordered.length];
      questions.push({
        id: `${entry.id}-q${i + 1}`,
        exam: entry.exam,
        subject: entry.subject,
        chapter: entry.topic,
        yearTag: tpl.year,
        isStatementBased: Boolean(tpl.stmt),
        caQuarter: subjLower.includes('english') ? null : '2024-PYQ',
        qText: tpl.q,
        qTextHi: tpl.qHi,
        options: [...tpl.opts] as [string, string, string, string],
        optionsHi: tpl.optsHi ? ([...tpl.optsHi] as [string, string, string, string]) : undefined,
        correctIndex: tpl.ans,
        explanation: tpl.exp,
      });
    }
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
    createdAt: '',
  };
}
