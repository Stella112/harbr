/** Stable error codes for @harbr/seal (QoreSeal's own codes pass through on `qoresealCode`). */
export type HarbrSealErrorCode =
  | "INVALID_ARGUMENT"
  | "NOT_HARBR_CONTAINER"
  | "MALFORMED_CONTAINER"
  | "UNSUPPORTED_VERSION"
  | "NOT_QORESEAL_ENVELOPE"
  | "BAD_SIGNATURE"
  | "WRONG_SENDER"
  | "KEY_NOT_REGISTERED"
  | "KEY_MISMATCH"
  | "OPEN_FAILED";

export class HarbrSealError extends Error {
  constructor(
    readonly code: HarbrSealErrorCode,
    message: string,
    readonly qoresealCode?: string,
  ) {
    super(message);
    this.name = "HarbrSealError";
  }
}

export const isHarbrSealError = (e: unknown, code?: HarbrSealErrorCode): e is HarbrSealError =>
  e instanceof HarbrSealError && (code === undefined || e.code === code);
