import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Components } from "react-markdown";
import { parseAbout, type Card } from "@/lib/markdown/about-model";

/**
 * Draws the About page body from its markdown. Used by BOTH the public /about page and the admin
 * editor's live preview, so what you preview is exactly what visitors get.
 *
 * Safety: react-markdown never runs raw HTML (a typed <script> shows as plain text), and image
 * syntax is switched off, because photos only go in through the photo editors.
 */

/** How the pieces of a markdown PANEL look (matches the old hand-written About page). */
const panelComponents: Components = {
  // The page's banner is the one <h1>, so a "#" in the markdown becomes an h2 like "##".
  h1: ({ children }) => <h2 className="text-[1.0625rem] font-bold">{children}</h2>,
  h2: ({ children }) => <h2 className="text-[1.0625rem] font-bold">{children}</h2>,
  h3: ({ children }) => <h3 className="mt-4 font-semibold text-fg">{children}</h3>,
  p: ({ children }) => <p className="mt-3 text-sm leading-relaxed text-muted first:mt-0">{children}</p>,
  ul: ({ children }) => <ul className="mt-3 list-disc space-y-1 pl-5 text-sm leading-relaxed text-muted">{children}</ul>,
  ol: ({ children }) => <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm leading-relaxed text-muted">{children}</ol>,
  a: ({ href, children }) => (
    <a href={href} className="underline" {...(href?.startsWith("http") ? { rel: "noopener noreferrer", target: "_blank" } : {})}>
      {children}
    </a>
  ),
};

/** Inline-only markdown for a card's title or body (bold, links, code; no paragraphs). */
function Inline({ text }: { text: string }) {
  return (
    <Markdown remarkPlugins={[remarkGfm]} allowedElements={["p", "strong", "em", "a", "code", "del"]} unwrapDisallowed components={{ p: ({ children }) => <>{children}</>, a: panelComponents.a }}>
      {text}
    </Markdown>
  );
}

function CardView({ card }: { card: Card }) {
  return (
    <div className="min-w-0 rounded-panel bg-panel p-4">
      {card.title ? <h2 className="text-[1.0625rem] font-bold"><Inline text={card.title} /></h2> : null}
      {card.body ? <p className={`text-sm leading-relaxed text-muted ${card.title ? "mt-2" : ""}`}><Inline text={card.body} /></p> : null}
    </div>
  );
}

export function AboutBody({ body }: { body: string }) {
  const { blocks } = parseAbout(body);
  return (
    <>
      {blocks.map((block, i) =>
        block.type === "panel" ? (
          <section key={i} className="rounded-panel bg-panel p-4 sm:p-5">
            <div className="max-w-[70ch]">
              <Markdown remarkPlugins={[remarkGfm]} disallowedElements={["img"]} unwrapDisallowed components={panelComponents}>
                {block.markdown}
              </Markdown>
            </div>
          </section>
        ) : (
          <div key={i} className="grid gap-3.5">
            {block.rows.map((row, r) => (
              // One card per filled cell, sharing the row's width equally on tablets and up; stacked on phones.
              <div
                key={r}
                className="grid grid-cols-1 gap-3.5 md:[grid-template-columns:repeat(var(--n),minmax(0,1fr))]"
                style={{ "--n": row.length } as React.CSSProperties}
              >
                {row.map((card, c) => <CardView key={c} card={card} />)}
              </div>
            ))}
          </div>
        ),
      )}
    </>
  );
}
