import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

import type { AxiosError } from "axios";

import { ApiError } from "@/types";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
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

  // When Starlette refuses an oversized upload from its Content-Length alone, the 413 is plain text.
  if (axiosError?.response?.status === 413 && typeof responseData?.error_type !== "string") {
    return { error_type: "FileTooLargeError", message: "The file is larger than the 1024 MB upload limit.", details: "" };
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
