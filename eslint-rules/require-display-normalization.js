const RISKY_TEXT_FIELDS = new Set([
  "title",
  "name",
  "word",
  "normalizedForm",
  "context",
  "sourceTitle",
  "term",
  "text",
  "channel",
  "note",
  "meaning",
  "hanja",
  "prompt",
  "content",
]);

const SAFE_FUNCTIONS = new Set(["normalizeDisplayText", "displayWord", "displayTitle"]);

const ATTRIBUTE_NODES = new Set([
  "SvelteAttribute",
  "SvelteShorthandAttribute",
  "SvelteDirective",
  "SvelteSpreadAttribute",
]);

function isSafeCall(node) {
  if (node.callee.type === "Identifier" && SAFE_FUNCTIONS.has(node.callee.name)) return true;
  if (
    node.callee.type === "MemberExpression" &&
    !node.callee.computed &&
    node.callee.property.type === "Identifier" &&
    node.callee.property.name === "normalize"
  ) {
    const mode = node.arguments[0];
    return mode?.type === "Literal" && mode.value === "NFC";
  }
  return false;
}

function inAttribute(node) {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (ATTRIBUTE_NODES.has(parent.type)) return true;
  }
  return false;
}

export default {
  meta: {
    type: "problem",
    docs: {
      description: "Require user-visible Svelte text to compose decomposed Hangul before rendering",
    },
    schema: [],
    messages: {
      unnormalized:
        "Rendered text '{{expression}}' may contain decomposed Hangul; wrap it with normalizeDisplayText() (or displayWord/displayTitle).",
    },
  },
  create(context) {
    const sourceCode = context.sourceCode;
    const reported = new Set();

    function report(node) {
      const key = `${node.range[0]}:${node.range[1]}`;
      if (reported.has(key)) return;
      reported.add(key);
      context.report({
        node,
        messageId: "unnormalized",
        data: { expression: sourceCode.getText(node) },
      });
    }

    function scan(node, safe = false) {
      if (!node || safe || typeof node !== "object") return;
      if (Array.isArray(node)) {
        for (const item of node) scan(item, safe);
        return;
      }
      switch (node.type) {
        case "Identifier":
          if (RISKY_TEXT_FIELDS.has(node.name)) report(node);
          return;
        case "MemberExpression":
          if (
            !node.computed &&
            node.property.type === "Identifier" &&
            RISKY_TEXT_FIELDS.has(node.property.name)
          ) {
            report(node);
            return;
          }
          scan(node.object, safe);
          return;
        case "CallExpression":
          if (isSafeCall(node)) return;
          scan(node.callee, safe);
          scan(node.arguments, safe);
          return;
        case "NewExpression":
          scan(node.callee, safe);
          scan(node.arguments, safe);
          return;
        case "ChainExpression":
        case "AwaitExpression":
          scan(node.expression, safe);
          return;
        case "UnaryExpression":
        case "UpdateExpression":
        case "SpreadElement":
          scan(node.argument, safe);
          return;
        case "BinaryExpression":
        case "LogicalExpression":
          scan(node.left, safe);
          scan(node.right, safe);
          return;
        case "AssignmentExpression":
          scan(node.right, safe);
          return;
        case "ConditionalExpression":
          scan(node.test, safe);
          scan(node.consequent, safe);
          scan(node.alternate, safe);
          return;
        case "SequenceExpression":
          scan(node.expressions, safe);
          return;
        case "TemplateLiteral":
          scan(node.expressions, safe);
          return;
        case "TaggedTemplateExpression":
          scan(node.tag, safe);
          scan(node.quasi.expressions, safe);
          return;
        case "ArrayExpression":
          scan(node.elements, safe);
          return;
        case "ObjectExpression":
          for (const property of node.properties) {
            if (property.type === "SpreadElement") scan(property.argument, safe);
            else scan(property.value, safe);
          }
          return;
        case "ArrowFunctionExpression":
        case "FunctionExpression":
          scan(node.body, safe);
          return;
        case "TSAsExpression":
        case "TSSatisfiesExpression":
        case "TSNonNullExpression":
        case "TypeCastExpression":
          scan(node.expression, safe);
          return;
        default:
          return;
      }
    }

    return {
      SvelteMustacheTag(node) {
        if (inAttribute(node)) return;
        scan(node.expression);
      },
    };
  },
};
