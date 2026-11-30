const recordKey = (value) => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const fields = {
  create: ["title", "url", "categories"],
  bindings: ["key", "categories"],
  move: ["key", "before"],
};

const hasControl = (value) => [...value].some((char) => char < " " || char === "\x7f");

function isWebAddress(value) {
  if (
    typeof value !== "string" ||
    value.length > 2048 ||
    !/^https?:\/\/[^/]/i.test(value) ||
    /[\s\\]/u.test(value) ||
    hasControl(value)
  )
    return false;
  try {
    const url = new URL(value);
    return Boolean(url.hostname && !url.username && !url.password && !value.split(/[/?#]/)[2]?.includes("@"));
  } catch {
    return false;
  }
}

export function checkCabinetCommand(command) {
  if (!command || !Object.hasOwn(fields, command.action)) return false;
  const expected = ["action", "head", ...fields[command.action]];
  if (
    Object.keys(command).length !== expected.length ||
    !expected.every((key) => Object.hasOwn(command, key)) ||
    typeof command.head !== "string" ||
    !/^(0|[1-9][0-9]{0,17})$/.test(command.head)
  )
    return false;
  if (command.action === "move")
    return (
      recordKey(command.key) &&
      command.before !== command.key &&
      (command.before === null || recordKey(command.before))
    );
  const { categories, title, url, key } = command;
  if (
    !Array.isArray(categories) ||
    categories.length > 500 ||
    !categories.every(recordKey) ||
    new Set(categories).size !== categories.length
  )
    return false;
  if (command.action === "bindings") return recordKey(key);
  return (
    typeof title === "string" &&
    [...title].length <= 200 &&
    Boolean(title.trim()) &&
    !hasControl(title) &&
    isWebAddress(url)
  );
}
