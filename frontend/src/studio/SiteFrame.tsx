import type { CSSProperties, Ref } from "react";

// Both private previews and shared sites run in an opaque origin.
export default function SiteFrame({ title, srcDoc, style, frameRef }: {
  title: string;
  srcDoc: string;
  style?: CSSProperties;
  frameRef?: Ref<HTMLIFrameElement>;
}) {
  return (
    <iframe
      title={title} sandbox="allow-scripts" referrerPolicy="no-referrer"
      allow="camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; clipboard-write 'none'"
      srcDoc={srcDoc} style={style} ref={frameRef}
    />
  );
}
