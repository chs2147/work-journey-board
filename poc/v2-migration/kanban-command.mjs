const fields = {
  "section-create": ["name", "color", "icon"],
  "section-edit": ["section", "name", "color", "icon"],
  "section-icon": ["section", "icon"],
  "section-delete": ["section"],
  "section-order": ["order"],
  "card-create": ["section", "category", "date", "text"],
};
const sectionId = (id) => typeof id === "string" && id.length > 0 && id.length <= 64;
const textLength = (text, max) =>
  typeof text === "string" && text.trim().length > 0 && text.trim().length <= max && !/[\r\n\0]/.test(text);

export function checkKanbanCommand(command) {
  if (!command || !Object.hasOwn(fields, command.action)) return false;
  const required = fields[command.action];
  if (
    Object.keys(command).length !== required.length + 2 ||
    !required.every((key) => Object.hasOwn(command, key)) ||
    typeof command.head !== "string" ||
    !/^(0|[1-9][0-9]{0,17})$/.test(command.head)
  )
    return false;

  if (required.includes("section") && !sectionId(command.section)) return false;
  if (
    required.includes("icon") &&
    command.icon !== null &&
    (typeof command.icon !== "string" || !/^[a-z][a-z0-9-]{0,39}$/.test(command.icon))
  )
    return false;
  if (
    required.includes("name") &&
    (!textLength(command.name, 20) ||
      ["todo", "done"].includes(command.name.trim().toLowerCase()) ||
      !["violet", "amber", "teal", "rose", "gray"].includes(command.color))
  )
    return false;
  if (command.action === "section-order")
    return (
      Array.isArray(command.order) &&
      command.order.length >= 2 &&
      command.order.length <= 10 &&
      command.order.every(sectionId) &&
      new Set(command.order).size === command.order.length
    );
  if (command.action === "card-create") {
    const validDate = typeof command.date === "string" && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(command.date);
    const date = new Date(validDate ? command.date : NaN);
    return (
      Number.isFinite(date.getTime()) &&
      date.toISOString().slice(0, 10) === command.date &&
      command.date >= "0100-01-01" &&
      textLength(command.category, 128) &&
      textLength(command.text, 2000)
    );
  }
  return true;
}
