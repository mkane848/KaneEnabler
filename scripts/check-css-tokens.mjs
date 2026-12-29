// Fails when a stylesheet hard-codes a colour (issue #124): a colour that isn't a named token can't
// follow a theme change. Colours are defined as custom properties, in the token files below;
// everything else reads them with var(), tinted with color-mix() if need be.
//
// Fails too when a border-radius writes out a corner size (issue #217) instead of reading one of
// the theme's three. Shapes may be written by hand (0, 50%, a 999px pill, a printed card's own
// corner), and so may 1 to 4px on a detail too small for the theme's smallest.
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
const RADIUS = /^border(-(top|bottom|start|end)-(left|right|start|end))?-radius$/;
const LENGTH = /(?<![\w.-])(\d*\.?\d+)(px|r?em)\b/g;
const isCornerSize = ([, number, unit]) => {
  const px = Number(number) * (unit === 'px' ? 1 : 16);
  return px > 4 && px < 999;
};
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
const corners = [];
for (const file of files) {
  const css = readFileSync(`${cwd}/${file}`, 'utf8').replace(
    /\/\*[\s\S]*?\*\/|"[^"\n]*"|'[^'\n]*'/g,
    blank,
  );
  for (const { 1: property, 2: value, index } of css.matchAll(DECLARATION)) {
    const line = css.slice(0, index).split('\n').length;
    const where = `${file}:${line}  ${property}: ${value.trim().replace(/\s+/g, ' ')}`;
    // A size inside var() is only the fallback for a missing theme.
    const written = value.replace(/var\([^()]*\)/g, '');
    if (RADIUS.test(property) && [...written.matchAll(LENGTH)].some(isCornerSize)) {
      corners.push(where);
    }
    if (!LITERAL.test(value)) continue;
    if (property.startsWith('--') && TOKEN_FILES.has(file)) continue;
    problems.push(where);
  }
}

if (problems.length > 0) {
  console.error(
    `Hard-coded colours. Name each one as a custom property in a token file and read it with var():\n\n` +
      `${problems.join('\n')}\n\nToken files:\n${[...TOKEN_FILES].join('\n')}`,
  );
}
if (corners.length > 0) {
  console.error(
    `Hard-coded corner sizes. Use --mtg-radius-sm (8px), -md (12px) or -lg (18px):\n\n` +
      corners.join('\n'),
  );
}
if (problems.length + corners.length > 0) process.exit(1);
console.log(`No hard-coded colours or corner sizes in ${files.length} stylesheets.`);
