const generatedFiles = [
  "contracts/code-review/review.v1.schema.json",
  "contracts/code-review/review.v1.transport.schema.json",
  ".claude-plugin/marketplace.json",
  ".claude-plugin/plugin.json",
  ".agents/plugins/marketplace.json",
];

export const generated = (path) => path.startsWith("bin/") || path.startsWith("dist/") || generatedFiles.includes(path);
