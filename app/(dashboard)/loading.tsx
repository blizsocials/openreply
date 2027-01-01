/** Shown the moment a menu item is tapped, while the server prepares the page. */
export default function Loading() {
  return (
    <div role="status" aria-label="Opening the page" className="animate-pulse space-y-4 motion-reduce:animate-none">
      <div className="h-11 w-56 rounded-xl bg-[#E9E9E9]" />
      <div className="h-14 rounded-2xl bg-[#EDEDED]" />
      <div className="h-[55dvh] rounded-2xl bg-[#EDEDED]" />
    </div>
  );
}
