import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import BookingReceiptViewer from "@/components/booking-receipt-viewer";
import { createBookingReceipt } from "@/services/booking-receipt";
import { bookingError, getCashierReceipt, getCashierReceipts, type CashierReceiptSummary } from "@/services/special-bookings-api";

const money = new Intl.NumberFormat("en-LK", { style: "currency", currency: "LKR" });
const paymentLabel = (type: number) => type === 3 ? "Bank transfer" : type === 2 ? "Card" : "Cash";

export default function SpecialBookingReceiptsPage() {
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<CashierReceiptSummary[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState("");
  const [receiptError, setReceiptError] = useState("");
  const [opening, setOpening] = useState("");
  const [receipt, setReceipt] = useState<{ pdf: Blob; filename: string } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    getCashierReceipts(search, page, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      setRows(result.receipts);
      setHasMore(result.hasMore);
    }).catch(error => {
      if (!controller.signal.aborted) setListError(bookingError(error));
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [search, page]);

  function changePage(nextPage: number) {
    if (nextPage === page) return;
    setLoading(true);
    setListError("");
    setPage(nextPage);
  }

  async function openReceipt(reference: string) {
    setOpening(reference);
    setReceiptError("");
    try {
      const saved = await getCashierReceipt(reference);
      const { doc, filename } = createBookingReceipt(saved.customerName, paymentLabel(saved.paymentType), saved.slots, undefined, saved);
      setReceipt({ pdf: doc.output("blob"), filename });
    } catch (error) {
      setReceiptError(bookingError(error));
    } finally {
      setOpening("");
    }
  }

  return (
    <main className="min-h-screen bg-gray-50 p-4 sm:p-6">
      <header className="mb-6">
        <Link to="/special-bookings" className="text-sm font-medium text-slate-600 underline">Back to Special Bookings</Link>
        <h1 className="mt-3 text-2xl font-bold text-gray-900">Special Booking Receipts</h1>
      </header>
      <form className="mb-4 flex flex-wrap items-end gap-2" onSubmit={event => {
        event.preventDefault();
        const nextSearch = query.trim();
        if (nextSearch === search && page === 1) return;
        setLoading(true);
        setListError("");
        setSearch(nextSearch);
        setPage(1);
      }}>
        <label className="grid gap-1 text-sm font-medium text-slate-700">
          Customer name or phone
          <input value={query} onChange={event => setQuery(event.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2" />
        </label>
        <button className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white">Search</button>
      </form>
      {receiptError && <p role="alert" className="mb-4 text-sm text-red-700">{receiptError}</p>}
      {loading ? <p role="status">Loading receipts…</p> : listError ? <p role="alert" className="text-red-700">{listError}</p> :
        rows.length === 0 ? <p>No paid special booking receipts found.</p> : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-100">
                <tr>{["Paid on", "Customer", "Payment", "Slots", "Total paid", "Receipt"].map(label =>
                  <th key={label} scope="col" className="px-4 py-3">{label}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {rows.map(row => (
                  <tr key={row.reference}>
                    <td className="whitespace-nowrap px-4 py-3">{row.paidAt.slice(0, 10)}</td>
                    <td className="px-4 py-3">{row.customerName}</td>
                    <td className="whitespace-nowrap px-4 py-3">{paymentLabel(row.paymentType)}</td>
                    <td className="px-4 py-3">{row.slotCount}</td>
                    <td className="whitespace-nowrap px-4 py-3">{money.format(row.totalPaid)}</td>
                    <td className="px-4 py-3">
                      <button type="button" disabled={!!opening} onClick={() => void openReceipt(row.reference)}
                        className="whitespace-nowrap rounded-lg border border-slate-300 px-3 py-1.5 font-semibold disabled:opacity-50">
                        {opening === row.reference ? "Opening…" : "Open receipt"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      {!loading && !listError && (page > 1 || hasMore) && (
        <nav aria-label="Receipt pages" className="mt-4 flex items-center gap-3 text-sm">
          <button type="button" disabled={page === 1} onClick={() => changePage(page - 1)} className="rounded border px-3 py-1 disabled:opacity-40">Previous</button>
          <span>Page {page}</span>
          <button type="button" disabled={!hasMore} onClick={() => changePage(page + 1)} className="rounded border px-3 py-1 disabled:opacity-40">Next</button>
        </nav>
      )}
      {receipt && <BookingReceiptViewer {...receipt} onClose={() => setReceipt(null)} />}
    </main>
  );
}
