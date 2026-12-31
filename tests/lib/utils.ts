import { inspect } from 'node:util';

import typescriptEslintParser from '@typescript-eslint/parser';
import * as eslintScope from 'eslint-scope';
import * as espree from 'espree';
import * as estraverse from 'estraverse';
import lodash from 'lodash';
import { assert, describe, expect, it } from 'vitest';

import * as utils from '../../lib/utils.ts';
import type {
  ArrayExpression,
  ArrowFunctionExpression,
  AssignmentExpression,
  AssignmentPattern,
  BlockStatement,
  CallExpression,
  ExpressionStatement,
  FunctionDeclaration,
  FunctionExpression,
  Identifier,
  IfStatement,
  Literal,
  MemberExpression,
  ObjectExpression,
  Program,
  Property,
  SpreadElement,
  VariableDeclaration,
} from 'estree';
import type { Rule, Scope } from 'eslint';
import type { RuleInfo } from '../../lib/types.ts';

type MockRuleInfo = {
  create: {
    id?: { name: string };
    type: string;
  };
  meta?:
    | {
        type: string;
      }
    | undefined;
  isNewStyle: boolean;
};

describe('utils', () => {
  describe('getSettings', () => {
    function generateSettings(
      eslintSettings: Record<string, unknown>[],
      otherSettings: Record<string, unknown>[],
    ): Record<string, unknown>[] {
      return eslintSettings.flatMap((eslintSetting) =>
        otherSettings.map((otherSetting) => ({
          ...eslintSetting,
          ...otherSetting,
        })),
      );
    }

    const OTHER_PLUGIN_SETTINGS: Record<string, unknown>[] = [
      {},
      { 'other-plugin': {} },
      { 'other-plugin': { ruleTesterConstructors: ['CustomRuleTester'] } },
      { 'other-plugin': { ruleTesterConstructors: [/RuleTester$/] } },
      { 'other-plugin': { ruleTesterConstructors: ['createRuleTester'] } },
      { 'other-plugin': { ruleTesterConstructors: [/^createRuleTester/] } },
      { 'other-plugin': { unrelatedRule: ['CustomRuleTester'] } },
      { 'other-plugin': { unrelatedRule: [/^createRuleTester/] } },
      { 'other-plugin': { unrelatedRule: true } },
    ];
    describe('valid settings', () => {
      const ESLINT_PLUGIN_SETTINGS: Record<string, unknown>[] = [
        {},
        { 'eslint-plugin': {} },
        { 'eslint-plugin': { ruleTesterConstructors: ['CustomRuleTester'] } },
        { 'eslint-plugin': { ruleTesterConstructors: [/RuleTester$/] } },
        { 'eslint-plugin': { ruleTesterConstructors: ['createRuleTester'] } },
        {
          'eslint-plugin': { ruleTesterConstructors: [/^createRuleTester/] },
        },
      ];

      const CASES = generateSettings(
        ESLINT_PLUGIN_SETTINGS,
        OTHER_PLUGIN_SETTINGS,
      );

      CASES.forEach((settings) => {
        it(
          JSON.stringify(settings, (_key, value) =>
            value instanceof RegExp ? value.toString() : value,
          ),
          () => {
            expect(utils.getSettings(settings)).toEqual(
              settings['eslint-plugin'] ?? {},
            );
          },
        );
      });
    });

    describe('invalid settings', () => {
      describe('eslint-plugin is null', () => {
        const CASES = generateSettings(
          [{ 'eslint-plugin': null }],
          OTHER_PLUGIN_SETTINGS,
        );

        CASES.forEach((settings) => {
          it(
            JSON.stringify(settings, (_key, value) =>
              value instanceof RegExp ? value.toString() : value,
            ),
            () => {
              expect(() => utils.getSettings(settings)).toThrow(
                'Invalid eslint-plugin settings: expected an object but got null',
              );
            },
          );
        });
      });

      describe('eslint-plugin is wrong type', () => {
        const ESLINT_PLUGIN_SETTINGS: Record<string, unknown>[] = [
          { 'eslint-plugin': [] },
          { 'eslint-plugin': 1 },
          { 'eslint-plugin': true },
          { 'eslint-plugin': 'foo' },
        ];
        const CASES = generateSettings(
          ESLINT_PLUGIN_SETTINGS,
          OTHER_PLUGIN_SETTINGS,
        );

        CASES.forEach((settings) => {
          it(
            JSON.stringify(settings, (_key, value) =>
              value instanceof RegExp ? value.toString() : value,
            ),
            () => {
              const raw = settings['eslint-plugin'];
              expect(() => utils.getSettings(settings)).toThrow(
                `Invalid eslint-plugin settings: expected an object but got ${Array.isArray(raw) ? 'array' : typeof raw}`,
              );
            },
          );
        });
      });

      describe('invalid keys', () => {
        const ESLINT_PLUGIN_SETTINGS: Record<string, unknown>[] = [
          { 'eslint-plugin': { invalidKey1: true, invalidKey2: 'foo' } },
          {
            'eslint-plugin': {
              invalidKey1: true,
              invalidKey2: 'foo',
              ruleTesterConstructors: ['CustomRuleTester'],
            },
          },
          {
            'eslint-plugin': {
              invalidKey1: true,
              invalidKey2: 'foo',
              ruleTesterConstructors: [/RuleTester$/],
            },
          },
          {
            'eslint-plugin': {
              invalidKey1: true,
              invalidKey2: 'foo',
              ruleTesterConstructors: ['createRuleTester'],
            },
          },
          {
            'eslint-plugin': {
              invalidKey1: true,
              invalidKey2: 'foo',
              ruleTesterConstructors: [/^createRuleTester/],
            },
          },
        ];
        const CASES = generateSettings(
          ESLINT_PLUGIN_SETTINGS,
          OTHER_PLUGIN_SETTINGS,
        );

        CASES.forEach((settings) => {
          it(
            JSON.stringify(settings, (_key, value) =>
              value instanceof RegExp ? value.toString() : value,
            ),
            () => {
              expect(() => utils.getSettings(settings)).toThrow(
                'Invalid eslint-plugin setting(s): invalidKey1, invalidKey2',
              );
            },
          );
        });
      });
    });
  });

  describe('validateSettings', () => {
    describe('valid settings', () => {
      const CASES: Partial<Record<keyof utils.Settings, unknown>>[] = [
        {},
        { ruleTesterConstructors: ['CustomRuleTester'] },
        { ruleTesterConstructors: [/RuleTester$/] },
        { ruleTesterConstructors: ['createRuleTester'] },
        { ruleTesterConstructors: [/^createRuleTester/] },
      ];

      CASES.forEach((settings) => {
        it(
          JSON.stringify(settings, (_key, value) =>
            value instanceof RegExp ? value.toString() : value,
          ),
          () => {
            expect(() => utils.validateSettings(settings)).not.toThrow();
          },
        );
      });
    });

    describe('invalid settings', () => {
      describe('ruleTesterConstructors', () => {
        describe('type of option', () => {
          const CASES: Partial<Record<keyof utils.Settings, unknown>>[] = [
            { ruleTesterConstructors: undefined },
            { ruleTesterConstructors: null },
            { ruleTesterConstructors: 1 },
            { ruleTesterConstructors: true },
            { ruleTesterConstructors: 'foo' },
            { ruleTesterConstructors: {} },
          ];

          CASES.forEach((settings) => {
            it(JSON.stringify(settings), () => {
              expect(() => utils.validateSettings(settings)).toThrow(
                'ruleTesterConstructors: The setting is not an array',
              );
            });
          });
        });

        describe('type in array', () => {
          const CASES: Partial<Record<keyof utils.Settings, unknown>>[] = [
            { ruleTesterConstructors: [null] },
            { ruleTesterConstructors: [1] },
            { ruleTesterConstructors: [true] },
            { ruleTesterConstructors: [undefined] },
            { ruleTesterConstructors: [{}] },
          ];

          CASES.forEach((settings) => {
            it(JSON.stringify(settings), () => {
              expect(() => utils.validateSettings(settings)).toThrow(
                'ruleTesterConstructors: Element at index 0 is neither a string nor a RegExp',
              );
            });
          });
        });

        it('should reject empty array', () => {
          expect(() =>
            utils.validateSettings({ ruleTesterConstructors: [] }),
          ).toThrow(
            'ruleTesterConstructors: The array must have at least one constructor',
          );
        });
      });
    });
  });

  describe('getRuleInfo', () => {
    describe('the file does not have a valid rule (CJS)', () => {
      [
        '',
        'module.exports;',
        'module.exports = foo;',
        'const foo = {}; module.exports = foo;',
        'const foo = function() { return {}; }; module.exports = foo;',
        'const foo = 123; module.exports = foo;',
        'module.boop = function(context) { return {};};',
        'exports = function(context) { return {};};',
        'module.exports = function* (context) { return {}; };',
        'module.exports = async function (context) { return {};};',
        'module.exports = {};',
        'module.exports = { meta: {} }',
        'module.exports = { create: {} }',
        'module.exports = { create: foo }',
        'module.exports = { create: function* foo() {} }',
        'module.exports = { create: async function foo() {} }',
        'module.exports = { create, meta }',
        'module.exports = { create: getCreate(), meta: getMeta() }',

        // Function-style rule but missing object return.
        'module.exports = (context) => { }',
        'module.exports = (context) => { return; }',
        'module.exports = (context) => { return 123; }',
        'module.exports = (context) => { return FOO; }',
        'module.exports = function foo(context) { }',
        'module.exports = (context) => { }',
        'exports.meta = {}; module.exports = (context) => { }',
        'module.exports = (context) => { }; module.exports.meta = {};',

        // Function-style rule but missing context parameter.
        'module.exports = () => { return {}; }',
        'module.exports = (foo, bar) => { return {}; }',

        // Correct TypeScript helper structure but we don't support CJS for TypeScript rules:
        'module.exports = createESLintRule({ create() {}, meta: {} });',
        'module.exports = util.createRule({ create() {}, meta: {} });',
        'module.exports = ESLintUtils.RuleCreator(docsUrl)({ create() {}, meta: {} });',

        // Named export of a rule, only supported in ESM within this plugin
        'module.exports.rule = { create: function() {} };',
        'exports.rule = { create: function() {} };',
        'const rule = { create: function() {} }; module.exports.rule = rule;',
        'const rule = { create: function() {} }; exports.rule = rule;',
      ].forEach((noRuleCase) => {
        it(`returns null for ${noRuleCase}`, () => {
          const ast = espree.parse(noRuleCase, {
            ecmaVersion: 8,
            range: true,
          }) as unknown as Program;
          const scopeManager = eslintScope.analyze(ast);
          assert.isNull(
            utils.getRuleInfo({ ast, scopeManager }),
            'Expected no rule to be found',
          );
        });
      });
    });

    describe('the file does not have a valid rule (ESM)', () => {
      [
        '',
        'export default { foo: {} }',
        'const foo = {}; export default foo',
        'const foo = 123; export default foo',
        'const foo = function(){}; export default foo',

        // Exports function but no object return inside function.
        'export default function (context) { }',
        'export default function (context) { return; }',
        'export default function (context) { return 123; }',
        'export default function (context) { return FOO; }',

        // Function-style rule but missing context parameter.
        'export default function () { return {}; }',
        'export default function (foo, bar) { return {}; }',

        // named export of functions
        // refs: https://github.com/eslint-community/eslint-plugin-eslint-plugin/issues/450
        'export function foo(options) { return {}; }',
        'export async function foo(options) { return {}; }',
        'export const foo = function (options) { return {}; }',
        'export const foo = (options) => { return {}; }',
        'export function foo(options) { return; }',
        'export function foo({opt1, opt2}) { return {}; }',

        // Incorrect TypeScript helper structure:
        'export default foo()({ create() {}, meta: {} });',
        'export default foo().bar({ create() {}, meta: {} });',
        'export default foo.bar.baz({ create() {}, meta: {} });',
        'export default foo(123);',
        'export default foo.bar(123);',
        'export default foo.bar()(123);',
      ].forEach((noRuleCase) => {
        it(`returns null for ${noRuleCase}`, () => {
          const ast = espree.parse(noRuleCase, {
            ecmaVersion: 8,
            range: true,
            sourceType: 'module',
          }) as unknown as Program;
          const scopeManager = eslintScope.analyze(ast);
          assert.isNull(
            utils.getRuleInfo({ ast, scopeManager }),
            'Expected no rule to be found',
          );
        });
      });
    });

    describe('the file does not have a valid rule (TypeScript + TypeScript parser + ESM)', () => {
      [
        // Incorrect TypeScript helper structure:
        'export default foo()<Options, MessageIds>({ create() {}, meta: {} });',
        'export default foo().bar<Options, MessageIds>({ create() {}, meta: {} });',
        'export default foo.bar.baz<Options, MessageIds>({ create() {}, meta: {} });',
        'export default foo<Options, MessageIds>(123);',
        'export default foo.bar<Options, MessageIds>(123);',
        'export default foo.bar()<Options, MessageIds>(123);',
        'const notRule = foo(); export default notRule;',
        'const notRule = function(){}; export default notRule;',
        'const notRule = {}; export default notRule;',
        'const notRule = {}; export = notRule;',
        'const notRule: Rule.RuleModule = {}; export = notRule;',
        'export = {};',
      ].forEach((noRuleCase) => {
        it(`returns null for ${noRuleCase}`, () => {
          const ast = typescriptEslintParser.parse(noRuleCase, {
            ecmaVersion: 8,
            range: true,
            sourceType: 'module',
          }) as unknown as Program;
          const scopeManager = eslintScope.analyze(ast);
          assert.isNull(
            utils.getRuleInfo({ ast, scopeManager }),
            'Expected no rule to be found',
          );
        });
      });
    });

    describe('the file does not have a valid rule (TypeScript + TypeScript parser + CJS)', () => {
      [
        // Correct TypeScript helper structure but we don't support CJS for TypeScript rules:
        'module.exports = createESLintRule<Options, MessageIds>({ create() {}, meta: {} });',
        'module.exports = util.createRule<Options, MessageIds>({ create() {}, meta: {} });',
        'module.exports = ESLintUtils.RuleCreator(docsUrl)<Options, MessageIds>({ create() {}, meta: {} });',
      ].forEach((noRuleCase) => {
        it(`returns null for ${noRuleCase}`, () => {
          const ast = typescriptEslintParser.parse(noRuleCase, {
            range: true,
            sourceType: 'script',
          }) as unknown as Program;
          const scopeManager = eslintScope.analyze(ast);
          assert.isNull(
            utils.getRuleInfo({ ast, scopeManager }),
            'Expected no rule to be found',
          );
        });
      });
    });

    describe('the file has a valid rule (TypeScript + TypeScript parser + ESM)', () => {
      const CASES: Record<string, MockRuleInfo> = {
        // Util function only
        'export default createESLintRule<Options, MessageIds>({ create() {}, meta: {} });':
          {
            create: { type: 'FunctionExpression' },
            meta: { type: 'ObjectExpression' },
            isNewStyle: true,
          },
        'export default createESLintRule<{}>({ create() {}, meta: {} });': {
          create: { type: 'FunctionExpression' },
          meta: { type: 'ObjectExpression' },
          isNewStyle: true,
        },
        'export default createESLintRule({ create() {}, meta: {} });': {
          create: { type: 'FunctionExpression' },
          meta: { type: 'ObjectExpression' },
          isNewStyle: true,
        },
        'const create = context => {}; const meta = {}; export default createESLintRule({ create, meta });':
          {
            create: { type: 'ArrowFunctionExpression' },
            meta: { type: 'ObjectExpression' },
            isNewStyle: true,
          },
        'const rule = createESLintRule({ create() {}, meta: {} }); export default rule;':
          {
            create: { type: 'FunctionExpression' },
            meta: { type: 'ObjectExpression' },
            isNewStyle: true,
          },

        // No helper.
        'export default { create() {}, meta: {} };': {
          create: { type: 'FunctionExpression' },
          meta: { type: 'ObjectExpression' },
          isNewStyle: true,
        },
        // No helper, `export =` syntax.
        'export = { create() {}, meta: {} };': {
          create: { type: 'FunctionExpression' },
          meta: { type: 'ObjectExpression' },
          isNewStyle: true,
        },
        // No helper, variable.
        'const rule = { create() {}, meta: {} }; export default rule;': {
          create: { type: 'FunctionExpression' },
          meta: { type: 'ObjectExpression' },
          isNewStyle: true,
        },
        // No helper, exported variable.
        'export const rule = { create() {}, meta: {} };': {
          create: { type: 'FunctionExpression' },
          meta: { type: 'ObjectExpression' },
          isNewStyle: true,
        },
        // no helper, variable with type.
        'const rule: Rule.RuleModule = { create() {}, meta: {} }; export default rule;':
          {
            create: { type: 'FunctionExpression' },
            meta: { type: 'ObjectExpression' },
            isNewStyle: true,
          },
        // no helper, exported variable with type.
        'export const rule: Rule.RuleModule = { create() {}, meta: {} };': {
          create: { type: 'FunctionExpression' },
          meta: { type: 'ObjectExpression' },
          isNewStyle: true,
        },
        // no helper, exported reference with type.
        'const rule: Rule.RuleModule = { create() {}, meta: {} }; export {rule};':
          {
            create: { type: 'FunctionExpression' },
            meta: { type: 'ObjectExpression' },
            isNewStyle: true,
          },
        // no helper, exported aliased reference with type.
        'const foo: Rule.RuleModule = { create() {}, meta: {} }; export {foo as rule};':
          {
            create: { type: 'FunctionExpression' },
            meta: { type: 'ObjectExpression' },
            isNewStyle: true,
          },
        // no helper, exported variable with type in multiple declarations
        'export const foo = 5, rule: Rule.RuleModule = { create() {}, meta: {} };':
          {
            create: { type: 'FunctionExpression' },
            meta: { type: 'ObjectExpression' },
            isNewStyle: true,
          },
        // No helper, variable, `export =` syntax.
        'const rule = { create() {}, meta: {} }; export = rule;': {
          create: { type: 'FunctionExpression' },
          meta: { type: 'ObjectExpression' },
          isNewStyle: true,
        },
        // No helper, variable with type, `export =` syntax.
        'const rule: Rule.RuleModule = { create() {}, meta: {} }; export = rule;':
          {
            create: { type: 'FunctionExpression' },
            meta: { type: 'ObjectExpression' },
            isNewStyle: true,
          },
        // Helper, variable, `export =` syntax.
        'const rule = createESLintRule({ create() {}, meta: {} }); export = rule;':
          {
            create: { type: 'FunctionExpression' },
            meta: { type: 'ObjectExpression' },
            isNewStyle: true,
          },
        // Helper, variable with type, `export =` syntax.
        'const rule: Rule.RuleModule = createESLintRule({ create() {}, meta: {} }); export = rule;':
          {
            create: { type: 'FunctionExpression' },
            meta: { type: 'ObjectExpression' },
            isNewStyle: true,
          },
        // Helper, `export =` syntax.
        'export = createESLintRule({ create() {}, meta: {} });': {
          create: { type: 'FunctionExpression' },
          meta: { type: 'ObjectExpression' },
          isNewStyle: true,
        },

        // Util function with "{} as const".
        'export default createESLintRule({ create() {}, meta: {} as const });':
          {
            create: { type: 'FunctionExpression' },
            meta: { type: 'ObjectExpression' },
            isNewStyle: true,
          },

        // Util function from util object
        'export default util.createRule<Options, MessageIds>({ create() {}, meta: {} });':
          {
            create: { type: 'FunctionExpression' },
            meta: { type: 'ObjectExpression' },
            isNewStyle: true,
          },
        'export default util.createRule({ create() {}, meta: {} });': {
          create: { type: 'FunctionExpression' },
          meta: { type: 'ObjectExpression' },
          isNewStyle: true,
        },

        // Util function from util object with additional doc URL argument
        'export default ESLintUtils.RuleCreator(docsUrl)<Options, MessageIds>({ create() {}, meta: {} });':
          {
            create: { type: 'FunctionExpression' },
            meta: { type: 'ObjectExpression' },
            isNewStyle: true,
          },
        'export default ESLintUtils.RuleCreator(docsUrl)({ create() {}, meta: {} });':
          {
            create: { type: 'FunctionExpression' },
            meta: { type: 'ObjectExpression' },
            isNewStyle: true,
          },
      };

      Object.keys(CASES).forEach((ruleSource) => {
        it(ruleSource, () => {
          const ast = typescriptEslintParser.parse(ruleSource, {
            ecmaVersion: 6,
            range: true,
            sourceType: 'module',
          }) as unknown as Program;
          const scopeManager = eslintScope.analyze(ast);
          const ruleInfo = utils.getRuleInfo({ ast, scopeManager });
          assert(
            ruleInfo && lodash.isMatch(ruleInfo, CASES[ruleSource]),
            `Expected \n${inspect(ruleInfo)}\nto match\n${inspect(
              CASES[ruleSource],
            )}`,
          );
        });
      });
    });

    describe('the file has a valid rule (CJS)', () => {
      const CASES: Record<string, MockRuleInfo> = {
        'module.exports = { create: function foo() {} };': {
          create: { type: 'FunctionExpression', id: { name: 'foo' } }, // (This property will actually contain the AST node.)
          isNewStyle: true,
        },
        'module.exports = { create: () => { } };': {
          create: { type: 'ArrowFunctionExpression' },
          isNewStyle: true,
        },
        'module.exports = { create() {}, meta: { } };': {
          create: { type: 'FunctionExpression' },
          meta: { type: 'ObjectExpression' },
          isNewStyle: true,
        },
        'module.exports.create = function foo(context) {}; module.exports.meta = {}':
          {
            create: { type: 'FunctionExpression', id: { name: 'foo' } },
            meta: { type: 'ObjectExpression' },
            isNewStyle: true,
          },
        'exports.create = function foo() {}; exports.meta = {};': {
          create: { type: 'FunctionExpression', id: { name: 'foo' } },
          meta: { type: 'ObjectExpression' },
          isNewStyle: true,
        },
        'module.exports = { create: () => { } }; exports.create = function foo() {}; exports.meta = {};':
          {
            create: { type: 'ArrowFunctionExpression' },
            isNewStyle: true,
          },
        'exports.meta = {}; module.exports = { create: () => { } };': {
          create: { type: 'ArrowFunctionExpression' },
          isNewStyle: true,
        },
        'module.exports = { create: () => { } }; module.exports.meta = {};': {
          create: { type: 'ArrowFunctionExpression' },
          meta: { type: 'ObjectExpression' },
          isNewStyle: true,
        },
        'module.exports = { meta: {} }; module.exports.create = () => { };': {
          create: { type: 'ArrowFunctionExpression' },
          meta: { type: 'ObjectExpression' },
          isNewStyle: true,
        },
        'module.exports = { "meta": {} }; module.exports.create = () => { };': {
          create: { type: 'ArrowFunctionExpression' },
          meta: { type: 'ObjectExpression' },
          isNewStyle: true,
        },
        'module.exports = { create: (context) => { } }; exports.meta = {};': {
          create: { type: 'ArrowFunctionExpression' },
          isNewStyle: true,
        },
        'module.exports = function foo(context) { return {}; }': {
          create: { type: 'FunctionExpression', id: { name: 'foo' } },
          meta: undefined,
          isNewStyle: false,
        },
        'module.exports = function foo(slightlyDifferentContextName) { return {}; }':
          {
            create: { type: 'FunctionExpression', id: { name: 'foo' } },
            meta: undefined,
            isNewStyle: false,
          },
        'module.exports = function foo({ report }) { return {}; }': {
          create: { type: 'FunctionExpression', id: { name: 'foo' } },
          meta: undefined,
          isNewStyle: false,
        },
        'module.exports = (context) => { return {}; }': {
          create: { type: 'ArrowFunctionExpression' },
          meta: undefined,
          isNewStyle: false,
        },
        'module.exports = (context) => { if (foo) { return {}; } }': {
          create: { type: 'ArrowFunctionExpression' },
          meta: undefined,
          isNewStyle: false,
        },
        'exports.meta = {}; module.exports = (context) => { return {}; }': {
          create: { type: 'ArrowFunctionExpression' },
          meta: undefined,
          isNewStyle: false,
        },
        'module.exports = (context) => { return {}; }; module.exports.meta = {};':
          {
            create: { type: 'ArrowFunctionExpression' },
            meta: undefined,
            isNewStyle: false,
          },
        'const create = function(context) { return {}; }; const meta = {}; module.exports = { create, meta };':
          {
            create: { type: 'FunctionExpression' },
            meta: { type: 'ObjectExpression' },
            isNewStyle: true,
          },
        'const rule = { create() {}, meta: {} }; module.exports = rule;': {
          create: { type: 'FunctionExpression' },
          meta: { type: 'ObjectExpression' },
          isNewStyle: true,
        },
        'const rule = function(context) {return{};}; module.exports = rule;': {
          create: { type: 'FunctionExpression' },
          meta: undefined,
          isNewStyle: false,
        },
      };

      Object.keys(CASES).forEach((ruleSource) => {
        it(ruleSource, () => {
          const ast = espree.parse(ruleSource, {
            ecmaVersion: 6,
            range: true,
            sourceType: 'script',
          }) as unknown as Program;
          const scopeManager = eslintScope.analyze(ast);
          const ruleInfo = utils.getRuleInfo({ ast, scopeManager });
          assert(
            ruleInfo && lodash.isMatch(ruleInfo, CASES[ruleSource]),
            `Expected \n${inspect(ruleInfo)}\nto match\n${inspect(
              CASES[ruleSource],
            )}`,
          );
        });
      });
    });

    describe('the file has a valid rule (ESM)', () => {
      const CASES: Record<string, MockRuleInfo> = {
        // ESM (object style)
        'export default { create() {} }': {
          create: { type: 'FunctionExpression' },
          isNewStyle: true,
        },
        'export default { create() {}, meta: {} }': {
          create: { type: 'FunctionExpression' },
          meta: { type: 'ObjectExpression' },
          isNewStyle: true,
        },
        'const create = function(context) { return {}; }; const meta = {}; export default { create, meta }':
          {
            create: { type: 'FunctionExpression' },
            meta: { type: 'ObjectExpression' },
            isNewStyle: true,
          },
        'function create(context) { return {}; }; const meta = {}; export default { create, meta }':
          {
            create: { type: 'FunctionDeclaration' },
            meta: { type: 'ObjectExpression' },
            isNewStyle: true,
          },
        'const rule = { create() {}, meta: {} }; export default rule;': {
          create: { type: 'FunctionExpression' },
          meta: { type: 'ObjectExpression' },
          isNewStyle: true,
        },
        'const create = function() {}; const meta = {}; const rule = { create, meta }; export default rule;':
          {
            create: { type: 'FunctionExpression' },
            meta: { type: 'ObjectExpression' },
            isNewStyle: true,
          },
        'export const rule = { create() {}, meta: {} };': {
          create: { type: 'FunctionExpression' },
          meta: { type: 'ObjectExpression' },
          isNewStyle: true,
        },
        'const rule = { create() {}, meta: {} }; export {rule};': {
          create: { type: 'FunctionExpression' },
          meta: { type: 'ObjectExpression' },
          isNewStyle: true,
        },

        // ESM (function style)
        'export default function (context) { return {}; }': {
          create: { type: 'FunctionDeclaration' },
          isNewStyle: false,
        },
        'export default function (context) { if (foo) { return {}; } }': {
          create: { type: 'FunctionDeclaration' },
          meta: undefined,
          isNewStyle: false,
        },
        'export default (context) => { return {}; }': {
          create: { type: 'ArrowFunctionExpression' },
          meta: undefined,
          isNewStyle: false,
        },
        'const rule = function(context) {return {};}; export default rule;': {
          create: { type: 'FunctionExpression' },
          meta: undefined,
          isNewStyle: false,
        },
      };

      Object.keys(CASES).forEach((ruleSource) => {
        it(ruleSource, () => {
          const ast = espree.parse(ruleSource, {
            ecmaVersion: 6,
            range: true,
            sourceType: 'module',
          }) as unknown as Program;
          const scopeManager = eslintScope.analyze(ast);
          const ruleInfo = utils.getRuleInfo({ ast, scopeManager });
          assert(
            ruleInfo && lodash.isMatch(ruleInfo, CASES[ruleSource]),
            `Expected \n${inspect(ruleInfo)}\nto match\n${inspect(
              CASES[ruleSource],
            )}`,
          );
        });
      });
    });

    describe('the file has a valid rule (different scope options)', () => {
      for (const scopeOptions of [
        {
          ignoreEval: true,
          ecmaVersion: 6,
          sourceType: 'script',
          nodejsScope: true,
        },
        { ignoreEval: true, ecmaVersion: 6, sourceType: 'script' },
        { ignoreEval: true, ecmaVersion: 6, sourceType: 'module' },
      ] as eslintScope.AnalyzeOptions[]) {
        const ast = espree.parse(
          `
          const create = (context) => {};
          const meta = {};
          module.exports = { create, meta };
        `,
          { ecmaVersion: 6, range: true },
        ) as unknown as Program;
        const expected = {
          create: { type: 'ArrowFunctionExpression' },
          meta: { type: 'ObjectExpression' },
          isNewStyle: true,
        };
        it(`ScopeOptions: ${JSON.stringify(scopeOptions)}`, () => {
          const scopeManager = eslintScope.analyze(ast, scopeOptions);
          const ruleInfo = utils.getRuleInfo({ ast, scopeManager });
          assert(
            ruleInfo && lodash.isMatch(ruleInfo, expected),
            `Expected \n${inspect(ruleInfo)}\nto match\n${inspect(expected)}`,
          );
        });
      }
    });

    describe('the file has newer syntax', () => {
      const CASES: {
        source: string;
        options: { sourceType: 'script' | 'module' };
        expected: MockRuleInfo;
      }[] = [
        {
          source:
            'module.exports = function(context) { class Foo { @someDecorator() someProp }; return {}; };',
          options: { sourceType: 'script' },
          expected: {
            create: { type: 'FunctionExpression' },
            meta: undefined,
            isNewStyle: false,
          },
        },
        {
          source:
            'export default function(context) { class Foo { @someDecorator() someProp }; return {}; };',
          options: { sourceType: 'module' },
          expected: {
            create: { type: 'FunctionDeclaration' },
            meta: undefined,
            isNewStyle: false,
          },
        },
      ];
      for (const testCase of CASES) {
        describe(testCase.source, () => {
          it('does not throw with node type PropertyDefinition which is not handled by estraverse (estraverse is used for detecting the object return statement in a function-style rule).', () => {
            const ast = typescriptEslintParser.parse(
              testCase.source,
              testCase.options,
            ) as unknown as Program;
            const scopeManager = eslintScope.analyze(ast);
            const ruleInfo = utils.getRuleInfo({ ast, scopeManager });
            assert(
              ruleInfo && lodash.isMatch(ruleInfo, testCase.expected),
              `Expected \n${inspect(ruleInfo)}\nto match\n${inspect(
                testCase.expected,
              )}`,
            );
          });
        });
      }
    });
  });

  describe('getMetaDocsProperty', () => {
    function getDescriptionProperty(code: string) {
      const ast = espree.parse(code, {
        ecmaVersion: 2022,
        range: true,
        sourceType: 'script',
      }) as unknown as Program;
      const scopeManager = eslintScope.analyze(ast);
      const ruleInfo = utils.getRuleInfo({ ast, scopeManager });
      assert(ruleInfo);
      return utils.getMetaDocsProperty('description', ruleInfo, scopeManager);
    }

    const cases = [
      {
        name: "a require'd docs identifier",
        code: `
          const docs = require('./rule.docs.js');
          module.exports = { meta: { docs }, create() {} };
        `,
        docsMayHaveUnknownProperties: true,
        hasMetaProperty: false,
      },
      {
        name: 'a member expression',
        code: `
          const baseRule = require('./base-rule.js');
          module.exports = {
            meta: { docs: baseRule.meta.docs },
            create() {}
          };
        `,
        docsMayHaveUnknownProperties: true,
        hasMetaProperty: false,
      },
      {
        name: 'an object spreading an unknown value',
        code: `
          const baseRule = require('./base-rule.js');
          module.exports = {
            meta: { docs: { ...baseRule.meta.docs } },
            create() {}
          };
        `,
        docsMayHaveUnknownProperties: true,
        hasMetaProperty: false,
      },
      {
        name: 'a call expression',
        code: 'module.exports = { meta: { docs: getDocs() }, create() {} };',
        docsMayHaveUnknownProperties: true,
        hasMetaProperty: false,
      },
      {
        name: 'an explicit undefined value',
        code: 'module.exports = { meta: { docs: undefined }, create() {} };',
        docsMayHaveUnknownProperties: false,
        hasMetaProperty: false,
      },
      {
        name: 'an inline object with the property',
        code: `
          module.exports = {
            meta: { docs: { description: 'disallow foo' } },
            create() {}
          };
        `,
        docsMayHaveUnknownProperties: false,
        hasMetaProperty: true,
      },
      {
        name: 'a local object with the property',
        code: `
          const docs = { description: 'disallow foo' };
          module.exports = { meta: { docs }, create() {} };
        `,
        docsMayHaveUnknownProperties: false,
        hasMetaProperty: true,
      },
      {
        name: 'an empty inline object',
        code: 'module.exports = { meta: { docs: {} }, create() {} };',
        docsMayHaveUnknownProperties: false,
        hasMetaProperty: false,
      },
      {
        name: 'an empty local object',
        code: `
          const docs = {};
          module.exports = { meta: { docs }, create() {} };
        `,
        docsMayHaveUnknownProperties: false,
        hasMetaProperty: false,
      },
    ];

    for (const testCase of cases) {
      it(testCase.name, () => {
        const result = getDescriptionProperty(testCase.code);
        assert.strictEqual(
          result.docsMayHaveUnknownProperties,
          testCase.docsMayHaveUnknownProperties,
        );
        if (testCase.hasMetaProperty) {
          assert.ok(result.metaPropertyNode);
        } else {
          assert.strictEqual(result.metaPropertyNode, undefined);
        }
      });
    }
  });

  describe('getContextIdentifiers', () => {
    type ContextIdentifierMapFn = (ast: Program) => Identifier[];
    const CASES: Record<string, ContextIdentifierMapFn> = {
      'module.exports = context => { context; context; context; return {}; }'(
        ast,
      ) {
        const expression = (ast.body[0] as ExpressionStatement)
          .expression as AssignmentExpression;
        const blockStatement = (expression.right as ArrowFunctionExpression)
          .body as BlockStatement;
        return [
          (blockStatement.body[0] as ExpressionStatement)
            .expression as Identifier,
          (blockStatement.body[1] as ExpressionStatement)
            .expression as Identifier,
          (blockStatement.body[2] as ExpressionStatement)
            .expression as Identifier,
        ];
      },
      'module.exports = { meta: {}, create(context, foo = context) {} }'(ast) {
        const expression = (ast.body[0] as ExpressionStatement)
          .expression as AssignmentExpression;
        const functionExpression = (
          (expression.right as ObjectExpression).properties[1] as Property
        ).value as FunctionExpression;
        return [
          (functionExpression.params[1] as AssignmentPattern)
            .right as Identifier,
        ];
      },
      'module.exports = { meta: {}, create(notContext) { notContext; notContext; notContext; } }'(
        ast,
      ) {
        const expression = (ast.body[0] as ExpressionStatement)
          .expression as AssignmentExpression;
        const functionExpression = (
          (expression.right as ObjectExpression).properties[1] as Property
        ).value as FunctionExpression;
        return [
          (functionExpression.body.body[0] as ExpressionStatement)
            .expression as Identifier,
          (functionExpression.body.body[1] as ExpressionStatement)
            .expression as Identifier,
          (functionExpression.body.body[2] as ExpressionStatement)
            .expression as Identifier,
        ];
      },
      'const create = function(context) { context }; module.exports = { meta: {}, create };'(
        ast,
      ) {
        const declaration = ast.body[0] as VariableDeclaration;
        const functionExpression = declaration.declarations[0]
          .init as FunctionExpression;
        return [
          (functionExpression?.body.body[0] as ExpressionStatement)
            .expression as Identifier,
        ];
      },
    };

    Object.keys(CASES).forEach((ruleSource) => {
      it(ruleSource, () => {
        const ast = espree.parse(ruleSource, {
          ecmaVersion: 6,
          range: true,
        }) as unknown as Program;
        const scopeManager = eslintScope.analyze(ast, {
          ignoreEval: true,
          ecmaVersion: 6,
          sourceType: 'script',
          nodejsScope: true,
        });
        const identifiers = utils.getContextIdentifiers(scopeManager, ast);

        assert(
          identifiers instanceof Set,
          'getContextIdentifiers should return a Set',
        );
        assert.strictEqual(
          identifiers.size,
          CASES[ruleSource](ast).length,
          'has the correct number of results',
        );
        [...identifiers].forEach((identifier, index) => {
          assert.strictEqual(identifier, CASES[ruleSource](ast)[index]);
        });
      });
    });
  });

  describe('getKeyName', () => {
    const CASES: Record<
      string,
      | string
      | null
      | {
          getNode: (ast: Program) => Property | SpreadElement;
          result: string;
          resultWithoutScope?: string | null;
        }
    > = {
      '({ foo: 1 })': 'foo',
      '({ "foo": 1 })': 'foo',
      '({ ["foo"]: 1 })': 'foo',
      '({ [`foo`]: 1 })': 'foo',
      '({ foo() {} })': 'foo',
      '({ "foo"() {} })': 'foo',
      '({ ["foo"]() {} })': 'foo',
      '({ [`foo`]() {} })': 'foo',
      '({ 5: 1 })': '5',
      '({ 0x123: 1 })': '291',
      '({ [foo]: 1 })': null,
      '({ [tag`foo`]: 1 })': null,
      '({ ["foo" + "bar"]: 1 })': null,
      '({ [key]: 1 })': null,
      'const key = "foo"; ({ [key]: 1 });': {
        getNode(ast) {
          const expression = (ast.body[1] as ExpressionStatement)
            .expression as ObjectExpression;
          return expression.properties[0];
        },
        result: 'foo',
        resultWithoutScope: null,
      },
    };
    Object.keys(CASES).forEach((objectSource) => {
      it(objectSource, () => {
        const ast = espree.parse(objectSource, {
          ecmaVersion: 6,
          range: true,
        }) as unknown as Program;
        const scopeManager = eslintScope.analyze(ast, {
          ignoreEval: true,
          ecmaVersion: 6,
          sourceType: 'script',
          nodejsScope: true,
        });

        const caseInfo = CASES[objectSource];
        if (typeof caseInfo === 'object' && caseInfo !== null) {
          // Object-style test case used when we need to specify additional information for this test case.
          assert.strictEqual(
            utils.getKeyName(
              caseInfo.getNode(ast),
              scopeManager.globalScope ?? undefined,
            ),
            caseInfo.result,
          );

          if (
            Object.prototype.hasOwnProperty.call(caseInfo, 'resultWithoutScope')
          ) {
            // Ensure the behavior is correct when `scope` is omitted from the parameters.
            assert.strictEqual(
              utils.getKeyName(caseInfo.getNode(ast)),
              caseInfo.resultWithoutScope,
            );
          }
        } else {
          const expression = (ast.body[0] as ExpressionStatement)
            .expression as ObjectExpression;
          assert.strictEqual(
            utils.getKeyName(
              expression.properties[0],
              scopeManager.globalScope ?? undefined,
            ),
            caseInfo,
          );
        }
      });
    });

    const CASES_ES9: Record<string, string | null> = {
      '({ ...foo })': null,
    };
    Object.keys(CASES_ES9).forEach((objectSource) => {
      it(objectSource, () => {
        const ast = espree.parse(objectSource, {
          ecmaVersion: 9,
          range: true,
        }) as unknown as Program;

        const expression = (ast.body[0] as ExpressionStatement)
          .expression as ObjectExpression;
        assert.strictEqual(
          utils.getKeyName(expression.properties[0]),
          CASES_ES9[objectSource],
        );
      });
    });
  });

  describe('getTestInfo', () => {
    const otherPluginsSettings: Record<string, unknown>[] = [
      { 'other-plugin': {} },
      { 'other-plugin': { ruleTesterConstructors: ['CustomRuleTester'] } },
      { 'other-plugin': { ruleTesterConstructors: [/RuleTester$/] } },
      { 'other-plugin': { ruleTesterConstructors: ['createRuleTester'] } },
      { 'other-plugin': { ruleTesterConstructors: [/^createRuleTester/] } },
      { 'other-plugin': { unrelatedRule: ['CustomRuleTester'] } },
      { 'other-plugin': { unrelatedRule: true } },
    ];

    describe('the file does not have valid tests', () => {
      [
        '',
        'module.exports = context => { context.report(foo); return {}; };',
        'new (require("eslint").NotRuleTester).run(foo, bar, { valid: [] })',
        'new NotRuleTesterClass().run(foo, bar, { valid: [] })',
        'new RuleTester()',
        'const foo = new RuleTester; bar.run(foo, bar, { valid: [] })',
        'new RuleTester().run()',
        'new RuleTester().run(foo)',
        'new RuleTester().run(foo, bar)',
        'new RuleTester().run(foo, bar, notAnObject)',
        'new CustomRuleTester().run()',
        'new CustomRuleTester().run(foo)',
        'new CustomRuleTester().run(foo, bar)',
        'new CustomRuleTester().run(foo, bar, notAnObject)',
        'createRuleTester().run()',
        'createRuleTester().run(foo)',
        'createRuleTester().run(foo, bar)',
        'createRuleTester().run(foo, bar, notAnObject)',
        'createRuleTesterWith().run()',
        'createRuleTesterWith().run(foo)',
        'createRuleTesterWith().run(foo, bar)',
        'createRuleTesterWith().run(foo, bar, notAnObject)',
      ].forEach((noTestsCase) => {
        [
          {},
          { 'eslint-plugin': {} },
          { 'eslint-plugin': { ruleTesterConstructors: ['CustomRuleTester'] } },
          { 'eslint-plugin': { ruleTesterConstructors: [/RuleTester$/] } },
          { 'eslint-plugin': { ruleTesterConstructors: ['createRuleTester'] } },
          {
            'eslint-plugin': { ruleTesterConstructors: [/^createRuleTester/] },
          },
          ...otherPluginsSettings,
        ].forEach((settings: Record<string, unknown>) => {
          it(`returns no tests for ${noTestsCase} and options ${JSON.stringify(settings, (_key, value) => (value instanceof RegExp ? value.toString() : value))}`, () => {
            const ast = espree.parse(noTestsCase, {
              ecmaVersion: 8,
              range: true,
            }) as unknown as Program;
            const scopeManager = eslintScope.analyze(ast, {
              ignoreEval: true,
              ecmaVersion: 6,
              sourceType: 'script',
              nodejsScope: true,
            });
            const context = {
              settings,
              sourceCode: {
                getDeclaredVariables:
                  scopeManager.getDeclaredVariables.bind(scopeManager),
              },
            } as unknown as Rule.RuleContext; // mock object
            assert.deepEqual(
              utils.getTestInfo(context, ast),
              [],
              'Expected no tests to be found',
            );
          });
        });
      });
    });

    const settingsDefault: Record<string, unknown>[] = [
      { 'eslint-plugin': { ruleTesterConstructors: [/RuleTester$/] } },
      ...otherPluginsSettings,
    ];
    const settingsCustomNew: Record<string, unknown>[] = [
      { 'eslint-plugin': { ruleTesterConstructors: ['CustomRuleTester'] } },
      { 'eslint-plugin': { ruleTesterConstructors: [/RuleTester$/] } },
    ];
    const settingsCustomCall: Record<string, unknown>[] = [
      {
        'eslint-plugin': {
          ruleTesterConstructors: ['createRuleTesterWithOptions'],
        },
      },
      { 'eslint-plugin': { ruleTesterConstructors: [/^createRuleTester/] } },
    ];
    describe('the file has valid tests', () => {
      const CASES: Record<
        string,
        { valid: number; invalid: number; settings: Record<string, unknown>[] }
      > = {
        'new RuleTester().run(bar, baz, { valid: [foo], invalid: [bar, baz] })':
          { valid: 1, invalid: 2, settings: settingsDefault },
        'var foo = new RuleTester(); foo.run(bar, baz, { valid: [foo], invalid: [bar] })':
          { valid: 1, invalid: 1, settings: settingsDefault },
        'var foo = new (require("eslint")).RuleTester; foo.run(bar, baz, { valid: [], invalid: [] })':
          { valid: 0, invalid: 0, settings: settingsDefault },
        'var foo = new bar.RuleTester; foo.run(bar, baz, { valid: [], invalid: [bar, baz] })':
          { valid: 0, invalid: 2, settings: settingsDefault },
        'var foo = new bar.RuleTester; foo.run(bar, baz, { valid: [,], invalid: [bar, , baz] })':
          { valid: 0, invalid: 2, settings: settingsDefault },
        [`
          var foo = new bar.RuleTester;
          describe('my tests', function () {
            foo.run(bar, baz, { valid: [,], invalid: [bar, , baz] })
          });
        `]: { valid: 0, invalid: 2, settings: settingsDefault },
        [`
          var foo = new bar.RuleTester;
          describe('my tests', () => {
            foo.run(bar, baz, { valid: [,], invalid: [bar, , baz] })
          });
        `]: { valid: 0, invalid: 2, settings: settingsDefault },
        [`
          var foo = new bar.RuleTester;
          describe('my tests', () => {
            describe('my tests', () => {
              describe('my tests', () => {
                describe('my tests', () => {
                  foo.run(bar, baz, { valid: [,], invalid: [bar, , baz] })
                });
              });
            });
          });
        `]: { valid: 0, invalid: 2, settings: settingsDefault },
        [`
          var foo = new bar.RuleTester();
          describe('my tests', () =>
            foo.run(bar, baz, { valid: [,], invalid: [bar, , baz] }));
        `]: { valid: 0, invalid: 2, settings: settingsDefault },
        [`
          var foo = new bar.RuleTester();
          if (eslintVersion >= 8)
            foo.run(bar, baz, { valid: [,], invalid: [bar, , baz] });
        `]: { valid: 0, invalid: 2, settings: settingsDefault },

        'new CustomRuleTester().run(bar, baz, { valid: [foo], invalid: [bar, baz] })':
          { valid: 1, invalid: 2, settings: settingsCustomNew },
        'var foo = new CustomRuleTester(); foo.run(bar, baz, { valid: [foo], invalid: [bar] })':
          { valid: 1, invalid: 1, settings: settingsCustomNew },
        'var foo = new (require("eslint")).CustomRuleTester; foo.run(bar, baz, { valid: [], invalid: [] })':
          { valid: 0, invalid: 0, settings: settingsCustomNew },
        'var foo = new bar.CustomRuleTester; foo.run(bar, baz, { valid: [], invalid: [bar, baz] })':
          { valid: 0, invalid: 2, settings: settingsCustomNew },
        'var foo = new bar.CustomRuleTester; foo.run(bar, baz, { valid: [,], invalid: [bar, , baz] })':
          { valid: 0, invalid: 2, settings: settingsCustomNew },
        [`
          var foo = new bar.CustomRuleTester;
          describe('my tests', function () {
            foo.run(bar, baz, { valid: [,], invalid: [bar, , baz] })
          });
        `]: { valid: 0, invalid: 2, settings: settingsCustomNew },
        [`
          var foo = new bar.CustomRuleTester;
          describe('my tests', () => {
            foo.run(bar, baz, { valid: [,], invalid: [bar, , baz] })
          });
        `]: { valid: 0, invalid: 2, settings: settingsCustomNew },
        [`
          var foo = new bar.CustomRuleTester;
          describe('my tests', () => {
            describe('my tests', () => {
              describe('my tests', () => {
                describe('my tests', () => {
                  foo.run(bar, baz, { valid: [,], invalid: [bar, , baz] })
                });
              });
            });
          });
        `]: { valid: 0, invalid: 2, settings: settingsCustomNew },
        [`
          var foo = new bar.CustomRuleTester();
          describe('my tests', () =>
            foo.run(bar, baz, { valid: [,], invalid: [bar, , baz] }));
        `]: { valid: 0, invalid: 2, settings: settingsCustomNew },
        [`
          var foo = new bar.CustomRuleTester();
          if (eslintVersion >= 8)
            foo.run(bar, baz, { valid: [,], invalid: [bar, , baz] });
        `]: { valid: 0, invalid: 2, settings: settingsCustomNew },

        'createRuleTesterWithOptions().run(bar, baz, { valid: [foo], invalid: [bar, baz] })':
          { valid: 1, invalid: 2, settings: settingsCustomCall },
        'var foo = createRuleTesterWithOptions(); foo.run(bar, baz, { valid: [foo], invalid: [bar] })':
          { valid: 1, invalid: 1, settings: settingsCustomCall },
        'var foo = (require("eslint")).createRuleTesterWithOptions(); foo.run(bar, baz, { valid: [], invalid: [] })':
          { valid: 0, invalid: 0, settings: settingsCustomCall },
        'var foo = bar.createRuleTesterWithOptions(); foo.run(bar, baz, { valid: [], invalid: [bar, baz] })':
          { valid: 0, invalid: 2, settings: settingsCustomCall },
        'var foo = bar.createRuleTesterWithOptions(); foo.run(bar, baz, { valid: [,], invalid: [bar, , baz] })':
          { valid: 0, invalid: 2, settings: settingsCustomCall },
        [`
          var foo = bar.createRuleTesterWithOptions();
          describe('my tests', function () {
            foo.run(bar, baz, { valid: [,], invalid: [bar, , baz] })
          });
        `]: { valid: 0, invalid: 2, settings: settingsCustomCall },
        [`
          var foo = bar.createRuleTesterWithOptions();
          describe('my tests', () => {
            foo.run(bar, baz, { valid: [,], invalid: [bar, , baz] })
          });
        `]: { valid: 0, invalid: 2, settings: settingsCustomCall },
        [`
          var foo = bar.createRuleTesterWithOptions();
          describe('my tests', () => {
            describe('my tests', () => {
              describe('my tests', () => {
                describe('my tests', () => {
                  foo.run(bar, baz, { valid: [,], invalid: [bar, , baz] })
                });
              });
            });
          });
        `]: { valid: 0, invalid: 2, settings: settingsCustomCall },
        [`
          var foo = bar.createRuleTesterWithOptions();
          describe('my tests', () =>
            foo.run(bar, baz, { valid: [,], invalid: [bar, , baz] }));
        `]: { valid: 0, invalid: 2, settings: settingsCustomCall },
        [`
          var foo = bar.createRuleTesterWithOptions();
          if (eslintVersion >= 8)
            foo.run(bar, baz, { valid: [,], invalid: [bar, , baz] });
        `]: { valid: 0, invalid: 2, settings: settingsCustomCall },
      };

      Object.keys(CASES).forEach((testSource) => {
        CASES[testSource].settings.forEach((settings) => {
          it(`${testSource} with options ${JSON.stringify(settings, (_key, value) => (value instanceof RegExp ? value.toString() : value))}`, () => {
            const ast = espree.parse(testSource, {
              ecmaVersion: 6,
              range: true,
            }) as unknown as Program;
            const scopeManager = eslintScope.analyze(ast, {
              ignoreEval: true,
              ecmaVersion: 6,
              sourceType: 'script',
              nodejsScope: true,
            });
            const context = {
              settings,
              sourceCode: {
                getDeclaredVariables:
                  scopeManager.getDeclaredVariables.bind(scopeManager),
              },
            } as unknown as Rule.RuleContext; // mock object
            const testInfo = utils.getTestInfo(context, ast);

            assert.strictEqual(
              testInfo.length,
              1,
              'Expected to find one test run',
            );

            assert.strictEqual(
              testInfo[0].valid.length,
              CASES[testSource].valid,
              `Expected ${CASES[testSource].valid} valid cases but got ${testInfo[0].valid.length}`,
            );

            assert.strictEqual(
              testInfo[0].invalid.length,
              CASES[testSource].invalid,
              `Expected ${CASES[testSource].invalid} invalid cases but got ${testInfo[0].invalid.length}`,
            );
          });
        });
      });
    });

    describe('the file has multiple test runs', () => {
      const CASES: Record<
        string,
        {
          runs: { valid: number; invalid: number }[];
          settings: Record<string, unknown>[];
        }
      > = {
        [`
          new RuleTester().run(foo, bar, { valid: [foo], invalid: [] });
          new RuleTester().run(foo, bar, { valid: [], invalid: [foo, bar] });
        `]: {
          runs: [
            { valid: 1, invalid: 0 },
            { valid: 0, invalid: 2 },
          ],
          settings: settingsDefault,
        },

        [`
          describe('one', function() {
            new RuleTester().run(foo, bar, { valid: [foo], invalid: [] });
          });

          describe('two', () => {
            new RuleTester().run(foo, bar, { valid: [], invalid: [foo, bar] });
          });
        `]: {
          runs: [
            { valid: 1, invalid: 0 },
            { valid: 0, invalid: 2 },
          ],
          settings: settingsDefault,
        },

        [`
          var foo = new RuleTester;
          var bar = new RuleTester;
          foo.run(foo, bar, { valid: [foo, bar, baz], invalid: [foo] });
          bar.run(foo, bar, { valid: [], invalid: [foo, bar] });
        `]: {
          runs: [
            { valid: 3, invalid: 1 },
            { valid: 0, invalid: 2 },
          ],
          settings: settingsDefault,
        },

        [`
          var foo = new RuleTester;

          describe('some tests', () => {
            var bar = new RuleTester;
            foo.run(foo, bar, { valid: [foo, bar, baz], invalid: [foo] });
            bar.run(foo, bar, { valid: [], invalid: [foo, bar] });
          });
        `]: {
          runs: [
            { valid: 3, invalid: 1 },
            { valid: 0, invalid: 2 },
          ],
          settings: settingsDefault,
        },

        [`
          var foo = new RuleTester, bar = new RuleTester;
          foo.run(foo, bar, { valid: [foo, bar, baz], invalid: [foo] });
          bar.run(foo, bar, { valid: [], invalid: [foo, bar] });
        `]: {
          runs: [
            { valid: 3, invalid: 1 },
            { valid: 0, invalid: 2 },
          ],
          settings: settingsDefault,
        },

        [`
          var foo = new RuleTester, bar = new RuleTester;

          describe('one set of tests', () => {
            foo.run(foo, bar, { valid: [foo, bar, baz], invalid: [foo] });
          });

          describe('another set of tests', () => {
            bar.run(foo, bar, { valid: [], invalid: [foo, bar] });
          });
        `]: {
          runs: [
            { valid: 3, invalid: 1 },
            { valid: 0, invalid: 2 },
          ],
          settings: settingsDefault,
        },

        [`
          var foo = new RuleTester, bar = new RuleTester;

          if (eslintVersion >= 8) {
            describe('one set of tests', () => {
              foo.run(foo, bar, { valid: [foo, bar, baz], invalid: [foo] });
            });
          }

          describe('another set of tests', () => {
            bar.run(foo, bar, { valid: [], invalid: [foo, bar] });
          });
        `]: {
          runs: [
            { valid: 3, invalid: 1 },
            { valid: 0, invalid: 2 },
          ],
          settings: settingsDefault,
        },

        [`
          var foo = new RuleTester, bar = new RuleTester;

          describe('one set of tests', () => {
            if (eslintVersion >= 8) {
              foo.run(foo, bar, { valid: [foo, bar, baz], invalid: [foo] });
            }
          });

          describe('another set of tests', () => {
            bar.run(foo, bar, { valid: [], invalid: [foo, bar] });
          });
        `]: {
          runs: [
            { valid: 3, invalid: 1 },
            { valid: 0, invalid: 2 },
          ],
          settings: settingsDefault,
        },

        [`
          var foo = new RuleTester, bar = new RuleTester;

          function testUtilsAgainst(value) {
            foo.run(foo, bar, { valid: [foo, bar, baz], invalid: [foo] });
          };

          testUtilsAgainst(1);
          testUtilsAgainst(2);
          testUtilsAgainst(3);

          describe('another set of tests', () => {
            bar.run(foo, bar, { valid: [], invalid: [foo, bar] });
          });
        `]: {
          runs: [
            { valid: 3, invalid: 1 },
            { valid: 0, invalid: 2 },
          ],
          settings: settingsDefault,
        },

        [`
          var foo = new RuleTester, bar = new RuleTester;

          const testUtilsAgainst = function(value) {
            foo.run(foo, bar, { valid: [foo, bar, baz], invalid: [foo] });
          };

          testUtilsAgainst(1);
          testUtilsAgainst(2);
          testUtilsAgainst(3);

          describe('another set of tests', () => {
            bar.run(foo, bar, { valid: [], invalid: [foo, bar] });
          });
        `]: {
          runs: [
            { valid: 3, invalid: 1 },
            { valid: 0, invalid: 2 },
          ],
          settings: settingsDefault,
        },

        [`
          var foo = new RuleTester, bar = new RuleTester;

          const testUtilsAgainst = (value) => {
            foo.run(foo, bar, { valid: [foo, bar, baz], invalid: [foo] });
          };

          testUtilsAgainst(1);
          testUtilsAgainst(2);
          testUtilsAgainst(3);

          describe('another set of tests', () => {
            bar.run(foo, bar, { valid: [], invalid: [foo, bar] });
          });
        `]: {
          runs: [
            { valid: 3, invalid: 1 },
            { valid: 0, invalid: 2 },
          ],
          settings: settingsDefault,
        },

        // Custom constructor
        [`
          new CustomRuleTester().run(foo, bar, { valid: [foo], invalid: [] });
          new CustomRuleTester().run(foo, bar, { valid: [], invalid: [foo, bar] });
        `]: {
          runs: [
            { valid: 1, invalid: 0 },
            { valid: 0, invalid: 2 },
          ],
          settings: settingsCustomNew,
        },

        [`
          describe('one', function() {
            new CustomRuleTester().run(foo, bar, { valid: [foo], invalid: [] });
          });

          describe('two', () => {
            new CustomRuleTester().run(foo, bar, { valid: [], invalid: [foo, bar] });
          });
        `]: {
          runs: [
            { valid: 1, invalid: 0 },
            { valid: 0, invalid: 2 },
          ],
          settings: settingsCustomNew,
        },

        [`
          var foo = new CustomRuleTester;
          var bar = new CustomRuleTester;
          foo.run(foo, bar, { valid: [foo, bar, baz], invalid: [foo] });
          bar.run(foo, bar, { valid: [], invalid: [foo, bar] });
        `]: {
          runs: [
            { valid: 3, invalid: 1 },
            { valid: 0, invalid: 2 },
          ],
          settings: settingsCustomNew,
        },

        [`
          var foo = new CustomRuleTester;

          describe('some tests', () => {
            var bar = new CustomRuleTester;
            foo.run(foo, bar, { valid: [foo, bar, baz], invalid: [foo] });
            bar.run(foo, bar, { valid: [], invalid: [foo, bar] });
          });
        `]: {
          runs: [
            { valid: 3, invalid: 1 },
            { valid: 0, invalid: 2 },
          ],
          settings: settingsCustomNew,
        },

        [`
          var foo = new CustomRuleTester, bar = new CustomRuleTester;
          foo.run(foo, bar, { valid: [foo, bar, baz], invalid: [foo] });
          bar.run(foo, bar, { valid: [], invalid: [foo, bar] });
        `]: {
          runs: [
            { valid: 3, invalid: 1 },
            { valid: 0, invalid: 2 },
          ],
          settings: settingsCustomNew,
        },

        [`
          var foo = new CustomRuleTester, bar = new CustomRuleTester;

          describe('one set of tests', () => {
            foo.run(foo, bar, { valid: [foo, bar, baz], invalid: [foo] });
          });

          describe('another set of tests', () => {
            bar.run(foo, bar, { valid: [], invalid: [foo, bar] });
          });
        `]: {
          runs: [
            { valid: 3, invalid: 1 },
            { valid: 0, invalid: 2 },
          ],
          settings: settingsCustomNew,
        },

        [`
          var foo = new CustomRuleTester, bar = new CustomRuleTester;

          if (eslintVersion >= 8) {
            describe('one set of tests', () => {
              foo.run(foo, bar, { valid: [foo, bar, baz], invalid: [foo] });
            });
          }

          describe('another set of tests', () => {
            bar.run(foo, bar, { valid: [], invalid: [foo, bar] });
          });
        `]: {
          runs: [
            { valid: 3, invalid: 1 },
            { valid: 0, invalid: 2 },
          ],
          settings: settingsCustomNew,
        },

        [`
          var foo = new CustomRuleTester, bar = new CustomRuleTester;

          describe('one set of tests', () => {
            if (eslintVersion >= 8) {
              foo.run(foo, bar, { valid: [foo, bar, baz], invalid: [foo] });
            }
          });

          describe('another set of tests', () => {
            bar.run(foo, bar, { valid: [], invalid: [foo, bar] });
          });
        `]: {
          runs: [
            { valid: 3, invalid: 1 },
            { valid: 0, invalid: 2 },
          ],
          settings: settingsCustomNew,
        },

        [`
          var foo = new CustomRuleTester, bar = new CustomRuleTester;

          function testUtilsAgainst(value) {
            foo.run(foo, bar, { valid: [foo, bar, baz], invalid: [foo] });
          };

          testUtilsAgainst(1);
          testUtilsAgainst(2);
          testUtilsAgainst(3);

          describe('another set of tests', () => {
            bar.run(foo, bar, { valid: [], invalid: [foo, bar] });
          });
        `]: {
          runs: [
            { valid: 3, invalid: 1 },
            { valid: 0, invalid: 2 },
          ],
          settings: settingsCustomNew,
        },

        [`
          var foo = new CustomRuleTester, bar = new CustomRuleTester;

          const testUtilsAgainst = function(value) {
            foo.run(foo, bar, { valid: [foo, bar, baz], invalid: [foo] });
          };

          testUtilsAgainst(1);
          testUtilsAgainst(2);
          testUtilsAgainst(3);

          describe('another set of tests', () => {
            bar.run(foo, bar, { valid: [], invalid: [foo, bar] });
          });
        `]: {
          runs: [
            { valid: 3, invalid: 1 },
            { valid: 0, invalid: 2 },
          ],
          settings: settingsCustomNew,
        },

        [`
          var foo = new CustomRuleTester, bar = new CustomRuleTester;

          const testUtilsAgainst = (value) => {
            foo.run(foo, bar, { valid: [foo, bar, baz], invalid: [foo] });
          };

          testUtilsAgainst(1);
          testUtilsAgainst(2);
          testUtilsAgainst(3);

          describe('another set of tests', () => {
            bar.run(foo, bar, { valid: [], invalid: [foo, bar] });
          });
        `]: {
          runs: [
            { valid: 3, invalid: 1 },
            { valid: 0, invalid: 2 },
          ],
          settings: settingsCustomNew,
        },

        // calls
        [`
          createRuleTesterWithOptions().run(foo, bar, { valid: [foo], invalid: [] });
          createRuleTesterWithOptions().run(foo, bar, { valid: [], invalid: [foo, bar] });
        `]: {
          runs: [
            { valid: 1, invalid: 0 },
            { valid: 0, invalid: 2 },
          ],
          settings: settingsCustomCall,
        },

        [`
          describe('one', function() {
            createRuleTesterWithOptions().run(foo, bar, { valid: [foo], invalid: [] });
          });

          describe('two', () => {
            createRuleTesterWithOptions().run(foo, bar, { valid: [], invalid: [foo, bar] });
          });
        `]: {
          runs: [
            { valid: 1, invalid: 0 },
            { valid: 0, invalid: 2 },
          ],
          settings: settingsCustomCall,
        },

        [`
          var foo = createRuleTesterWithOptions();
          var bar = createRuleTesterWithOptions();
          foo.run(foo, bar, { valid: [foo, bar, baz], invalid: [foo] });
          bar.run(foo, bar, { valid: [], invalid: [foo, bar] });
        `]: {
          runs: [
            { valid: 3, invalid: 1 },
            { valid: 0, invalid: 2 },
          ],
          settings: settingsCustomCall,
        },

        [`
          var foo = createRuleTesterWithOptions();

          describe('some tests', () => {
            var bar = createRuleTesterWithOptions();
            foo.run(foo, bar, { valid: [foo, bar, baz], invalid: [foo] });
            bar.run(foo, bar, { valid: [], invalid: [foo, bar] });
          });
        `]: {
          runs: [
            { valid: 3, invalid: 1 },
            { valid: 0, invalid: 2 },
          ],
          settings: settingsCustomCall,
        },

        [`
          var foo = createRuleTesterWithOptions(), bar = createRuleTesterWithOptions();
          foo.run(foo, bar, { valid: [foo, bar, baz], invalid: [foo] });
          bar.run(foo, bar, { valid: [], invalid: [foo, bar] });
        `]: {
          runs: [
            { valid: 3, invalid: 1 },
            { valid: 0, invalid: 2 },
          ],
          settings: settingsCustomCall,
        },

        [`
          var foo = createRuleTesterWithOptions(), bar = createRuleTesterWithOptions();

          describe('one set of tests', () => {
            foo.run(foo, bar, { valid: [foo, bar, baz], invalid: [foo] });
          });

          describe('another set of tests', () => {
            bar.run(foo, bar, { valid: [], invalid: [foo, bar] });
          });
        `]: {
          runs: [
            { valid: 3, invalid: 1 },
            { valid: 0, invalid: 2 },
          ],
          settings: settingsCustomCall,
        },

        [`
          var foo = createRuleTesterWithOptions(), bar = createRuleTesterWithOptions();

          if (eslintVersion >= 8) {
            describe('one set of tests', () => {
              foo.run(foo, bar, { valid: [foo, bar, baz], invalid: [foo] });
            });
          }

          describe('another set of tests', () => {
            bar.run(foo, bar, { valid: [], invalid: [foo, bar] });
          });
        `]: {
          runs: [
            { valid: 3, invalid: 1 },
            { valid: 0, invalid: 2 },
          ],
          settings: settingsCustomCall,
        },

        [`
          var foo = createRuleTesterWithOptions(), bar = createRuleTesterWithOptions();

          describe('one set of tests', () => {
            if (eslintVersion >= 8) {
              foo.run(foo, bar, { valid: [foo, bar, baz], invalid: [foo] });
            }
          });

          describe('another set of tests', () => {
            bar.run(foo, bar, { valid: [], invalid: [foo, bar] });
          });
        `]: {
          runs: [
            { valid: 3, invalid: 1 },
            { valid: 0, invalid: 2 },
          ],
          settings: settingsCustomCall,
        },

        [`
          var foo = createRuleTesterWithOptions(), bar = createRuleTesterWithOptions();

          function testUtilsAgainst(value) {
            foo.run(foo, bar, { valid: [foo, bar, baz], invalid: [foo] });
          };

          testUtilsAgainst(1);
          testUtilsAgainst(2);
          testUtilsAgainst(3);

          describe('another set of tests', () => {
            bar.run(foo, bar, { valid: [], invalid: [foo, bar] });
          });
        `]: {
          runs: [
            { valid: 3, invalid: 1 },
            { valid: 0, invalid: 2 },
          ],
          settings: settingsCustomCall,
        },

        [`
          var foo = createRuleTesterWithOptions(), bar = createRuleTesterWithOptions();

          const testUtilsAgainst = function(value) {
            foo.run(foo, bar, { valid: [foo, bar, baz], invalid: [foo] });
          };

          testUtilsAgainst(1);
          testUtilsAgainst(2);
          testUtilsAgainst(3);

          describe('another set of tests', () => {
            bar.run(foo, bar, { valid: [], invalid: [foo, bar] });
          });
        `]: {
          runs: [
            { valid: 3, invalid: 1 },
            { valid: 0, invalid: 2 },
          ],
          settings: settingsCustomCall,
        },

        [`
          var foo = createRuleTesterWithOptions(), bar = createRuleTesterWithOptions();

          const testUtilsAgainst = (value) => {
            foo.run(foo, bar, { valid: [foo, bar, baz], invalid: [foo] });
          };

          testUtilsAgainst(1);
          testUtilsAgainst(2);
          testUtilsAgainst(3);

          describe('another set of tests', () => {
            bar.run(foo, bar, { valid: [], invalid: [foo, bar] });
          });
        `]: {
          runs: [
            { valid: 3, invalid: 1 },
            { valid: 0, invalid: 2 },
          ],
          settings: settingsCustomCall,
        },
      };

      Object.keys(CASES).forEach((testSource) => {
        const runs = CASES[testSource].runs;
        CASES[testSource].settings.forEach((settings) => {
          it(`${testSource} with options ${JSON.stringify(settings, (_key, value) => (value instanceof RegExp ? value.toString() : value))}`, () => {
            const ast = espree.parse(testSource, {
              ecmaVersion: 6,
              range: true,
            }) as unknown as Program;
            const scopeManager = eslintScope.analyze(ast, {
              ignoreEval: true,
              ecmaVersion: 6,
              sourceType: 'script',
              nodejsScope: true,
            });
            const context = {
              settings,
              sourceCode: {
                getDeclaredVariables:
                  scopeManager.getDeclaredVariables.bind(scopeManager),
              },
            } as unknown as Rule.RuleContext; // mock object
            const testInfo = utils.getTestInfo(context, ast);

            assert.strictEqual(
              testInfo.length,
              runs.length,
              `Expected to find ${runs.length} test runs but got ${testInfo.length}`,
            );

            runs.forEach((testRun, index) => {
              assert.strictEqual(
                testRun.valid,
                testInfo[index].valid.length,
                `On run ${index + 1}, expected ${
                  testRun.valid
                } valid cases but got ${testInfo[index].valid.length}`,
              );
              assert.strictEqual(
                testRun.invalid,
                testInfo[index].invalid.length,
                `On run ${index + 1}, expected ${
                  testRun.invalid
                } valid cases but got ${testInfo[index].invalid.length}`,
              );
            });
          });
        });
      });
    });
  });

  describe('getReportInfo', () => {
    type GetReportInfoFn = {
      (args: readonly (Identifier | ObjectExpression)[]): {
        node: Identifier | ObjectExpression;
        message: Identifier | ObjectExpression;
        data: Identifier | ObjectExpression;
        fix: Identifier | ObjectExpression;
        loc?: Identifier | ObjectExpression;
      };
      (): null;
      (): {
        node: { type: string; name: string; start: number; end: number };
        message: {
          type: string;
          name: string;
          start: number;
          end: number;
        };
      };
    };

    // @ts-expect-error - These types need some more work
    const CASES = new Map<string[], GetReportInfoFn>([
      [[], () => null],
      [['foo', 'bar'], () => null],
      [
        ['foo', '"bar"', 'baz', 'qux', 'boop'],
        (args) => ({
          node: args[0],
          message: args[1],
          data: args[2],
          fix: args[3],
        }),
      ],
      [
        ['foo', '`bar`', 'baz', 'qux', 'boop'],
        (args) => ({
          node: args[0],
          message: args[1],
          data: args[2],
          fix: args[3],
        }),
      ],
      [
        ['foo', '{ bar: 1 }', 'baz', 'qux', 'boop'],
        (args) => ({
          node: args[0],
          loc: args[1],
          message: args[2],
          data: args[3],
          fix: args[4],
        }),
      ],
      [['foo', 'bar', 'baz'], () => null],
      [
        ['{ node, message }'],
        () => ({
          node: { type: 'Identifier', name: 'node', start: 17, end: 21 },
          message: { type: 'Identifier', name: 'message', start: 23, end: 30 },
        }),
      ],
    ]);

    for (const args of CASES.keys()) {
      it(args.join(', '), () => {
        const program = espree.parse(`context.report(${args.join(', ')})`, {
          ecmaVersion: 6,
          loc: false,
          range: false,
        }) as unknown as Program;
        const node = (program.body[0] as ExpressionStatement)
          .expression as CallExpression;
        const parsedArgs = node.arguments as (Identifier | ObjectExpression)[];
        const context = {
          sourceCode: {
            getScope() {
              return {};
            },
          },
        } as unknown as Rule.RuleContext; // mock object
        const reportInfo = utils.getReportInfo(node, context);

        assert.deepEqual(reportInfo, CASES.get(args)?.(parsedArgs));
      });
    }
  });

  describe('getSourceCodeIdentifiers', () => {
    const CASES: Record<string, number> = {
      'module.exports = context => { const sourceCode = context.getSourceCode(); sourceCode; foo; return {}; }': 2,
      'module.exports = context => { const x = 1, sc = context.getSourceCode(); sc; sc; sc; sourceCode; return {}; }': 4,
      'module.exports = context => { const sourceCode = context.getNotSourceCode(); return {}; }': 0,
      'module.exports = context => { const sourceCode = context.sourceCode; sourceCode; foo; return {}; }': 2,
      'module.exports = context => { const x = 1, sc = context.sourceCode; sc; sc; sc; sourceCode; return {}; }': 4,
      'module.exports = context => { const { sourceCode } = context; sourceCode; return {}; }': 2,
      'module.exports = context => { const { report, sourceCode: sc } = context; sc; sc; report; return {}; }': 3,
      'module.exports = context => { const sourceCode = context.notSourceCode; sourceCode; return {}; }': 0,
      'module.exports = context => { const sourceCode = context[sourceCode]; sourceCode; return {}; }': 0,
      'module.exports = context => { const sourceCode = context.sourceCode(); sourceCode; return {}; }': 0,
      'module.exports = context => { const sourceCode = context; sourceCode; return {}; }': 0,
      'module.exports = context => { const { report: sourceCode } = context; sourceCode; return {}; }': 0,
      'module.exports = context => { const { sourceCode: { text } } = context; text; return {}; }': 0,
      'module.exports = context => { const { text } = context.sourceCode; text; return {}; }': 0,
      'module.exports = context => { let sc = context.sourceCode; sc; return {}; }': 2,
      'module.exports = context => { let sc = context.sourceCode; sc = foo; sc; return {}; }': 0,
      'module.exports = context => { let { sourceCode } = context; sourceCode = foo; sourceCode; return {}; }': 0,
      'module.exports = context => { let sc = context.getSourceCode(); sc = foo; sc; return {}; }': 0,
      'module.exports = context => { var sc = context.sourceCode; var sc = foo; sc; return {}; }': 0,
    };

    Object.keys(CASES).forEach((testSource) => {
      it(testSource, () => {
        const ast = espree.parse(testSource, {
          ecmaVersion: 6,
          range: true,
        }) as unknown as Program;
        const scopeManager = eslintScope.analyze(ast, {
          ignoreEval: true,
          ecmaVersion: 6,
          sourceType: 'script',
          nodejsScope: true,
        });

        estraverse.traverse(ast, {
          enter(node, parent) {
            if (parent) {
              node.parent = parent;
            }
          },
        });

        assert.strictEqual(
          utils.getSourceCodeIdentifiers(scopeManager, ast).size,
          CASES[testSource],
        );
      });
    });
  });

  describe('collectReportViolationAndSuggestionData', () => {
    type Data = {
      message?: { type: string; value: string };
      messageId?: { type: string; value: string };
      data?: { type: string; properties?: { key: { name: string } }[] };
      fix?: { type: string };
    };
    type TestCase = {
      code: string;
      shouldMatch: Data[];
    };
    const CASES: TestCase[] = [
      {
        // One suggestion.
        code: `
          context.report({
            node: {},
            message: "message1",
            messageId: "messageId1",
            data: { foo: 'hello' },
            fix(fixer) {},
            suggest: [{
              desc: "message2",
              messageId: "messageId2",
              data: { bar: 'world' },
              fix(fixer) {},
            }]
          });
        `,
        shouldMatch: [
          {
            message: { type: 'Literal', value: 'message1' },
            messageId: { type: 'Literal', value: 'messageId1' },
            data: {
              type: 'ObjectExpression',
              properties: [{ key: { name: 'foo' } }],
            },
            fix: { type: 'FunctionExpression' },
          },
          {
            message: { type: 'Literal', value: 'message2' },
            messageId: { type: 'Literal', value: 'messageId2' },
            data: {
              type: 'ObjectExpression',
              properties: [{ key: { name: 'bar' } }],
            },
            fix: { type: 'FunctionExpression' },
          },
        ],
      },
      {
        // Suggestions using an array variable.
        code: `
          context.report({
            node: {},
            message: "message1",
            messageId: "messageId1",
            data: { foo: 'hello' },
            fix(fixer) {},
            suggest: SUGGESTIONS
          });
        `,
        shouldMatch: [
          {
            message: { type: 'Literal', value: 'message1' },
            messageId: { type: 'Literal', value: 'messageId1' },
            data: {
              type: 'ObjectExpression',
              properties: [{ key: { name: 'foo' } }],
            },
            fix: { type: 'FunctionExpression' },
          },
        ],
      },
      {
        // Suggestions using array item variables.
        code: `
          context.report({
            node: {},
            message: "message1",
            messageId: "messageId1",
            data: { foo: 'hello' },
            fix(fixer) {},
            suggest: [ SUGGEST_1, SUGGEST_2 ]
          });
        `,
        shouldMatch: [
          {
            message: { type: 'Literal', value: 'message1' },
            messageId: { type: 'Literal', value: 'messageId1' },
            data: {
              type: 'ObjectExpression',
              properties: [{ key: { name: 'foo' } }],
            },
            fix: { type: 'FunctionExpression' },
          },
        ],
      },
      {
        // Suggestions using a ternary/conditional expression.
        code: `
          context.report({
            node: {},
            messageId: "messageId1",
            suggest: foo ? [{messageId:'messageId2'}] : [{messageId: 'messageId3'}]
          });
        `,
        shouldMatch: [
          { messageId: { type: 'Literal', value: 'messageId1' } },
          { messageId: { type: 'Literal', value: 'messageId2' } },
          { messageId: { type: 'Literal', value: 'messageId3' } },
        ],
      },
      {
        // No suggestions.
        code: `
          context.report({
            node: {},
            message: "message1",
            messageId: "messageId1",
            data: { foo: 'hello' },
            fix(fixer) {},
          });
        `,
        shouldMatch: [
          {
            message: { type: 'Literal', value: 'message1' },
            messageId: { type: 'Literal', value: 'messageId1' },
            data: {
              type: 'ObjectExpression',
              properties: [{ key: { name: 'foo' } }],
            },
            fix: { type: 'FunctionExpression' },
          },
        ],
      },
    ];

    it('behaves correctly', () => {
      for (const testCase of CASES) {
        const ast = espree.parse(testCase.code, {
          ecmaVersion: 6,
          range: true,
        }) as unknown as Program;
        const context = {
          sourceCode: {
            getScope() {
              return {};
            },
          },
        } as unknown as Rule.RuleContext; // mock object
        const reportNode = (ast.body[0] as ExpressionStatement)
          .expression as CallExpression;
        const reportInfo = utils.getReportInfo(reportNode, context);
        const data =
          reportInfo &&
          utils.collectReportViolationAndSuggestionData(reportInfo);
        assert(
          data && lodash.isMatch(data, testCase.shouldMatch),
          `Expected \n${inspect(data)}\nto match\n${inspect(
            testCase.shouldMatch,
          )}`,
        );
      }
    });
  });

  describe('isAutoFixerFunction / isSuggestionFixerFunction', () => {
    type TestCase = {
      expected: boolean;
      node: ArrayExpression | FunctionExpression;
      context: Identifier | undefined;
      fn:
        | typeof utils.isAutoFixerFunction
        | typeof utils.isSuggestionFixerFunction;
    };

    const getReportCallExpression = (ast: Program): CallExpression =>
      (ast.body[0] as ExpressionStatement).expression as CallExpression;
    const getReportParamObjectExpression = (ast: Program): ObjectExpression =>
      getReportCallExpression(ast).arguments[0] as ObjectExpression;
    const getReportParamObjectProperty = (ast: Program): Property =>
      getReportParamObjectExpression(ast).properties[0] as Property;
    const getReportCalleeIdentifier = (ast: Program): Identifier =>
      (getReportCallExpression(ast).callee as MemberExpression)
        .object as Identifier;

    const CASES: Record<string, (ast: Program) => TestCase> = {
      // isAutoFixerFunction
      'context.report({ fix(fixer) {} });'(ast) {
        return {
          expected: true,
          node: getReportParamObjectProperty(ast).value as FunctionExpression,
          context: getReportCalleeIdentifier(ast),
          fn: utils.isAutoFixerFunction,
        };
      },
      'context.notReport({ fix(fixer) {} });'(ast) {
        return {
          expected: false,
          node: getReportParamObjectProperty(ast).value as FunctionExpression,
          context: getReportCalleeIdentifier(ast),
          fn: utils.isAutoFixerFunction,
        };
      },
      'context.report({ notFix(fixer) {} });'(ast) {
        return {
          expected: false,
          node: getReportParamObjectProperty(ast).value as FunctionExpression,
          context: getReportCalleeIdentifier(ast),
          fn: utils.isAutoFixerFunction,
        };
      },
      'notContext.report({ notFix(fixer) {} });'(ast) {
        return {
          expected: false,
          node: getReportParamObjectProperty(ast).value as FunctionExpression,
          context: undefined,
          fn: utils.isAutoFixerFunction,
        };
      },

      // isSuggestionFixerFunction
      'context.report({ suggest: [{ fix(fixer) {} }] });'(ast) {
        return {
          expected: true,
          node: (
            (
              (getReportParamObjectProperty(ast).value as ArrayExpression)
                .elements[0] as ObjectExpression
            ).properties[0] as Property
          ).value as FunctionExpression,
          context: getReportCalleeIdentifier(ast),
          fn: utils.isSuggestionFixerFunction,
        };
      },
      'context.notReport({ suggest: [{ fix(fixer) {} }] });'(ast) {
        return {
          expected: false,
          node: (
            (
              (getReportParamObjectProperty(ast).value as ArrayExpression)
                .elements[0] as ObjectExpression
            ).properties[0] as Property
          ).value as FunctionExpression,
          context: getReportCalleeIdentifier(ast),
          fn: utils.isSuggestionFixerFunction,
        };
      },
      'context.report({ notSuggest: [{ fix(fixer) {} }] });'(ast) {
        return {
          expected: false,
          node: (
            (
              (getReportParamObjectProperty(ast).value as ArrayExpression)
                .elements[0] as ObjectExpression
            ).properties[0] as Property
          ).value as FunctionExpression,
          context: getReportCalleeIdentifier(ast),
          fn: utils.isSuggestionFixerFunction,
        };
      },
      'context.report({ suggest: [{ notFix(fixer) {} }] });'(ast) {
        return {
          expected: false,
          node: (
            (
              (getReportParamObjectProperty(ast).value as ArrayExpression)
                .elements[0] as ObjectExpression
            ).properties[0] as Property
          ).value as FunctionExpression,
          context: getReportCalleeIdentifier(ast),
          fn: utils.isSuggestionFixerFunction,
        };
      },
      'notContext.report({ suggest: [{ fix(fixer) {} }] });'(ast) {
        return {
          expected: false,
          node: getReportParamObjectProperty(ast).value as ArrayExpression,
          context: undefined,
          fn: utils.isSuggestionFixerFunction,
        };
      },
    };

    Object.keys(CASES).forEach((ruleSource) => {
      it(ruleSource, () => {
        const ast = espree.parse(ruleSource, {
          ecmaVersion: 6,
          range: true,
        }) as unknown as Program;
        const context = {
          sourceCode: {
            getScope() {
              return {};
            },
          },
        } as unknown as Rule.RuleContext; // mock object

        // Add parent to each node.
        estraverse.traverse(ast, {
          enter(node, parent) {
            if (parent) {
              node.parent = parent;
            }
          },
        });

        const testCase = CASES[ruleSource](ast);
        const contextIdentifiers = new Set(
          [testCase.context].filter((node) => !!node),
        );
        const result = testCase.fn(testCase.node, contextIdentifiers, context);
        assert.strictEqual(result, testCase.expected);
      });
    });
  });

  describe('evaluateObjectProperties', () => {
    it('behaves correctly with simple object expression', () => {
      const getObjectExpression = (ast: Program): ObjectExpression =>
        (ast.body[0] as VariableDeclaration).declarations[0]
          .init as ObjectExpression;
      const ast = espree.parse('const obj = { a: 123, b: foo() };', {
        ecmaVersion: 9,
        range: true,
      }) as unknown as Program;
      const scopeManager = eslintScope.analyze(ast);
      const result = utils.evaluateObjectProperties(
        getObjectExpression(ast),
        scopeManager,
      );
      assert.deepEqual(result, getObjectExpression(ast).properties);
    });

    it('behaves correctly with spreads of objects', () => {
      const getObjectExpression = (
        ast: Program,
        bodyElement: number,
      ): ObjectExpression =>
        (ast.body[bodyElement] as VariableDeclaration).declarations[0]
          .init as ObjectExpression;

      const ast = espree.parse(
        `
        const extra1 = { a: 123 };
        const extra2 = { b: 456 };
        const obj = { ...extra1, c: 789, ...extra2 };
        `,
        {
          ecmaVersion: 9,
          range: true,
        },
      ) as unknown as Program;
      const scopeManager = eslintScope.analyze(ast);
      const result = utils.evaluateObjectProperties(
        getObjectExpression(ast, 2),
        scopeManager,
      );
      assert.deepEqual(result, [
        ...getObjectExpression(ast, 0).properties, // First spread properties
        ...getObjectExpression(ast, 2).properties.filter(
          (property) => property.type !== 'SpreadElement',
        ), // Non-spread properties
        ...getObjectExpression(ast, 1).properties, // Second spread properties
      ]);
    });

    it('expands inline object spreads and follows nested resolvable spreads', () => {
      const getObjectExpression = (
        ast: Program,
        bodyElement: number,
      ): ObjectExpression =>
        (ast.body[bodyElement] as VariableDeclaration).declarations[0]
          .init as ObjectExpression;

      const ast = espree.parse(
        `
        const inner = { a: 123 };
        const wrapper = { ...inner };
        const obj = { ...{ b: 456 }, ...wrapper };
        `,
        {
          ecmaVersion: 9,
          range: true,
        },
      ) as unknown as Program;
      const scopeManager = eslintScope.analyze(ast);
      const result = utils.evaluateObjectProperties(
        getObjectExpression(ast, 2),
        scopeManager,
      );
      // `...{ b: 456 }` (inline) expands to `b`, and `...wrapper` recurses
      // through `{ ...inner }` to reach `a`.
      assert.deepEqual(
        result
          .filter((property) => property.type === 'Property')
          .map((property) => utils.getKeyName(property)),
        ['b', 'a'],
      );
    });

    it('deduplicates properties to the last value (matching runtime override semantics)', () => {
      const getObjectExpression = (ast: Program): ObjectExpression =>
        (ast.body[0] as VariableDeclaration).declarations[0]
          .init as ObjectExpression;

      const ast = espree.parse(
        `const obj = { type: 'first', ...{ type: 'second' }, c: 1 };`,
        {
          ecmaVersion: 9,
          range: true,
        },
      ) as unknown as Program;
      const scopeManager = eslintScope.analyze(ast);
      const result = utils.evaluateObjectProperties(
        getObjectExpression(ast),
        scopeManager,
      );

      // The duplicate `type` collapses to a single entry carrying the overriding value,
      // and unrelated keys are preserved in order.
      assert.deepEqual(
        result
          .filter((property) => property.type === 'Property')
          .map((property) => utils.getKeyName(property)),
        ['type', 'c'],
      );
      const typeProperty = result.find(
        (property) =>
          property.type === 'Property' && utils.getKeyName(property) === 'type',
      ) as Property;
      assert.strictEqual((typeProperty.value as Literal).value, 'second');
    });

    it('allows a repeated resolved spread to win after an override', () => {
      const getObjectExpression = (
        ast: Program,
        bodyElement: number,
      ): ObjectExpression =>
        (ast.body[bodyElement] as VariableDeclaration).declarations[0]
          .init as ObjectExpression;

      const ast = espree.parse(
        `
        const extra = { type: 'problem' };
        const obj = { ...extra, type: 'invalid', ...extra };
        `,
        {
          ecmaVersion: 9,
          range: true,
        },
      ) as unknown as Program;
      const scopeManager = eslintScope.analyze(ast);
      const result = utils.evaluateObjectProperties(
        getObjectExpression(ast, 1),
        scopeManager,
      );

      const typeProperty = result.find(
        (property) =>
          property.type === 'Property' && utils.getKeyName(property) === 'type',
      ) as Property;
      assert.strictEqual((typeProperty.value as Literal).value, 'problem');
    });

    it('behaves correctly with non-variable spreads', () => {
      const getObjectExpression = (ast: Program): ObjectExpression =>
        (ast.body[1] as VariableDeclaration).declarations[0]
          .init as ObjectExpression;

      const ast = espree.parse(`function foo() {} const obj = { ...foo() };`, {
        ecmaVersion: 9,
        range: true,
      }) as unknown as Program;
      const scopeManager = eslintScope.analyze(ast);
      const result = utils.evaluateObjectProperties(
        getObjectExpression(ast),
        scopeManager,
      );
      assert.deepEqual(result, []);
    });

    it('behaves correctly with spread with variable that cannot be found', () => {
      const ast = espree.parse(`const obj = { ...foo };`, {
        ecmaVersion: 9,
        range: true,
      }) as unknown as Program;
      const scopeManager = eslintScope.analyze(ast);
      const result = utils.evaluateObjectProperties(
        (ast.body[0] as VariableDeclaration).declarations[0]
          .init as ObjectExpression,
        scopeManager,
      );
      assert.deepEqual(result, []);
    });

    it('behaves correctly when passed wrong node type', () => {
      const ast = espree.parse(`foo();`, {
        ecmaVersion: 9,
        range: true,
      }) as unknown as Program;
      const scopeManager = eslintScope.analyze(ast);
      const result = utils.evaluateObjectProperties(ast.body[0], scopeManager);
      assert.deepEqual(result, []);
    });

    it('detects unresolved object spreads', () => {
      const getObjectExpression = (
        ast: Program,
        bodyElement: number,
      ): ObjectExpression =>
        (ast.body[bodyElement] as VariableDeclaration).declarations[0]
          .init as ObjectExpression;

      const ast = espree.parse(
        `
        const extra = { a: 123 };
        const known = { ...extra };
        const unknownMember = { ...baseRule.meta };
        const unknownCall = { ...getMeta() };
        `,
        {
          ecmaVersion: 9,
          range: true,
        },
      ) as unknown as Program;
      const scopeManager = eslintScope.analyze(ast);

      assert.strictEqual(
        utils.hasUnresolvedObjectSpread(
          getObjectExpression(ast, 1),
          scopeManager,
        ),
        false,
      );
      assert.strictEqual(
        utils.hasUnresolvedObjectSpread(
          getObjectExpression(ast, 2),
          scopeManager,
        ),
        true,
      );
      assert.strictEqual(
        utils.hasUnresolvedObjectSpread(
          getObjectExpression(ast, 3),
          scopeManager,
        ),
        true,
      );
    });

    it('follows resolved object spreads recursively', () => {
      const getObjectExpression = (
        ast: Program,
        bodyElement: number,
      ): ObjectExpression =>
        (ast.body[bodyElement] as VariableDeclaration).declarations[0]
          .init as ObjectExpression;

      const ast = espree.parse(
        `
        const extra = { a: 123 };
        const resolvedIdentifier = { ...extra };
        const inlineEmpty = { ...{} };
        const inlineObject = { ...{ a: 1 } };
        const nestedResolved = { ...resolvedIdentifier };
        const inheritedMeta = { ...baseRule.meta };
        const nestedUnresolved = { ...inheritedMeta };
        const inlineHidesUnknown = { ...{ ...baseRule.meta } };
        const cyclic = { ...cyclic };
        `,
        {
          ecmaVersion: 9,
          range: true,
        },
      ) as unknown as Program;
      const scopeManager = eslintScope.analyze(ast);

      // Spreads that resolve to known objects (directly, after following an
      // identifier, or through a self-referential cycle) are not unresolved.
      for (const index of [1, 2, 3, 4, 8]) {
        assert.strictEqual(
          utils.hasUnresolvedObjectSpread(
            getObjectExpression(ast, index),
            scopeManager,
          ),
          false,
          `body[${index}] should be treated as resolved`,
        );
      }
      // Spreads that hide an unknown value (directly or nested behind a
      // resolved object) remain unresolved.
      for (const index of [5, 6, 7]) {
        assert.strictEqual(
          utils.hasUnresolvedObjectSpread(
            getObjectExpression(ast, index),
            scopeManager,
          ),
          true,
          `body[${index}] should be treated as unresolved`,
        );
      }
    });

    it('treats spreads of statically-known non-objects as resolved', () => {
      const getObjectExpression = (
        ast: Program,
        bodyElement: number,
      ): ObjectExpression =>
        (ast.body[bodyElement] as VariableDeclaration).declarations[0]
          .init as ObjectExpression;

      const ast = espree.parse(
        `
        const num = 5;
        const arr = [1, 2];
        function fn() {}
        const fromNumber = { ...num };
        const fromArray = { ...arr };
        const fromFunction = { ...fn };
        const fromInlineArray = { ...[1, 2] };
        const fromUnknownCall = { ...getMeta() };
        `,
        {
          ecmaVersion: 9,
          range: true,
        },
      ) as unknown as Program;
      const scopeManager = eslintScope.analyze(ast);

      // A spread of a statically-known non-object cannot supply a named property, so it is
      // resolved (not unknown) — a genuinely missing meta property must still be reported.
      for (const index of [3, 4, 5, 6]) {
        assert.strictEqual(
          utils.hasUnresolvedObjectSpread(
            getObjectExpression(ast, index),
            scopeManager,
          ),
          false,
          `body[${index}] should be treated as resolved`,
        );
      }
      // A call expression's result is genuinely indeterminate.
      assert.strictEqual(
        utils.hasUnresolvedObjectSpread(
          getObjectExpression(ast, 7),
          scopeManager,
        ),
        true,
      );
    });
  });

  describe('getMessagesNode', () => {
    type TestCase = {
      code: string;
      getResult: ((ast: Program) => ObjectExpression) | (() => void);
    };
    const CASES: TestCase[] = [
      {
        code: 'module.exports = { meta: { messages: {} }, create(context) {} };',
        getResult(ast) {
          return (
            (
              (
                (
                  (
                    (ast.body[0] as ExpressionStatement)
                      .expression as AssignmentExpression
                  ).right as ObjectExpression
                ).properties[0] as Property
              ).value as ObjectExpression
            ).properties[0] as Property
          ).value as ObjectExpression;
        },
      },
      {
        // variable
        code: `
          const messages = { foo: 'hello world' };
          module.exports = { meta: { messages }, create(context) {} };
        `,
        getResult(ast) {
          return (ast.body[0] as VariableDeclaration).declarations[0]
            .init as ObjectExpression;
        },
      },
      {
        // spread
        code: `
          const extra = { messages: { foo: 'hello world' } };
          module.exports = { meta: { ...extra }, create(context) {} };
        `,
        getResult(ast) {
          return (
            (
              (ast.body[0] as VariableDeclaration).declarations[0]
                .init as ObjectExpression
            ).properties[0] as Property
          ).value as ObjectExpression;
        },
      },
      {
        code: `module.exports = { meta: FOO, create(context) {} };`,
        getResult() {}, // returns undefined
      },
      {
        code: `module.exports = { create(context) {} };`,
        getResult() {}, // returns undefined
      },
    ];
    CASES.forEach((testCase) => {
      describe(testCase.code, () => {
        it('returns the right node', () => {
          const ast = espree.parse(testCase.code, {
            ecmaVersion: 9,
            range: true,
          }) as unknown as Program;
          const scopeManager = eslintScope.analyze(ast);
          const ruleInfo = utils.getRuleInfo({ ast, scopeManager });
          assert.strictEqual(
            utils.getMessagesNode(ruleInfo, scopeManager),
            testCase.getResult(ast),
          );
        });
      });
    });
  });

  describe('getMessageIdNodes', () => {
    type TestCase = {
      code: string;
      getResult: (ast: Program) => Property[];
    };
    const CASES: TestCase[] = [
      {
        code: 'module.exports = { meta: { messages: { foo: "hello world" } }, create(context) {} };',
        getResult(ast) {
          return (
            (
              (
                (
                  (
                    (
                      (ast.body[0] as ExpressionStatement)
                        .expression as AssignmentExpression
                    ).right as ObjectExpression
                  ).properties[0] as Property
                ).value as ObjectExpression
              ).properties[0] as Property
            ).value as ObjectExpression
          ).properties as Property[];
        },
      },
      {
        // variable
        code: `
          const messages = { foo: 'hello world' };
          module.exports = { meta: { messages }, create(context) {} };
        `,
        getResult(ast) {
          return (
            (ast.body[0] as VariableDeclaration).declarations[0]
              .init as ObjectExpression
          ).properties as Property[];
        },
      },
      {
        // spread
        code: `
          const extra2 = { foo: 'hello world' };
          const extra = { messages: { ...extra2 } };
          module.exports = { meta: { ...extra }, create(context) {} };
        `,
        getResult(ast) {
          return (
            (ast.body[0] as VariableDeclaration).declarations[0]
              .init as ObjectExpression
          ).properties as Property[];
        },
      },
    ];
    CASES.forEach((testCase) => {
      describe(testCase.code, () => {
        it('returns the right node', () => {
          const ast = espree.parse(testCase.code, {
            ecmaVersion: 9,
            range: true,
          }) as unknown as Program;
          const scopeManager = eslintScope.analyze(ast);
          const ruleInfo = utils.getRuleInfo({ ast, scopeManager });
          assert.deepEqual(
            ruleInfo && utils.getMessageIdNodes(ruleInfo, scopeManager),
            testCase.getResult(ast),
          );
        });
      });
    });
  });

  describe('getMessageIdNodeById', () => {
    type TestCase = {
      code: string;
      run: (
        ruleInfo: RuleInfo,
        scopeManager: Scope.ScopeManager,
      ) => Property | undefined;
      getResult: ((ast: Program) => Property) | (() => void);
    };
    const CASES: TestCase[] = [
      {
        code: 'module.exports = { meta: { messages: { foo: "hello world" } }, create(context) {} };',
        run(ruleInfo, scopeManager) {
          return utils.getMessageIdNodeById(
            'foo',
            ruleInfo,
            scopeManager,
            scopeManager.globalScope!,
          );
        },
        getResult(ast) {
          return (
            (
              (
                (
                  (
                    (
                      (ast.body[0] as ExpressionStatement)
                        .expression as AssignmentExpression
                    ).right as ObjectExpression
                  ).properties[0] as Property
                ).value as ObjectExpression
              ).properties[0] as Property
            ).value as ObjectExpression
          ).properties[0] as Property;
        },
      },
      {
        code: 'module.exports = { meta: { messages: { foo: "hello world" } }, create(context) {} };',
        run(ruleInfo, scopeManager) {
          return utils.getMessageIdNodeById(
            'bar',
            ruleInfo,
            scopeManager,
            scopeManager.globalScope!,
          );
        },
        getResult() {}, // returns undefined
      },
    ];

    CASES.forEach((testCase) => {
      describe(testCase.code, () => {
        it('returns the right node', () => {
          const ast = espree.parse(testCase.code, {
            ecmaVersion: 9,
            range: true,
          }) as unknown as Program;
          const scopeManager = eslintScope.analyze(ast);
          const ruleInfo = utils.getRuleInfo({ ast, scopeManager });
          assert.strictEqual(
            ruleInfo && testCase.run(ruleInfo, scopeManager),
            testCase.getResult(ast),
          );
        });
      });
    });
  });

  describe('findPossibleVariableValues', () => {
    it('returns the right nodes', () => {
      const code =
        'let x = 123; x = 456; x = foo(); if (foo) { x = 789; } x(); console.log(x); x += "shouldIgnore"; x + "shouldIgnore";';
      const ast = espree.parse(code, {
        ecmaVersion: 9,
        range: true,
      }) as unknown as Program;

      // Add parent to each node.
      estraverse.traverse(ast, {
        enter(node, parent) {
          if (parent) {
            node.parent = parent;
          }
        },
      });

      const scopeManager = eslintScope.analyze(ast);
      assert.deepEqual(
        utils.findPossibleVariableValues(
          (ast.body[0] as VariableDeclaration).declarations[0].id as Identifier,
          scopeManager,
        ),
        [
          (ast.body[0] as VariableDeclaration).declarations[0].init as Literal,
          (
            (ast.body[1] as ExpressionStatement)
              .expression as AssignmentExpression
          ).right,
          (
            (ast.body[2] as ExpressionStatement)
              .expression as AssignmentExpression
          ).right,
          (
            (
              ((ast.body[3] as IfStatement).consequent as BlockStatement)
                .body[0] as ExpressionStatement
            ).expression as AssignmentExpression
          ).right,
        ],
      );
    });
  });

  describe('isVariableFromParameter', () => {
    it('returns true for function parameter', () => {
      const code =
        'function myFunc(x) { if (foo) { x = "abc"; } console.log(x) }; myFunc("def");';
      const ast = espree.parse(code, {
        ecmaVersion: 9,
        range: true,
      }) as unknown as Program;

      const scopeManager = eslintScope.analyze(ast);
      assert.ok(
        utils.isVariableFromParameter(
          (
            (
              (ast.body[0] as FunctionDeclaration).body
                .body[1] as ExpressionStatement
            ).expression as CallExpression
          ).arguments[0] as Identifier,
          scopeManager,
        ),
      );
    });

    it('returns false for const variable', () => {
      const code = 'const x = "abc"; console.log(x);';
      const ast = espree.parse(code, {
        ecmaVersion: 9,
        range: true,
      }) as unknown as Program;

      const scopeManager = eslintScope.analyze(ast);
      assert.notOk(
        utils.isVariableFromParameter(
          ((ast.body[1] as ExpressionStatement).expression as CallExpression)
            .arguments[0] as Identifier,
          scopeManager,
        ),
      );
    });
  });
});
