import { useEffect, useState } from "react";
import { getDayEndHistory } from "@/services/dayend-api";

const money = new Intl.NumberFormat("en-LK", { style: "currency", currency: "LKR" });
const time = new Intl.DateTimeFormat("en-LK", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Colombo",
});
const button = "cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40";
const field = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";
const empty = { page: 1, from: "", to: "" };

export default function DayEndHistory({ workingDate }: { workingDate?: string }) {
  const [open, setOpen] = useState(false);

  return (
    <section className="mb-6 rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold text-slate-900">Day-end history</h2>
        <button type="button" className={button} aria-expanded={open} onClick={() => setOpen(value => !value)}>
          {open ? "Hide history" : "View history"}
        </button>
      </div>
      {open && <HistoryList key={workingDate} />}
    </section>
  );
}

function HistoryList() {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [request, setRequest] = useState(empty);
  const [result, setResult] = useState<Awaited<ReturnType<typeof getDayEndHistory>> | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    getDayEndHistory(request.page, request.from, request.to, controller.signal)
      .then(data => { if (!controller.signal.aborted) setResult(data); })
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [request]);

  function load(next: typeof empty) {
    setResult(null);
    setError(false);
    setRequest({ ...next });
  }

  return (
    <>
      <form className="my-4 flex flex-wrap items-end gap-2" onSubmit={event => {
        event.preventDefault();
        load({ page: 1, from, to });
      }}>
        <label className="grid gap-1 text-sm font-medium text-slate-700">
          From business date
          <input type="date" value={from} max={to || undefined} className={field} onChange={event => setFrom(event.target.value)} />
        </label>
        <label className="grid gap-1 text-sm font-medium text-slate-700">
          To business date
          <input type="date" value={to} min={from || undefined} className={field} onChange={event => setTo(event.target.value)} />
        </label>
        <button className={button}>Apply filters</button>
        <button type="button" className={button} onClick={() => { setFrom(""); setTo(""); load(empty); }}>Clear</button>
      </form>
      {error ? <p role="alert" className="text-sm text-red-700">Unable to load day-end history.</p> :
        !result ? <p role="status" className="text-sm text-slate-600">Loading history…</p> :
        result.records.length === 0 ? <p className="text-sm text-slate-600">No closed days found.</p> : (
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-100 text-slate-900">
                <tr>{["Business date", "Closed by", "Closed at (Sri Lanka)", "Opening cash", "Expected cash", "Counted cash", "Discrepancy", "Retained cash", "Remark"].map(label =>
                  <th key={label} scope="col" className="whitespace-nowrap px-3 py-2">{label}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {result.records.map(row => (
                  <tr key={row.businessDate}>
                    <td className="whitespace-nowrap px-3 py-2 font-semibold">{row.businessDate}</td>
                    <td className="px-3 py-2">{row.closedByName ?? "Unavailable"}</td>
                    <td className="whitespace-nowrap px-3 py-2">{row.closedAtUtc ? time.format(new Date(row.closedAtUtc)) : "Unavailable"}</td>
                    {[row.openingCash, row.expectedCash, row.actualCash, row.discrepancy, row.retainedCash].map((amount, index) =>
                      <td key={index} className="whitespace-nowrap px-3 py-2 tabular-nums">{money.format(amount)}</td>)}
                    <td className="min-w-36 break-words px-3 py-2">{row.remark || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      {result && (request.page > 1 || result.hasMore) && (
        <nav aria-label="Day-end history pages" className="mt-3 flex items-center gap-3 text-sm">
          <button type="button" className={button} disabled={request.page === 1}
            onClick={() => load({ ...request, page: request.page - 1 })}>Previous</button>
          <span>Page {request.page}</span>
          <button type="button" className={button} disabled={!result.hasMore}
            onClick={() => load({ ...request, page: request.page + 1 })}>Next</button>
        </nav>
      )}
    </>
  );
}
