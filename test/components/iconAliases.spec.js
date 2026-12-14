/**
 * The options pages draw icons as SVG paths through Vuetify aliases, with no
 * icon font (#128). A name Vuetify can't resolve renders as an empty <svg> with
 * no warning, so this checks every icon name in src against the aliases.
 */
import fs from 'fs';
import path from 'path';
import { mount } from '@vue/test-utils';
import { createAppVuetify } from '@/options_page/vuetify';
import { appIcons } from '@/options_page/icons';

const SRC = path.resolve(__dirname, '../../src');

const sources = fs
  .readdirSync(SRC, { recursive: true })
  .filter(file => /\.(vue|[cm]?[jt]s)$/.test(file) && !file.startsWith(`statics${path.sep}`))
  .map(file => [file, fs.readFileSync(path.join(SRC, file), 'utf8')]);

// `<v-icon …>$name</v-icon>`, or a quoted '$name' inside one (`{{ on ? '$eye' : '$eyeOff' }}`).
const iconNames = src =>
  [...src.matchAll(/<v-icon\b[^>]*>([^<]*)<\/v-icon>/g)].flatMap(([, body]) =>
    [...body.matchAll(/\$(\w+)/g)].map(m => m[1])
  );

const vuetify = createAppVuetify();
const used = new Set(sources.flatMap(([, src]) => iconNames(src)));

test('reads plain and conditional icon names', () => {
  expect(iconNames(`<v-icon end>$openInNew</v-icon> <v-icon>{{ on ? '$eye' : '$eyeOff' }}</v-icon>`)).toEqual([
    'openInNew',
    'eye',
    'eyeOff'
  ]);
});

test('every icon src uses is an SVG alias', () => {
  expect(used.size).toBeGreaterThan(0);

  for (const name of used) {
    expect(vuetify.icons.aliases[name], name).toMatch(/^svg:M/);
  }
});

test('every app icon is used', () => {
  expect(Object.keys(appIcons).filter(name => !used.has(name))).toEqual([]);
});

// After a quote, `>` or space, so the `vuetify/iconsets/mdi-svg` import doesn't count.
test('no source names an icon-font class, which nothing would draw', () => {
  expect(sources.filter(([, src]) => /['"`>\s]mdi-[a-z]/.test(src)).map(([file]) => file)).toEqual([]);
});

test('an app icon renders its path as an SVG', () => {
  const wrapper = mount({ template: '<v-icon>$openInNew</v-icon>' }, { global: { plugins: [vuetify] } });

  expect(wrapper.find('svg path').attributes('d')).toBe(appIcons.openInNew.slice('svg:'.length));
});
