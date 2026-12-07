/** Application errors, mapped to HTTP statuses by the server. */

export class NotFoundError extends Error {
  override name = "NotFoundError";
}

/** Input is well-formed but refers to things that don't exist (unknown skill or role). */
export class DomainValidationError extends Error {
  override name = "DomainValidationError";
}
