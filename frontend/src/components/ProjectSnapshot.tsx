import { useEffect, useState } from "react";
import api, { apiError } from "../services/api";
import { openStudio } from "../services/projects";
import { prepare, type PreviewFile } from "../studio/preview";
import { renderDocument } from "../studio/previewDocument";
import SiteFrame from "../studio/SiteFrame";
import { LuCodeXml } from "react-icons/lu";

export default function ProjectSnapshot({ id }: { id: number }) {
  const [doc, setDoc] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    api.get<{ files: PreviewFile[] }>("/studio/" + id, { signal }).then(async ({ data }) => {
      if (signal.aborted) return;
      const { bundle } = prepare(data.files, "");
      const page = await renderDocument(bundle);
      if (!signal.aborted) setDoc(page);
    }).catch(err => {
      if (!signal.aborted) setError(apiError(err, "Open Studio to check your files or add a frontend entry point."));
    });
    return () => controller.abort();
  }, [id]);

  return <>
    {doc ? <SiteFrame title="Project quick preview" srcDoc={doc} /> :
      <p role="status">{error || "Preparing preview…"}</p>}
    <div className="quick-action">
      <span>Uses saved files or the latest generated code.</span>
      <button className="btn primary" onClick={() => openStudio(id)}><LuCodeXml /> Open studio</button>
    </div>
  </>;
}
