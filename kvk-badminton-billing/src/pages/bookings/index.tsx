import { useEffect, useRef, useState } from "react";
import { Calendar, CalendarDays, ChevronRight, FileCheck, X } from "lucide-react";
import { getNextWorkingDays } from "@/services/holidays-api";
import { getSlotsAvailability } from "@/services/slots-api";
import { getCourts } from "@/services/courts-api";
import { bookingSlots, confirmBooking, createWalkIn, releaseBookingHolds } from "@/services/booking-api";
import { bookingError, holdRegularCashierSlip, type CashierPricing } from "@/services/special-bookings-api";
import { sriLankaToday } from "./special-bookings/booking-utils";
import { createPortal } from "react-dom";
import { Alert } from "@/components/ui/alert";
import { Link, useNavigate } from "react-router-dom";
import BookingsCalendar from "./bookings-calendar";
import BookingReceiptViewer from "@/components/booking-receipt-viewer";
import { createBookingReceipt } from "@/services/booking-receipt";

interface Slot {
  id: string;
  time: string;
  status: "available" | "booked" | "past";
}

interface SlotAvailability {
  id: string;
  courtId: string;
  startTime: string;
  endTime: string;
  isActive: boolean;
  price: number;
  isBooked: boolean;
}

function slotTiming(date: string, slot: { startTime: string; endTime: string }, now: number) {
  const start = Date.parse(`${date}T${slot.startTime}+05:30`);
  const end = Date.parse(`${date}T${slot.endTime}+05:30`);
  const endsAt = end <= start ? end + 86_400_000 : end;
  if (now >= endsAt) return { ended: true, label: "Slot ended" };
  if (now <= start) return { ended: false, label: "" };
  const minutes = Math.floor((now - start) / 60_000);
  return { ended: false, label: `Already elapsed: ${minutes > 0 ? `${minutes} min` : "less than 1 min"}` };
}

export default function Bookings() {
  const [selectedDate, setSelectedDate] = useState(0);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 10_000);
    return () => window.clearInterval(timer);
  }, []);
  const [days, setDays] = useState<
    {
      label: string;
      day: number;
      date: string;
    }[]
  >([]);
  const [courts, setCourts] = useState<any[]>([]);
  const [isBookingModalOpen, setIsBookingModalOpen] = useState(false);
  const [isCalendarOpen, setIsCalendarOpen] = useState(false);

  const [customerName, setCustomerName] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [paymentTypes, setPaymentTypes] = useState(1);
  const [isWalkIn, setIsWalkIn] = useState(false);
  const [confirmationError, setConfirmationError] = useState("");
  const [holdSlots, setHoldSlots] = useState<{ holdId: string }[]>([]);
  const [holdPricing, setHoldPricing] = useState<CashierPricing | null>(null);
  const [loading, setLoading] = useState(false);
  const [receipt, setReceipt] = useState<{ pdf: Blob; filename: string } | null>(null);
  const [pageAlert, setPageAlert] = useState<{
    visible: boolean;
    variant?: "success" | "error" | "warning" | "info";
    title?: string;
    description?: string;
  }>({ visible: false });
  const [courtSlots, setCourtSlots] = useState<
    Record<string, SlotAvailability[]>
  >({});
  
  const navigate = useNavigate();
  const todayDate = sriLankaToday();
  const bookingDate = days[selectedDate]?.date.slice(0, 10) ?? "";
  const bookingDateLabel = bookingDate
    ? new Intl.DateTimeFormat("en-GB", {
      weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
    }).format(new Date(`${bookingDate}T00:00:00Z`))
    : "";
  const isToday = bookingDate === todayDate;

  const dayendData = localStorage.getItem("dayEndData") ? JSON.parse(localStorage.getItem("dayEndData") as string) : null;

  useEffect(() => {
    if (!dayendData) {
      navigate("/dayend");
    }
  }, [dayendData]);
  
  const handleGetCourts = async () => {
    try {
      const response = await getCourts();

      setCourts(response);

    } catch (error) {
      console.error("Error fetching courts:", error);
    }
  };

  const [selectedSlots, setSelectedSlots] = useState<
    Record<string, string[]>
  >({});


  const handleGetNextWorkingDays = async () => {
    const yesterday = new Date(`${todayDate}T00:00:00Z`);
    yesterday.setUTCDate(yesterday.getUTCDate() - 1);

    const startDate = yesterday.toISOString().split("T")[0];

    try {
      const workingDays = await getNextWorkingDays(startDate, 7);

      const mappedDays = workingDays.map(
        (dateString: string) => {
          const date = new Date(dateString);

          return {
            label:
              dateString.slice(0, 10) === todayDate
                ? "Today"
                : date.toLocaleDateString("en-US", {
                  weekday: "short",
                }),
            day: date.getDate(),
            date: dateString,
          };
        }
      );

      setDays(mappedDays);
    } catch (error) {
      console.error("Error fetching next working days:", error);
    }
  };

  const latestAvailabilityRequest = useRef(0);
  const handleGetSlotsAvailability = async (date: string) => {
    const request = ++latestAvailabilityRequest.current;
    try {
      const responses = await Promise.all(
        courts.map(async (court) => {
          const slots = await getSlotsAvailability(court.id, date);

          return {
            courtId: court.id,
            slots,
          };
        })
      );

      const mapped: Record<string, SlotAvailability[]> = {};

      responses.forEach((item) => {
        mapped[item.courtId] = item.slots;
      });

      if (request === latestAvailabilityRequest.current) setCourtSlots(mapped);
      return true;
    } catch (error) {
      console.error(error);
      return false;
    }
  };

  useEffect(() => {
    handleGetNextWorkingDays();
    handleGetCourts();
  }, []);

  useEffect(() => {
    if (!days.length || !courts.length) return;

    handleGetSlotsAvailability(days[selectedDate].date);
  }, [days, selectedDate, courts]);

  const handleCancelBooking = async () => {
    if (loading) return;
    setLoading(true);
    setConfirmationError("");
    try {
      await releaseBookingHolds(holdSlots.map(slot => slot.holdId));
      setHoldSlots([]);
      setHoldPricing(null);
      setSelectedSlots({});
      const refreshed = await handleGetSlotsAvailability(days[selectedDate].date);
      setIsBookingModalOpen(false);
      if (!refreshed) {
        setPageAlert({ visible: true, variant: "error", title: "Slots released", description: "Could not refresh slot availability. Reload the page to try again." });
      }
    } catch (error) {
      setConfirmationError(bookingError(error));
    } finally {
      setLoading(false);
    }
  };

  const handleBookingMultipleSlots = async () => {
    if (selectedSlotDetails.some((slot) => slotTiming(bookingDate, slot, Date.now()).ended)) {
      setPageAlert({ visible: true, variant: "error", title: "Slot ended", description: "Select an available slot again." });
      return;
    }
    const hasInactiveCourt = Object.entries(selectedSlots).some(
      ([courtId, slotIds]) => slotIds.length > 0 &&
        !courts.some((court) => court.id === courtId && Number(court.status) === 1)
    );

    if (hasInactiveCourt) {
      setPageAlert({
        visible: true,
        variant: "error",
        title: "Court Unavailable",
        description: "Inactive courts cannot be booked. Please select an active court.",
      });
      return;
    }

    setLoading(true);
    try {
      const bookings = Object.entries(selectedSlots).flatMap(
        ([courtId, slotIds]) =>
          slotIds.map((slotId) => ({
            courtId,
            courtSlotId: slotId,
            bookingDate: days[selectedDate].date.slice(0, 10),
          }))
      );

      const res = await bookingSlots({ bookings });
      const { response: holds, pricing } = res.additionalData;
      if (holds.length !== bookings.length) throw new Error("Could not hold all selected slots.");
      setConfirmationError("");
      setIsWalkIn(false);
      setHoldSlots(holds);
      setHoldPricing(pricing);
      setIsBookingModalOpen(true);
      handleGetSlotsAvailability(days[selectedDate].date);
    } catch (error) {
      setPageAlert({
        visible: true,
        variant: "error",
        title: "Booking Error",
        description: "An error occurred while booking slots. Please try again.",
      });
    } finally {
      setLoading(false);
    }
  };

  const toggleSlot = (
    courtId: string,
    formattedSlots: any[],
    slotId: string
  ) => {

    if (!courts.some((court) => court.id === courtId && Number(court.status) === 1)) {
      return;
    }

    const slotIndex = formattedSlots.findIndex(s => s.id === slotId);

    setSelectedSlots(prev => {

      const existing = [...(prev[courtId] || [])];

      if (existing.includes(slotId)) {
        return {
          ...prev,
          [courtId]: existing.filter(x => x !== slotId),
        };
      }

      if (existing.length === 0) {
        return {
          ...prev,
          [courtId]: [slotId],
        };
      }

      const indexes = existing.map(id =>
        formattedSlots.findIndex(x => x.id === id)
      );

      const min = Math.min(...indexes);
      const max = Math.max(...indexes);

      if (slotIndex === min - 1 || slotIndex === max + 1) {
        return {
          ...prev,
          [courtId]: [...existing, slotId],
        };
      }

      return prev;
    });
  };

  const totalSlots = Object.values(selectedSlots).reduce(
    (sum, slots) => sum + slots.length,
    0
  );

  const handleConfirmBooking = async () => {
    if (selectedSlotDetails.some((slot) => slotTiming(bookingDate, slot, Date.now()).ended)) {
      setConfirmationError("A selected slot has ended. Select an available slot again.");
      return;
    }
    if (!customerName.trim() || !phoneNumber) {
      setConfirmationError("Please provide both customer name and phone number.");
      return;
    }

    if (holdSlots.length === 0 || !holdPricing) {
      setConfirmationError("Please hold slots before confirming the booking.");
      return;
    }

    if (!/^07\d{8}$/.test(phoneNumber)) {
      setConfirmationError("Enter a 10-digit mobile number starting with 07.");
      return;
    }

    setConfirmationError("");
    setLoading(true);

    try {
      const holdIds = holdSlots.map((slot) => slot.holdId);
      let receiptFailed = false;
      if (isWalkIn) {
        await createWalkIn({ holdIds, customerName: customerName.trim(), phoneNumber });
      } else if (paymentTypes === 3) {
        await holdRegularCashierSlip({ holdIds, customerName: customerName.trim(), phoneNumber, expectedAmount: holdPricing.finalAmount });
        navigate("/bookings/payment-slip-holds", { state: { holdCreated: true } });
        return;
      } else {
        const confirmedSlots = await confirmBooking({
          holdIds,
          customerDetails: { customerName, phoneNumber, paymentType: paymentTypes },
        });
        try {
          if (confirmedSlots.length !== holdIds.length || !confirmedSlots.every(slot =>
            slot.bookingNumber && Number.isFinite(slot.bookingAmount) && slot.paymentType === paymentTypes
          )) {
            throw new Error("Missing confirmed receipt details.");
          }
          const receiptSlots = confirmedSlots.map(slot => {
            const court = courts.find(court => court.id === slot.courtId);
            const bookedSlot = courtSlots[slot.courtId]?.find(item => item.id === slot.courtSlotId);
            if (!court || !bookedSlot) throw new Error("Missing confirmed court time.");
            return {
              ...slot,
              courtName: court.name,
              slotDate: slot.bookingDate,
              slotStartTime: bookedSlot.startTime,
              slotEndTime: bookedSlot.endTime,
            };
          });
          const { doc, filename } = createBookingReceipt(customerName.trim(), paymentTypes === 1 ? "Cash" : "Card", receiptSlots);
          setReceipt({ pdf: doc.output("blob"), filename });
        } catch {
          receiptFailed = true;
        }
      }

      setPageAlert({
        visible: true,
        variant: receiptFailed ? "warning" : "success",
        title: isWalkIn ? "Walk-in booked" : "Booking Confirmed",
        description: isWalkIn
          ? "Payment is pending. Collect it from Today's Schedule."
          : receiptFailed ? "Your booking is confirmed. The receipt could not be opened."
            : "Your booking has been successfully confirmed.",
      });

      setSelectedSlots({});
      setHoldSlots([]);
      setHoldPricing(null);
      setCustomerName("");
      setPhoneNumber("");
      setPaymentTypes(1);
      setIsWalkIn(false);
      setIsBookingModalOpen(false);

      handleGetSlotsAvailability(days[selectedDate].date);
    } catch (error) {
      setConfirmationError(bookingError(error));
    } finally {
      setLoading(false);
    }
  };

  const selectedSlotDetails = Object.entries(selectedSlots).flatMap(
    ([courtId, slotIds]) =>
      (courtSlots[courtId] || []).filter((slot) => slotIds.includes(slot.id))
  );

  const totalAmount = selectedSlotDetails.reduce(
    (sum, slot) => sum + Number(slot.price),
    0
  );
  const hasSelection = totalSlots > 0;

  const bookingSummary = courts
    .map((court) => {
      const selected = selectedSlots[court.id] || [];

      if (selected.length === 0) return null;

      const slots = (courtSlots[court.id] || []).filter((s) =>
        selected.includes(s.id)
      );

      return {
        courtName: court.name,
        slots,
      };
    })
    .filter((court) => court !== null);

  const renderCourt = (court: any) => {
    const isCourtActive = Number(court.status) === 1;
    const formattedSlots: Slot[] = (courtSlots[court.id] || []).map((slot) => {
      let status: Slot["status"] = "available";

      if (slot.isBooked) {
        status = "booked";
      }

      if (status === "available" && slotTiming(bookingDate, slot, now).ended) status = "past";

      return {
        id: slot.id,
        time: new Date(`2000-01-01T${slot.startTime}`).toLocaleTimeString([], {
          hour: "numeric",
          minute: "2-digit",
        }),
        status,
      };
    });

    const availableCount = formattedSlots.filter(
      (slot) => slot.status === "available"
    ).length;

    return (
      <fieldset
        key={court.id}
        disabled={!isCourtActive}
        aria-label={court.name}
        aria-disabled={!isCourtActive}
        className={`min-w-0 rounded-2xl border border-gray-200 p-5 ${isCourtActive ? "bg-white" : "bg-gray-100 opacity-60 cursor-not-allowed"}`}
      >
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-semibold text-gray-900">{court.name}</h3>

          <span className={`text-xs ${isCourtActive ? "text-gray-500" : "rounded-full bg-gray-200 px-3 py-1 font-semibold text-gray-700"}`}>
            {isCourtActive ? `${availableCount} Available` : "Inactive"}
          </span>
        </div>

        <div className="grid grid-cols-4 sm:grid-cols-5 md:grid-cols-6 gap-2">
          {formattedSlots.map((slot) => {
            const selected = (selectedSlots[court.id] || []).includes(slot.id);

            return (
              <button
                key={slot.id}
                disabled={!isCourtActive || (slot.status !== "available" && !selected)}
                onClick={() =>
                  toggleSlot(court.id, formattedSlots, slot.id)
                }
                className={`
                h-11
                rounded-xl
                border
                text-sm
                font-medium
                transition-all
                cursor-pointer
                ${!isCourtActive
                    ? "bg-gray-100 border-gray-200 text-gray-400 cursor-not-allowed"
                    : selected
                    ? "border-amber-500 bg-amber-50 text-amber-700"
                    : slot.status === "booked"
                      ? "bg-green-100 border-green-200 text-black-400 cursor-not-allowed"
                      : slot.status === "past"
                        ? "bg-gray-50 border-gray-100 text-gray-300 cursor-not-allowed"
                        : "bg-white border-gray-200 hover:border-gray-400"
                  }
              `}
              >
                {slot.time}
              </button>
            );
          })}
        </div>
      </fieldset>
    );
  };


  return (
    <div className="max-w-7xl mx-auto px-4 py-6">
      {/* Header */}

      {loading && createPortal(
        <div className="fixed inset-0 z-[9999999999] flex items-center justify-center bg-black/60 backdrop-blur-md">
          <div className="flex flex-col items-center gap-3">
            <div className="h-14 w-14 animate-spin rounded-full border-4 border-white/30 border-t-white"></div>
            <p className="text-sm text-white font-medium">Loading</p>
          </div>
        </div>,
        document.body
      )}

      {pageAlert.visible && (
        <div>
          <Alert
            variant={pageAlert.variant as any}
            title={pageAlert.title}
            description={pageAlert.description}
            onClose={() => setPageAlert((s) => ({ ...s, visible: false }))}
          />
        </div>
      )}

      {
        isBookingModalOpen &&
        createPortal(
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white">
              <div className="flex items-center justify-between border-b p-5">
                <div>
                  <h2 className="text-2xl font-semibold">
                    Confirm Booking
                  </h2>

                  <p className="text-sm text-gray-500">
                    Complete customer details before confirming.
                  </p>
                </div>

                <button
                  disabled={loading}
                  onClick={handleCancelBooking}
                  aria-label="Close booking"
                  className="p-2 rounded-full cursor-pointer hover:bg-gray-100"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto px-6 py-5">

                <div>

                  <div className="grid gap-4 md:grid-cols-2">

                    <div>

                      <label className="text-sm font-medium">
                        Customer Name
                      </label>

                      <input
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        className="mt-1 w-full rounded-lg border px-3 py-2 outline-none focus:border-amber-500"
                      />

                    </div>

                    <div>

                      <label className="text-sm font-medium">
                        Phone Number
                      </label>

                      <input
                        type="tel"
                        inputMode="numeric"
                        maxLength={10}
                        value={phoneNumber}
                        onChange={(e) =>
                          setPhoneNumber(e.target.value.replace(/\D/g, "").slice(0, 10))
                        }
                        className="mt-1 w-full rounded-lg border px-3 py-2 outline-none focus:border-amber-500"
                      />

                    </div>

                  </div>

                </div>

                {isToday && (
                  <label className="my-5 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
                    <input type="checkbox" checked={isWalkIn} disabled={loading} className="mt-1"
                      onChange={(event) => setIsWalkIn(event.target.checked)} />
                    <span className="text-sm">
                      <span className="block font-semibold text-amber-950">Walk-in · Pay after playing</span>
                      <span className="text-slate-700">Reserve these slots now and collect payment from Today's Schedule.</span>
                    </span>
                  </label>
                )}

                {!isWalkIn && <div className="mt-6 mb-6 border-t pt-6">

                  <h3 className="font-semibold mb-3">
                    Payment Method
                  </h3>

                  <div className="flex flex-wrap gap-4">

                    <label className="flex items-center gap-3 cursor-pointer">

                      <input
                        type="radio"
                        checked={paymentTypes === 1}
                        onChange={() => setPaymentTypes(1)}
                      />

                      Cash

                    </label>

                    <label className="flex items-center gap-3 cursor-pointer">

                      <input
                        type="radio"
                        checked={paymentTypes === 2}
                        onChange={() => setPaymentTypes(2)}
                      />

                      Card

                    </label>

                    <label className="flex items-center gap-3 cursor-pointer">
                      <input type="radio" checked={paymentTypes === 3} disabled={loading}
                        onChange={() => setPaymentTypes(3)} />
                      Slip upload
                    </label>

                  </div>
                  {paymentTypes === 3 && <p className="mt-3 text-sm text-gray-600">
                    Hold the slots for up to 12 hours or until the first slot ends. Upload and approve the slip from Payment Slip Holds.
                  </p>}

                </div>}

                <div>

                  <h3 className="font-semibold mb-3">
                    Booking Summary
                  </h3>
                  <p className="mb-3 text-sm text-gray-600">Booking date · {bookingDateLabel}</p>

                  <div className="rounded-xl border">

                    {bookingSummary.map((court: any) => (
                      <div
                        key={court.courtName}
                        className="border-b last:border-b-0 p-4"
                      >

                        <div className="font-medium mb-2">
                          {court.courtName}
                        </div>

                        <div className="space-y-1">

                          {court.slots.map((slot: any) => (
                            <div
                              key={slot.id}
                              className="flex justify-between text-sm text-gray-600"
                            >

                              <span>
                                {slot.startTime} - {slot.endTime}
                                {slotTiming(bookingDate, slot, now).label && <span className="block font-semibold text-amber-800">
                                  {slotTiming(bookingDate, slot, now).label}
                                </span>}
                              </span>

                              <span>
                                Rs. {slot.price.toLocaleString()}
                              </span>

                            </div>
                          ))}

                        </div>

                      </div>
                    ))}

                    <div className="p-4 space-y-2">

                      <div className="flex justify-between">

                        <span>Total Slots</span>

                        <span>{totalSlots}</span>

                      </div>

                      {holdPricing && holdPricing.promotionDiscount > 0 && (
                        <div className="flex justify-between">
                          <span>Promotion ({holdPricing.promotionPercentage}%)</span>
                          <span className="whitespace-nowrap tabular-nums">-Rs. {holdPricing.promotionDiscount.toLocaleString()}</span>
                        </div>
                      )}

                      <div className="flex justify-between">

                        <span>Total Amount</span>

                        <span className="font-bold text-lg text-amber-600">

                          Rs. {holdPricing?.finalAmount.toLocaleString()}

                        </span>

                      </div>

                    </div>

                  </div>

                </div>

                {confirmationError && <p role="alert" className="mt-4 text-sm text-red-700">{confirmationError}</p>}
                <div className="flex justify-end gap-3 bg-white p-5">
                  <button
                    disabled={loading}
                    onClick={handleCancelBooking}
                    className="rounded-lg border px-5 py-2 cursor-pointer text-gray-700 font-medium hover:bg-gray-100"
                  >
                    Cancel
                  </button>

                  <button
                    onClick={handleConfirmBooking}
                    disabled={loading || !customerName || !phoneNumber}
                    className="rounded-lg bg-amber-600 px-6 cursor-pointer py-2 text-white font-medium disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {loading ? "Saving…" : isWalkIn ? "Reserve walk-in" : paymentTypes === 3 ? "Hold slots for slip" : "Confirm Booking"}
                  </button>
                </div>

              </div>

            </div>

          </div>,
          document.body
        )
      }

      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">Court Booking</h1>
          <p className="mt-1 text-sm text-gray-500">
            Select consecutive slots from one or multiple courts.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
        <Link to="/bookings/payment-slip-holds"
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
          <FileCheck size={16} aria-hidden="true" /> Payment Slip Holds
        </Link>
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => setIsCalendarOpen(true)}
          className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-600"
        >
          <CalendarDays size={18} className="text-amber-300" />
          Bookings Calendar
        </button>
        </div>
      </div>
      {isCalendarOpen && <BookingsCalendar onClose={() => setIsCalendarOpen(false)} />}

      {/* Date Selector */}

      <div className="mb-6 overflow-x-auto">
        <div className="flex justify-between gap-2 min-w-max">
          {days.map((day, index) => (
            <button
              key={day.date}
              onClick={() => {
                setSelectedDate(index);
                setSelectedSlots({});
              }}
              className={`
      min-w-[120px]
      rounded-xl
      border
      px-4
      py-3
      cursor-pointer
      transition-all
      ${selectedDate === index
                  ? "border-amber-500 bg-amber-50 text-amber-700"
                  : "bg-white border-gray-200 hover:border-gray-300"
                }
    `}
            >
              <div className="text-xs font-medium">{day.label}</div>
              <div className="text-base font-semibold">{day.day}</div>
            </button>
          ))}
        </div>
      </div>

      {/* Main Layout */}

      <div className="grid lg:grid-cols-[1fr_340px] gap-6">
        {/* Courts */}

        <div className="space-y-4">
          {courts.map((court) => (
            <div key={court.id}>
              {renderCourt(court)}
            </div>
          ))}
        </div>

        {/* Summary */}

        <div className="lg:sticky lg:top-6 h-fit">
          <div className="bg-white rounded-2xl border border-gray-200 p-5">
            <div className="flex items-center gap-2 mb-5">
              <Calendar size={18} />
              <h3 className="font-semibold">Booking Summary</h3>
            </div>

            {!hasSelection ? (
              <div className="py-8 text-center">
                <p className="text-sm text-gray-500">
                  Select slots to continue
                </p>
              </div>
            ) : (
              <>
                <div className="space-y-5">
                  <p className="text-sm text-gray-600">Booking date · {bookingDateLabel}</p>
                  {/* Court 1 */}

                  {courts.map((court) => {
                    const count = selectedSlots[court.id]?.length || 0;

                    if (count === 0) return null;

                    return (
                      <div key={court.id}>
                        <div className="flex justify-between">
                          <span className="text-sm text-gray-500">
                            {court.name}
                          </span>

                          <span className="font-medium">
                            {count} Hour{count > 1 ? "s" : ""}
                          </span>
                        </div>
                      </div>
                    );
                  })}

                  {bookingSummary.flatMap((court) => court.slots.map((slot) => {
                    const label = slotTiming(bookingDate, slot, now).label;
                    return label && <p key={slot.id} className="text-xs font-semibold text-amber-800">
                      {court.courtName} · {slot.startTime.slice(0, 5)}–{slot.endTime.slice(0, 5)} · {label}
                    </p>;
                  }))}
                  <div className="border-t pt-4">
                    <div className="flex justify-between mb-2">
                      <span className="text-sm text-gray-500">Total Slots</span>

                      <span className="font-semibold">{totalSlots}</span>
                    </div>

                    <div className="flex justify-between">
                      <span className="text-sm text-gray-500">Rate</span>

                      <span>
                        Rs. {totalSlots > 0
                          ? (totalAmount / totalSlots).toLocaleString()
                          : "0"}
                      </span>
                    </div>
                  </div>

                  <div className="border-t pt-4">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="font-medium">Subtotal</span>
                      <span className="whitespace-nowrap text-right text-xl font-bold tabular-nums text-amber-600 sm:text-2xl">
                        Rs. {totalAmount.toLocaleString()}
                      </span>
                    </div>
                  </div>
                </div>

                <button
                  onClick={() => {
                    handleBookingMultipleSlots()
                  }}
                  className="
                    w-full
                    mt-6
                    h-12
                    rounded-xl
                    bg-gradient-to-r
                from-amber-500
                via-amber-600
                to-orange-700
                    text-white
                    font-medium
                    transition-colors
                    flex
                    items-center
                    justify-center
                    gap-2
                    cursor-pointer
                  "
                >
                  Confirm Booking
                  <ChevronRight size={18} />
                </button>
              </>
            )}
          </div>
        </div>
      </div>
      {receipt && <BookingReceiptViewer {...receipt} onClose={() => setReceipt(null)} />}
    </div>
  );
}
