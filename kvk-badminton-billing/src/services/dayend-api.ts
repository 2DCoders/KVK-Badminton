import axios from "axios";
import { getEnv } from "@/env";

const { API_URL } = getEnv();
const DAYEND_API_URL = `${API_URL}badminton/dayend/`;

const getToken = () => {
  const cashier = localStorage.getItem("cashier")
    ? JSON.parse(localStorage.getItem("cashier") as string)
    : null;

  return cashier ? cashier.token : null;
};

export const getDayEndData = async (date?: string) => {
  try {
    const response = await axios.get(DAYEND_API_URL, {
      headers: {
        Authorization: `Bearer ${getToken()}`,
      },
      params: date ? { date } : {},
    });

    return response.data;
  } catch (error) {
    throw error;
  }
};

export const performDayEnd = async (dayEndData: any) => {
  try {
    const response = await axios.post(DAYEND_API_URL, dayEndData, {
      headers: {
        Authorization: `Bearer ${getToken()}`,
      },
    });
    return response.data;
  } catch (error) {
    throw error;
  }
};

export type DayEndHistoryRow = {
  businessDate: string;
  closedByName: string | null;
  closedAtUtc: string | null;
  openingCash: number;
  expectedCash: number;
  actualCash: number;
  discrepancy: number;
  retainedCash: number;
  remark: string;
};

export async function getDayEndHistory(page: number, from: string, to: string, signal: AbortSignal) {
  const { data } = await axios.get<{ records: DayEndHistoryRow[]; hasMore: boolean }>(`${DAYEND_API_URL}history`, {
    headers: { Authorization: `Bearer ${getToken()}` },
    params: { page, from: from || undefined, to: to || undefined },
    signal,
  });
  return data;
}
