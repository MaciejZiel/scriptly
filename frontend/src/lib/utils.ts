import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

import type { AxiosError } from "axios";

import { ApiError } from "@/types";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDuration(seconds: number | null) {
  if (seconds == null) {
    return "Unknown";
  }

  const total = Math.max(0, seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;

  if (hours > 0) {
    return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }

  return `${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function readingTime(text: string) {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 200));
}

export function apiErrorMessage(error: unknown) {
  if (typeof error === "object" && error && "message" in error && typeof error.message === "string") {
    return error.message;
  }
  return "Something went wrong.";
}

export const BACKEND_UNREACHABLE = "BackendUnreachable";

export function normalizeApiError(error: unknown): ApiError {
  const axiosError = error as AxiosError<ApiError>;
  const responseData = axiosError?.response?.data;

  if (axiosError?.isAxiosError && !axiosError.response) {
    if (axiosError.code === "ECONNABORTED" || axiosError.code === "ETIMEDOUT") {
      return { error_type: "TimeoutError", message: "The request took too long and was stopped.", details: "" };
    }
    return { error_type: BACKEND_UNREACHABLE, message: "Can't reach the Scriptly backend.", details: "" };
  }

  if (responseData && typeof responseData.error_type === "string" && typeof responseData.message === "string") {
    return {
      error_type: responseData.error_type,
      message: responseData.message,
      details: responseData.details ?? "",
    };
  }

  if (typeof error === "object" && error !== null) {
    const maybeError = error as Partial<ApiError>;
    if (typeof maybeError.error_type === "string" && typeof maybeError.message === "string") {
      return {
        error_type: maybeError.error_type,
        message: maybeError.message,
        details: maybeError.details ?? "",
      };
    }
  }

  return {
    error_type: "UnknownError",
    message: apiErrorMessage(error),
    details: "",
  };
}
