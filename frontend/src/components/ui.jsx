import { useEffect, useId, useRef, useState } from "react";

export const Page = ({ children, narrow }) => (
  <div className={`mx-auto w-full px-4 pb-16 pt-8 sm:px-6 sm:pt-12 ${narrow ? "max-w-2xl" : "max-w-7xl"}`}>{children}</div>
);

export function Problem({ error, retry }) {
  if (!error) return null;
  return (
    <div role="alert" className="rounded-r-lg border-l-4 border-danger bg-mist px-4 py-3 text-[0.9375rem]">
      {error.message || String(error)}
      {retry && <button type="button" className="link ml-3 font-medium" onClick={retry}>Try again</button>}
    </div>
  );
}

export const Loading = () => <p className="py-16 text-gray" role="status">Loading</p>;

export function Empty({ title, children }) {
  return (
    <div className="rounded-[10px] bg-mist px-6 py-12 sm:px-10">
      <h2 className="text-2xl">{title}</h2>
      <div className="mt-2 max-w-prose text-gray">{children}</div>
    </div>
  );
}

export function Tag({ children, strong }) {
  return <span className={`inline-block whitespace-nowrap rounded-md px-2 py-1 text-xs font-semibold leading-none ${strong ? "bg-navy text-white" : "bg-navy-soft text-navy"}`}>{children}</span>;
}

/** Runs an action once at a time and keeps its error next to the button that caused it. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  // A ref, because two taps can land before the screen has redrawn.
  const going = useRef(false);
  const run = async (fn) => {
    if (going.current) return undefined;
    going.current = true;
    setBusy(true);
    setError(null);
    try { return await fn(); } catch (e) { setError(e); return undefined; } finally { going.current = false; setBusy(false); }
  };
  return { busy, error, run, clear: () => setError(null) };
}

export function Dialog({ open, onClose, title, children }) {
  const ref = useRef(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} aria-labelledby={id} onClose={onClose} className="w-[min(30rem,calc(100vw-2rem))] rounded-[14px] p-6 text-ink sm:p-8"
      onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      {open && <><h2 id={id} className="text-2xl">{title}</h2><div className="mt-3">{children}</div></>}
    </dialog>
  );
}

export function Confirm({ open, onClose, title, children, action, onConfirm, danger }) {
  const act = useAction();
  return (
    <Dialog open={open} onClose={() => { act.clear(); onClose(); }} title={title}>
      <div className="text-gray">{children}</div>
      <div className="mt-4"><Problem error={act.error} /></div>
      <div className="mt-5 flex flex-wrap gap-3">
        <button type="button" className={`btn ${danger ? "btn-danger" : ""}`} disabled={act.busy}
          onClick={() => act.run(async () => { await onConfirm(); onClose(); })}>{action}</button>
        <button type="button" className="btn btn-line" onClick={onClose}>Cancel</button>
      </div>
    </Dialog>
  );
}
