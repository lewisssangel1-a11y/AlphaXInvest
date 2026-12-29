import React, { useState } from 'react';
import { ExternalLink, QrCode, Users, X } from 'lucide-react';
import { AppConfig } from '../lib/services';
import { isSafeHttpUrl } from '../lib/constants';

interface CommunityModalProps {
  open: boolean;
  config: AppConfig;
  onClose: () => void;
}

export function CommunityModal({ open, config, onClose }: CommunityModalProps) {
  const [qrFailed, setQrFailed] = useState(false);

  if (!open) return null;

  // Strictly independent community fields — zero cross-fallback to activeDepositQrUrl
  const hasCommunityQr = isSafeHttpUrl(config.communityQrUrl) && !qrFailed;
  const hasCommunityLink = isSafeHttpUrl(config.communityChatLink);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="community-modal-title"
    >
      <div className="w-full max-w-md bg-white border border-[#e7e0d0] rounded-xl p-6 shadow-lg">
        <div className="flex items-start justify-between gap-4 mb-4">
          <div>
            <p className="text-xs font-medium text-[#8c670d] mb-1">Official Channels</p>
            <h2
              id="community-modal-title"
              className="font-display text-2xl font-semibold text-[#1a1814] leading-tight"
            >
              Join the AlphaXInvest Community
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close community modal"
            className="p-2 rounded-lg text-[#787061] hover:text-[#1a1814] hover:bg-[#f5efe0] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-sm text-[#524c41] leading-relaxed mb-5">
          Scan the official community QR code or open the direct invite link to receive portfolio announcements and member updates.
        </p>

        <div className="bg-[#fcfbf7] border border-[#e7e0d0] rounded-xl p-5 flex flex-col items-center justify-center mb-5">
          {hasCommunityQr ? (
            <img
              src={config.communityQrUrl}
              alt="Official AlphaXInvest Community QR Code"
              referrerPolicy="no-referrer"
              onError={() => setQrFailed(true)}
              className="w-48 h-48 object-contain rounded-lg bg-white border border-[#e7e0d0] p-2"
            />
          ) : (
            <div className="w-48 h-48 rounded-lg bg-white border border-[#e7e0d0] flex flex-col items-center justify-center text-center px-4">
              <QrCode className="w-10 h-10 text-[#c29523] mb-2" />
              <p className="text-xs font-medium text-[#524c41]">Community QR Not Set</p>
              <p className="text-xs text-[#787061] mt-1">
                An administrator can publish the community QR code anytime.
              </p>
            </div>
          )}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          {hasCommunityLink ? (
            <a
              href={config.communityChatLink}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#8c670d] hover:bg-[#735309] text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap"
            >
              <Users className="w-4 h-4" />
              Join Community
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          ) : (
            <div className="flex-1 px-4 py-2.5 bg-[#fcfbf7] border border-[#e7e0d0] text-center text-xs text-[#787061] rounded-lg">
              Community chat link pending publication
            </div>
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 text-sm font-medium text-[#524c41] bg-[#fcfbf7] border border-[#e7e0d0] hover:bg-[#f5efe0] rounded-lg transition-colors whitespace-nowrap"
          >
            Continue to Dashboard
          </button>
        </div>
      </div>
    </div>
  );
}
