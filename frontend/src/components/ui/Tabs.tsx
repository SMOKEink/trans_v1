import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

// Accessible tabs (WAI-ARIA pattern): one tab is in the Tab order, arrow keys move between tabs.
// In right-to-left languages the arrows are swapped so "right" still means "visually right".
interface TabsProps {
  label: string; // names the group for screen readers
  tabs: { id: string; label: string }[];
  value: string;
  onChange: (id: string) => void;
  children: ReactNode; // the content of the selected tab
}

export function Tabs({ label, tabs, value, onChange, children }: TabsProps) {
  const { i18n } = useTranslation();
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const rtl = i18n.dir() === 'rtl';

  function onKeyDown(event: KeyboardEvent, index: number) {
    const forward = rtl ? 'ArrowLeft' : 'ArrowRight';
    const back = rtl ? 'ArrowRight' : 'ArrowLeft';
    let next: number;
    if (event.key === forward) next = index + 1;
    else if (event.key === back) next = index - 1;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tabs.length - 1;
    else return;
    event.preventDefault();
    const target = tabs[(next + tabs.length) % tabs.length];
    onChange(target.id);
    refs.current[target.id]?.focus();
  }

  return (
    <div>
      <div role="tablist" aria-label={label} className="flex gap-1 border-b border-line">
        {tabs.map((tab, index) => {
          const selected = tab.id === value;
          return (
            <button
              key={tab.id}
              ref={(element) => {
                refs.current[tab.id] = element;
              }}
              role="tab"
              id={`tab-${tab.id}`}
              type="button"
              aria-selected={selected}
              aria-controls={`panel-${tab.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => onChange(tab.id)}
              onKeyDown={(event) => onKeyDown(event, index)}
              className={`-mb-px min-h-11 border-b-2 px-4 text-base font-medium transition-colors duration-150 ${
                selected
                  ? 'border-green-700 text-green-700'
                  : 'border-transparent text-muted hover:text-ink'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
      <div role="tabpanel" id={`panel-${value}`} aria-labelledby={`tab-${value}`} className="pt-4">
        {children}
      </div>
    </div>
  );
}
