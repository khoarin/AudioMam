import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../../lib/apiClient';
import { errorCodeToI18nKey } from '../../lib/errors';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/Field';
import { useLogin } from './useAuth';

// Validation messages are i18n keys; the form value type is inferred from the schema (§II, §XIV).
const credentialsSchema = z.object({
  username: z.string().min(1, 'auth.username_required'),
  password: z.string().min(1, 'auth.password_required'),
});

type Credentials = z.infer<typeof credentialsSchema>;

export function SignIn({ onSignedIn }: { onSignedIn: () => void }) {
  const { t } = useTranslation();
  const login = useLogin();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<Credentials>({
    resolver: zodResolver(credentialsSchema),
    defaultValues: { username: '', password: '' },
  });

  const submit = handleSubmit((values) => login.mutate(values, { onSuccess: onSignedIn }));

  const serverErrorKey = login.isError
    ? errorCodeToI18nKey(login.error instanceof ApiError ? login.error.problem.code : undefined)
    : null;

  return (
    <form onSubmit={submit} className="mx-auto flex w-full max-w-sm flex-col gap-3" noValidate>
      <Field
        label={t('auth.username')}
        error={errors.username && t(errors.username.message!)}
        {...register('username')}
      />
      <Field
        label={t('auth.password')}
        type="password"
        error={errors.password && t(errors.password.message!)}
        {...register('password')}
      />
      <Button type="submit" disabled={login.isPending}>
        {t('auth.signIn')}
      </Button>
      {serverErrorKey && (
        <p role="alert" className="text-destructive text-sm">
          {t(serverErrorKey)}
        </p>
      )}
    </form>
  );
}
