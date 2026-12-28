/**
 * @author Brad Zacher <https://github.com/bradzacher>
 */

// ------------------------------------------------------------------------------
// Requirements
// ------------------------------------------------------------------------------

import rule from '../../../lib/rules/prefer-object-rule.ts';
import { RuleTester } from 'eslint';

// ------------------------------------------------------------------------------
// Tests
// ------------------------------------------------------------------------------

const ruleTester = new RuleTester({
  languageOptions: { sourceType: 'commonjs' },
});
ruleTester.run('prefer-object-rule', rule, {
  valid: [
    `
      module.exports = {
        create(context) {
          return { Program() { context.report() } };
        },
      };
    `,
    `
      module.exports = {
        create: (context) => {
          return { Program() { context.report() } };
        },
      };
    `,
    `
      module.exports.create = (context) => {
        return { Program() { context.report() } };
      };
    `,
    `
      module.exports.create = function (context) {
        return { Program() { context.report() } };
      };
    `,
    `
      module.exports.create = function create(context) {
        return { Program() { context.report() } };
      };
    `,
    `
      function create(context) {
        return { Program() { context.report() } };
      };
      module.exports.create = create;
    `,
    `
      const rule = {
        create(context) {
          return { Program() { context.report() } };
        },
      };
      module.exports = rule;
    `,
    // `create` as variable.
    `
      function create(context) {
        return { Program() { context.report() } };
      };
      module.exports = { create };
  `,
    {
      // ESM
      code: `
        export default {
          create(context) {
            return { Program() { context.report() } };
          },
        };
      `,
      languageOptions: { sourceType: 'module' },
    },
    'module.exports = {};', // No rule.
  ],

  invalid: [
    {
      code: `
        module.exports = function (context) {
          return { Program() { context.report() } };
        };
      `,
      output: `
        module.exports = {create(context) {
          return { Program() { context.report() } };
        }};
      `,
      errors: [
        {
          messageId: 'preferObject',
          line: 2,
          column: 26,
          endColumn: 10,
          endLine: 4,
        },
      ],
    },
    {
      code: `
        module.exports = function create(context) {
          return { Program() { context.report() } };
        };
      `,
      output: `
        module.exports = {create(context) {
          return { Program() { context.report() } };
        }};
      `,
      errors: [
        {
          messageId: 'preferObject',
          line: 2,
          column: 26,
          endColumn: 10,
          endLine: 4,
        },
      ],
    },
    // function declarations that are exported separately
    {
      code: `
        function create(context) {
          return { Program() { context.report() } };
        }
        module.exports = create;
      `,
      output: `
        const create = {create(context) {
          return { Program() { context.report() } };
        }};
        module.exports = create;
      `,
      errors: [
        {
          messageId: 'preferObject',
          line: 2,
          column: 9,
          endLine: 4,
          endColumn: 10,
        },
      ],
    },
    {
      code: `
        function rule(context) {
          return { Program() { context.report() } };
        }
        export default rule;
      `,
      output: `
        const rule = {create(context) {
          return { Program() { context.report() } };
        }};
        export default rule;
      `,
      languageOptions: { sourceType: 'module' },
      errors: [
        {
          messageId: 'preferObject',
          line: 2,
          column: 9,
          endLine: 4,
          endColumn: 10,
        },
      ],
    },
    {
      // No autofix because `const` is not hoisted
      code: `
        module.exports = create;
        function create(context) {
          return { Program() { context.report() } };
        }
      `,
      output: null,
      errors: [
        {
          messageId: 'preferObject',
          line: 3,
          column: 9,
          endLine: 5,
          endColumn: 10,
        },
      ],
    },
    {
      // No autofix because `const` can't be declared twice
      code: `
        function create(context) {
          return { Program() { context.report() } };
        }
        var create;
        module.exports = create;
      `,
      output: null,
      errors: [
        {
          messageId: 'preferObject',
          line: 2,
          column: 9,
          endLine: 4,
          endColumn: 10,
        },
      ],
    },
    {
      // No autofix because the function is also called
      code: `
        function create(context) {
          return { Program() { context.report() } };
        }
        module.exports = create;
        const visitor = create({});
      `,
      output: null,
      errors: [
        {
          messageId: 'preferObject',
          line: 2,
          column: 9,
          endLine: 4,
          endColumn: 10,
        },
      ],
    },
    {
      code: `
        module.exports = (context) => {
          return { Program() { context.report() } };
        };
      `,
      output: `
        module.exports = {create: (context) => {
          return { Program() { context.report() } };
        }};
      `,
      errors: [
        {
          messageId: 'preferObject',
          line: 2,
          column: 26,
          endColumn: 10,
          endLine: 4,
        },
      ],
    },
    {
      code: 'const rule = (context) => { return {}; }; module.exports = rule;',
      output:
        'const rule = {create: (context) => { return {}; }}; module.exports = rule;',
      errors: [
        {
          messageId: 'preferObject',
          line: 1,
          column: 14,
          endColumn: 41,
          endLine: 1,
        },
      ],
    },

    // ESM
    {
      code: `
        export default function (context) {
          return { Program() { context.report() } };
        };
      `,
      output: `
        export default {create(context) {
          return { Program() { context.report() } };
        }};
      `,
      languageOptions: { sourceType: 'module' },
      errors: [
        {
          messageId: 'preferObject',
          line: 2,
          column: 24,
          endColumn: 10,
          endLine: 4,
        },
      ],
    },
    {
      code: 'export default function create(context) { return {}; };',
      output: 'export default {create(context) { return {}; }};',
      languageOptions: { sourceType: 'module' },
      errors: [
        {
          messageId: 'preferObject',
          line: 1,
          column: 16,
          endColumn: 55,
          endLine: 1,
        },
      ],
    },
    {
      code: 'export default (context) => { return {}; };',
      output: 'export default {create: (context) => { return {}; }};',
      languageOptions: { sourceType: 'module' },
      errors: [
        {
          messageId: 'preferObject',
          line: 1,
          column: 16,
          endColumn: 43,
          endLine: 1,
        },
      ],
    },
    {
      code: 'const rule = (context) => { return {}; }; export default rule;',
      output:
        'const rule = {create: (context) => { return {}; }}; export default rule;',
      languageOptions: { sourceType: 'module' },
      errors: [
        {
          messageId: 'preferObject',
          line: 1,
          column: 14,
          endColumn: 41,
          endLine: 1,
        },
      ],
    },

    {
      code: "module.exports = function (context) { return {}; };\nmodule.exports.schema = [{ type: 'object' }];\nmodule.exports.deprecated = true;",
      output:
        "module.exports = {meta: {schema: [{ type: 'object' }], deprecated: true}, create(context) { return {}; }};\n\n",
      errors: [
        {
          messageId: 'preferObject',
          line: 1,
          column: 18,
          endLine: 1,
          endColumn: 51,
        },
      ],
    },
    {
      code: 'module.exports = (context) => { return {}; };\nmodule.exports.schema = [];',
      output:
        'module.exports = {meta: {schema: []}, create: (context) => { return {}; }};\n',
      errors: [
        {
          messageId: 'preferObject',
          line: 1,
          column: 18,
          endLine: 1,
          endColumn: 45,
        },
      ],
    },
    {
      code: 'module.exports = function (context) { return {}; };\nexports.deprecated = true;',
      output:
        'module.exports = {create(context) { return {}; }};\nexports.deprecated = true;',
      errors: [
        {
          messageId: 'preferObject',
          line: 1,
          column: 18,
          endLine: 1,
          endColumn: 51,
        },
      ],
    },

    {
      code: "module.exports = function (context) { return {}; };\nmodule.exports.fixable = 'code';\nmodule.exports['schema'] = [];",
      output:
        "module.exports = {create(context) { return {}; }};\nmodule.exports.fixable = 'code';\nmodule.exports['schema'] = [];",
      errors: [
        {
          messageId: 'preferObject',
          line: 1,
          column: 18,
          endLine: 1,
          endColumn: 51,
        },
      ],
    },
    {
      code: 'module.exports = function (context) { return {}; };\ndoSomething();',
      output:
        'module.exports = {create(context) { return {}; }};\ndoSomething();',
      errors: [
        {
          messageId: 'preferObject',
          line: 1,
          column: 18,
          endLine: 1,
          endColumn: 51,
        },
      ],
    },
    {
      code: 'module.exports = function (context) { return {}; };\nmodule.exports.schema = [1];\nmodule.exports.meta = {};',
      output:
        'module.exports = {create(context) { return {}; }};\nmodule.exports.schema = [1];\nmodule.exports.meta = {};',
      errors: [
        {
          messageId: 'preferObject',
          line: 1,
          column: 18,
          endLine: 1,
          endColumn: 51,
        },
      ],
    },
    {
      code: 'module.exports = function (context) { return {}; };\nmodule.exports.schema = [1];\nmodule.exports.schema = [2];',
      output:
        'module.exports = {meta: {schema: [2]}, create(context) { return {}; }};\n\n',
      errors: [
        {
          messageId: 'preferObject',
          line: 1,
          column: 18,
          endLine: 1,
          endColumn: 51,
        },
      ],
    },
    {
      code: 'module.exports.schema = [1];\nmodule.exports = function (context) { return {}; };',
      output:
        'module.exports.schema = [1];\nmodule.exports = {create(context) { return {}; }};',
      errors: [
        {
          messageId: 'preferObject',
          line: 2,
          column: 18,
          endLine: 2,
          endColumn: 51,
        },
      ],
    },
    {
      code: "module.exports = function (context) { return {}; };\nconst schema = [{ type: 'object' }];\nmodule.exports.schema = schema;",
      output:
        "module.exports = {meta: {}, create(context) { return {}; }};\nconst schema = [{ type: 'object' }];\nmodule.exports.meta.schema = schema;",
      errors: [
        {
          messageId: 'preferObject',
          line: 1,
          column: 18,
          endLine: 1,
          endColumn: 51,
        },
      ],
    },
    {
      code: 'module.exports = function (context) { return {}; };\nmodule.exports.schema = (foo(), []);',
      output:
        'module.exports = {meta: {}, create(context) { return {}; }};\nmodule.exports.meta.schema = (foo(), []);',
      errors: [
        {
          messageId: 'preferObject',
          line: 1,
          column: 18,
          endLine: 1,
          endColumn: 51,
        },
      ],
    },
    {
      code: 'module.exports = function (context) { return {}; };\nmodule.exports.schema = someVar;\nmodule.exports.schema = [1];',
      output:
        'module.exports = {meta: {}, create(context) { return {}; }};\nmodule.exports.meta.schema = someVar;\nmodule.exports.meta.schema = [1];',
      errors: [
        {
          messageId: 'preferObject',
          line: 1,
          column: 18,
          endLine: 1,
          endColumn: 51,
        },
      ],
    },
    {
      code: 'module.exports = function (context) { return {}; };\nmodule.exports.schema = getSchema();\nmodule.exports.schema = [1];',
      output:
        'module.exports = {meta: {}, create(context) { return {}; }};\nmodule.exports.meta.schema = getSchema();\nmodule.exports.meta.schema = [1];',
      errors: [
        {
          messageId: 'preferObject',
          line: 1,
          column: 18,
          endLine: 1,
          endColumn: 51,
        },
      ],
    },
    {
      code: 'module.exports = function (context) { return {}; };\nmodule.exports.schema = getSchema();\nmodule.exports.deprecated = true;',
      output:
        'module.exports = {meta: {deprecated: true}, create(context) { return {}; }};\nmodule.exports.meta.schema = getSchema();\n',
      errors: [
        {
          messageId: 'preferObject',
          line: 1,
          column: 18,
          endLine: 1,
          endColumn: 51,
        },
      ],
    },
    {
      code: "module.exports = function (context) { return {}; };\nmodule.exports.schema = [{ type: 'integer', minimum: -1, maximum: +1 }];",
      output:
        "module.exports = {meta: {schema: [{ type: 'integer', minimum: -1, maximum: +1 }]}, create(context) { return {}; }};\n",
      errors: [
        {
          messageId: 'preferObject',
          line: 1,
          column: 18,
          endLine: 1,
          endColumn: 51,
        },
      ],
    },
    {
      code: 'module.exports = function (context) { return {}; };\nmodule.exports.schema = [1];\nmodule.exports = function (context) { return {}; };',
      output:
        'module.exports = function (context) { return {}; };\nmodule.exports.schema = [1];\nmodule.exports = {create(context) { return {}; }};',
      errors: [
        {
          messageId: 'preferObject',
          line: 3,
          column: 18,
          endLine: 3,
          endColumn: 51,
        },
      ],
    },
    {
      code: 'module.exports = function (context) { return {}; };\nmodule.exports.meta = {};\nmodule.exports = function (context) { return {}; };\nmodule.exports.schema = [1];',
      output:
        'module.exports = function (context) { return {}; };\nmodule.exports.meta = {};\nmodule.exports = {meta: {schema: [1]}, create(context) { return {}; }};\n',
      errors: [
        {
          messageId: 'preferObject',
          line: 3,
          column: 18,
          endLine: 3,
          endColumn: 51,
        },
      ],
    },
    {
      code: 'const rule = (context) => { return {}; };\nmodule.exports = rule;\nmodule.exports.schema = [1];',
      output:
        'const rule = {create: (context) => { return {}; }};\nmodule.exports = rule;\nmodule.exports.schema = [1];',
      errors: [
        {
          messageId: 'preferObject',
          line: 1,
          column: 14,
          endLine: 1,
          endColumn: 41,
        },
      ],
    },
  ],
});
