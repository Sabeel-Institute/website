/**
 * Asks DeepSeek what needs judgement: does the flyer agree with the page
 * (flyer.md), does the course picture follow its rules (picture.md), and
 * does the page's text have typing slips (text.md). Those three files are
 * everything the AI is told.
 *
 * One answer can be wrong, so each question is asked twice, and a third
 * time when the two differ; a finding stands when two answers agree on it.
 */
import { readFileSync } from 'node:fs';

const URL_ = 'https://api.deepseek.com/chat/completions';
const MODEL = 'deepseek-flash';
const TRIES = 3;
/** The longest one answer may take. */
const ANSWER_MS = 240_000;
/**
 * When the AI's part of a run ends, so the job, which GitHub cancels after
 * 20 minutes (preview.yml) without setting the required status, always
 * finishes: a question not answered by then counts as the AI not running.
 */
const DEADLINE = Date.now() + 14 * 60_000;
/**
 * deepseek-flash's peak-hour prices in US dollars per million tokens, from
 * api-docs.deepseek.com/quick_start/pricing on 2026-12-17. Off-peak hours
 * cost half, so a cost worked out from these is the most it can be.
 */
const PRICE = { cached: 0.006, input: 0.3, output: 1.2 };

/** What the AI has been asked so far in this run: answers, and their cost in dollars at most. */
export const spent = { answers: 0, dollars: 0 };
const prompt = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');

/** The AI could not answer: a reason people can act on, never the key or DeepSeek's own message. */
export class Unavailable extends Error {}

const REASON = {
  401: 'DeepSeek refused the key',
  402: 'the DeepSeek account has run out of credit',
  429: 'DeepSeek is too busy',
};

/** One question, about one picture if `webp` is given; `read` turns the parsed answer into a value, or throws. */
async function ask(key, text, webp, read) {
  let reason = 'DeepSeek did not answer';
  for (let i = 0; i < TRIES; i++) {
    if (i) await new Promise((r) => setTimeout(r, 5000 * i));
    const left = DEADLINE - Date.now();
    if (left <= 0) throw new Unavailable('DeepSeek took too long');
    let res;
    try {
      res = await fetch(URL_, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
        signal: AbortSignal.timeout(Math.min(ANSWER_MS, left)),
        body: JSON.stringify({
          model: MODEL,
          response_format: { type: 'json_object' },
          max_tokens: 16000,
          thinking: { type: 'enabled' },
          reasoning_effort: 'high',
          messages: [
            {
              role: 'user',
              content: [
                ...(webp ? [{ type: 'image_url', image_url: { url: `data:image/webp;base64,${Buffer.from(webp).toString('base64')}` } }] : []),
                { type: 'text', text },
              ],
            },
          ],
        }),
      });
      if (res.ok) {
        const { choices, usage } = await res.json();
        spent.answers += 1;
        spent.dollars +=
          ((usage.prompt_cache_hit_tokens ?? 0) * PRICE.cached + (usage.prompt_cache_miss_tokens ?? usage.prompt_tokens) * PRICE.input + usage.completion_tokens * PRICE.output) / 1e6;
        return read(JSON.parse(choices[0].message.content));
      }
    } catch {
      // No connection, too slow, or an answer that is not the JSON asked for: ask again.
      reason = 'DeepSeek did not give a usable answer';
      continue;
    }
    reason = REASON[res.status] ?? `DeepSeek answered with error ${res.status}`;
    if (res.status < 429) break;
  }
  throw new Unavailable(reason);
}

/** Findings two answers agree on. `once` asks; each finding has an `id`. */
async function agreed(once) {
  const answers = await Promise.all([once(), once()]);
  const ids = answers.map((a) => a.map((f) => f.id).sort().join());
  if (ids[0] !== ids[1]) {
    // Without a third answer, what the first two agree on still stands.
    await once().then(
      (third) => answers.push(third),
      (e) => {
        if (!(e instanceof Unavailable)) throw e;
      },
    );
  }
  const all = answers.flat();
  return all.filter((f, i) => all.findIndex((g) => g.id === f.id) === i && answers.filter((a) => a.some((g) => g.id === f.id)).length >= 2);
}

const FACTS = ['dates', 'days', 'sessions', 'time', 'place', 'attendance', 'audience', 'price', 'teacher', 'deadline'];

/**
 * Facts the flyer and the page disagree on (`against: "flyer"`), or the
 * page's facts and its own write-up (`against: "page"`).
 */
export function compareFlyer(key, page, flyer) {
  const text = prompt('flyer.md')
    .replace('{facts}', () => page.facts.map((f) => `${f.label}: ${f.lines.join(' | ')}`).join('\n'))
    .replace('{writeup}', () => page.writeup);
  return agreed(() =>
    ask(key, text, flyer, ({ facts }) =>
      facts
        .filter((f) => FACTS.includes(f.fact))
        .flatMap((f) => {
          const said = { fact: f.fact, flyer: String(f.flyer ?? ''), page: String(f.page ?? ''), writeup: String(f.writeup ?? ''), why: String(f.why ?? '') };
          return [f.flyer_conflict === true && 'flyer', f.page_conflict === true && 'page']
            .filter(Boolean)
            .map((against) => ({ id: `${against} ${f.fact}`, against, ...said }));
        }),
    ),
  );
}

/** Rules of picture.md the program image breaks. */
export function checkPicture(key, alt, image) {
  const text = prompt('picture.md').replace('{alt}', () => alt);
  return agreed(() =>
    ask(key, text, image, ({ mistakes }) =>
      mistakes
        .filter((m) => [1, 2, 3].includes(m.rule))
        .map((m) => ({ id: m.rule, rule: m.rule, what: String(m.what ?? ''), why: String(m.why ?? '') })),
    ),
  );
}

/**
 * Typing slips in a page's text (text.md): misspelled or doubled words, and
 * people from `people` ("Ust. Mariam Sattar") whose name or title is written
 * differently. Only slips quoted exactly from `text` count.
 */
export function proofread(key, text, people) {
  const prompt_ = prompt('text.md').replace('{people}', () => people.join('; ')).replace('{page}', () => text);
  return agreed(() =>
    ask(key, prompt_, undefined, ({ slips }) =>
      slips
        .filter((s) => [1, 2, 3].includes(s.rule) && typeof s.text === 'string' && s.text.trim() && text.includes(s.text))
        .map((s) => ({ id: s.text.toLowerCase(), text: s.text, fix: String(s.should_be ?? '') })),
    ),
  );
}

