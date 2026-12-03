import { useEffect, useRef, useState } from "react";
import { Printer } from "lucide-react";
import BookingReceiptViewer from "@/components/booking-receipt-viewer";
import { createBookingReceipt } from "@/services/booking-receipt";
import {
  bookingError, getBookingDetails, listBookingDetails,
  type BookingDetails, type BookingDetailsFilters, type BookingDetailsPageResult, type BookingDetailsRow,
} from "@/services/special-bookings-api";

const statuses: Record<number, string> = {
  1: "Pending", 2: "Confirmed", 3: "Cancelled", 4: "Completed", 5: "Pending payment",
};
const paymentMethods: Record<number, string> = { 1: "Cash", 2: "Card", 3: "Bank transfer" };
const statusColors: Record<number, string> = {
  1: "bg-amber-50 text-amber-800",
  2: "bg-emerald-50 text-emerald-800",
  3: "bg-slate-100 text-slate-700",
  4: "bg-blue-50 text-blue-800",
  5: "bg-amber-50 text-amber-800",
};
const emptyFilters: BookingDetailsFilters = { search: "", from: "", to: "", status: "", type: "" };
const money = new Intl.NumberFormat("en-LK", { style: "currency", currency: "LKR" });
const slotDateFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const createdAtFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Colombo", day: "numeric", month: "short", year: "numeric",
  hour: "numeric", minute: "2-digit", hour12: true,
});
const slotDayFormat = new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: "UTC" });
const field = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-slate-500";
const button = "inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40";

function StatusBadge({ status }: { status: number | null }) {
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${statusColors[status ?? 0] ?? "bg-slate-100 text-slate-700"}`}>
    {status == null ? "Mixed" : statuses[status] ?? "Unknown"}
  </span>;
}

export default function BookingDetailsPage() {
  const [draft, setDraft] = useState(emptyFilters);
  const [request, setRequest] = useState({ filters: emptyFilters, page: 1 });
  const [result, setResult] = useState<BookingDetailsPageResult | null>(null);
  const [listError, setListError] = useState("");
  const [actionError, setActionError] = useState("");
  const [opening, setOpening] = useState(false);
  const [details, setDetails] = useState<BookingDetails | null>(null);
  const [receipt, setReceipt] = useState<{ pdf: Blob; filename: string } | null>(null);
  const actionRequest = useRef<AbortController | null>(null);
  const { filters, page } = request;
  const currentPage = result?.page ?? page;
  const hasNextPage = result?.totalPages == null
    ? result?.hasMore === true
    : currentPage < result.totalPages;

  useEffect(() => {
    const controller = new AbortController();
    listBookingDetails(filters, page, controller.signal).then(data => {
      if (!controller.signal.aborted) setResult(data);
    }).catch(error => {
      if (!controller.signal.aborted) setListError(bookingError(error));
    });
    return () => controller.abort();
  }, [filters, page]);

  useEffect(() => () => actionRequest.current?.abort(), []);

  function load(nextFilters: BookingDetailsFilters, nextPage: number) {
    actionRequest.current?.abort();
    setOpening(false);
    setResult(null);
    setListError("");
    setActionError("");
    setRequest({ filters: { ...nextFilters }, page: nextPage });
  }

  async function open(row: BookingDetailsRow, print: boolean) {
    const controller = new AbortController();
    actionRequest.current = controller;
    setOpening(true);
    setActionError("");
    try {
      const booking = await getBookingDetails(row.id, controller.signal);
      if (controller.signal.aborted) return;
      if (print) {
        if (!booking.canPrint) throw new Error("A paid receipt is unavailable for this booking.");
        const { doc, filename } = createBookingReceipt(booking.customerName, paymentMethods[booking.paymentType],
          booking.slots, undefined, booking);
        setReceipt({ pdf: doc.output("blob"), filename });
      } else {
        setDetails(booking);
      }
    } catch (error) {
      if (!controller.signal.aborted) setActionError(bookingError(error));
    } finally {
      if (!controller.signal.aborted) setOpening(false);
    }
  }

  return (
    <main className="min-h-screen bg-gray-50 p-4 sm:p-6">
      <header className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Booking Details</h1>
      </header>
      <form className="mb-4 flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4 text-slate-700"
        onSubmit={event => { event.preventDefault(); load({ ...draft, search: draft.search.trim() }, 1); }}>
        <label className="grid min-w-48 flex-1 gap-1.5 text-sm font-semibold">
          Customer name or phone
          <input type="search" value={draft.search} onChange={event => setDraft({ ...draft, search: event.target.value })} className={field} />
        </label>
        <label className="grid gap-1 text-sm font-medium">
          From booking date
          <input type="date" value={draft.from} max={draft.to || undefined} onChange={event => setDraft({ ...draft, from: event.target.value })} className={field} />
        </label>
        <label className="grid gap-1 text-sm font-medium">
          To booking date
          <input type="date" value={draft.to} min={draft.from || undefined} onChange={event => setDraft({ ...draft, to: event.target.value })} className={field} />
        </label>
        <label className="grid gap-1 text-sm font-medium">
          Status
          <select value={draft.status} onChange={event => setDraft({ ...draft, status: event.target.value })} className={field}>
            <option value="">All statuses</option>
            {Object.entries(statuses).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm font-medium">
          Type
          <select value={draft.type} onChange={event => setDraft({ ...draft, type: event.target.value })} className={field}>
            <option value="">All types</option>
            <option value="regular">Regular booking</option>
            <option value="special">Special booking</option>
          </select>
        </label>
        <button className="cursor-pointer rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-700">Search</button>
        <button type="button" className={button} onClick={() => { setDraft(emptyFilters); load(emptyFilters, 1); }}>Clear</button>
      </form>
      {actionError && <p role="alert" className="mb-3 text-sm text-red-700">{actionError}</p>}
      {listError ? <p role="alert" className="text-red-700">{listError}</p> : !result ? <p role="status">Loading bookings…</p> :
        result.bookings.length === 0 ? <p>No matching bookings found.</p> : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-100 text-slate-900">
                <tr>{["Booking dates", "Customer", "Type", "Status", "Slots", "Amount", "Actions"].map(label =>
                  <th key={label} scope="col" className="px-4 py-3">{label}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {result.bookings.map(row => <tr key={row.id} className="hover:bg-slate-50">
                  <td className="whitespace-nowrap px-4 py-3">{row.firstDate}{row.lastDate !== row.firstDate && ` – ${row.lastDate}`}</td>
                  <td className="px-4 py-3"><div className="font-medium">{row.customerName}</div><div className="text-slate-600">{row.phoneNumber}</div></td>
                  <td className="whitespace-nowrap px-4 py-3">{row.isSpecial ? "Special booking" : "Regular booking"}</td>
                  <td className="whitespace-nowrap px-4 py-3"><StatusBadge status={row.status} /></td>
                  <td className="px-4 py-3">{row.slotCount}</td>
                  <td className="whitespace-nowrap px-4 py-3 tabular-nums">{money.format(row.amount)}</td>
                  <td className="whitespace-nowrap px-4 py-3">
                    <div className="flex items-stretch gap-2">
                      <button type="button" className={button} disabled={opening} onClick={() => void open(row, false)}>View</button>
                      <button type="button" className={button} disabled={opening || !row.canPrint} onClick={() => void open(row, true)}>
                        <Printer size={16} aria-hidden="true" />
                        Print receipt
                      </button>
                    </div>
                  </td>
                </tr>)}
              </tbody>
            </table>
          </div>
        )}
      {result && (
        <nav aria-label="Booking pages" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm">
          <span className="text-slate-600">
            {result.totalBookings == null
              ? `${result.bookings.length} shown`
              : `${result.totalBookings.toLocaleString()} ${result.totalBookings === 1 ? "booking" : "bookings"}`}
          </span>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className={button} disabled={currentPage === 1} onClick={() => load(filters, currentPage - 1)}>Previous</button>
            <span>Page {currentPage}{result.totalPages != null && ` of ${result.totalPages}`}</span>
            <button type="button" className={button} disabled={!hasNextPage} onClick={() => load(filters, currentPage + 1)}>Next</button>
          </div>
        </nav>
      )}
      {details && <DetailsDialog booking={details} onClose={() => setDetails(null)} />}
      {receipt && <BookingReceiptViewer {...receipt} onClose={() => setReceipt(null)} />}
    </main>
  );
}

function DetailsDialog({ booking, onClose }: { booking: BookingDetails; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const total = booking.slots.reduce((sum, slot) => sum + slot.bookingAmount, 0);
  const createdAt = Math.min(...booking.slots.flatMap(({ createdAt }) => {
    if (!createdAt) return [];
    // Audit timestamps without an offset are stored in Sri Lanka time.
    const timestamp = Date.parse(/^\d{4}-\d{2}-\d{2}T[\d:.]+$/.test(createdAt) ? `${createdAt}+05:30` : createdAt);
    return Number.isFinite(timestamp) ? [timestamp] : [];
  }));
  useEffect(() => { dialog.current?.showModal(); }, []);

  return (
    <dialog ref={dialog} aria-labelledby="booking-details-title" onClose={onClose}
      className="fixed inset-0 m-auto w-[95vw] max-w-4xl overflow-hidden rounded-2xl bg-white p-0 shadow-xl backdrop:bg-black/60">
      <div className="flex max-h-[90dvh] flex-col">
        <header className="shrink-0 border-b border-slate-200 p-4 sm:p-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 id="booking-details-title" className="text-xl font-bold text-slate-900">Booking details</h2>
              <p className="mt-1 text-sm text-slate-600">
                {Number.isFinite(createdAt) ? (
                  <>Created on <time dateTime={new Date(createdAt).toISOString()}>{createdAtFormat.format(createdAt)}</time></>
                ) : "Creation date unavailable"}
              </p>
            </div>
            <button type="button" autoFocus className={button} onClick={() => dialog.current?.close()}>Close</button>
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-x-5 gap-y-4 rounded-xl bg-slate-50 p-4 text-sm sm:grid-cols-4 [&_dd]:mt-0.5 [&_dd]:font-semibold [&_dt]:text-slate-600">
            <div><dt>Customer</dt><dd>{booking.customerName}</dd></div>
            <div><dt>Phone</dt><dd>{booking.phoneNumber}</dd></div>
            <div><dt>Payment method</dt><dd>{paymentMethods[booking.paymentType] ?? "Unavailable"}</dd></div>
            <div><dt>Booking total</dt><dd>{money.format(total)}</dd></div>
          </dl>
        </header>
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-5">
          <h3 className="font-semibold text-slate-900">{booking.slots.length} {booking.slots.length === 1 ? "slot" : "slots"}</h3>
        </div>
        <div className="min-h-0 overflow-auto">
          <table className="w-full table-fixed text-left text-sm">
            <thead className="sticky top-0 z-10 bg-slate-100 text-slate-900">
              <tr>
                <th scope="col" className="px-3 py-2.5 sm:pl-5">Date</th>
                <th scope="col" className="w-[34%] px-3 py-2.5">Court and time</th>
                <th scope="col" className="px-3 py-2.5">Status</th>
                <th scope="col" className="px-3 py-2.5 text-right sm:pr-5">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {booking.slots.map(slot => <tr key={slot.bookingNumber} className="even:bg-slate-50">
                <td className="px-3 py-3 sm:pl-5">
                  <div className="font-medium">{slotDayFormat.format(new Date(slot.slotDate))}</div>
                  <div className="text-slate-600">{slotDateFormat.format(new Date(slot.slotDate))}</div>
                </td>
                <td className="px-3 py-3">
                  <div className="font-medium text-slate-900">{slot.courtName}</div>
                  <div className="text-slate-600">{slot.slotStartTime.slice(0, 5)} – {slot.slotEndTime.slice(0, 5)}</div>
                </td>
                <td className="px-3 py-3"><StatusBadge status={slot.status} /></td>
                <td className="px-3 py-3 text-right font-medium tabular-nums sm:pr-5">{money.format(slot.bookingAmount)}</td>
              </tr>)}
            </tbody>
          </table>
        </div>
      </div>
    </dialog>
  );
}
