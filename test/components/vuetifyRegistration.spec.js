/**
 * `createAppVuetify()` registers an explicit component list (#97). A `<v-*>`
 * tag missing from it renders as an inert element with no warning in a
 * production build, so this scans src for Vuetify tags and directives and
 * checks the registered list matches exactly.
 */
import fs from 'fs';
import path from 'path';
import { createApp } from 'vue';
import * as allComponents from 'vuetify/components';
import * as allDirectives from 'vuetify/directives';
import { createAppVuetify } from '@/options_page/vuetify';

const SRC = path.resolve(__dirname, '../../src');

const kebabCase = pascal => pascal.replace(/\B([A-Z])/g, '-$1').toLowerCase();

// src/statics holds files copied into the build as they are (manifest, locales, lib/global.js), not templates.
const sources = fs
  .readdirSync(SRC, { recursive: true })
  .filter(file => /\.(vue|[cm]?[jt]s)$/.test(file) && !file.startsWith(`statics${path.sep}`))
  .map(file => fs.readFileSync(path.join(SRC, file), 'utf8'));

// Only the PascalCase form can also be a TypeScript type argument (`Array<VNode>`), whose `<`
// follows an identifier or a closing bracket; text can run straight into either form of a tag.
const tagsIn = src =>
  [...src.matchAll(/<(v-[a-z-]+)|(?<![\w$.)\]])<(V[A-Z][A-Za-z]*)/g)].map(m => kebabCase(m[1] ?? m[2]));

const usedTags = new Set(sources.flatMap(tagsIn));

test('reads tags, not type arguments', () => {
  expect(
    tagsIn(
      '<v-btn /> <VCard> Save<v-icon> const a: Array<VNode> = ref<VForm | null>(null); f<VKey>(); x as Map<K>[]<VX>'
    )
  ).toEqual(['v-btn', 'v-card', 'v-icon']);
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
