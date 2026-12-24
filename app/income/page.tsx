import { connection } from 'next/server';
import IncomePage from '@/components/legacy/legacy-sales-page';
import { vietnamDateKey } from '@/lib/vietnam-date';

export default async function Page() {
  await connection();
  return <IncomePage today={vietnamDateKey(new Date())} />;
}
