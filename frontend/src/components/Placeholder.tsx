import { DrawnMark } from "./DrawnMark";

export function Placeholder({ title, note }: { title: string; note: string }) {
  return (
    <div className="grid place-items-center py-24 text-center">
      <div>
        <DrawnMark className="mx-auto h-24 w-24" />
        <h1 className="mt-5 font-display text-3xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-1 text-sm text-slate">{note}</p>
      </div>
    </div>
  );
}
