import React, { useState } from 'react';
import { ExternalLink, MessageCircle, QrCode } from 'lucide-react';
import { AppConfig } from '../lib/services';
import { isSafeHttpUrl } from '../lib/constants';

interface CommunityPanelProps {
  config: AppConfig;
}

export function CommunityPanel({ config }: CommunityPanelProps) {
  const [qrFailed, setQrFailed] = useState(false);

  // Strictly independent fields — no cross-fallback to activeDepositQrUrl
  const hasQr = isSafeHttpUrl(config.communityQrUrl) && !qrFailed;
  const hasLink = isSafeHttpUrl(config.communityChatLink);

  return (
    <div className="bg-white border border-[#e7e0d0] rounded-xl p-6">
      <div className="flex flex-col md:flex-row gap-6 items-start">
        <div className="shrink-0 w-44 h-44 bg-[#fcfbf7] border border-[#e7e0d0] rounded-xl p-2 flex items-center justify-center">
          {hasQr ? (
            <img
              src={config.communityQrUrl}
              alt="Official Community QR Code"
              referrerPolicy="no-referrer"
              onError={() => setQrFailed(true)}
              className="w-full h-full object-contain rounded-lg"
            />
          ) : (
            <div className="flex flex-col items-center justify-center text-center px-3">
              <QrCode className="w-8 h-8 text-[#c29523] mb-2" />
              <span className="text-xs text-[#787061]">No community QR uploaded</span>
            </div>
          )}
        </div>

        <div className="flex-1 min-w-0">
          <p className="text-xs font-medium text-[#8c670d] mb-1">Member Network</p>
          <h3 className="font-display text-2xl font-semibold text-[#1a1814] mb-2">
            Official Community Channel
          </h3>
          <p className="text-sm text-[#524c41] leading-relaxed mb-5 max-w-xl">
            Connect with fellow AlphaXInvest members for payout schedule updates, tier launches, and verified announcements. Scan the QR code directly or open the invite link below.
          </p>

          {hasLink ? (
            <a
              href={config.communityChatLink}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#8c670d] hover:bg-[#735309] text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap"
            >
              <MessageCircle className="w-4 h-4" />
              Open Community Chat
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          ) : (
            <p className="text-xs text-[#787061]">
              Community chat link has not been configured yet.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
