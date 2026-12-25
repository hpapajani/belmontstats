/**
 * Gold means personal record (PR). Two tiny pieces shared by the box score
 * and the athlete page so both use exactly the same color:
 *  - <PrKey /> is the legend ("gold time = PR") shown at the top of a table.
 *  - <Mark /> prints a result, in gold if it is a PR.
 * The gold is darker in light mode so it stays readable on a white page.
 */
const GOLD = "font-extrabold text-[#a86f00] dark:text-[#f2b632]";

export function PrKey() {
  return (
    <p className="mb-2 text-[0.8125rem] text-muted">
      <span className="font-semibold">Key:</span>{" "}
      <span className={GOLD}>gold time</span> = personal record (PR)
    </p>
  );
}

export function Mark({ text, isPr }: { text: string; isPr?: boolean }) {
  return isPr ? <span className={GOLD}>{text}</span> : <>{text}</>;
}
