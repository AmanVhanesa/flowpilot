import type { ComponentProps, ReactNode } from 'react';

const BUTTON = {
  primary: 'bg-teal text-white hover:bg-teal-dark',
  secondary: 'border border-line bg-white hover:bg-wash',
  danger: 'bg-bad text-white hover:opacity-90',
};

export const buttonClass = (variant: keyof typeof BUTTON = 'primary') =>
  `inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-4 font-medium transition-colors disabled:opacity-55 ${BUTTON[variant]}`;

interface ButtonProps extends ComponentProps<'button'> {
  variant?: keyof typeof BUTTON;
  busy?: boolean;
}

export function Button({ variant, busy, disabled, className = '', children, type = 'button', ...props }: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || busy}
      aria-busy={busy}
      className={`${buttonClass(variant)} ${className}`}
      {...props}
    >
      {busy && <Spinner />}
      {children}
    </button>
  );
}

export function Spinner() {
  return (
    <span aria-hidden className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent" />
  );
}

const CONTROL = 'min-h-11 w-full rounded-md border bg-white px-3 text-base disabled:bg-wash';
const borderFor = (error?: string) => (error ? 'border-bad' : 'border-[#8b929c]');

interface FieldProps {
  label: string;
  hint?: ReactNode;
  error?: string;
}

function FieldFrame({ id, label, hint, error, children }: FieldProps & { id: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block font-medium">
        {label}
      </label>
      {children}
      {(error || hint) && (
        <p id={`${id}-note`} className={`mt-1.5 text-sm ${error ? 'text-bad' : 'text-muted'}`}>
          {error || hint}
        </p>
      )}
    </div>
  );
}

export function TextField({ label, hint, error, name, ...props }: FieldProps & ComponentProps<'input'> & { name: string }) {
  return (
    <FieldFrame id={name} label={label} hint={hint} error={error}>
      <input
        id={name}
        name={name}
        aria-invalid={Boolean(error)}
        aria-describedby={error || hint ? `${name}-note` : undefined}
        className={`${CONTROL} ${borderFor(error)}`}
        {...props}
      />
    </FieldFrame>
  );
}

export function SelectField({ label, hint, error, name, ...props }: FieldProps & ComponentProps<'select'> & { name: string }) {
  return (
    <FieldFrame id={name} label={label} hint={hint} error={error}>
      <select
        id={name}
        name={name}
        aria-describedby={error || hint ? `${name}-note` : undefined}
        className={`${CONTROL} ${borderFor(error)}`}
        {...props}
      />
    </FieldFrame>
  );
}

const NOTE = {
  info: 'bg-teal-wash text-teal-dark',
  warn: 'bg-warn-wash text-warn',
  bad: 'bg-bad-wash text-bad',
};

export function Note({ tone = 'info', children }: { tone?: keyof typeof NOTE; children: ReactNode }) {
  return (
    <div role={tone === 'bad' ? 'alert' : 'status'} className={`rounded-md px-4 py-3 ${NOTE[tone]}`}>
      {children}
    </div>
  );
}

/** Grey blocks in the shape of what is loading. */
export function Skeleton({ className = '' }: { className?: string }) {
  return <div aria-hidden className={`animate-pulse rounded-md bg-line/70 ${className}`} />;
}

export function PageTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
      <h1 className="text-3xl font-semibold tracking-tight">{children}</h1>
      {action}
    </div>
  );
}
