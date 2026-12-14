/**
 * The options pages draw icons as SVG paths through Vuetify aliases, with no icon font (#128).
 * In a production build a `$name` with no alias draws nothing and a name without `$` draws an
 * empty <svg>, both without a warning, so this checks every icon name in src against the aliases.
 */
import fs from 'fs';
import path from 'path';
import { mount } from '@vue/test-utils';
import { aliases } from 'vuetify/iconsets/mdi-svg';
import { createAppVuetify } from '@/options_page/vuetify';
import { appIcons } from '@/options_page/icons';

const SRC = path.resolve(__dirname, '../../src');

// src/statics holds files copied into the build as they are, not templates.
const sources = fs
  .readdirSync(SRC, { recursive: true })
  .filter(file => /\.(vue|[cm]?[jt]s)$/.test(file) && !file.startsWith(`statics${path.sep}`))
  .map(file => [file, fs.readFileSync(path.join(SRC, file), 'utf8')]);

/**
 * Every place src names an icon: a `<v-icon>` body (`$openInNew`, `{{ on ? '$eye' : '$eyeOff' }}`)
 * and an `icon`, `prepend-icon`, ... attribute, static or bound. Each entry is the names found
 * there, and an entry with none means a name without `$`.
 */
const iconUses = src => [
  ...[...src.matchAll(/<(?:v-icon|VIcon)\b[^>]*>([^<]*)<\/(?:v-icon|VIcon)>/g)].map(([, body]) => ({
    text: body.trim(),
    names: [...body.matchAll(/\$(\w+)/g)].map(m => m[1])
  })),
  ...[...src.matchAll(/<(?:v-[a-z-]+|V[A-Z]\w*)\b[^>]*/g)].flatMap(([tag]) =>
    [...tag.matchAll(/\s:?(?:[a-z]+-)*icon="([^"]*)"/g)].map(([, value]) => ({
      text: value,
      names: [...value.matchAll(/\$(\w+)/g)].map(m => m[1])
    }))
  )
];

const uses = sources.flatMap(([, src]) => iconUses(src)).filter(use => use.text);
const used = new Set(uses.flatMap(use => use.names));
const vuetify = createAppVuetify();

test('reads icon names from bodies and attributes, and marks a name without $', () => {
  expect(
    iconUses(`<v-icon end>$openInNew</v-icon> <v-icon>{{ on ? '$eye' : '$eyeOff' }}</v-icon> <v-icon>close</v-icon>
      <v-btn prepend-icon="$menu" :append-icon="on ? '$eye' : '$close'" icon="chevron" /> <app-suggest icon="a.png" />`).map(
      use => use.names
    )
  ).toEqual([['openInNew'], ['eye', 'eyeOff'], [], ['menu'], ['eye', 'close'], []]);
});

test('every icon src uses is an SVG alias', () => {
  expect(used.size).toBeGreaterThan(0);

  for (const name of used) {
    expect(vuetify.icons.aliases[name], name).toMatch(/^svg:M/);
  }
});

test('every icon name in src starts with $', () => {
  expect(uses.filter(use => use.names.length === 0).map(use => use.text)).toEqual([]);
});

test('every app icon is used', () => {
  expect(Object.keys(appIcons).filter(name => !used.has(name))).toEqual([]);
});

test('no app icon replaces one of Vuetify, which its own components draw', () => {
  expect(Object.keys(appIcons).filter(name => name in aliases)).toEqual([]);
});

// After a quote, `>` or space, so the `vuetify/iconsets/mdi-svg` import doesn't count.
test('no source names an icon-font class, which nothing would draw', () => {
  expect(sources.filter(([, src]) => /['"`>\s]mdi-/.test(src)).map(([file]) => file)).toEqual([]);
});

test('an app icon renders its path as an SVG', () => {
  const wrapper = mount({ template: '<v-icon>$openInNew</v-icon>' }, { global: { plugins: [vuetify] } });

  expect(wrapper.find('svg path').attributes('d')).toBe(appIcons.openInNew.slice('svg:'.length));
});
