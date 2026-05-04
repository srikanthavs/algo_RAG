'use client';

import { useState } from 'react';
import Sidebar from './components/Sidebar';
import QuickSearch from './components/QuickSearch';
import Explorer from './components/Explorer';
import PipelineVisualizer from './components/PipelineVisualizer';

type Tab = 'search' | 'explorer' | 'pipeline';

const TABS: { id: Tab; label: string }[] = [
  { id: 'search', label: 'Quick Search' },
  { id: 'explorer', label: 'Explorer' },
  { id: 'pipeline', label: 'Pipeline' },
];

export default function Home() {
  const [activeTab, setActiveTab] = useState<Tab>('search');

  return (
    <div className="flex h-screen overflow-hidden bg-gray-50">
      <Sidebar />

      <main className="flex-1 flex flex-col min-w-0">
        {/* Tab bar */}
        <div className="bg-gray-100 border-b border-gray-200 px-4 py-2 flex gap-2 shrink-0">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`px-5 py-2 rounded-full text-sm font-medium transition-all ${
                activeTab === tab.id
                  ? 'bg-white border border-gray-200 shadow-sm text-[#0B1F3A]'
                  : 'text-gray-500 hover:text-gray-700 hover:bg-white/50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Tab content */}
        <div className="flex-1 overflow-hidden">
          {activeTab === 'search' && <QuickSearch />}
          {activeTab === 'explorer' && <Explorer />}
          {activeTab === 'pipeline' && <PipelineVisualizer />}
        </div>
      </main>
    </div>
  );
}
