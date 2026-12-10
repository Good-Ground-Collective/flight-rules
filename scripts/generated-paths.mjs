export const generatedDirectories = ["bin", "dist", "contracts/code-review"];

export const generatedFiles = [
  ".claude-plugin/marketplace.json",
  ".claude-plugin/plugin.json",
  ".agents/plugins/marketplace.json",
];

export const generated = (path) =>
  generatedDirectories.some((directory) => path.startsWith(`${directory}/`)) || generatedFiles.includes(path);
