import { ReactNodeViewRenderer } from "@tiptap/react";
import { openLink } from "../common/openLink";
import "../note/prosemirror.css";
import { CabiImageView } from "./CabiImageView";
import { cabiDocumentExtensions } from "./cabiDocumentExtensions";

export function cabiEditorExtensions() {
  return cabiDocumentExtensions({ openLink, imageView: ReactNodeViewRenderer(CabiImageView) });
}
