/**
 * STOP / unsubscribe detection for inbound WhatsApp messages, in English and
 * Tamil (script and common Latin transliterations).
 *
 * A message opts the contact out when, after normalising case, punctuation
 * and emoji, it either
 *   - equals one of the exact keywords (STOP, UNSUBSCRIBE, நிறுத்து, ...), or
 *   - is short (a few words) and contains one of the phrases ("stop sending
 *     me messages", "மெசேஜ் அனுப்ப வேண்டாம்", "message vendam").
 * Long messages are never treated as opt-outs: "please don't stop the class"
 * is a question for a person, not an unsubscribe.
 *
 * A very short message (4 words or fewer) that contains the word "stop" also
 * opts out ("please stop", "stop pls", "stop calling me"), unless it is negated
 * or is clearly about something else ("dont stop", "bus stop", "stop by").
 *
 * Opt back in only on an exact keyword (START, UNSTOP, தொடங்கு, ...), and only
 * for a contact who is currently opted out (see consentKeywordChange). A keyword
 * never creates first-time marketing consent.
 */

const SHORT_MESSAGE_WORDS = 8;
// "please stop", "stop pls", "stop calling me": a bare "stop" in a message this short is a request to stop.
const STOP_WORD_MAX_WORDS = 4;
// Words that turn a short "stop" message into something else: negations, and "bus stop", "stop by" ...
const STOP_WORD_BLOCKERS = new Set(['dont', 'do', 'not', 'no', 'never', 'cant', 'wont', 'didnt', 'doesnt', 'bus', 'by', 'at', 'over', 'here', 'there']);

// Whole-message matches (after normalisation).
const EXACT_OPT_OUT = {
  en: [
    'stop', 'stopall', 'stop all', 'unsubscribe', 'unsub', 'cancel', 'end', 'quit',
    'opt out', 'optout', 'remove', 'remove me', 'no more messages', 'stop messages',
    'stop messaging', 'stop texting', 'dont message me', 'do not message me',
    'dont message', 'do not message', 'leave me alone', 'not interested stop',
  ],
  ta: [
    // நிறுத்து = stop (imperative, polite forms, colloquial spellings)
    'நிறுத்து', 'நிறுத்துங்க', 'நிறுத்துங்கள்', 'நிறுத்தவும்', 'நிறுத்திடுங்க', 'நிறுத்திடுங்கள்',
    'நிறுத்திவிடுங்கள்', 'நிறுத்திவிடு', 'நிறுத்திடு',
    // வேண்டாம் = don't want / no more
    'வேண்டாம்', 'வேணாம்', 'வேண்டவே வேண்டாம்',
    // ரத்து = cancel; விலகு = leave / unsubscribe
    'ரத்து', 'ரத்து செய்', 'விலகு', 'விலக',
    // Latin transliterations
    'niruthu', 'nirutthu', 'niruthunga', 'nirutunga', 'niruthungal', 'nirutthungal', 'niruthuga',
    'niruthidunga', 'niruthividunga', 'vendam', 'vendaam', 'venam', 'venda', 'vendaam', 'veandam',
    'rathu', 'rathu sei', 'vilagu',
  ],
};

// Phrases that opt out when they appear anywhere in a short message.
const PHRASE_OPT_OUT = {
  en: [
    'unsubscribe', 'stop sending', 'stop messaging', 'stop texting', 'stop all messages',
    'stop these messages', 'stop this message', 'dont send me', 'do not send me', 'dont message me',
    'do not message me', 'remove me from', 'remove my number', 'delete my number', 'opt out', 'opt me out',
    'no more messages', 'stop whatsapp', 'stop msg', 'stop msgs',
  ],
  ta: [
    // "don't send (messages)"
    'அனுப்ப வேண்டாம்', 'அனுப்பாதீங்க', 'அனுப்பாதீர்கள்', 'அனுப்பாதே', 'அனுப்பாதிங்க',
    'மெசேஜ் வேண்டாம்', 'மெசேஜ வேண்டாம்', 'செய்தி வேண்டாம்', 'செய்திகள் வேண்டாம்', 'மெசேஜ் அனுப்பாதீங்க',
    'தகவல் வேண்டாம்', 'தொந்தரவு செய்யாதீங்க', 'தொந்தரவு செய்யாதீர்கள்',
    // "stop (the messages)"
    'நிறுத்துங்க', 'நிறுத்துங்கள்', 'நிறுத்தவும்', 'நிறுத்திடுங்க', 'நிறுத்திவிடுங்கள்',
    // transliterations
    'anuppa vendam', 'anupa vendam', 'anuppa venam', 'anupa venam', 'anuppathinga', 'anupathinga',
    'message vendam', 'msg vendam', 'message venam', 'msg venam', 'messages vendam',
    'niruthunga', 'nirutunga', 'niruthungal', 'niruthidunga', 'thonthatavu seiyathinga',
  ],
};

const EXACT_OPT_IN = {
  en: ['start', 'unstop', 'subscribe', 'resubscribe', 'join', 'opt in', 'optin', 'yes start', 'start again', 'resume'],
  // "send" (அனுப்பு, anuppunga) is left out on purpose: it is an everyday request, not consent.
  ta: ['தொடங்கு', 'தொடங்குங்கள்', 'ஆரம்பி', 'ஆரம்பிக்கவும்', 'தொடரவும்', 'தொடருங்கள்',
    'thodangu', 'thodangunga', 'arambi', 'aarambi', 'thodaravum'],
};

const TAMIL_LETTERS = /[஀-௿]/;

/** Lower-cased words only: punctuation, emoji and symbols become spaces. */
function normalise(text) {
  return String(text || '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[’`´]/g, "'")
    .replace(/[^a-z0-9஀-௿\s']/gu, ' ')
    .replace(/'/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const wordCount = (normalised) => (normalised ? normalised.split(' ').length : 0);

const languageOf = (keyword) => (TAMIL_LETTERS.test(keyword) ? 'ta' : null);

function matchExact(normalised, table) {
  for (const [lang, words] of Object.entries(table)) {
    for (const word of words) {
      if (normalise(word) === normalised) return { keyword: word, language: lang };
    }
  }
  return null;
}

function matchPhrase(normalised, table) {
  const padded = ` ${normalised} `;
  for (const [lang, phrases] of Object.entries(table)) {
    for (const phrase of phrases) {
      if (padded.includes(` ${normalise(phrase)} `)) return { keyword: phrase, language: lang };
    }
  }
  return null;
}

/**
 * { matched, keyword, language } — language is 'en' or 'ta' (the list the
 * keyword came from; transliterated Tamil counts as 'ta').
 */
function detectOptOut(text) {
  const normalised = normalise(text);
  if (!normalised) return { matched: false };
  const exact = matchExact(normalised, EXACT_OPT_OUT);
  if (exact) return { matched: true, ...exact };
  if (wordCount(normalised) <= SHORT_MESSAGE_WORDS) {
    const phrase = matchPhrase(normalised, PHRASE_OPT_OUT);
    if (phrase) return { matched: true, ...phrase };
  }
  if (wordCount(normalised) <= STOP_WORD_MAX_WORDS) {
    const words = normalised.split(' ');
    if (words.includes('stop') && !words.some((word) => STOP_WORD_BLOCKERS.has(word))) {
      return { matched: true, keyword: 'stop', language: 'en' };
    }
  }
  return { matched: false };
}

function detectOptIn(text) {
  const normalised = normalise(text);
  if (!normalised) return { matched: false };
  const exact = matchExact(normalised, EXACT_OPT_IN);
  return exact ? { matched: true, ...exact } : { matched: false };
}

/**
 * What an inbound text does to the contact's marketing consent.
 *   opt-out keyword                       -> { kind: 'opt_out', ... } always
 *   opt-in keyword AND contact opted out  -> { kind: 'opt_in', ... } (re-subscribe)
 *   opt-in keyword, contact not opted out -> { kind: null, ignoredOptIn: true }: a
 *                                            keyword never creates first-time consent
 * `optedOut` is the contact's current state (see consent.optedOut).
 */
function consentKeywordChange(text, { optedOut }) {
  const stop = detectOptOut(text);
  if (stop.matched) return { kind: 'opt_out', keyword: stop.keyword, language: stop.language };
  const start = detectOptIn(text);
  if (!start.matched) return { kind: null };
  if (optedOut) return { kind: 'opt_in', keyword: start.keyword, language: start.language };
  return { kind: null, ignoredOptIn: true, keyword: start.keyword };
}

/** What we reply (inside the open 24-hour window) when a contact opts out or back in. */
function confirmationText(kind, language) {
  const tamil = language === 'ta';
  if (kind === 'opt_out') {
    return tamil
      ? 'சரி. இனி உங்களுக்கு விளம்பர செய்திகள் அனுப்பப்படாது. மீண்டும் பெற START என்று அனுப்பவும்.'
      : 'You will no longer receive marketing messages from us. Reply START at any time to receive them again.';
  }
  return tamil
    ? 'நன்றி. இனி எங்கள் செய்திகளை மீண்டும் பெறுவீர்கள். நிறுத்த STOP என்று அனுப்பவும்.'
    : 'Thanks. You will receive our messages again. Reply STOP at any time to stop them.';
}

// A plain "No" / "not interested" is a refusal: the lead is do-not-contact just
// like after STOP. Whole short message (4 words or fewer) equal to one of these,
// or a message of up to 12 words containing one of the phrases. "no problem, send
// the price" or "no I am in Chennai" are NOT refusals. "not now" is NOT either.
const REFUSAL_MAX_WORDS = 4;
const REFUSAL_PHRASE_MAX_WORDS = 12;
const REFUSAL_EXACT = [
  'no', 'nope', 'nah', 'no thanks', 'no thank you', 'no thankyou', 'not interested', 'no need',
  'dont message', 'do not message', 'dont contact', 'do not contact', 'dont call', 'do not call',
  'stop', 'stop messaging', 'leave me', 'leave me alone',
  'not interested thanks', 'no not interested', 'no thanks not interested', 'i am not interested',
  'im not interested', 'no i am not interested', 'no im not interested', 'not interested sir', 'not interested thank you',
  // Tamil in English letters: venam / vendam / venda = not needed; illa = no / not
  'venam', 'vendam', 'venda', 'vendaam', 'veandam', 'no venam', 'no vendam', 'venam sir', 'vendam sir', 'vendam thanks',
  'interest illa', 'interested illa', 'interest illai', 'interested illai', 'enakku interest illa', 'enaku interest illa',
  'enakku venam', 'enakku vendam', 'enaku venam', 'enaku vendam', 'thevai illa', 'thevai illai', 'thevaiyillai', 'thollai pannathinga', 'thollai pannatheenga',
  'வேண்டாம்', 'வேணாம்', 'இல்லை', 'எனக்கு வேண்டாம்', 'ஆர்வம் இல்லை',
];
const REFUSAL_PHRASES = [
  'not interested', 'dont want', 'do not want', 'no need', 'stop messages', 'stop sending', 'unsubscribe',
  'dont message', 'do not message', 'dont contact', 'do not contact', 'interest illa', 'interested illa',
  'interest illai', 'interested illai', 'thollai pannathinga',
];
// Letters held down ("noooo", "nooo") collapse to one so "nooo" reads as "no".
const squeeze = (n) => n.replace(/\b(\w+)( \1\b)+/g, '$1').replace(/(.)\1{2,}/g, '$1').replace(/^no{2,}$/, 'no').replace(/^nope{2,}$/, 'nope');
const REFUSAL_EXACT_SET = new Set(REFUSAL_EXACT.map(normalise));

/** shortOnly: only the whole-message forms ("No", "not interested"), not phrases inside a longer message.
 * True when the message is a clear "no / not interested" (English, Tanglish, Tamil). */
function isRefusal(text, { shortOnly = false } = {}) {
  const n = squeeze(normalise(text));
  if (!n) return false;
  const words = wordCount(n);
  if (words <= REFUSAL_MAX_WORDS && REFUSAL_EXACT_SET.has(n)) return true;
  if (!shortOnly && words <= REFUSAL_PHRASE_MAX_WORDS) {
    const padded = ` ${n} `;
    for (const phrase of REFUSAL_PHRASES) if (padded.includes(` ${normalise(phrase)} `)) return true;
  }
  return false;
}

// Only "no" (English, Tanglish, Tamil). It says nothing about contact by itself:
// it can just as well answer a question we asked.
const BARE_NO = new Set([
  'no', 'nope', 'nah', 'venam', 'vendam', 'venda', 'vendaam', 'veandam', 'no venam', 'no vendam', 'venam sir', 'vendam sir',
  'வேண்டாம்', 'வேணாம்', 'வேண்டவே வேண்டாம்', 'இல்லை',
].map(normalise));
const isBareNo = (text) => BARE_NO.has(squeeze(normalise(text)));
const NO_CONTACT = /\b(stop|unsubscribe|dont (message|contact|call)|do not (message|contact|call)|leave me|thollai)\b/;

/**
 * What a "no" means, given what it answers (aiAutomation.replyingTo):
 *   'brand_question'  never a refusal; only an explicit "stop" / "don't contact me" counts
 *   'offer'           a follow-up or a template: a bare "No" is a refusal
 *   null              anything else: a bare "No" is an answer, "not interested" is a refusal
 * Returns 'stop' (opt-out keyword), 'refused' or null.
 */
function optOutIntent(text, replyingTo = null, { shortOnly = false } = {}) {
  if (isBareNo(text) && replyingTo !== 'offer') return null;
  if (detectOptOut(text).matched) return 'stop';
  if (!isRefusal(text, { shortOnly })) return null;
  if (replyingTo === 'brand_question' && !NO_CONTACT.test(normalise(text))) return null;
  return 'refused';
}

module.exports = {
  isRefusal,
  isBareNo,
  optOutIntent,
  REFUSAL_EXACT,
  REFUSAL_PHRASES,
  SHORT_MESSAGE_WORDS,
  EXACT_OPT_OUT,
  PHRASE_OPT_OUT,
  EXACT_OPT_IN,
  normalise,
  detectOptOut,
  detectOptIn,
  consentKeywordChange,
  confirmationText,
  languageOf,
};
