'use client';

import { useState, useEffect } from 'react';

interface RefreshButtonProps {
  onRefresh: () => void;
}

const COOLDOWN_MS = 30000; // 30 seconds

export default function RefreshButton({ onRefresh }: RefreshButtonProps) {
  const [lastRefreshed, setLastRefreshed] = useState<number>(0);
  const [now, setNow] = useState<number>(Date.now());

  // Force re-render every second to update the countdown
  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);

  const timeSinceRefresh = now - lastRefreshed;
  const isDisabled = timeSinceRefresh < COOLDOWN_MS;
  const remainingSeconds = Math.ceil((COOLDOWN_MS - timeSinceRefresh) / 1000);

  const handleClick = () => {
    if (isDisabled) return;
    setLastRefreshed(Date.now());
    onRefresh();
  };

  return (
    <button
      onClick={handleClick}
      disabled={isDisabled}
      className={`px-4 py-2 rounded font-medium transition-colors ${
        isDisabled
          ? 'bg-gray-200 text-gray-500 cursor-not-allowed'
          : 'bg-blue-600 text-white hover:bg-blue-700 active:bg-blue-800'
      }`}
    >
      {isDisabled ? `Refresh (Available in ${remainingSeconds}s)` : 'Refresh Orders'}
    </button>
  );
}
