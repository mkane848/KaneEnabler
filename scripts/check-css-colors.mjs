// Fails when a stylesheet hard-codes a colour (issue #124): a colour that isn't a named token can't
// follow a theme change. Colours are defined as custom properties, in the token files below;
// everything else reads them with var(), tinted with color-mix() if need be.
//
// A step of its own in ci.yml rather than a package's lint or test: Turborepo caches those per
// package, so a stylesheet changed in one app wouldn't re-run a check that lives in another.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const TOKEN_FILES = new Set([
  'packages/ui/src/theme.css',
  'apps/commander-recommender/client/src/styles/tokens.css',
  'apps/time-counters/src/index.css',
]);

// Hex, a colour function (not color-mix), or a basic colour name that isn't part of a longer word.
const LITERAL =
  /#[\da-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(|(?<![\w-])(?:black|silver|gray|grey|white|maroon|red|purple|fuchsia|green|lime|olive|yellow|navy|blue|teal|aqua|orange)(?![\w-])/i;
const DECLARATION = /([\w-]+)\s*:\s*([^;{}]+)(?=[;}])/g;

const cwd = fileURLToPath(new URL('..', import.meta.url));
const files = execFileSync(
  'git',
  ['ls-files', '--cached', '--others', '--exclude-standard', '*.css'],
  { cwd, encoding: 'utf8' },
)
  .split('\n')
  .filter(Boolean);

// Comments and quoted strings may say anything; blanked, not cut, so line numbers stay right.
const blank = (text) => text.replace(/[^\n]/g, ' ');
const problems = [];
for (const file of files) {
  const css = readFileSync(`${cwd}/${file}`, 'utf8').replace(
    /\/\*[\s\S]*?\*\/|"[^"\n]*"|'[^'\n]*'/g,
    blank,
  );
  for (const { 1: property, 2: value, index } of css.matchAll(DECLARATION)) {
    if (!LITERAL.test(value)) continue;
    if (property.startsWith('--') && TOKEN_FILES.has(file)) continue;
    const line = css.slice(0, index).split('\n').length;
    problems.push(`${file}:${line}  ${property}: ${value.trim().replace(/\s+/g, ' ')}`);
  }
}

if (problems.length > 0) {
  console.error(
    `Hard-coded colours. Name each one as a custom property in a token file and read it with var():\n\n` +
      `${problems.join('\n')}\n\nToken files:\n${[...TOKEN_FILES].join('\n')}`,
  );
  process.exit(1);
}
console.log(`No hard-coded colours in ${files.length} stylesheets.`);
