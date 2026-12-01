import { jsPDF } from "jspdf";
import type { CashierPricing } from "./special-bookings-api";

export type ReceiptSlot = {
  bookingNumber: string;
  courtName: string;
  slotDate: string;
  slotStartTime: string;
  slotEndTime: string;
  bookingAmount: number;
  notes?: string | null;
};

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Colombo", day: "numeric", month: "short", year: "numeric",
});
const timeFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Colombo", hour: "numeric", minute: "2-digit",
});
const amountFormat = new Intl.NumberFormat("en-LK", {
  minimumFractionDigits: 2, maximumFractionDigits: 2,
});

export type SavedReceiptDetails = {
  paidAt: string | null;
  originalAmount: number | null;
  isPromotion: boolean;
  couponDiscount: number;
};

export function createBookingReceipt(customer: string, payment: string, slots: ReceiptSlot[], pricing?: CashierPricing, saved?: SavedReceiptDetails) {
  const width = 80;
  const margin = 4;
  const right = width - margin;
  const contentWidth = right - margin;
  const fieldLabelWidth = 21;
  const lineHeight = 4.2;
  const separatorAdvance = 4.5;
  const firstSeparatorY = 17;
  const sectionGap = 1;
  const bottomMargin = 3;
  const amountHeading = "Amount (LKR)";
  const slotsByTime = [...slots].sort((a, b) =>
    a.slotDate.localeCompare(b.slotDate) ||
    a.slotStartTime.localeCompare(b.slotStartTime) ||
    a.courtName.localeCompare(b.courtName));
  const issued = new Date();
  const total = slots.reduce((sum, slot) => sum + slot.bookingAmount, 0);
  const paidAt = saved?.paidAt ? new Date(/^\d{4}-\d{2}-\d{2}T[\d:.]+$/.test(saved.paidAt)
    ? `${saved.paidAt}+05:30` : saved.paidAt) : issued;
  const hasPromotion = pricing?.isPromotion || saved?.isPromotion || slots.some(slot =>
    /^(Cashier settlement|Staff-approved payment slip ).*\. Promotion\.$/.test(slot.notes ?? ""));
  const hasCoupon = (pricing?.couponDiscount ?? saved?.couponDiscount ?? 0) > 0 || slots.some(slot =>
    /^(?:(?:Cashier settlement|Staff-approved payment slip )[^\n]*\. )?Coupon: /.test(slot.notes ?? ""));
  const originalAmount = pricing?.originalAmount ?? saved?.originalAmount;
  const discount = originalAmount == null ? 0 : originalAmount - total;
  const totals = [
    ...(originalAmount != null && discount > 0
      ? [["Subtotal", `LKR ${amountFormat.format(originalAmount)}`]] : []),
    ...(hasPromotion ? [[pricing ? `Promotion (${pricing.promotionPercentage}%)` : "Promotion applied",
      pricing ? `- LKR ${amountFormat.format(pricing.promotionDiscount)}` : ""]] : []),
    ...(hasCoupon ? [[pricing ? "Coupon discount" : "Coupon applied",
      pricing ? `- LKR ${amountFormat.format(pricing.couponDiscount)}` : ""]] : []),
    ...(!pricing && discount > 0 ? [["Total discount", `- LKR ${amountFormat.format(discount)}`]] : []),
    ["Total paid", `LKR ${amountFormat.format(total)}`],
  ];
  const fields = [
    [saved?.paidAt ? "Paid on" : "Issued", `${dateFormat.format(paidAt)}, ${timeFormat.format(paidAt)}`],
    ["Customer", customer],
    ["Payment", payment],
  ].filter(([, value]) => value);

  const measure = new jsPDF({ unit: "mm" });
  measure.setFont("helvetica", "normal").setFontSize(9);
  const fieldLines = fields.map(([label, value]) => ({
    label,
    lines: measure.splitTextToSize(value, contentWidth - fieldLabelWidth) as string[],
  }));

  const amounts = slotsByTime.map(slot => amountFormat.format(slot.bookingAmount));
  const amountWidths = amounts.map(amount => measure.getTextWidth(amount));
  measure.setFont("helvetica", "bold");
  const amountWidth = Math.max(measure.getTextWidth(amountHeading), ...amountWidths);
  measure.setFont("helvetica", "normal");

  const rows = slotsByTime.map((slot, index) => {
    const date = slot.slotDate.slice(0, 10);
    const time = (value: string) => timeFormat.format(new Date(`${date}T${value}+05:30`));
    const details = [
      slot.courtName,
      `${dateFormat.format(new Date(`${date}T00:00:00+05:30`))}`,
      `${time(slot.slotStartTime)} - ${time(slot.slotEndTime)}`,
    ];
    return {
      amount: amounts[index],
      lines: details.flatMap(detail => measure.splitTextToSize(detail, contentWidth - amountWidth - 3) as string[]),
    };
  });

  const contentLines = [...fieldLines, ...rows].reduce((sum, { lines }) => sum + lines.length, 0);
  const lastBaseline = firstSeparatorY + 3 * separatorAdvance + 2 * sectionGap
    + (contentLines + totals.length) * lineHeight;
  const height = Math.ceil(lastBaseline + bottomMargin);
  const doc = new jsPDF({
    unit: "mm",
    format: [width, height],
    orientation: height < width ? "landscape" : "portrait",
  });

  function font(size: number, bold = false) {
    doc.setFont("helvetica", bold ? "bold" : "normal").setFontSize(size);
  }

  doc.setProperties({ title: "KVK Arena Badminton Booking Receipt" });
  font(12, true);
  doc.text("KVK ARENA BADMINTON", width / 2, 8, { align: "center" });
  font(9, true);
  doc.text("BOOKING RECEIPT - PAID", width / 2, 13, { align: "center" });

  let y = firstSeparatorY;
  function separator() {
    doc.setLineWidth(0.2).line(margin, y, right, y);
    y += separatorAdvance;
  }

  separator();
  for (const { label, lines } of fieldLines) {
    font(9, true);
    doc.text(label, margin, y);
    font(9);
    for (const line of lines) {
      doc.text(line, margin + fieldLabelWidth, y);
      y += lineHeight;
    }
  }

  y += sectionGap;
  separator();
  font(9, true);
  doc.text("Booked court times", margin, y);
  doc.text(amountHeading, right, y, { align: "right" });
  y += lineHeight;
  font(9);
  for (const { lines, amount } of rows) {
    doc.text(amount, right, y, { align: "right" });
    for (const line of lines) {
      doc.text(line, margin, y);
      y += lineHeight;
    }
  }

  y += sectionGap;
  separator();
  totals.forEach(([label, amount], index) => {
    const isTotal = index === totals.length - 1;
    font(isTotal ? 11 : 9, isTotal);
    doc.text(label, margin, y);
    if (amount) doc.text(amount, right, y, { align: "right" });
    y += lineHeight;
  });

  return { doc, filename: `badminton-receipt-${issued.getTime()}.pdf` };
}
