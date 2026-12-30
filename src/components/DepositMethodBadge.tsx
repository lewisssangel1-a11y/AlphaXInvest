import React from 'react';
import type { DepositMethod } from '../lib/constants';

interface DepositMethodBadgeProps {
  method: DepositMethod | null | undefined;
}

export function DepositMethodBadge({ method }: DepositMethodBadgeProps) {
  if (method === 'gcash') {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold leading-4 bg-[#eff6ff] text-[#1d4ed8] border border-[#bfdbfe] whitespace-nowrap">
        GCash
      </span>
    );
  }
  if (method === 'maya') {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold leading-4 bg-[#ecfdf5] text-[#047857] border border-[#a7f3d0] whitespace-nowrap">
        Maya
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium leading-4 bg-[#f5f3ee] text-[#787061] border border-[#e7e0d0] whitespace-nowrap">
      N/A
    </span>
  );
}
