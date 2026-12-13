export default function SearchLoading() {
  return (
    <main
      role="status"
      aria-busy="true"
      aria-label="Loading search"
      className="mx-auto grid max-w-[760px] gap-3"
    >
      <div className="shimmer h-[170px] rounded-panel" />
      <div className="shimmer h-24 rounded-panel" />
    </main>
  );
}
