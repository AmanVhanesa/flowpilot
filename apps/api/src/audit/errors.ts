export type AuditErrorCode =
  | 'invalid_url'
  | 'dns_not_found'
  | 'private_address'
  | 'timeout'
  | 'network'
  | 'tls'
  | 'http_error'
  | 'blocked'
  | 'robots_disallowed'
  | 'not_html'
  | 'unparseable'
  | 'too_many_redirects';

export class AuditError extends Error {
  constructor(
    readonly code: AuditErrorCode,
    message: string,
    /** true when trying again in a few minutes could plausibly work */
    readonly retryable = false,
  ) {
    super(message);
  }
}
