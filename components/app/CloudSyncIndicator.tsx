import React from 'react';
import { Cloud, Users } from 'lucide-react';
import { UserProfile } from '../../types';

interface CloudSyncIndicatorProps {
  currentUser: UserProfile | null;
}

export const CloudSyncIndicator: React.FC<CloudSyncIndicatorProps> = ({ currentUser }) => {
  if (!currentUser) return null;

  return (
    <div className="flex justify-end mb-4 px-4 md:px-0">
      <div className="flex items-center gap-2 text-[10px] text-slate-500 bg-white/5 px-3 py-1 rounded-full">
        <Cloud size={12} className="text-cyan-500"/>
        {currentUser.team_id ? `Team Sync: ${currentUser.team_id}` : 'Auto-Guardado Personal'}
      </div>
    </div>
  );
};