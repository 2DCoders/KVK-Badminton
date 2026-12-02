import { useEffect, useRef, useState } from "react";
import { bookingError, getCashierBookingSetup, getCashierSlipDetails, quoteCashierSlipEdit, updateCashierSlip,
  type BookingSetup, type CashierSlipReservation, type CashierSlipSlot } from "@/services/special-bookings-api";
import { slotTime, sriLankaToday } from "../booking-utils";

const fieldStyle = "mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm";
const buttonStyle = "cursor-pointer rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50";

export default function EditSlipDialog({ row, canEdit, onUpdate, onClose }: {
  row: CashierSlipReservation; canEdit: boolean; onUpdate: (row: CashierSlipReservation) => void; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const lock = useRef(false);
  const [setup, setSetup] = useState<BookingSetup | null>(null);
  const [slots, setSlots] = useState<CashierSlipSlot[]>([]);
  const [customerName, setCustomerName] = useState(row.customerName);
  const [phoneNumber, setPhoneNumber] = useState(row.phoneNumber);
  const [amount, setAmount] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    dialog.current?.showModal();
    const controller = new AbortController();
    Promise.all([getCashierBookingSetup(controller.signal), getCashierSlipDetails(row.reference, controller.signal)])
      .then(([data, details]) => {
        if (controller.signal.aborted) return;
        setSetup(data);
        setSlots(details.slots);
        setAmount(row.finalAmount);
      }).catch(reason => { if (!controller.signal.aborted) setError(bookingError(reason)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [row.reference, row.finalAmount]);

  function changeSlots(next: CashierSlipSlot[]) {
    setSlots(next);
    setAmount(null);
    setError("");
  }

  function changeSlot(index: number, changes: Partial<CashierSlipSlot>) {
    changeSlots(slots.map((slot, position) => position === index ? { ...slot, ...changes } : slot));
  }

  async function run(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try { await action(); }
    catch (reason) { setError(bookingError(reason)); }
    finally { lock.current = false; setBusy(false); }
  }

  function validateSlots() {
    if (!slots.length || slots.some(slot => !slot.slotId || !slot.date)) throw new Error("Select a date, court and time for every held slot.");
    if (new Set(slots.map(slot => `${slot.date}/${slot.slotId}`)).size !== slots.length) throw new Error("Remove duplicate sessions before reviewing pricing.");
  }

  function review() {
    void run(async () => {
      setAmount(null);
      validateSlots();
      const quote = await quoteCashierSlipEdit(row.reference, slots.map(({ slotId, date }) => ({ slotId, date })));
      setAmount(quote.finalAmount);
    });
  }

  function save() {
    if (amount === null || !canEdit) return;
    void run(async () => {
      validateSlots();
      const updated = await updateCashierSlip(row.reference, {
        customerName: customerName.trim(), phoneNumber: phoneNumber.trim(),
        slots: slots.map(({ slotId, date }) => ({ slotId, date })), expectedAmount: amount,
      });
      onUpdate(updated);
      onClose();
    });
  }

  return (
    <dialog ref={dialog} aria-labelledby={`edit-hold-${row.reference}`} onCancel={event => {
      event.preventDefault();
      if (!lock.current) onClose();
    }} className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-3xl overflow-auto rounded-2xl border border-gray-200 bg-white p-5 text-gray-900 shadow-2xl backdrop:bg-slate-900/60 sm:p-6">
      <h4 id={`edit-hold-${row.reference}`} className="text-lg font-semibold">Edit payment slip hold</h4>
      <p className="mt-2 text-sm text-gray-600">Update customer details or held slots. Review pricing after changing slots. The payment deadline stays the same.</p>
      <form onSubmit={event => { event.preventDefault(); save(); }}>
        <fieldset disabled={loading || busy || !setup || !canEdit} className="mt-4 min-w-0 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm font-medium">Customer name
              <input autoFocus required maxLength={100} className={fieldStyle} value={customerName} onChange={event => setCustomerName(event.target.value)} />
            </label>
            <label className="text-sm font-medium">Mobile number
              <input required type="tel" pattern="\+?[0-9]{9,15}" title="Enter 9 to 15 digits, optionally starting with +." className={fieldStyle} value={phoneNumber} onChange={event => setPhoneNumber(event.target.value)} />
            </label>
          </div>
          <div>
            <h5 className="mb-2 font-semibold">Held slots</h5>
            <div className="max-h-80 space-y-3 overflow-y-auto rounded-xl border border-gray-200 p-3">
              {slots.map((slot, index) => (
                <div key={index} className="grid items-end gap-2 border-b border-gray-100 pb-3 sm:grid-cols-[1fr_1fr_1.2fr_auto]">
                  <label className="text-xs font-medium">Date
                    <input aria-label={`Slot ${index + 1} date`} type="date" required min={sriLankaToday()} className={fieldStyle} value={slot.date} onChange={event => changeSlot(index, { date: event.target.value })} />
                  </label>
                  <label className="text-xs font-medium">Court
                    <select aria-label={`Slot ${index + 1} court`} required className={fieldStyle} value={slot.courtId} onChange={event => changeSlot(index, { courtId: event.target.value, slotId: "" })}>
                      <option value="">Select court</option>
                      {setup?.courts.map(court => <option key={court.id} value={court.id}>{court.name}</option>)}
                    </select>
                  </label>
                  <label className="text-xs font-medium">Time
                    <select aria-label={`Slot ${index + 1} time`} required className={fieldStyle} value={slot.slotId} onChange={event => changeSlot(index, { slotId: event.target.value })}>
                      <option value="">Select time</option>
                      {setup?.slots.filter(time => time.courtId === slot.courtId).map(time => <option key={time.slotId} value={time.slotId}>{slotTime(time.startTime)} - {slotTime(time.endTime)}</option>)}
                    </select>
                  </label>
                  <button type="button" aria-label={`Remove slot ${index + 1}`} className={`${buttonStyle} text-red-700`} onClick={() => changeSlots(slots.filter((_, position) => position !== index))}>Remove</button>
                </div>
              ))}
              {slots.length === 0 && <p className="text-sm text-gray-600">Add at least one held slot.</p>}
            </div>
            <button type="button" className={`${buttonStyle} mt-2`} onClick={() => changeSlots([...slots, { date: slots.at(-1)?.date ?? sriLankaToday(), courtId: slots.at(-1)?.courtId ?? setup?.courts[0]?.id ?? "", slotId: "" }])}>Add slot</button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-3">
            <p className="text-sm font-semibold" role="status">{amount === null ? "Review pricing to check availability and the new amount." : `${slots.length} held slots · Rs. ${amount.toLocaleString("en-LK")}`}</p>
            <button type="button" className={buttonStyle} onClick={review}>Review pricing</button>
          </div>
        </fieldset>
        {loading && <p role="status" className="mt-3 text-sm text-gray-600">Loading held slots…</p>}
        {busy && <p role="status" className="mt-3 text-sm text-gray-600">Working…</p>}
        {!canEdit && <p role="alert" className="mt-3 text-sm text-red-700">This reservation is no longer awaiting a payment slip.</p>}
        {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" disabled={busy} className={buttonStyle} onClick={onClose}>Cancel</button>
          <button type="submit" disabled={loading || busy || !setup || !canEdit || amount === null || !customerName.trim()} className={`${buttonStyle} border-amber-700 bg-amber-700 text-white`}>Save changes</button>
        </div>
      </form>
    </dialog>
  );
}
