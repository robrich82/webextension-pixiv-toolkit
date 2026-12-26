/**
 * `createAppVuetify()` registers an explicit component list (#97). A `<v-*>`
 * tag missing from it renders as an inert element with no warning in a
 * production build, so this scans src for Vuetify tags and directives and
 * checks the registered list matches exactly.
 */
import fs from 'fs';
import path from 'path';
import { createApp } from 'vue';
import { parse } from 'vue/compiler-sfc';
import * as allComponents from 'vuetify/components';
import * as allDirectives from 'vuetify/directives';
import { createAppVuetify } from '@/options_page/vuetify';

const SRC = path.resolve(__dirname, '../../src');

const kebabCase = (pascal: string) => pascal.replace(/\B([A-Z])/g, '-$1').toLowerCase();

// src/statics holds files copied into the build as they are (manifest, locales, lib/global.js), not templates.
const files = fs
  .readdirSync(SRC, { recursive: true, encoding: 'utf8' })
  .filter(file => /\.(vue|[cm]?[jt]s)$/.test(file) && !file.startsWith(`statics${path.sep}`));
const sources = files.map(file => fs.readFileSync(path.join(SRC, file), 'utf8'));

// In markup, text can run straight into a tag (`Save<VIcon>`).
const tagsInMarkup = (src: string) => [...src.matchAll(/<(v-[a-z-]+|V[A-Z][A-Za-z]*)/g)].map(m => kebabCase(m[1]));

// In code, a PascalCase `<V…` can be a TypeScript type argument (`Array<VNode>`), whose `<`
// follows an identifier or a closing bracket.
const tagsInCode = (src: string) =>
  [...src.matchAll(/<(v-[a-z-]+)|(?<![\w$.)\]])<(V[A-Z][A-Za-z]*)/g)].map(m => kebabCase(m[1] ?? m[2]));

/** The tags in `src`, split by Vue's own SFC parser when `file` is a component. */
function tagsIn(file: string, src: string) {
  if (!file.endsWith('.vue')) return tagsInCode(src);
  const { descriptor } = parse(src, { filename: file });
  return [
    ...tagsInMarkup(descriptor.template?.content ?? ''),
    ...[descriptor.script, descriptor.scriptSetup].flatMap(block => (block ? tagsInCode(block.content) : []))
  ];
}

const usedTags = new Set(files.flatMap((file, i) => tagsIn(file, sources[i])));

test.each([
  [
    'a template',
    'x.vue',
    '<template><v-btn /> <VCard> Save<v-icon> Save<VChip></template>',
    ['v-btn', 'v-card', 'v-icon', 'v-chip']
  ],
  [
    'a script block',
    'x.vue',
    '<template><VBtn /></template><script setup lang="ts">const a = ref<VForm | null>(null); h(VCard, () => [<v-icon />])</script>',
    ['v-btn', 'v-icon']
  ],
  [
    'TypeScript',
    'x.ts',
    'const a: Array<VNode> = ref<VForm | null>(null); f<VKey>(); x as Map<K>[]<VX>; h(<VAlert />)',
    ['v-alert']
  ]
])('reads tags, not type arguments, in %s', (_, file, src, expected) => {
  expect(tagsIn(file, src)).toEqual(expected);
});

test('registers exactly the Vuetify components that src uses', () => {
  const app = createApp({}).use(createAppVuetify());
  const registeredTags = Object.keys(allComponents)
    .filter(name => app.component(name))
    .map(kebabCase);

  expect(usedTags.size).toBeGreaterThan(0);
  expect(registeredTags.sort()).toEqual([...usedTags].sort());
});

test('no template uses a Vuetify directive, since none are registered', () => {
  const names = Object.keys(allDirectives).map(kebabCase);
  const pattern = new RegExp(`\\sv-(${names.join('|')})(?=[\\s=.:/>])`);

  expect(sources.filter(src => pattern.test(src))).toEqual([]);
});
