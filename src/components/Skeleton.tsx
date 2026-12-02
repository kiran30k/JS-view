import React from 'react';

export const SkeletonBlock: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div className={`animate-pulse bg-[#1A2438] rounded-lg ${className}`} />
);

export const BrandedSkeletonHeader: React.FC<{ label?: string }> = ({ label = 'Loading JS VIEW...' }) => (
  <div className="flex items-center gap-3 pb-2">
    <img
      src="./assets/branding/js-view-logo.png"
      alt="JS VIEW"
      className="w-9 h-9 rounded-full object-contain animate-pulse shrink-0"
    />
    <div className="space-y-1.5 flex-1">
      <div className="text-xs font-semibold text-amber-400/90">{label}</div>
      <SkeletonBlock className="h-2.5 w-36" />
    </div>
  </div>
);

export const BibleVersesSkeleton: React.FC = () => (
  <div className="space-y-2.5 p-1">
    <BrandedSkeletonHeader label="Loading Bible verses..." />
    {Array.from({ length: 7 }).map((_, i) => (
      <div key={i} className="p-3 rounded-xl border border-[#232F46] bg-[#111827] space-y-2">
        <div className="flex items-center justify-between">
          <SkeletonBlock className="h-3 w-28" />
          <SkeletonBlock className="h-6 w-20" />
        </div>
        <SkeletonBlock className="h-4 w-full" />
        <SkeletonBlock className="h-4 w-4/5" />
      </div>
    ))}
  </div>
);

export const DashboardSkeleton: React.FC = () => (
  <div className="p-4 md:p-6 space-y-6">
    <BrandedSkeletonHeader label="Loading Dashboard..." />
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="bg-[#111827] border border-[#232F46] rounded-xl p-4 space-y-2">
          <SkeletonBlock className="h-3 w-24" />
          <SkeletonBlock className="h-7 w-16" />
        </div>
      ))}
    </div>
    <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="bg-[#111827] border border-[#232F46] rounded-xl p-4 flex items-center gap-3">
          <SkeletonBlock className="w-9 h-9 rounded-lg shrink-0" />
          <div className="flex-1 space-y-1.5">
            <SkeletonBlock className="h-4 w-28" />
            <SkeletonBlock className="h-3 w-36" />
          </div>
        </div>
      ))}
    </div>
  </div>
);

export const ListItemsSkeleton: React.FC<{ count?: number }> = ({ count = 6 }) => (
  <div className="p-3 space-y-2">
    <BrandedSkeletonHeader label="Loading..." />
    {Array.from({ length: count }).map((_, i) => (
      <div key={i} className="p-2.5 rounded-lg bg-[#111827] border border-[#1E293B] space-y-1.5">
        <SkeletonBlock className="h-3.5 w-3/4" />
        <SkeletonBlock className="h-2.5 w-1/2" />
      </div>
    ))}
  </div>
);

export const CardGridSkeleton: React.FC<{ count?: number }> = ({ count = 8 }) => (
  <div className="space-y-4">
    <BrandedSkeletonHeader label="Loading Media..." />
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="bg-[#111827] border border-[#232F46] rounded-xl overflow-hidden">
          <SkeletonBlock className="aspect-video w-full rounded-none" />
          <div className="p-2.5 space-y-1.5">
            <SkeletonBlock className="h-3.5 w-2/3" />
            <SkeletonBlock className="h-2.5 w-1/3" />
          </div>
        </div>
      ))}
    </div>
  </div>
);
