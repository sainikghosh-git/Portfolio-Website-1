/**
 * Input validation for the public contact endpoint.
 * Everything is length-capped and stripped of control characters before it can
 * reach Postgres, so a long/complex input can't blow up the DB or the layout.
 */

// Deliberately generous but bounded. Long enough for a real message, short
// enough that nobody is writing an essay into a contact box.
const services = require('../../scripts/services.js').map(([label]) => label);
const budgets = ['Under ₹2,000', '₹2,000–₹5,000', '₹5,000–₹10,000', '₹10,000–₹20,000', '₹20,000+', 'Not sure yet'];

const LIMITS = {
  name: 80,
  email: 254, // RFC 5321 max
  subject: 120,
  message: 2000,
};

// Very permissive on purpose - the goal is to catch typos and obvious garbage,
// not to adjudicate RFC 5322. Server-side DB writes are what actually need to
// be strict, and those use parameterized queries.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function clean(value, max) {
  if (typeof value !== 'string') return '';
  // Strip C0/C1 control characters (newlines, NULs, etc).
  return value
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function validateContact(payload) {
  const errors = {};

  const name = clean(payload && payload.name, LIMITS.name);
  const email = clean(payload && payload.email, LIMITS.email).toLowerCase();

  // Messages are the one field where newlines are legitimate. The strip below
  // skips \n (0x0A) on purpose - it sits inside the \u0000-\u001F range, so
  // stripping it would flatten multi-paragraph messages onto a single line.
  // Tab (0x09) is still removed as noise.
  const message =
    typeof (payload && payload.message) === 'string'
      ? payload.message
          .replace(/\r\n/g, '\n')
          .replace(/[\u0000-\u0009\u000B-\u001F\u007F-\u009F]/g, '')
          .trim()
          .slice(0, LIMITS.message)
      : '';

  // Keep existing message records and older subject-only clients compatible.
  let subject = clean(payload && payload.subject, LIMITS.subject);
  if (payload && typeof payload === 'object' &&
      ['service', 'budget', 'timeline'].some(key => Object.hasOwn(payload, key))) {
    const { service, budget = '', timeline = '' } = payload;
    if (!services.includes(service)) errors.service = 'Choose a service.';
    if (budget !== '' && !budgets.includes(budget)) errors.budget = 'Choose a listed budget.';
    if (typeof timeline !== 'string' || timeline.length > 45) errors.timeline = 'Use up to 45 characters for the timeline.';
    if (!Object.keys(errors).length) {
      subject = [service, budget, clean(timeline, 45)].filter(Boolean).join(' · ');
    }
  }

  // Honeypot: real people never see this field, bots fill everything in.
  const trap = clean(payload && payload.website, 100);

  if (name.length < 2) errors.name = 'Please enter your name.';
  if (!EMAIL_RE.test(email)) errors.email = 'Please enter a valid email address.';
  if (message.length < 10) errors.message = 'Message must be at least 10 characters.';
  // Reject oversized submissions even though returned values are capped.
  for (const [field, max] of Object.entries(LIMITS)) {
    if (typeof payload?.[field] === 'string' && payload[field].length > max) {
      errors[field] = 'Maximum length is ' + max + ' characters.';
    }
  }

  return {
    values: { name, email, subject, message },
    // Non-empty trap => almost certainly a bot. Report success so the bot
    // doesn't learn it was filtered.
    isBot: trap.length > 0,
    errors,
    valid: Object.keys(errors).length === 0,
  };
}

module.exports = { validateContact, LIMITS };