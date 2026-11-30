import { create } from 'zustand';
import type { AdminTabId } from '../components/admin/adminConsoleTypes';

interface AdminConsoleUiState {
  activeTab: AdminTabId;
  channelFilter: string;
  logSeverityFilter: 'all' | 'info' | 'warn' | 'error';
  setActiveTab: (tab: AdminTabId) => void;
  setChannelFilter: (filter: string) => void;
  setLogSeverityFilter: (severity: 'all' | 'info' | 'warn' | 'error') => void;
}

export const useAdminStore = create<AdminConsoleUiState>((set) => ({
  activeTab: 'overview',
  channelFilter: '',
  logSeverityFilter: 'all',
  setActiveTab: (activeTab) => set({ activeTab }),
  setChannelFilter: (channelFilter) => set({ channelFilter }),
  setLogSeverityFilter: (logSeverityFilter) => set({ logSeverityFilter }),
}));
