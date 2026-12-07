import { getSchema } from "@tiptap/core";
import { cabiDocumentExtensions } from "../src/ui/cabinet/cabiDocumentExtensions";
import { cleanCabiContent } from "../src/domain/cabi";
import type { PMNode } from "../src/domain/note";

export { cabiAssetIds, cabiText, cabiTitle } from "../src/domain/cabi";

const schema = getSchema(cabiDocumentExtensions({ openLink: () => {} }));

export function validateCabiDocument(input: unknown): PMNode {
  const document = cleanCabiContent(input);
  schema.nodeFromJSON(document).check();
  return document;
}
