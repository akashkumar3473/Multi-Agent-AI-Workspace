import type { CSSProperties, Ref } from "react";
import { framePolicy } from "./framePolicy";

// Both private previews and shared sites run in an opaque origin.
export default function SiteFrame({ title, srcDoc, style, frameRef }: {
  title: string;
  srcDoc: string;
  style?: CSSProperties;
  frameRef?: Ref<HTMLIFrameElement>;
}) {
  return (
    <iframe
      title={title} {...framePolicy}
      srcDoc={srcDoc} style={style} ref={frameRef}
    />
  );
}
