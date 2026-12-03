import type { HTMLAttributes } from 'react';
import { CircleAlert, CircleCheck, TriangleAlert } from 'lucide-react';

// A message box inside a page or a form. Always an icon + the text (never colour alone, design §2).
//  danger  errors and destructive warnings (#b42318 on a light tint: AA)
//  warning only for warnings (amber)
//  success confirmations (green)
// Pass `role="alert"` when it appears after an action (screen readers read it at once).
const tones = {
  danger: { box: 'bg-danger/10 text-danger', icon: CircleAlert },
  warning: { box: 'bg-amber/10 text-amber', icon: TriangleAlert },
  success: { box: 'bg-green-50 text-green-700', icon: CircleCheck },
};

interface AlertProps extends HTMLAttributes<HTMLDivElement> {
  tone?: keyof typeof tones;
}

export function Alert({ tone = 'danger', className = '', children, ...rest }: AlertProps) {
  const { box, icon: Icon } = tones[tone];
  return (
    <div className={`flex items-start gap-2 rounded-md px-3 py-2.5 ${box} ${className}`} {...rest}>
      <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
