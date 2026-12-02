import './globals.css';
import { CPSProvider } from '../context/CPSContext';
import { getActiveAcsmConfig } from '../lib/acsm/config';
import { resolveCognitiveHcmIngestionOwner } from '../lib/acsm/cognitiveHcmIngestionOwner.mjs';
import { resolveSystemAnalyticsSource } from '../lib/acsm/systemAnalyticsSource.mjs';

const activeAcsm = getActiveAcsmConfig();
const cognitiveHcmIngestionOwner = resolveCognitiveHcmIngestionOwner();
const systemAnalyticsSource = resolveSystemAnalyticsSource();

export const metadata = {
  title: activeAcsm.code,
  description: `${activeAcsm.name} Platform`,
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <CPSProvider
          initialCognitiveHcmIngestionOwner={cognitiveHcmIngestionOwner}
          initialSystemAnalyticsSource={systemAnalyticsSource}
        >
          {children}
        </CPSProvider>
      </body>
    </html>
  );
}
