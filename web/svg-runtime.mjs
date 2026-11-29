// Esbuild renders the existing desktop glyph JSX into the web sprite at build time.
const svgAttributes = {
  strokeWidth: "stroke-width",
  strokeLinecap: "stroke-linecap",
  strokeLinejoin: "stroke-linejoin",
};

export const workspaceSvgFragment = Symbol("svg fragment");

export function workspaceSvgElement(tag, props, ...children) {
  const content = children.join("");
  if (tag === workspaceSvgFragment) return content;
  const attrs = Object.entries(props ?? {})
    .map(
      ([name, value]) =>
        ` ${svgAttributes[name] ?? name}="${String(value).replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;")}"`,
    )
    .join("");
  return `<${tag}${attrs}>${content}</${tag}>`;
}
