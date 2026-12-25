import Link from "next/link";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

/**
 * Renders Gemini's Markdown reply.
 *
 * Safety: react-markdown never renders raw HTML (it shows it as plain text) and strips
 * unsafe link types like `javascript:`. On top of that, links are limited to pages on
 * this site (they must start with a single "/"). Any other link, and any image, is
 * shown as plain text, so a reply can never send a visitor to another website.
 */
const components: Components = {
  a({ href, children }) {
    if (typeof href === "string" && href.startsWith("/") && !href.startsWith("//")) {
      return <Link href={href}>{children}</Link>;
    }
    return <span>{children}</span>;
  },
  img({ alt }) {
    return <span>{alt}</span>;
  },
  // wide tables scroll sideways inside their own box instead of stretching the page
  table({ children }) {
    return (
      <div className="sx-md-scroll">
        <table>{children}</table>
      </div>
    );
  },
};

export function Markdown({ text }: { text: string }) {
  return (
    <div className="sx-md">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {text}
      </ReactMarkdown>
    </div>
  );
}
