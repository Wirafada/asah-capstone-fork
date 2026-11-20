const unwrap = (node) =>
  node.type === 'ExportNamedDeclaration' ||
  node.type === 'ExportDefaultDeclaration'
    ? node.declaration
    : node;

function isFunction(node) {
  const value = unwrap(node);
  return (
    value &&
    ([
      'FunctionDeclaration',
      'FunctionExpression',
      'ArrowFunctionExpression',
      'MethodDefinition',
    ].includes(value.type) ||
      (value.type === 'VariableDeclaration' &&
        value.declarations.some(
          (declaration) =>
            declaration.init &&
            ['ArrowFunctionExpression', 'FunctionExpression'].includes(
              declaration.init.type,
            ),
        )) ||
      (value.type === 'Property' &&
        value.value &&
        ['ArrowFunctionExpression', 'FunctionExpression'].includes(
          value.value.type,
        )))
  );
}

export default {
  meta: {
    type: 'layout',
    docs: {
      description:
        'Require a blank line between adjacent functions and methods.',
    },
    fixable: 'whitespace',
    schema: [],
    messages: { missing: 'Add a blank line between functions or methods.' },
  },
  create(context) {
    const source = context.sourceCode;

    function check(nodes) {
      for (let index = 1; index < nodes.length; index++) {
        const previous = nodes[index - 1];
        const next = nodes[index];
        if (!isFunction(previous) || !isFunction(next)) continue;
        const comments = source
          .getCommentsBefore(next)
          .filter((comment) => comment.range[0] >= previous.range[1]);
        const boundary = comments[0] ?? next;
        const gap = source.text.slice(previous.range[1], boundary.range[0]);
        if (/\n\s*\n/.test(gap)) continue;
        context.report({
          node: next,
          messageId: 'missing',
          fix: (fixer) => fixer.insertTextAfterRange(previous.range, '\n'),
        });
      }
    }

    return {
      Program: (node) => check(node.body),

      BlockStatement: (node) => check(node.body),

      ClassBody: (node) => check(node.body),

      ObjectExpression: (node) => check(node.properties),
    };
  },
};
