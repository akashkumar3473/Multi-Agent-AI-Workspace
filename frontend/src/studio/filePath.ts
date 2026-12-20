import type { PreviewFile } from "./preview";

// Match the server's rules for relative, portable ZIP paths.
export function pathError(path: string, files: PreviewFile[], original: string) {
  if (!/^[A-Za-z0-9._@()+ /-]+$/.test(path) || path.length > 240) {
    return "Use up to 240 characters. Allowed characters are A–Z, a–z, 0–9, spaces and . _ @ ( ) + / -";
  }
  for (const part of path.split("/")) {
    if (!part || part.trim() !== part || part.endsWith(".")) {
      return "Check for empty names, spaces at the edges or a dot at the end.";
    }
    if (part.toLowerCase() === ".git" || /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(part.split(".")[0].trimEnd())) {
      return `“${part}” is a reserved name. Choose another name.`;
    }
  }
  const target = path.toLowerCase();
  for (const file of files) {
    if (file.path === original) continue;
    const other = file.path.toLowerCase();
    if (target === other || target.startsWith(other + "/") || other.startsWith(target + "/")) {
      return `This path conflicts with “${file.path}”. Choose a different path.`;
    }
  }
  return "";
}
