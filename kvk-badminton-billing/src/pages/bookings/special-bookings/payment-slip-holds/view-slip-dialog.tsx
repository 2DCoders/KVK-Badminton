import { useEffect, useRef, useState } from "react";
import { bookingError, getCashierSlipDetails, type CashierSlipReservation } from "@/services/special-bookings-api";
import { slotTime } from "../booking-utils";

export default function ViewSlipDialog({ row, status, deadline, onClose }: {
  row: CashierSlipReservation; status: string; deadline: string; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [details, setDetails] = useState<Awaited<ReturnType<typeof getCashierSlipDetails>> | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    dialog.current?.showModal();
    const controller = new AbortController();
    getCashierSlipDetails(row.reference, controller.signal)
      .then(result => { if (!controller.signal.aborted) setDetails(result); })
      .catch(reason => { if (!controller.signal.aborted) setError(bookingError(reason)); });
    return () => controller.abort();
  }, [row.reference]);

  return (
    <dialog ref={dialog} aria-labelledby={`view-hold-${row.reference}`} onClose={onClose}
      className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-2xl overflow-auto rounded-2xl border border-gray-200 bg-white p-5 text-gray-900 shadow-2xl backdrop:bg-slate-900/60 sm:p-6">
      <h4 id={`view-hold-${row.reference}`} className="text-lg font-semibold">Payment slip hold</h4>
      <dl className="my-4 grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 text-sm [&_dt]:text-slate-600 [&_dd]:font-semibold">
        <div><dt>Customer</dt><dd>{row.customerName}</dd></div>
        <div><dt>Phone number</dt><dd>{row.phoneNumber}</dd></div>
        <div><dt>Status</dt><dd>{status}</dd></div>
        <div><dt>Payment amount</dt><dd>Rs. {row.finalAmount.toLocaleString("en-LK")}</dd></div>
        <div><dt>Held slots</dt><dd>{row.slotCount}</dd></div>
        <div><dt>Payment deadline</dt><dd>{deadline}</dd></div>
      </dl>
      {error ? <p role="alert" className="text-sm text-red-700">{error}</p> :
        !details ? <p role="status" className="text-sm text-slate-600">Loading held slots…</p> :
        details.slots.length === 0 ? <p className="text-sm text-slate-600">Held slot details are unavailable.</p> : (
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-100">
                <tr>{["Date", "Court", "Time"].map(label => <th key={label} scope="col" className="px-3 py-2">{label}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {details.slots.map(slot => <tr key={`${slot.date}/${slot.slotId}`}>
                  <td className="whitespace-nowrap px-3 py-2">{slot.date}</td>
                  <td className="px-3 py-2">{slot.courtName ?? "Unavailable"}</td>
                  <td className="whitespace-nowrap px-3 py-2">
                    {slot.startTime && slot.endTime ? `${slotTime(slot.startTime)} – ${slotTime(slot.endTime)}` : "Unavailable"}
                  </td>
                </tr>)}
              </tbody>
            </table>
          </div>
        )}
      <div className="mt-5 flex justify-end">
        <button type="button" autoFocus className="cursor-pointer rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium hover:bg-slate-50"
          onClick={() => dialog.current?.close()}>Close</button>
      </div>
    </dialog>
  );
}
