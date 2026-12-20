import type { CSSProperties } from "react";

// Both private previews and shared sites run in an opaque origin.
export default function SiteFrame({ title, srcDoc, style }: {
  title: string;
  srcDoc: string;
  style?: CSSProperties;
}) {
  return (
    <iframe
      title={title} sandbox="allow-scripts" referrerPolicy="no-referrer"
      allow="camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; clipboard-write 'none'"
      srcDoc={srcDoc} style={style}
    />
  );
}
