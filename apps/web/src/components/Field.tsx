import { useId, type ComponentProps } from 'react';
import { Input } from '@components/ui/input';
import { Label } from '@components/ui/label';

type FieldProps = ComponentProps<typeof Input> & {
  label: string;
  /** Optional help/hint shown below the input when there is no error. */
  help?: string;
  /** Error message; uses the `destructive` status token and is announced to assistive tech. */
  error?: string;
};

/** A labeled form row composed from the shadcn Input + Label primitives (RHF-compatible). */
export function Field({ label, help, error, id, ...props }: FieldProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const errorId = `${inputId}-error`;
  const helpId = `${inputId}-help`;

  let describedBy: string | undefined;
  if (error) describedBy = errorId;
  else if (help) describedBy = helpId;

  return (
    <div className="flex flex-col gap-1.5 text-left">
      <Label htmlFor={inputId}>{label}</Label>
      <Input id={inputId} aria-invalid={!!error} aria-describedby={describedBy} {...props} />
      {error && (
        <p id={errorId} role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      {!error && help && (
        <p id={helpId} className="text-muted-foreground text-sm">
          {help}
        </p>
      )}
    </div>
  );
}
