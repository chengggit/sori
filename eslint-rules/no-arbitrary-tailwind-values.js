const SCALE_PROPERTIES = new Set([
  "text",
  "leading",
  "tracking",
  "p",
  "px",
  "py",
  "pt",
  "pb",
  "pl",
  "pr",
  "ps",
  "pe",
  "m",
  "mx",
  "my",
  "mt",
  "mb",
  "ml",
  "mr",
  "ms",
  "me",
  "gap",
  "gap-x",
  "gap-y",
  "space-x",
  "space-y",
  "h",
  "size",
  "inset",
  "inset-x",
  "inset-y",
  "top",
  "right",
  "bottom",
  "left",
]);

const HALF_STEP_PROPERTIES = new Set(["p", "px", "py", "pt", "pb", "pl", "pr", "m", "mx", "my", "gap"]);

function utilityPart(token) {
  let depth = 0;
  let lastColon = -1;
  for (let index = 0; index < token.length; index += 1) {
    const character = token[index];
    if (character === "[") depth += 1;
    else if (character === "]") depth = Math.max(0, depth - 1);
    else if (character === ":" && depth === 0) lastColon = index;
  }
  return token.slice(lastColon + 1);
}

function normalizeUtility(part) {
  let utility = part;
  while (utility.startsWith("!") || utility.startsWith("-")) {
    utility = utility.slice(1);
  }
  return utility.replace(/!$/, "");
}

function isScaleProperty(property) {
  return SCALE_PROPERTIES.has(property) || property === "rounded" || property.startsWith("rounded-");
}

function scan(text, onFinding) {
  const seen = new Set();
  for (const token of text.split(/\s+/)) {
    if (!token) continue;
    const utility = normalizeUtility(utilityPart(token));
    if (!utility) continue;

    const arbitraryIndex = utility.indexOf("-[");
    if (arbitraryIndex > 0) {
      const property = utility.slice(0, arbitraryIndex);
      if (isScaleProperty(property)) {
        const afterPrefix = utility.slice(arbitraryIndex + 2);
        const closeIndex = afterPrefix.indexOf("]");
        if (closeIndex >= 0) {
          const value = afterPrefix.slice(0, closeIndex);
          if (!/var\(|calc\(/.test(value)) {
            const key = `arbitrary:${token}`;
            if (!seen.has(key)) {
              seen.add(key);
              onFinding("arbitrary", token);
            }
          }
        }
      }
    }

    const halfStep = /^([a-z]+)-(1\.5|2\.5|3\.5)$/.exec(utility);
    if (halfStep && HALF_STEP_PROPERTIES.has(halfStep[1])) {
      const key = `half-step:${token}`;
      if (!seen.has(key)) {
        seen.add(key);
        onFinding("half-step", token);
      }
    }
  }
}

export default {
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow scale arbitrary Tailwind values and off-scale 1.5/2.5/3.5 spacing utilities",
    },
    schema: [],
    messages: {
      arbitrary:
        "Arbitrary Tailwind scale value '{{value}}' is not allowed; use a scale/token utility or component CSS instead.",
      "half-step":
        "Off-scale Tailwind spacing step '{{value}}' is not allowed; use 0.5 (2px) or a whole step.",
    },
  },
  create(context) {
    function check(node, text) {
      scan(text, (messageId, value) => {
        context.report({ node, messageId, data: { value } });
      });
    }

    return {
      Literal(node) {
        if (typeof node.value === "string") check(node, node.value);
      },
      SvelteLiteral(node) {
        if (typeof node.value === "string") check(node, node.value);
      },
      TemplateElement(node) {
        const text = node.value.cooked ?? node.value.raw;
        if (typeof text === "string") check(node, text);
      },
    };
  },
};
