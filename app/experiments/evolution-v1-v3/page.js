import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import EvolutionDemo from './EvolutionDemo';

export const dynamic = 'force-dynamic';
export const metadata = {
  title: 'Local Evolution V1/V2/V3 Demonstration',
  robots: { index: false, follow: false },
};

export default async function EvolutionV1V3DemoPage() {
  if (process.env.NODE_ENV === 'production') notFound();
  const host = (await headers()).get('host')?.replace(/^\[|\]:\d+$|:\d+$/g, '').toLowerCase();
  if (!['localhost', '127.0.0.1', '::1'].includes(host)) notFound();
  return <EvolutionDemo />;
}
