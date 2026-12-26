/**
 * The options pages draw icons as SVG paths through Vuetify aliases, with no icon font (#128).
 * In a production build a `$name` with no alias draws no icon (a <v-icon> shows its text instead) and a
 * name without `$` draws an invalid path, both without a warning, so this checks every icon name in src.
 */
import fs from 'fs';
import path from 'path';
import { mount } from '@vue/test-utils';
import { parse } from 'vue/compiler-sfc';
import type { SFCTemplateBlock } from 'vue/compiler-sfc';
import { aliases } from 'vuetify/iconsets/mdi-svg';
import { createAppVuetify } from '@/options_page/vuetify';
import { appIcons } from '@/options_page/icons';

const SRC = path.resolve(__dirname, '../../src');

// src/statics holds files copied into the build as they are, not templates.
const sources = fs
  .readdirSync(SRC, { recursive: true, encoding: 'utf8' })
  .filter(file => /\.(vue|[cm]?[jt]s)$/.test(file) && !file.startsWith(`statics${path.sep}`))
  .map(file => [file, fs.readFileSync(path.join(SRC, file), 'utf8')] as const);
// Only templates name icons: no render function or script in src draws a <v-icon>.
const templates = sources.filter(([file]) => file.endsWith('.vue'));

// Vue's template AST node types (@vue/compiler-core's NodeTypes).
const ELEMENT = 1;
const TEXT = 2;
const INTERPOLATION = 5;
const ATTRIBUTE = 6;
const DIRECTIVE = 7;

type TemplateNode = NonNullable<SFCTemplateBlock['ast']>['children'][number];
type ExpressionNode = Extract<TemplateNode, { type: typeof INTERPOLATION }>['content'];

// `parse` makes only simple expressions; the compound ones, which have no `content`, come from later transforms.
const source = (expression: ExpressionNode) => (expression as Extract<ExpressionNode, { content: string }>).content;

const isVuetify = (tag: string) => /^(v-[a-z-]+|V[A-Z]\w*)$/.test(tag);
// `icon`, `prepend-icon`, `appendIcon`, ..., but not `data-icon` or `aria-icon`.
const isIconProp = (name: string) => /^(?!data-|aria-)(\w+-)*icon$/i.test(name.replace(/\B([A-Z])/g, '-$1'));
const stringLiterals = (expression: string) => [...expression.matchAll(/(['"`])((?:\\.|(?!\1).)*)\1/g)].map(m => m[2]);

/**
 * Every icon name a template gives literally: a `<v-icon>` body (`$openInNew`, `{{ on ? '$eye' : '$eyeOff' }}`)
 * and a Vuetify component's `icon`, `prepend-icon`, ... prop, static or bound. Each entry is the text it
 * came from and the names in it. A bound expression with no string literal (`:icon="item.icon"`) yields
 * no entry: dynamic names aren't checked.
 */
function iconUses(src: string) {
  const uses: { text: string; names: string[] }[] = [];
  const visit = (node: TemplateNode) => {
    if (node.type !== ELEMENT) return;
    if (isVuetify(node.tag)) {
      for (const prop of node.props) {
        if (prop.type === ATTRIBUTE && isIconProp(prop.name) && prop.value) {
          uses.push({ text: prop.value.content, names: [prop.value.content] });
        } else if (prop.type === DIRECTIVE && prop.name === 'bind' && prop.arg && isIconProp(source(prop.arg))) {
          const text = prop.exp ? source(prop.exp) : '';
          const names = stringLiterals(text);
          if (names.length) uses.push({ text, names });
        }
      }
    }
    if (/^(v-icon|VIcon)$/.test(node.tag)) {
      for (const child of node.children) {
        if (child.type === TEXT && child.content.trim()) {
          uses.push({ text: child.content.trim(), names: [child.content.trim()] });
        } else if (child.type === INTERPOLATION) {
          const text = source(child.content);
          const names = stringLiterals(text);
          if (names.length) uses.push({ text, names });
        }
      }
    }
    node.children.forEach(visit);
  };
  parse(src).descriptor.template?.ast!.children.forEach(visit);
  return uses;
}

const uses = templates.flatMap(([, src]) => iconUses(src));
const used = new Set(
  uses
    .flatMap(use => use.names)
    .filter(name => name.startsWith('$'))
    .map(name => name.slice(1))
);
const vuetify = createAppVuetify();

test('reads icon names from bodies and props, static or bound', () => {
  expect(
    iconUses(`<template>
      <v-icon end>$openInNew</v-icon> <v-icon>{{ on ? '$eye' : 'eyeOff' }}</v-icon> <VIcon>close</VIcon>
      <v-btn icon prepend-icon='$menu' :append-icon="a > b ? '$eye' : '$close'" v-bind:icon="'$next'" />
      <v-text-field appendInnerIcon="$info" data-icon="x" :icon="item.icon" v-bind="props" />
      <app-suggest icon="a.png" /> <p>$notAnIcon</p>
    </template>`).map(use => use.names)
  ).toEqual([['$openInNew'], ['$eye', 'eyeOff'], ['close'], ['$menu'], ['$eye', '$close'], ['$next'], ['$info']]);
});

test('every icon src uses is an SVG alias', () => {
  expect(used.size).toBeGreaterThan(0);

  for (const name of used) {
    expect(vuetify.icons.aliases[name], name).toMatch(/^svg:M/);
  }
});

test('every icon name in src is a $alias', () => {
  expect(uses.flatMap(use => use.names).filter(name => !/^\$\w+$/.test(name))).toEqual([]);
});

// Vuetify's own components draw these aliases, wherever no template names them.
test('every alias is an SVG path', () => {
  expect(
    Object.entries(vuetify.icons.aliases).filter(
      ([, icon]) => !Array.isArray(icon) && !(typeof icon === 'string' && icon.startsWith('svg:M'))
    )
  ).toEqual([]);
});

test('every app icon is used', () => {
  expect(Object.keys(appIcons).filter(name => !used.has(name))).toEqual([]);
});

test('no app icon replaces or repeats one of Vuetify', () => {
  const vuetifyPaths = new Set(Object.values(aliases));

  expect(Object.entries(appIcons).filter(([name, svg]) => name in aliases || vuetifyPaths.has(svg))).toEqual([]);
});

// After a quote, `>` or space, so the `vuetify/iconsets/mdi-svg` import doesn't count.
test('no source names an icon-font class, which nothing would draw', () => {
  expect(sources.filter(([, src]) => /['"`>\s]mdi-/.test(src)).map(([file]) => file)).toEqual([]);
});

test('an app icon renders its path as an SVG', () => {
  const wrapper = mount({ template: '<v-icon>$openInNew</v-icon>' }, { global: { plugins: [vuetify] } });

  expect(wrapper.find('svg path').attributes('d')).toBe(appIcons.openInNew.slice('svg:'.length));
});
