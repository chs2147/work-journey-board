import {
  cleanName,
  FIRST_WORKSPACE,
  isColor,
  isIcon,
  NAME_MAX,
  WORKSPACE_ICONS,
} from "../src/domain/workspace";
import { CATEGORY_COLOR_KEYS, CATEGORY_COLORS } from "../src/shared/palette";
import { STR } from "../src/shared/strings";
import { WorkspaceGlyph } from "../src/ui/common/workspaceIcons";

export { cleanName, isColor, isIcon, NAME_MAX };
export const iconOptions = WORKSPACE_ICONS.map((icon) => [icon, STR.workspace.icons[icon]]);
export const colorOptions = CATEGORY_COLOR_KEYS.map((color) => [color, CATEGORY_COLORS[color].name]);

export function workspaceLook(source) {
  return {
    name:
      typeof source?.name === "string" && source.name.trim()
        ? source.name.slice(0, 80)
        : "온라인 워크스페이스",
    color: isColor(source?.color) ? source.color : FIRST_WORKSPACE.color,
    icon: isIcon(source?.icon) ? source.icon : FIRST_WORKSPACE.icon,
  };
}

export const workspaceSprite =
  '<svg xmlns="http://www.w3.org/2000/svg">' +
  WORKSPACE_ICONS.map(
    (icon) => `<symbol id="${icon}" viewBox="0 0 24 24">${WorkspaceGlyph({ icon, size: 24 })}</symbol>`,
  ).join("") +
  "</svg>";
export { normalizeCategoryName } from "../src/domain/categories.ts";
export { normalizeTagName, TAG_NAME_MAX } from "../src/domain/tags.ts";
