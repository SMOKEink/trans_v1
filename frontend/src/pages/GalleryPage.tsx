import { useState } from 'react';
import { PackageOpen } from 'lucide-react';
import { LISTING_CONDITIONS } from '@jotia/shared';
import {
  Avatar,
  Badge,
  Button,
  ButtonLink,
  Card,
  Checkbox,
  ConditionBadge,
  Dialog,
  EmptyState,
  Field,
  Input,
  ListingCard,
  Pagination,
  PriceTag,
  Select,
  Skeleton,
  Spinner,
  StatusBadge,
  Tabs,
  Textarea,
} from '../components/ui';

const FIVE_HOURS_AGO = new Date(Date.now() - 5 * 3600 * 1000).toISOString();

// Component gallery: every design-system piece on one page. Only registered in development
// (router.tsx: import.meta.env.DEV), so it never ships. Open /__gallery while `make dev` runs.
export default function GalleryPage() {
  const [dialog, setDialog] = useState(false);
  const [tab, setTab] = useState('details');
  const [page, setPage] = useState(3);
  const sample = {
    id: 'demo',
    title: 'Samsung Galaxy A54, barely used, with box',
    price: 2400,
    negotiable: true,
    condition: 'LIKE_NEW' as const,
    status: 'AVAILABLE' as const,
    cityKey: 'casablanca',
    thumbUrl: null,
    createdAt: FIVE_HOURS_AGO,
  };
  const section = 'flex flex-col gap-3';
  return (
    <div className="flex flex-col gap-10">
      <h1 className="text-3xl font-bold">Design system</h1>

      <section className={section}>
        <h2 className="text-xl font-semibold">Buttons</h2>
        <div className="flex flex-wrap items-center gap-3">
          <Button>Primary</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="danger">Danger</Button>
          <Button loading>Loading</Button>
          <Button disabled>Disabled</Button>
          <Button size="sm">Small</Button>
          <Button size="lg">Large</Button>
          <ButtonLink to="/">Link button</ButtonLink>
        </div>
      </section>

      <section className={section}>
        <h2 className="text-xl font-semibold">Form fields</h2>
        <Card className="grid gap-4 md:grid-cols-2">
          <Field label="Title" hint="At most 80 characters">
            {(control) => <Input placeholder="Blue bicycle" {...control} />}
          </Field>
          <Field label="Price (MAD)" error="Must be at least 0.">
            {(control) => <Input defaultValue="-5" {...control} />}
          </Field>
          <Field label="City">
            {(control) => (
              <Select {...control}>
                <option>Casablanca</option>
                <option>Rabat</option>
              </Select>
            )}
          </Field>
          <Field label="Description" optional>
            {(control) => <Textarea {...control} />}
          </Field>
          <Checkbox label="Negotiable" defaultChecked />
        </Card>
      </section>

      <section className={section}>
        <h2 className="text-xl font-semibold">Badges, price tag, avatar</h2>
        <div className="flex flex-wrap items-center gap-3">
          {LISTING_CONDITIONS.map((condition) => (
            <ConditionBadge key={condition} condition={condition} />
          ))}
          <StatusBadge status="RESERVED" />
          <StatusBadge status="SOLD" />
          <StatusBadge status="REMOVED" />
          <Badge tone="green">Neutral tones</Badge>
        </div>
        <div className="flex flex-wrap items-center gap-6">
          <PriceTag amount={1500} />
          <PriceTag amount={250000} negotiable />
          <Avatar name="kenza" size="sm" />
          <Avatar name="kenza" size="lg" />
          <Spinner />
          <Skeleton className="h-6 w-40" />
        </div>
      </section>

      <section className={section}>
        <h2 className="text-xl font-semibold">Tabs, dialog, pagination</h2>
        <Tabs
          label="Demo tabs"
          tabs={[
            { id: 'details', label: 'Details' },
            { id: 'reviews', label: 'Reviews' },
          ]}
          value={tab}
          onChange={setTab}
        >
          <p>Content of the “{tab}” tab.</p>
        </Tabs>
        <div>
          <Button variant="secondary" onClick={() => setDialog(true)}>
            Open dialog
          </Button>
          <Dialog open={dialog} onClose={() => setDialog(false)} title="Remove this listing?">
            <p className="mb-4">This cannot be undone.</p>
            <Button variant="danger" onClick={() => setDialog(false)}>
              Remove
            </Button>
          </Dialog>
        </div>
        <Pagination page={page} pageCount={12} onPageChange={setPage} />
      </section>

      <section className={section}>
        <h2 className="text-xl font-semibold">Listing cards and empty state</h2>
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <li>
            <ListingCard listing={sample} />
          </li>
          <li>
            <ListingCard listing={{ ...sample, id: 'b', status: 'RESERVED', condition: 'FAIR' }} />
          </li>
          <li>
            <ListingCard listing={{ ...sample, id: 'c', status: 'SOLD', negotiable: false }} />
          </li>
        </ul>
        <EmptyState
          icon={PackageOpen}
          title="Nothing here yet"
          text="Empty states show a zellige photo in a frame."
          action={<ButtonLink to="/">Go home</ButtonLink>}
        />
      </section>
    </div>
  );
}
