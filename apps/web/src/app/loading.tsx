import { Loader2 } from 'lucide-react';

export default function Loading() {
  return (
    <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center p-4">
      <div className="flex flex-col items-center gap-4 text-blue-600">
        <Loader2 className="h-12 w-12 animate-spin" />
        <p className="text-gray-600 font-medium animate-pulse">Loading amazing things...</p>
      </div>
    </div>
  );
}
