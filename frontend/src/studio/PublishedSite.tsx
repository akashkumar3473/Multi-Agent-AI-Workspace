import { useEffect, useState } from "react";
import { Mark } from "../components/Brand";
import { apiBase } from "../services/api";
import { renderDocument } from "./previewDocument";
import SiteFrame from "./SiteFrame";
import "./published.css";

export default function PublishedSite({ slug }: { slug: string }) {
  const [result, setResult] = useState<{ srcDoc: string } | "missing" | "failed">();
  useEffect(() => {
    const controller = new AbortController();
    const oldTitle = document.title;
    document.title = "Shared site · CodeForge AI";
    async function load() {
      if (!/^[\w-]{32}$/.test(slug)) return "missing" as const;
      const response = await fetch(apiBase + "/sites/" + slug, {
        signal: controller.signal, credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store",
      });
      if (response.status === 404) return "missing" as const;
      if (!response.ok) throw new Error();
      return { srcDoc: await renderDocument(await response.json()) };
    }
    load().then(value => {
      if (!controller.signal.aborted) setResult(value);
    }).catch(() => {
      if (!controller.signal.aborted) setResult("failed");
    });
    return () => { controller.abort(); document.title = oldTitle; };
  }, [slug]);

  return (
    <main className="published-site">
      <header>
        <strong><Mark size={24} /> Published with CodeForge AI</strong>
        <span>This site was created by a user. Keep personal information private.</span>
      </header>
      {!result ? <p role="status">Opening site…</p> :
        result === "missing" ? <p role="status">This link is invalid or the site was unpublished.</p> :
        result === "failed" ? (
          <p role="alert">Couldn’t load this site. <button className="btn secondary"
            onClick={() => window.location.reload()}>Try again</button></p>
        ) : <SiteFrame title="Published project" srcDoc={result.srcDoc} />}
    </main>
  );
}
